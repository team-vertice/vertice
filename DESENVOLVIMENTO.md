# Guia de desenvolvimento do Vértice

Para quem vai mexer no código: o que existe, por que está do jeito que está, e
onde ficam as armadilhas. O [README](../README.md) cobre uso e hospedagem; aqui
é a parte de dentro.

Leia a seção [Armadilhas](#armadilhas-aprendidas-na-marra) antes de mexer em
áudio ou vídeo. Quase toda ela foi escrita depois de um bug em produção.

---

## As quatro partes

```
client/     front-end React + TypeScript (Vite). Build em client/dist.
server/     server.js — sinalização WebSocket e entrega dos estáticos.
desktop/    Electron: janela, captura de tela, áudio do sistema, configuração.
scripts/    testes de ponta a ponta e utilitários.
```

O cliente é **o mesmo** no navegador e no app desktop. A diferença é uma ponte
(`desktop/preload.cjs`) que, quando existe, habilita o seletor de tela próprio e
a captura de áudio do sistema. Sem ela, o cliente cai no seletor nativo do
navegador. Essa é a razão de `lib/desktop/ponte.ts` existir: toda decisão de
"estou no desktop ou no navegador?" passa por `obterPonte()`.

### Por dentro do cliente

Organização no padrão Bulletproof React:

```
app/         composição da tela e classes do <body>
features/    auth, rooms, call, audio, screenshare — cada uma com seus componentes
components/  peças de base (modal, aviso, slider, botão, ícone)
stores/      estado da interface (Zustand): chamada, audio, transmissao
lib/         o que não é interface — e é a maior parte
config/      números e chaves de armazenamento, num lugar só
hooks/       pedaços de comportamento reaproveitáveis
testing/     superfície de inspeção para os testes (só com ?teste=1)
```

**`lib/runtime.ts` é o centro.** É o único módulo que conhece sinalização,
WebRTC e áudio ao mesmo tempo. As features chamam ações dele e leem as stores;
nenhuma delas fala com WebRTC direto. Se você precisa de uma ação nova que
atravessa camadas, ela nasce ali.

As stores guardam **só o que provoca render**. Nível de microfone, ganho de nós
de áudio e afins são lidos por amostragem (`hooks/useNivelDoMicrofone`,
`hooks/useQuemFala`), nunca guardados em store — senão a sala inteira
renderizaria dez vezes por segundo.

---

**Em produção**, dois ajustes são obrigatórios, sob pena de a mídia não chegar
a ninguém de fora: `VERTICE_IP_ANUNCIADO` com o endereço público e a faixa
`VERTICE_RTC_MIN`-`VERTICE_RTC_MAX` (padrão 40000-40100/UDP) aberta no
firewall. A pilha do Docker usa rede de host por isso.

## O protocolo

WebSocket, JSON, uma mensagem por quadro. Os tipos estão em
`client/src/types/signaling.ts` e são a documentação viva — o servidor é
JavaScript e não os compartilha, então **os dois lados precisam andar juntos à
mão**.

### Aperto de mão

Toda conexão começa assim, e nada mais acontece antes:

```
servidor → { type: "vertice", protocolo, versao }    primeira mensagem, sempre
cliente  → { type: "cliente", protocolo, versao }
servidor → session, ice-config, rooms               só depois disto
```

Protocolos diferentes são recusados dos dois lados com `incompativel`, dizendo
as duas versões. O número vive em **três** lugares e sobe junto quando uma
mudança quebra a conversa:

- `server/server.js` → `PROTOCOLO`
- `client/src/config/index.ts` → `PROTOCOLO`
- `desktop/electron-main.js` → `PROTOCOLO`

É esse aperto de mão que valida o endereço na tela de configuração: responder a
uma requisição não prova nada (qualquer site responde), falar o protocolo prova.

### Mensagens

| Cliente → servidor                         | Para quê                                      |
| ------------------------------------------ | --------------------------------------------- |
| `cliente`                                  | apresentação (obrigatória, primeira)          |
| `guest` / `login` / `register`             | identidade                                    |
| `retomar`                                  | volta à mesma vaga depois de uma queda        |
| `create-room` / `join-room` / `leave-room` | salas (`password` opcional)                   |
| `presence`                                 | mudo, surdo, compartilhando                   |
| `signal`                                   | oferta/resposta/candidato do WebRTC           |
| `eco`                                      | medição de latência (o carimbo volta intacto) |
| `pong`                                     | resposta ao batimento                         |

| Servidor → cliente                                  | Para quê             |
| --------------------------------------------------- | -------------------- |
| `vertice` / `incompativel`                          | aperto de mão        |
| `session` / `ice-config` / `rooms`                  | abertura             |
| `authenticated` / `auth-error`                      | identidade           |
| `room-created` / `room-joined` / `senha-necessaria` | salas                |
| `retomado` / `retomada-falhou`                      | retomada de sessão   |
| `peer-joined` / `peer-updated` / `peer-left`        | presença alheia      |
| `signal`                                            | repasse do WebRTC    |
| `eco` / `ping`                                      | latência e batimento |
| `error`                                             | recado para a pessoa |

### Queda de conexão

A sinalização cair **não** derruba a chamada: os transportes de mídia com o
servidor continuam de pé. O
servidor guarda a vaga por `VERTICE_RETOMADA_MS` (padrão 20 s) e o cliente tenta
`retomar` com o token. Ninguém na sala vê saída nem entrada. Se a retomada
falhar, o cliente entra de novo pelo caminho normal — e por isso ele guarda a
senha da sala em memória durante a sessão.

---

## Áudio: o mapa

A parte mais difícil do projeto. Três módulos em `lib/audio/`:

**`grafo.ts`** — um único `AudioContext` para tudo que o app toca. Único de
propósito: o medidor da proteção precisa escutar a MESMA saída que vai para os
alto-falantes, e nós de contextos diferentes nem se conectam. Cada participante
tem dois canais (`voz` e `transmissao`), cada um com seu nó de ganho — é assim
que o volume por pessoa funciona.

**`microfone.ts`** — captura → ganho → portão de sensibilidade → destino. O
ganho vem antes do portão, e o medidor lê depois do ganho: o nível que você vê
é o mesmo que decide abrir ou fechar.

**Microfone × chamada** — `mudo` em `stores/audio.ts` é a *preferência* da
pessoa e nasce `false` (desmutado). `sairDaSala` fecha a captura mas mantém a
preferência; ao entrar, `room-joined` chama `aplicarMicrofoneNaSala()`
(`lib/runtime/audio.ts`), que reabre a captura quando está desmutado e, se
faltar permissão, avisa e marca mudo — sem isso, quem saía desmutado voltava
com o ícone aberto e sem track nenhum. Fora de uma sala, `alternarMicrofone` só
troca a preferência: nada de segurar o microfone (nem pedir permissão) sem
estar falando com alguém.

**`protecao.ts`** — anti-eco. Duas camadas, descritas abaixo.

### Áudio do sistema: dois mundos

**Linux** — `desktop/system-audio.js` cria uma source virtual e liga nela, com
`pw-link`, **só as aplicações que não são o Vértice**. O áudio do app nunca é
capturado. É exclusão na origem, e é o melhor caminho: nada a cancelar depois.

`desktop/audio-capture.js` seleciona o backend por plataforma. O processo
principal usa apenas a mesma interface (`start`, `stop`, disponibilidade e
diagnóstico) para ambos; o Linux permanece em `system-audio.js` e o código
Windows fica em `windows-system-audio.js`.

**Windows** — `desktop/process-loopback.cs` usa WASAPI process-loopback em modo
`EXCLUDE_TARGET_PROCESS_TREE`, excluindo o processo Electron e seus filhos na
origem. O áudio dos demais aplicativos continua inteiro; não há ducking nem
mix-minus nessa rota. Requer Windows 10 build 20348 ou posterior. O helper é
compilado por `pnpm build:process-loopback` e empacotado fora do `asar`. Em
versões antigas ou se a captura nativa não iniciar, o compartilhamento de tela
continua sem áudio do sistema e mostra o motivo; não há fallback para loopback
global nem cancelamento que abaixe os outros sons. O portão fica restrito ao
fallback Linux sem `pw-link`.

A engrenagem → Transmissão mostra qual modo está valendo.

---

## Testes

Duas camadas, com propósitos diferentes.

### Unidade — `pnpm test:unit`

Vitest + Testing Library, ao lado do código (`*.test.ts[x]`). Cobrem regras
puras e comportamento de componente. Rápidos: rodam em segundos.

### Ponta a ponta — `pnpm test:e2e`

Abrem **janelas Electron de verdade**, com áudio de verdade. Precisam de sessão
gráfica (`xvfb-run -a pnpm test` em CI) e de PipeWire/PulseAudio com `paplay`.

| Teste                       | O que prova                                                             |
| --------------------------- | ----------------------------------------------------------------------- |
| `test:signaling`            | salas, presença, autenticação, aperto de mão                            |
| `test:salas`                | salas com senha, pela interface, com dois clientes                      |
| `test:batimento`            | o canal sobrevive a proxies silenciosos                                 |
| `test:reconexao`            | queda da sinalização não derruba a chamada                              |
| `test:sons`                 | cada aviso sonoro sai pela saída do app                                 |
| `test:setup`                | tela de configuração recusa endereço inválido e site qualquer           |
| `test:hosted`               | app desktop como cliente de um servidor externo                         |
| `test:audio`                | o áudio do sistema chega ao app com sinal                               |
| `test:echo` (+`:portao`)    | o próprio som não vai junto com a transmissão                           |
| `test:retorno` (+`:portao`) | a voz de quem assiste não volta na transmissão                          |
| `test:voz`                  | qualidade da voz: pureza, continuidade, ganho                           |
| `test:fala`                 | a marca de "falando" acende e apaga junto com a voz                     |
| `test:call`                 | o segundo participante ouve e vê o primeiro                             |
| `test:grupos`               | quatro pessoas em duas salas: entrega certa e **nada vaza entre salas** |
| `test:controls`             | volumes, microfone, surdez, qualidade, modos, prévia                    |
| `test:varredura`            | abre tela por tela e falha se alguma lançar erro                        |
| `test:mobile`               | encaixe da interface em tela de telefone                                |
| `test:turn`                 | o TURN retransmite mesmo (pulado sem `TURN_URL`)                        |

### Como os testes dirigem o app

O cliente publica uma superfície de inspeção **apenas** quando a página é aberta
com `?teste=1` (`client/src/testing/exposicao.ts`). Quem liga a flag é o harness
— `desktop/electron-main.js` quando há `VERTICE_TEST_SCRIPT`, e
`scripts/listener/main.cjs`. Em uso normal nada disso existe no `window`.

A superfície dá:

- `state` — sala, participantes, mudo, surdo, qualidade, modo, microfone…
- `ui` — `clicar`, `definir`, `marcar`, `texto`, `existe`, `elemento`
  (disparando os eventos que o React escuta)
- `playback`, `duck`, `mixMinus` — nós e relatórios de áudio
- `acoes` — `falarTom`, `alternarSurdez` e afins
- `avisos` — tocar e inspecionar avisos sonoros

**Escrever um teste novo**: um roteiro em `scripts/drive-*.js` (roda dentro da
página, devolve um objeto) e um harness em `scripts/test-*.mjs` (sobe os
processos, lê o `RESULTADO` e afirma). Para dois clientes, o segundo vem de
`scripts/listener/`, que é o caminho "navegador" — sem a ponte do desktop.

Dois hábitos que vieram de erro cometido aqui:

1. **Limpe o `--user-data-dir` a cada execução.** Preferência deixada por uma
   execução anterior já fez um teste passar sem exercitar nada.
2. **Quebre o código de propósito e veja o teste falhar.** Um teste que nunca
   falhou não prova coisa alguma — dois testes desta suíte passavam com o bug
   presente antes de serem corrigidos.

---

## Armadilhas aprendidas na marra

Cada uma destas custou um bug em produção. Estão aqui para não voltarem.

### O `<video>` remoto precisa de `muted`

O fluxo remoto traz as trilhas de áudio junto com a imagem. Um `<video>` sem
`muted` toca esse áudio **em paralelo** com o grafo — som duplicado, e a cópia
escapa do volume por pessoa, do volume geral e da surdez, que só agem no grafo.
Guardado por teste em `features/call/VideoRemoto.test.tsx`.

### Track muda não derruba o painel

Uma track de vídeo remota fica muda quando o codificador pausa, e ele pausa
sempre que a tela compartilhada está **parada**. Remover o painel aí faz a
transmissão sumir e voltar sozinha. A regra está isolada em
`lib/webrtc/palco.ts`: muda só impede o painel de nascer, nunca o derruba.

### `confiavel` não é `reducao_dB`

O mix-minus publica os dois. `confiavel` diz apenas que o estimador aceitou um
ganho várias vezes seguidas; `reducao_dB` mede energia que entrou contra energia
que saiu. Já apareceu `confiavel: true` com `reducao_dB: 0` — convergiu sem
cancelar nada. **Decida pela redução medida.**

### Opus: as duas m-lines compartilhavam o payload (resolvido pelo SFU)

Voz e transmissão usam o mesmo payload 111 dentro do mesmo grupo BUNDLE. O
navegador exige parâmetros **idênticos** para um payload ali; divergir derruba a
negociação com `codec collision for payload_type` e degrada os dois canais ao
mesmo tempo. Com o SFU o problema deixou de existir por construção: cada trilha
é um produtor independente, e estéreo e taxa são parâmetros dele. O arquivo
`lib/webrtc/sdp.ts` foi deletado. Fica registrado porque a lição vale para
qualquer remendo de SDP escrito à mão.

### O `AudioContext` nasce no primeiro som

A taxa de amostragem trava na criação. Criá-lo na abertura do app o prende à
taxa do dispositivo que estiver ativo naquele instante; se a pessoa trocar de
fone depois, tudo passa a ser reamostrado e soa metálico.

### Unidades do controle de sensibilidade

O controle vai de 0 a 30; o limiar do portão é **amplitude de 0 a 1**. Passar o
valor cru fecha o microfone para sempre. A store converte e migra valores
antigos gravados errado.

### A folha de estilo é a original

O visual veio do app pré-React e **depende dos nomes de classe antigos** e de
classes no `<body>` (`in-room`, `tem-transmissao`, `view-*`, `em-tela-cheia`),
que `app/useClassesDoCorpo.ts` mantém. Trocar um nome de classe por outro "mais
bonito" apaga o estilo em silêncio — foi assim que o aviso flutuante virou texto
solto no rodapé por semanas.

### Painéis flutuantes são posicionados em JS

`.floating-panel` é `position: fixed` sem coordenadas na folha: quem posiciona é
`hooks/usePainelFlutuante.ts`. Renderizar um sem ele o deixa fora da tela.

### A árvore modular em `server/` é parcialmente código morto

`server/app/`, `server/features/`, `server/infrastructure/`, `server/shared/` e
`server/index.js` são sobra de um refactor revertido. **Nada importa esses
arquivos** — o servidor que roda é `server/server.js`. Eles não têm aperto de mão
nem salas com senha, e o `server/README.md` ainda manda usá-los. Já houve uma
implementação escrita ali que nunca executou.

O que **está vivo** fora do `server.js` segue o padrão de módulo com porta:
`server/chat/`, `server/efeitos/`, `server/admin/` e `server/contas/`, mais
`server/config/contas.js` (resolução do modo local/servidor). Ao mexer em
autenticação, cargos ou JWT, o caminho é `server/contas/` — não `features/`.

### `package.json` não está no git

É o único arquivo central fora do controle de versão. Ele já foi salvo truncado
uma vez, levando junto os 39 scripts e as devDependencies — a recuperação veio
do `pnpm-lock.yaml`. **Recomendação: versioná-lo.**

---

## Contas, JWT e cargos (modo publicado)

O modo é resolvido uma vez em `server/config/contas.js`:

- `DATABASE_URL` presente → **servidor**: contas no Postgres, JWT, Google,
  convidado e cargos. `VERTICE_AUTH=local` desliga; `VERTICE_AUTH=servidor`
  liga mesmo em SQLite. O desktop passa `auth: "local"` e nunca liga sozinho.
- sem `DATABASE_URL` → **local**: o `users` em memória do `server.js`, sem JWT e
  sem cargos. É o comportamento histórico e não deve mudar.

O módulo `server/contas/` recebe do servidor só a porta `conexoes` (`enviar`,
`todos`, `aoDeslogar`, `anunciarSalas`) e devolve `aoMensagem`, `pode`,
`socketPorAcesso` e `cargoPrincipalDe`. O `server.js` não conhece as regras de
cargo; o chat e os efeitos recebem `podeModerar`/`podeFixar`/`podeRemover` como
funções, sem importar o módulo.

- **Access JWT** HS256 (15 min) + **refresh opaco rotativo** (30 dias); o refresh
  é guardado só como SHA-256 e reutilizá-lo revoga a sessão. `tv` na conta
  invalida todos os access tokens.
- **Google**: ID token do GIS verificado contra o JWKS, com nonce de uso único
  preso ao socket; não há `client_secret`.
- **Convidado**: JWT sem conta e sem cargos (`VERTICE_CONVIDADOS=0` desliga).
- **Cargos**: posições + permissões; só se gerencia abaixo do próprio cargo e
  ninguém concede o que não tem. O Dono é implícito e imutável.
- **Criar conta no modo local**: o formulário da aba Conta (`EntradaModal`)
  compara as duas senhas antes de mandar, e o campo de confirmação aparece nos
  dois modos — antes ele só existia no modo servidor e, sem ele, "Criar conta"
  no modo local era sempre recusado com "As senhas não conferem".
- **Permissões por sala** (`server/contas/permissoes-de-sala.js`, módulo puro):
  `acessar` e `conversar`, com exceções por `@all`, cargo ou conta. Ordem:
  padrão → `@all` → cargos (permitir vence negar) → conta. Dono/Administrador
  passam por cima, e quem criou a sala mantém o acesso à própria sala. O
  `server.js` resolve e entrega ao chat e aos efeitos pela porta `portaDasSalas`
  (`podeAcessar`/`podeConversar`), então nenhum módulo importa cargos.
- **Permissões de grupo e herança** (`server/salas/heranca.js`, módulo puro): o
  grupo guarda o mesmo mapa de exceções (dentro do layout JSON, limpo por
  `limparLayout`), e cada sala tem a opção `herda_grupo` (coluna da tabela
  `salas`, migração `004_salas_herda_grupo`). `permissoesDaSala(room)` no
  `server.js` é o único lugar que resolve a camada: sem herança valem só as
  exceções da sala; com herança, as do grupo entram **por baixo** e a sala vence
  chave por chave. Tudo que decide acesso passa por ele — lista, entrada, chat,
  efeitos e a lista de quem enxerga o canal. Mensagens: `sala:grupo:permissoes`
  (leitura) e `sala:grupo:permissao` (escrita), ambas só para quem organiza
  grupos, e `sala:herdar { code, herdar }` para o interruptor da sala (quem
  gerencia a sala). Mudar qualquer uma das camadas recalcula a lista e retira
  quem perdeu o acesso (`expulsarQuemPerdeuAcesso`). As exceções do grupo só
  viajam para Dono/Administrador no `sala:grupos`; para os outros, o grupo vai
  sem elas.
- **Adicionar efeitos** é permissão de cargo (`adicionar_efeitos`): sem ela o
  POST `/efeitos` responde 403 e o painel esconde o botão.
- **Salas** (`server/salas/`): tabela `salas`, com migrações próprias. No modo
  servidor o `server.js` carrega tudo na partida **antes do chat** (a faxina de
  órfãos usa `salasExistentes()`) e grava nome, tipo (`voz`/`texto`), senha
  (scrypt em base64), dono, permissões e `temporaria`. `sala:apagar` remove da
  memória, do banco e o chat, avisando quem está dentro com `sala-apagada`.
  Temporária que sobrou no banco (queda com gente dentro) é descartada na
  partida: sala temporária só existe enquanto tem gente. Sem banco (desktop), as
  salas ficam em memória e toda sala criada é temporária; convidado também só
  cria temporária, porque não teria como administrá-la depois.
- **Sala de texto**: é canal, não chamada. `sala:abrir { code, password }`
  confere `acessar` e a senha e chama `chat.abrirLeitura` (o mesmo mecanismo de
  `chat:espiar`, com a senha já validada); a resposta `sala-aberta` abre o
  `SalaDeTexto` no centro. Ninguém vira membro, `room-joined` não acontece e
  `join-room` numa sala de texto é recusado — quem já está numa sala de voz
  continua nela (a chamada segue, com os controles no rodapé). O histórico usa
  o store do chat, e as permissões continuam valendo: `conversar` negado esconde
  o compositor. Sala de texto nunca é temporária e convidado (sem conta) não a
  cria; no modo local ela vive enquanto o processo estiver de pé.
- **Quem enxerga o canal**: `sala:pessoas { code }` só responde a quem tem
  `acessar` (senão volta `sala:pessoas` com `erro` e lista vazia), assina o
  socket naquela sala e devolve `pessoas`: as contas com `acessar`, o cargo
  principal e `online`, mais os visitantes conectados que @all deixa ver.
  `anunciarPessoas()` reenvia a lista a quem está com ela aberta depois de
  entrar, sair, ficar offline ou mudar permissões — e não consulta o banco
  quando ninguém está olhando. O cliente guarda por sala em `stores/pessoas.ts`,
  pede em `lib/salas/pessoas.ts` e desenha em `ListaDePessoas`, usado na aba
  **Pessoas** da gaveta do chat e na `GavetaDePessoas` que a bolinha abre na
  sala de texto — a mesma `.chat-drawer` (largura, encaixe, animação e
  `body.pessoas-aberto` empurrando a sala), só com o título no lugar das abas.
- **Ler o chat sem entrar**: `chat:espiar` não abre só a gaveta. O cliente
  fecha a sala de texto, se havia uma (o painel central e a gaveta mostrariam
  chats diferentes), marca `deFora` e a `PreviaDaSala` desenha a sala no centro
  — participantes da lista pública, sem volume, "chamar atenção" nem vídeo —,
  mesmo vazia. A gaveta empurra a sala (`body.chat-aberto`, que não depende
  mais de estar numa chamada), a barra lateral destaca a sala lida (com o ícone
  do chat aceso) e o `Topo` mostra "na voz em X" quando a chamada é outra.
  Fechar a gaveta encerra a leitura e devolve o palco da chamada; a limpeza
  automática do chat só acontece sem chamada, sem canal e sem leitura de fora.
- **Grupos da barra lateral**: `sala:grupos` entrega `{ layout, podeEditar }` a
  quem está logado (vai junto do login e da retomada) e `sala:grupos:salvar`
  grava o layout inteiro — só para Dono/Administrador (`podeEditarGrupos`; no
  modo local, onde não há cargos, vale a conta criada no app — visitante
  nunca). O layout passa por `server/salas/grupos.js` (id válido e único, nome
  ≤ 30, código em maiúsculas, sala repetida fora) e fica em `salas_grupos`
  (uma linha JSON; migração `003_grupos`), com broadcast para todos. No
  cliente, `lib/salas/grupos.ts` fala o protocolo e `stores/grupos.ts` guarda; o
  layout local (`vertice-grupos-das-salas`) é só cache para a primeira pintura.
  Quem desenha é `features/rooms/BarraLateral.tsx`: sem `podeEditar` não há alça
  nem controles de grupo (recolher continua sendo de quem olha, guardado em
  `vertice-grupos-recolhidos`). O arraste acompanha o ponteiro na **janela**
  (ao trocar de grupo a linha é remontada e a alça antiga sai do documento) e o
  alvo é a sala sob o ponteiro, o rótulo do grupo ou o aviso `room-group-vazio`
  — que existe justamente para um grupo sem salas aceitar o arraste. O
  **cabeçalho** tem a alça do grupo (`mover-grupo-<id>`): ela arrasta a
  categoria inteira (`moverGrupo` compara o ponteiro com o meio de cada grupo;
  `moverGrupoNaLista` faz o mesmo pelo teclado) e manda o layout no `pointerup`,
  como o arraste de sala. A engrenagem do grupo abre o mesmo
  `PermissoesDaSalaModal`, agora com alvo: `alvo = { tipo: "sala" | "grupo" }`
  na store `stores/permissoesDeSala` e `abrirPermissoesDaSala`/
  `abrirPermissoesDoGrupo` em `lib/salas/cliente.ts`. Na tela da sala, a faixa
  de herança (`sala-herdar-grupo`) manda `sala:herdar`; as linhas que vêm do
  grupo aparecem marcadas com “Do grupo: …”.
- **Rotas**: `/chat/arquivos` e `/efeitos` (POST) validam o JWT e resolvem o
  socket pelo `sid`; `/api` desconhecida é 404 JSON; download do chat usa URL
  assinada e áudio dos efeitos é público por UUID. O painel administrativo
  continua em Basic auth, na porta separada.
- A matriz de rotas/mensagens está em `server/contas/politicas.js`; uma rota ou
  mensagem nova sem política é recusada e quebra `server/contas/politicas.test.js`.

Variáveis: `VERTICE_JWT_SEGREDO` (obrigatória com Postgres), `GOOGLE_CLIENT_ID`,
`VERTICE_DONO`, `VERTICE_CONVIDADOS`, `VERTICE_SENHA_MINIMA`,
`VERTICE_ACESSO_MIN`, `VERTICE_REFRESH_DIAS`, `VERTICE_CONVIDADO_HORAS`.

---

## Publicar uma versão

```bash
# 1. versão em package.json E server/package.json (os dois juntos)
# 2. suíte completa
pnpm test
# 3. pacotes
pnpm build:linux      # .deb + AppImage
pnpm build:windows    # .exe (usa Wine fora do Windows)
pnpm build:server     # tar.gz de hospedagem
docker build -t vertice-server .
```

**Confira os artefatos, não só a suíte.** Três defeitos já escaparam dos testes
e só apareceram ao rodar o que foi empacotado: o pacote de hospedagem levando o
servidor errado, o servidor caindo na largada por ler o `package.json` da raiz
(que não existe naquele layout) e a versão saindo `undefined` na imagem Docker.
Extraia o tarball num diretório limpo e suba; rode a imagem e confira o aperto
de mão.

---

## Pendências conhecidas

Honestamente, o que está em aberto:

1. **Fallback em Windows anterior ao build 20348.** Nesses sistemas o WASAPI
   process-loopback não existe; o app usa loopback do Electron e mix-minus, sem
   portão. O helper nativo deve ser compilado em Windows com `csc.exe`.
2. **Retorno no Linux.** Relatado, mas não reproduzido: com exclusão na origem
   nem cancelador nem portão atuam. Se acontecer, a hipótese é a exclusão
   falhando — a engrenagem → Transmissão diz qual modo está valendo.
3. **Instabilidade ocasional nos testes.** `test:varredura` já deu 2/3 uma vez e
   3/3 nas seguintes, sem causa identificada. `test:reconexao` já falhou por o
   segundo cliente não reportar a tempo.
4. **Layout de celular só verificado pelo navegador.** A janela do Electron tem
   mínimo de 900×620; `pnpm test:mobile` usa o caminho do navegador para medir
   390×780 e 780×390.

---

## Onde mexer para cada coisa

| Quero…                                    | Vá para                                                   |
| ----------------------------------------- | --------------------------------------------------------- |
| mudar o que aparece na tela               | `client/src/features/`                                    |
| adicionar uma ação que atravessa camadas  | `client/src/lib/runtime.ts`                               |
| mexer no protocolo                        | `types/signaling.ts` **e** `server/server.js`             |
| mexer no áudio                            | `client/src/lib/audio/`                                   |
| mexer na captura de tela/sistema          | `desktop/system-audio.js`                                 |
| ajustar números (limiares, tempos)        | `client/src/config/index.ts`                              |
| mudar a janela, o seletor, a configuração | `desktop/electron-main.js`                                |
| mudar salas, autenticação, ICE            | `server/server.js`                                        |
| mudar o visual de uma tela                | o `.css` ao lado do componente, em `client/src/features/` |

### CSS

Não existe folha de componentes central. Cada componente dono importa o próprio
arquivo ao lado (ex.: `features/chat/GavetaDoChat.css` é importado por
`GavetaDoChat.tsx`), e o topo de cada arquivo diz quem é o dono. Só é global:

- `client/src/styles/base.css` — cores, tipografia e o layout da casca;
- `client/src/styles/scrollbars.css` — barras de rolagem;
- `client/src/styles/acoes.css` — `.link-button`, usado por três features.

O CSS global entra antes do App em `main.tsx`; o dos componentes vem depois.
Quando uma regra precisa vencer outra sem depender dessa ordem (por exemplo a
largura de `.modal.modal--cargos` sobre `.modal`), o seletor já nasce com a
especificidade necessária.
