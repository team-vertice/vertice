# Guia de desenvolvimento do Vértice

**Português:** este arquivo · **English:** [DEVELOPMENT.md](../en/DEVELOPMENT.md) · **Español:** [DEVELOPMENT.md](../es/DEVELOPMENT.md)

Para quem vai mexer no código: o que existe, por que está do jeito que está, e
onde ficam as armadilhas. O [README](README.md) cobre uso e hospedagem; aqui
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
navegador. Essa é a razão de `lib/desktop/bridge.ts` existir: toda decisão de
"estou no desktop ou no navegador?" passa por `obterPonte()`.

### Por dentro do cliente

Organização no padrão Bulletproof React:

```
app/         composição da tela e classes do <body>
features/    auth, rooms, call, chat, audio, roles, effects, screenshare,
             notifications, shortcuts, downloads, window
components/  peças de base (modal, aviso, slider, botão, ícone)
stores/      estado da interface (Zustand): call, audio, streaming, chat,
             people, groups, roles, roomPermissions, shortcuts, identity
lib/         o que não é interface — e é a maior parte
config/      números e chaves de armazenamento, num lugar só
hooks/       pedaços de comportamento reaproveitáveis (atalhos, painel
             flutuante, janela em foco, quem fala)
testing/     superfície de inspeção para os testes (só com ?teste=1)
```

**`lib/runtime/` é o centro.** É o único módulo que conhece sinalização,
WebRTC e áudio ao mesmo tempo. As features chamam ações dele e leem as stores;
nenhuma delas fala com WebRTC direto. Se você precisa de uma ação nova que
atravessa camadas, ela nasce ali. (`lib/runtime.ts` é só um reexport de uma
linha para esse diretório.)

As stores guardam **só o que provoca render**. Nível de microfone, ganho de nós
de áudio e afins são lidos por amostragem (`features/audio/useMicrophoneLevel.ts`,
`hooks/useSpeaking.ts`), nunca guardados em store — senão a sala inteira
renderizaria dez vezes por segundo.

---

**Em produção**, o que importa é o ICE: sem TURN, duas redes restritas não se
alcançam (`ICE_SERVERS_JSON` ou `TURN_URL`/`TURN_USER`/`TURN_PASSWORD`;
`CLOUDFLARE_TURN_KEY_ID`+`CLOUDFLARE_TURN_API_TOKEN` para credenciais
temporárias). **O servidor não tem porta de mídia**: ele só sinaliza, e a mídia
vai de navegador a navegador — no Docker, só o coturn usa `network_mode: host`,
porque é ele quem precisa das portas UDP.

## O protocolo

WebSocket, JSON, uma mensagem por quadro. Os tipos estão em
`client/src/types/signaling.ts` e são a documentação viva — o servidor é
JavaScript e não os compartilha, então **os dois lados precisam andar juntos à
mão**. A matriz que garante cobertura (toda mensagem e toda rota têm política)
está em `server/accounts/policies.js`.

### Aperto de mão

Toda conexão começa assim, e nada mais acontece antes:

```
servidor → { type: "vertice", protocolo, versao }    primeira mensagem, sempre
cliente  → { type: "cliente", protocolo, versao }
servidor → session, ice-config, rooms               só depois disto
```

Protocolos diferentes são recusados dos dois lados com `incompativel`, dizendo
as duas versões. O número do protocolo fica em `shared/version.js` (`PROTOCOL`)
e é importado pelo cliente, servidor e desktop; ele sobe quando uma mudança
quebra a conversa. Cliente/Electron leem a versão do `package.json` da raiz; o
servidor empacotado usa `server/package.json` (os dois sobem juntos no release).
`minimumVersion` nos package.json é o cliente mais antigo aceito.

É esse aperto de mão que valida o endereço na tela de configuração: responder a
uma requisição não prova nada (qualquer site responde), falar o protocolo prova.

### Mensagens

A lista completa e com política de acesso é `MENSAGENS`, em
`server/accounts/policies.js` — mensagem nova fora dali é recusada e quebra
`policies.test.js`. Por família:

| Família | Cliente → servidor | Servidor → cliente |
| --- | --- | --- |
| Aperto de mão e medição | `cliente`, `eco`, `pong` | `vertice`, `incompativel`, `session`, `ice-config`, `eco`, `ping` |
| Entrada e sessão | `register`, `login`, `guest`, `login:google`, `google:desafio`, `autenticar`, `renovar`, `logout`, `retomar` | `auth`, `auth-error`, `authenticated`, `deslogado`, `sessao-expirada`, `google:desafio`, `retomado`, `retomada-falhou` |
| Identidade da conta | `conta:exibicao`, `conta:usuario` | `conta:perfil`, `conta:erro` (com `origem`) |
| Cargos e membros | `cargo:listar/criar/editar/remover/reordenar`, `membro:listar/cargos/atribuir/retirar` | `cargo:lista`, `cargo:criado`, `cargo:atualizado`, `cargo:removido`, `membro:lista`, `membro:atualizado` |
| Salas e chamada | `create-room`, `join-room`, `leave-room`, `presence`, `signal`, `shake` | `rooms`, `room-created`, `room-joined`, `senha-necessaria`, `acesso-negado`, `acesso-removido`, `sala-apagada`, `peer-joined`, `peer-updated`, `peer-left`, `shake`, `signal` |
| Permissões e grupos | `sala:permissoes`, `sala:permissao`, `sala:herdar`, `sala:grupo:permissoes`, `sala:grupo:permissao`, `sala:grupos`, `sala:grupos:salvar`, `sala:pessoas`, `sala:abrir`, `sala:apagar` | `sala:permissoes`, `sala:grupo:permissoes`, `sala:pessoas`, `sala:grupos`, `sala:erro`, `sala-aberta` |
| Chat | `chat:historico`, `chat:espiar`, `chat:parar-de-espiar`, `chat:enviar`, `chat:fixar`, `chat:apagar` | `chat:historico`, `chat:mensagem`, `chat:mencao`, `chat:fixacao`, `chat:excluida`, `chat:previa`, `chat:removidas`, `chat:erro` |
| Efeitos | `efeito:listar`, `efeito:tocar`, `efeito:remover` | `efeito:lista`, `efeito:novo`, `efeito:removido`, `efeito:tocou` |
| Genéricos | — | `error`, `incompativel` |

### Queda de conexão

A sinalização cair **não** derruba a chamada: as conexões de mídia são entre os
navegadores (`RTCPeerConnection` por par, em `lib/webrtc/peers.ts`) e continuam
de pé sem o WebSocket. O servidor guarda a vaga por `VERTICE_RETOMADA_MS`
(padrão 20 s) e o cliente tenta `retomar` com o token. Ninguém na sala vê saída
nem entrada. Se a retomada falhar, o cliente entra de novo pelo caminho normal —
e por isso ele guarda a senha da sala em memória durante a sessão.

---

## Idioma

A interface é traduzida com `i18next`/`react-i18next`. Os catálogos ficam em
`shared/i18n/locales/{pt,en,es}/common.json` e são compartilhados pelo cliente
e pelo painel administrativo. `client/src/i18n/index.ts` resolve o idioma nesta
ordem: `?lang=`, a preferência da conta (`perfil.idioma`), o armazenamento do
navegador (`vertice-idioma`), `window.__VERTICE_IDIOMA__` (servido por
`/config.js` a partir de `VERTICE_IDIOMA`), o idioma do navegador/SO e, por
fim, `pt`.

A preferência da conta viaja em `conta:idioma` e volta em `perfil.idioma`; a
coluna `accounts.language` guarda. Visitantes têm só o armazenamento local. O
servidor continua emitindo as mensagens de protocolo em português — clientes
antigos e bots dependem delas — e `client/src/lib/serverMessages.ts` mapeia
as mensagens conhecidas para chaves do catálogo. O painel administrativo tem
catálogo próprio e guarda a escolha em `vertice-admin-idioma`; o processo
principal do desktop usa `desktop/i18n.js` e segue `VERTICE_IDIOMA`, depois o
locale do SO e, por fim, `pt`.

## Áudio: o mapa

A parte mais difícil do projeto. Os principais módulos de `lib/audio/`:

**`graph.ts`** — um único `AudioContext` para tudo que o app toca. Único de
propósito: o medidor da proteção precisa escutar a MESMA saída que vai para os
alto-falantes, e nós de contextos diferentes nem se conectam. Cada participante
tem dois canais (`voz` e `transmissao`), cada um com seu nó de ganho — é assim
que o volume por pessoa funciona.

**`microphone.ts`** — captura → ganho → portão de sensibilidade → destino. O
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

**`protection.ts`** — o mix-minus: subtrai do áudio capturado o que o próprio app
está tocando (com `echoEstimator.ts` medindo a latência). É o que evita o eco
no Windows sem o helper nativo e no Linux sem `pw-link`.

**`speech.ts`** — decide quando a borda de "falando" acende, a partir do áudio que
já chega (ninguém anuncia "estou falando" pela rede).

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
compilado por `pnpm build:process-loopback` e empacotado fora do `asar`.

Se a captura nativa não estiver disponível (build antigo ou helper ausente), o
caminho é `loopback-cancel`: o Electron entrega `audio: "loopback"` e o
**mix-minus** (`client/public/mix-minus.js`, via `lib/audio/protection.ts`)
subtrai o som do próprio app — sem abaixar os outros sons. Quem decide é
`lib/runtime/streaming.ts`, e o aviso na tela diz qual modo entrou.

O **portão** (fechar o áudio compartilhado enquanto o app emite som) fica
restrito ao **Linux sem `pw-link`**, que é o único caso de captura que não
exclui nem cancela. A engrenagem → Transmissão mostra qual modo está valendo.

---

## Testes

Três camadas, com propósitos diferentes.

### Unidade — `pnpm test:unit`

Vitest + Testing Library, ao lado do código (`*.test.ts[x]`). Cobrem regras
puras e comportamento de componente. Rápidos: rodam em segundos.

### Servidor — `pnpm test:server` e `pnpm test:admin`

`node --test` direto nos módulos: unidade de regra pura (cargos, permissões,
herança, identidade, markdown do chat…) e arquivos `*.integration.test.js` que
sobem o servidor de verdade com `VERTICE_AUTH=servidor` e falam WebSocket como
um cliente. Usam SQLite em memória e portas falsas; nenhum abre janela.

### Ponta a ponta — `pnpm test:e2e`

Abrem **janelas Electron de verdade**, com áudio de verdade. Precisam de sessão
gráfica (`xvfb-run -a pnpm test` em CI) e de PipeWire/PulseAudio com `paplay`.

| Teste                       | O que prova                                                             |
| --------------------------- | ----------------------------------------------------------------------- |
| `test:signaling`            | salas, presença, autenticação, aperto de mão                            |
| `node scripts/test-rooms.mjs` | salas com senha, pela interface, com dois clientes                    |
| `node scripts/test-heartbeat.mjs` | o canal sobrevive a proxies silenciosos                           |
| `node scripts/test-reconnect.mjs` | queda da sinalização não derruba a chamada                        |
| `test:sons`                 | cada aviso sonoro sai pela saída do app                                 |
| `test:setup`                | tela de configuração recusa endereço inválido e site qualquer           |
| `test:hosted`               | app desktop como cliente de um servidor externo                         |
| `test:deeplink`             | links `vertice://`, salas VPN e convites                                |
| `test:audio`                | o áudio do sistema chega ao app com sinal                               |
| `test:echo` (`test:echo:gate`) | o próprio som não vai junto com a transmissão                        |
| `test:return` (`test:return:gate`) | a voz de quem assiste não volta na transmissão                  |
| `node scripts/test-voice.mjs` | qualidade da voz: pureza, continuidade, ganho                         |
| `node scripts/test-speech.mjs` | a marca de "falando" acende e apaga junto com a voz                   |
| `test:call`                 | o segundo participante ouve e vê o primeiro                             |
| `node scripts/test-effects.mjs` | o painel de efeitos: criar, tocar, remover (com o áudio chegando)    |
| `test:chat`                 | chat por sala entre dois clientes: enviar, anexar imagem e fixar        |
| `node scripts/test-groups.mjs` | quatro pessoas em duas salas (roteiro antigo, da era do SFU — ver Pendências) |
| `test:controls`             | volumes, microfone, surdez, qualidade, modos, prévia                    |
| `test:theme-local`          | biblioteca de temas local, publicação e entrega de mídia                |
| `node scripts/test-sweep.mjs` | abre tela por tela e falha se alguma lançar erro                      |
| `test:mobile`               | encaixe da interface em tela de telefone                                |
| `test:turn`                 | o TURN retransmite mesmo (pulado sem `TURN_URL`)                        |

Rode `pnpm test:desktop` para os testes do shell/processo principal do Electron.
Alguns roteiros (`test-rooms.mjs`, `test-heartbeat.mjs`, `test-reconnect.mjs`,
`test-effects.mjs`, `test-voice.mjs`, `test-speech.mjs`, `test-sweep.mjs`) são
chamados diretamente pelo `pnpm test:e2e`, sem alias no package.

### Como os testes dirigem o app

O cliente publica uma superfície de inspeção **apenas** quando a página é aberta
com `?teste=1` (`client/src/testing/exposure.ts`). Quem liga a flag é o harness
— `desktop/electron-main.js` quando há `VERTICE_TEST_SCRIPT`, e
`scripts/listener/main.cjs`. Em uso normal nada disso existe no `window`.

A superfície dá:

- `state` — sala, participantes, mudo, surdo, qualidade, modo, microfone, situação
  da conexão, transmissões…
- `ui` — `clicar`, `definir`, `marcar`, `texto`, `existe`, `elemento`
  (disparando os eventos que o React escuta)
- `playback`, `duck`, `mixMinus` — nós e relatórios de áudio
- `share` — se a captura do sistema já exclui o próprio app
- `acoes` — `falarTom`, `definirVolumeDoTom`, `alternarSurdez` e afins
- `avisos` — tocar e inspecionar avisos sonoros
- `trilhasEnviadas()` — o que este cliente está de fato enviando a cada par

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
Guardado por teste em `features/call/RemoteVideo.test.tsx`.

### Track muda não derruba o painel

Uma track de vídeo remota fica muda quando o codificador pausa, e ele pausa
sempre que a tela compartilhada está **parada**. Remover o painel aí faz a
transmissão sumir e voltar sozinha. A regra está isolada em
`lib/webrtc/stage.ts`: muda só impede o painel de nascer, nunca o derruba.

### `confiavel` não é `reducao_dB`

O mix-minus publica os dois. `confiavel` diz apenas que o estimador aceitou um
ganho várias vezes seguidas; `reducao_dB` mede energia que entrou contra energia
que saiu. Já apareceu `confiavel: true` com `reducao_dB: 0` — convergiu sem
cancelar nada. **Decida pela redução medida.**

### Opus: as duas m-lines compartilham o payload 111

Voz e transmissão vão no mesmo grupo BUNDLE e o navegador exige parâmetros
**idênticos** para um payload ali; divergir derruba a negociação com
`codec collision for payload_type` e degrada os dois canais ao mesmo tempo.
É por isso que `lib/webrtc/sdp.ts` (`ajustarSdpDoAudio`, chamado de
`peers.ts` na oferta e na resposta) escreve estéreo e taxa em **todas** as
m-lines de áudio, e não só na da transmissão. O limite fino de banda por trilha
continua sendo `setParameters`. Quem mexer nesse arquivo precisa lembrar disso:
o teste (`sdp.test.ts`) cobre justamente o caso de as duas m-lines ficarem
iguais.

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
que `app/useBodyClasses.ts` mantém. Trocar um nome de classe por outro "mais
bonito" apaga o estilo em silêncio — foi assim que o aviso flutuante virou texto
solto no rodapé por semanas.

### Painéis flutuantes são posicionados em JS

`.floating-panel` é `position: fixed` sem coordenadas na folha: quem posiciona é
`hooks/useFloatingPanel.ts`. Renderizar um sem ele o deixa fora da tela.

### São dois `package.json`, e os dois são versionados

O da raiz (scripts, devDependencies, versão do app) e o de `server/` (só o que a
hospedagem instala: `ws`, `kysely`, `pg`, `minio`, `jose`, Node 22.5+). Eles
saem de sincronia fácil, então **a versão sobe nos dois juntos** — é o primeiro
passo de [Publicar uma versão](#publicar-uma-versão). O `package.json` da raiz
já foi salvo truncado uma vez, levando junto os scripts e as devDependencies (a
recuperação veio do `pnpm-lock.yaml`); hoje ele está no git, e vale conferir o
`git diff` dele antes de commitar.

---

## Contas, JWT e cargos (modo publicado)

O modo é resolvido uma vez em `server/config/accounts.js`:

- `DATABASE_URL` presente → **servidor**: contas no Postgres, JWT, Google,
  convidado e cargos. `VERTICE_AUTH=local` desliga; `VERTICE_AUTH=servidor`
  liga mesmo em SQLite. O desktop passa `auth: "local"` e nunca liga sozinho.
- sem `DATABASE_URL` → **local**: contas em `contas-locais.json` (senha com
  hash), sem JWT e sem cargos. A máquina que hospeda o servidor (loopback ou um IP local) administra as demais.

O módulo `server/accounts/` recebe do servidor só a porta `conexoes` (`enviar`,
`todos`, `aoDeslogar`, `aoTrocarNome`, `anunciarSalas`, `anunciarSalasPara`) e
devolve `aoMensagem`, `pode`, `socketPorAcesso`, `cargoPrincipalDe`,
`perfisDasContas` e `membrosPublicos`. O `server.js` não conhece as regras de
cargo; o chat e os efeitos recebem `podeAcessar`/`podeConversar`/`podeModerar`/
`podeFixar` como funções, sem importar o módulo.

- **Access JWT** HS256 (15 min) + **refresh opaco rotativo** (30 dias); o refresh
  é guardado só como SHA-256 e reutilizá-lo revoga a sessão. `tv` na conta
  invalida todos os access tokens.
- **Google**: ID token do GIS verificado contra o JWKS, com nonce de uso único
  preso ao socket; não há `client_secret`.
- **Convidado**: JWT sem conta e sem cargos (`VERTICE_CONVIDADOS=0` desliga).
- **Cargos**: posições + permissões; só se gerencia abaixo do próprio cargo e
  ninguém concede o que não tem. O Dono é implícito e imutável.
- **Criar conta no modo local**: o formulário da aba Conta (`LoginModal`)
  compara as duas senhas antes de mandar, e o campo de confirmação aparece nos
  dois modos — antes ele só existia no modo servidor e, sem ele, "Criar conta"
  no modo local era sempre recusado com "As senhas não conferem".
- **Permissões por sala** (`server/accounts/room-permissions.js`, módulo puro):
  `acessar` e `conversar`, com exceções por `@all`, cargo ou conta. Ordem:
  padrão → `@all` → cargos (permitir vence negar) → conta. Dono/Administrador
  passam por cima, e quem criou a sala mantém o acesso à própria sala. O
  `server.js` resolve e entrega ao chat e aos efeitos pela porta `portaDasSalas`
  (`podeAcessar`/`podeConversar`), então nenhum módulo importa cargos.
- **Permissões de grupo e herança** (`server/rooms/inheritance.js`, módulo puro): o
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
- **Salas** (`server/rooms/`): tabela `salas`, com migrações próprias. No modo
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
  `TextRoom` no centro. Ninguém vira membro, `room-joined` não acontece e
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
  quando ninguém está olhando. O cliente guarda por sala em `stores/people.ts`,
  pede em `lib/rooms/people.ts` e desenha em `PeopleList`, usado na aba
  **Pessoas** da gaveta do chat e na `PeopleDrawer` que a bolinha abre na
  sala de texto — a mesma `.chat-drawer` (largura, encaixe, animação e
  `body.pessoas-aberto` empurrando a sala), só com o título no lugar das abas.
- **Ler o chat sem entrar**: `chat:espiar` não abre só a gaveta. O cliente
  fecha a sala de texto, se havia uma (o painel central e a gaveta mostrariam
  chats diferentes), marca `deFora` e a `RoomPreview` desenha a sala no centro
  — participantes da lista pública, sem volume, "chamar atenção" nem vídeo —,
  mesmo vazia. A gaveta empurra a sala (`body.chat-aberto`, que não depende
  mais de estar numa chamada), a barra lateral destaca a sala lida (com o ícone
  do chat aceso) e o `Top` mostra "na voz em X" quando a chamada é outra.
  Fechar a gaveta encerra a leitura e devolve o palco da chamada; a limpeza
  automática do chat só acontece sem chamada, sem canal e sem leitura de fora.
  **Quem lê de fora escreve ali**: `salaDoChat` é a sala que a pessoa abriu
  (`espiando`) e só depois a sala em que ela está — antes era o contrário, e
  quem estava numa chamada e abria o chat de outra sala escrevia na própria.
  Entrar numa sala encerra a leitura de fora (`chat.aoEntrar`), então depois de
  trocar de sala escrever volta a ser na sala nova.
- **Grupos da barra lateral**: `sala:grupos` entrega `{ layout, podeEditar }` a
  quem está logado (vai junto do login e da retomada) e `sala:grupos:salvar`
  grava o layout inteiro — só para Dono/Administrador (`podeEditarGrupos`; no
  modo local, onde não há cargos, vale a conta criada no app — visitante
  nunca). O layout passa por `server/rooms/groups.js` (id válido e único, nome
  ≤ 30, código em maiúsculas, sala repetida fora) e fica em `salas_grupos`
  (uma linha JSON; migração `003_grupos`), com broadcast para todos. No
  cliente, `lib/rooms/groups.ts` fala o protocolo e `stores/groups.ts` guarda; o
  layout local (`vertice-grupos-das-salas`) é só cache para a primeira pintura.
  Quem desenha é `features/rooms/Sidebar.tsx`: sem `podeEditar` não há alça
  nem controles de grupo (recolher continua sendo de quem olha, guardado em
  `vertice-grupos-recolhidos`). O arraste acompanha o ponteiro na **janela**
  (ao trocar de grupo a linha é remontada e a alça antiga sai do documento) e o
  alvo é a sala sob o ponteiro, o rótulo do grupo ou o aviso `room-group-vazio`
  — que existe justamente para um grupo sem salas aceitar o arraste. O
  **cabeçalho** tem a alça do grupo (`mover-grupo-<id>`): ela arrasta a
  categoria inteira (`moverGrupo` compara o ponteiro com o meio de cada grupo;
  `moverGrupoNaLista` faz o mesmo pelo teclado) e manda o layout no `pointerup`,
  como o arraste de sala. A engrenagem do grupo abre o mesmo
  `RoomPermissionsModal`, agora com alvo: `alvo = { tipo: "sala" | "grupo" }`
  na store `stores/roomPermissions` e `abrirPermissoesDaSala`/
  `abrirPermissoesDoGrupo` em `lib/rooms/client.ts`. Na tela da sala, a faixa
  de herança (`sala-herdar-grupo`) manda `sala:herdar`; as linhas que vêm do
  grupo aparecem marcadas com “Do grupo: …”.
- **Rotas**: `/chat/arquivos` e `/efeitos` (POST) validam o JWT e resolvem o
  socket pelo `sid`; `/api` desconhecida é 404 JSON; download do chat usa URL
  assinada e áudio dos efeitos é público por UUID. O painel administrativo
  continua em Basic auth, na porta separada.
- A matriz de rotas/mensagens está em `server/accounts/policies.js`; uma rota ou
  mensagem nova sem política é recusada e quebra `server/accounts/policies.test.js`.

Variáveis: `VERTICE_JWT_SEGREDO` (obrigatória com Postgres), `GOOGLE_CLIENT_ID`,
`VERTICE_DONO`, `VERTICE_CONVIDADOS`, `VERTICE_SENHA_MINIMA`,
`VERTICE_ACESSO_MIN`, `VERTICE_REFRESH_DIAS`, `VERTICE_CONVIDADO_HORAS`,
`VERTICE_TROCAR_USUARIO_DIAS`.

- **Identidade**: `perfil.usuario` é o login e `perfil.exibicao` é o nick; quem
  vira `socket.name` (e portanto o `autor` do chat, o `name` dos pares e o nome
  na lista de quem enxerga) é o **nick**. `server/accounts/identity.js` é puro
  (`limparExibicao`, `chaveDeExibicao`, `proximaTrocaDeUsuario`, `diasAte`) e o
  serviço só aplica: nick único contra nick e contra login, login único e com
  prazo (`VERTICE_TROCAR_USUARIO_DIAS`, padrão 30, `0` = livre), contado da
  última troca (`contas.usuario_trocado_em`, migração `006`). As mensagens
  `conta:exibicao` e `conta:usuario` estão na matriz e o erro volta em
  `conta:erro` com `origem` — cargos e identidade dividem esse tipo, e cada tela
  mostra só o que é dela. Depois de trocar o nome, o servidor corrige o que
  guardava nomes: a vaga de retomada, o participante na sala (`peer-updated`) e
  a lista de quem enxerga (`conexoes.aoTrocarNome`).
- **Autoria no chat**: a mensagem guarda `autor` (o nick da hora) **e**
  `autor_conta` (migração `004` do chat). “Só quem enviou apaga” compara a
  conta, então trocar de nick não tira o direito de apagar o que já escreveu,
  nem entrega a mensagem a quem pegar o nome antigo; mensagens antigas, sem
  conta, caem no nome.
- **Modo local**: sem banco nem cargos, mas com a mesma régua — a conta em
  memória tem `exibicao` e `usuarioTrocadoEm`, o login manda um `perfil`
  completo em `authenticated` (a aba Conta é uma só) e `aplicarNomeLocal` faz o
  trabalho do `aoTrocarNome`. `logout` também é tratado aqui; antes o socket
  continuava com o nome antigo depois de sair.
- **Menções**: `features/chat/mentions.ts` acha o trecho em torno do cursor
  (`mencaoEmCurso`), filtra quem vê o canal (`filtrarMencoes`, nick e login, sem
  acento), troca o texto (`aplicarMencao`) e separa o que pintar
  (`realcarMencoes`); o compositor só desenha e cuida do teclado (↑↓, Enter,
  Tab, Esc). **O que entra no texto é o `@login`**, não o nome de exibição: não
  tem espaço (o texto continua recortável), é único e sobrevive a um nick novo.
  A lista sai de `sala:pessoas`, que agora manda `exibicao` em cada pessoa, e é
  pedida pelo compositor (ao digitar `@`) e pela lista do chat
  (`useDiretorioDoChat`), porque é dela que sai o verde do histórico: só é
  menção quem vê o canal, igual à regra do aviso. A mensagem que menciona você
  ganha `is-mencao` (borda verde) e o aviso aceita os dois nomes
  (`mencionaAlgum`, usado por `ChatItem` e por `notifications/notify`).
- **Aviso de menção atravessa a sala**: `chat:mensagem` só vai para quem está
  na sala (ou lendo de fora), então menção não pode depender dela. Em
  `publicar`, o chat entrega `{ id, sala, texto, autor, autorConta }` ao gancho
  `mencionar`; quem resolve é o `server.js` (`avisarMencoes`), que percorre os
  sockets conectados, casa `usuario` **e** `exibicao` (mesma regra de borda do
  cliente, `mencionaNoTexto`) e entrega `chat:mencao` a cada conta que enxerga a
  sala — esteja onde estiver. O autor não é avisado de si mesmo, e o visitante
  não tem `@`, então fica no caminho antigo. No cliente, `lib/chat/client.ts`
  manda `chat:mencao` para `avisarMencao` (som + cartão do app ou notificação do
  sistema, respeitando a preferência); `avisarSeNecessario` sai de cena quando a
  conta foi marcada, para não avisar duas vezes a mesma mensagem.

---

## Bots (`server/bots/`)

Um bot **não é uma conta**: tem tabela, token e perfil próprios, e não aparece
na gestão de membros nem recebe cargo. O que ele tem é um perfil sintético
(`{ id, usuario, exibicao, bot: true, cargos: [], permissoes: [] }`) que entra
no servidor como se fosse o de uma pessoa — por isso `podeVerSala`, as exceções
`conta:<id>` da sala e o aviso de menção funcionam sem nenhum caso especial.

**Peças** (`server/bots/`):

| Arquivo | O quê |
| --- | --- |
| `contract.js` | regras puras: código de canal, login, canais com `escutar`/`falar`/`prefixo`, intents, perfil, token |
| `migrations.js` | tabelas `bots` e `bots_tokens` (prefixo `bots_`, migrações separadas) |
| `repository.js` | queries (Kysely, SQLite ou Postgres) |
| `service.js` | criar/configurar, girar e revogar token, trocar token por sessão, descoberta |
| `api.js` | `/api/bots/*`: descoberta, sessão, `me` e mensagens (texto e áudio) |
| `gateway.js` | `wss://host/bots/gateway`: hello/identify/ready/dispatch/batimento/resume, mensagens e voz |
| `index.js` | monta tudo e devolve os ganchos (`aoHttp`, `aoUpgrade`, `servico`, `perfilDe`) |
| `README.md` | **o contrato** — o que um bot feito à mão precisa seguir |

**Token e sessão.** O painel gera `vtb_…` e mostra **uma vez**; o banco guarda
só o SHA-256. O programa do bot troca esse token por uma sessão JWT de 15 min
(audiência `vertice:bot`, chave derivada por HKDF em `accounts/jwt.js`) e abre o
gateway com ela. Girar ou revogar o token sobe `tv` e derruba as sessões e a
conexão aberta (`4009`) na hora — o `service.aoEncerrarSessao` avisa o gateway.

**O upgrade é roteado por caminho.** Em `createVerticeServer`, o `ws` deixou de
ser `{ server }` e passou a `noServer`: o listener de `upgrade` pergunta ao
módulo de bots primeiro (`/bots/gateway`) e, se não for dele, entrega ao
`handleUpgrade` de sempre. É o único ponto onde a sinalização e os bots se
encontram.

**O bot no chat é um socket virtual.** `gateway.js` monta
`{ id, name, conta, readyState: 1, send }`; `send` desfaz o JSON e vira evento
do gateway. Com isso o chat entrega `chat:mensagem` para ele como entrega a
qualquer pessoa. Do lado do chat entraram três ganchos (sem caminho paralelo):

- `observar(socket, codigos)` — inscrição em **vários** canais (diferente de
  `espiar`, que é uma sala só e vira alvo de escrita);
- `enviarTextoEm(socket, codigo, texto)` e `apagarEm(socket, codigo, id)`;
- `historicoDe(socket, codigo, { antesDe })`.

A coluna `autor_bot` (migração `005_autor_bot`) guarda a marca, para o selo
sobreviver no histórico; `paraCliente` devolve `autorBot`. O `chat:mensagem`
passou a levar `sala` no envelope — quem ouve vários canais precisa saber de
qual é cada mensagem.

**A voz do bot é a mesma malha das pessoas.** `server.js` expõe `portaDaVoz`
(`entrar`, `sair`, `enviarPara`) e o gateway só repassa: `voz.entrar` põe o
socket virtual dentro da sala com `joinRoom` — então `peer-joined`, `peer-left`,
`roomSnapshot`, a lista de pessoas e o relay de `signal` funcionam sem caminho
novo. O bot não vive no mapa `sockets`, por isso o handler de `signal` cai em
`bots.socketDe(id)` quando o destino não é uma pessoa; e `peer-joined`,
`roomSnapshot` e `sala:pessoas` levam `bot: true`. Ao fechar o gateway, a vaga é
liberada (`peer-left`). Nada de áudio passa pelo servidor: o bot negocia
WebRTC como qualquer participante, com o ICE do `ready`.

**Botões no card do bot.** O bot anuncia `botoes` no `identify` (limpos por
`limparBotoes`) e troca pela ação op 4 `botoes`; o gateway guarda em
`estado.botoes` e `server.js` injeta `peer.botoes` em `roomSnapshot`,
`peer-joined` e `peer-updated` — o card do palco não pergunta nada a mais. Dois
formatos: ícone (clique direto) e texto `{texto, actions}`, em que cada `[chave]`
casada com `actions` vira botão dentro do popup — no card ela aparece como pista
do rótulo. `gateway.acionar` achata as duas formas (`acoesDeBotoes`) para achar a
ação clicada, que é única no bot inteiro. O clique do cliente vira `bot:acao`, o servidor confere sala (`roomCode`
+ `acessar`) e a ação na lista atual, e chama `bots.acionar` → evento
`interaction.created` no bot, com `autorVoz` igual ao de `message.created`.
Trocar a lista avisa a sala na hora via `portaDaVoz.reanunciar`. No cliente, o
SVG passa por `svgSeguro` (DOMParser + allowlist de tags/atributos) e o `styles`
por `estilosSeguros` — string ou objeto, sempre filtrado.

**Bot não recebe mídia (política de mídia).** O bot publica no `audio[0]`
(`sendonly`) e, quando transmite, na `video[0]`; `audio[1]` e o vídeo parado ficam
`inactive`. Nenhuma m-line recebe: **bot não ouve nem assiste ninguém**. Quem
manda é o SDP — o bot escreve a direção na oferta *e* na resposta, e o navegador
ajusta o outro lado. Em paralelo o cliente faz o mesmo por conta própria
(`direcaoDoPar(ehBot)` em `webrtc/peers.ts`: as três m-lines viram `recvonly` e
nenhuma track local é anexada), então nem um bot que peça `sendrecv` recebe
algo. Efeito colateral que os testes cobrem: **bot ↔ bot não troca mídia** (o
`testes/voz.mjs` provou isso), e a prova de vídeo (`testes/video.mjs`) usa um
peer tipo navegador, não outro bot. `aoReceberTrack` do SDK ficou na API por
compatibilidade e não é chamado.

**Vídeo do bot: a m-line já está lá.** O layout da malha sempre reservou
`video[0]` = tela, e o servidor não olha SDP. Publicar é trocar a track dessa
m-line e renegociar com cada par — o SDK faz isso em `Voz.transmitir(track)`
(`replaceTrack` + `createOffer` por conexão; com `null`, a m-line vira
`recvonly`, porque o wrtc mantém o `msid` e seguiria mandando o último quadro).
O anúncio é separado e obrigatório: `{op:4, tipo:"voz.presenca", transmitindo}`
cai em `portaDaVoz.presenca`, que repete o caminho da mensagem `presence`
(`socket.presence` → `updateMember` → `peer-updated`, mais `announceRooms`). Sem
ela o cliente recebe a track e **não** monta o painel (`stage.ts`: a presença
manda). Ao entrar na sala a presença zera — o SDK reanuncia se já havia vídeo.

O teste `testes/video.mjs` (SDK) provou o caminho inteiro e revelou um bug de
malha: candidato ICE que chegava antes da descrição remota era descartado
(“Failed to set ICE candidate”), então dois bots não fechavam conexão nenhuma.
Agora `Voz` enfileira por par e despeja depois de aplicar oferta/resposta — o
`server/bots-voice.integration.test.js` (navegador ↔ bot) continua passando.

**O bot não é trancado por sala.** `podeNaSala` tem o atalho `perfil.bot` junto
com `dono`/`administrador`: exceção de `@all`, de `conta:<id>`, grupo herdado e
senha não valem para bot. Quem limita é o **token** — a lista de canais do
painel, checada a cada evento (`podeAcessar`) e em `podeEntrarNaVoz` — e a senha
da sala é ignorada para socket de bot (`joinRoom` e `portaDaVoz.entrar`), porque
ele não tem como digitá-la.

Editar o bot no painel vale para as conexões abertas: `service.atualizar` avisa
(`aoMudarConfiguracao`) e o gateway aplica (`gateway.aoMudarConfiguracao`) —
reinscreve os canais de texto, tira da voz a sala que saiu de `canaisVoz`
(`voice.left { motivo: "acesso" }`) e derruba a conexão se uma intent pedida no
`identify` deixou de existir (4003). Sem isso, “restrito pelo token” só valeria
depois de reiniciar o bot.

**Menção atravessa o prefixo.** `contract.js` ganhou `mencionaNome`/`mencionaOBot`
(mesma regra do cliente e do aviso de pessoas, sem caixa e **sem acento**), e o
gateway usa isso em `aoChat`: canal com `escutar` entrega `message.created` só
para o que começa com o prefixo, mas um `@bot` entrega o evento `mention` de
qualquer jeito. Se a mensagem tem prefixo *e* menção vêm os dois, com o mesmo
`id` — o SDK documenta `mention` como aviso, não como segunda mensagem. O bot é
filtrado das próprias menções para não se chamar em laço.

**Contrato publicado (OpenAPI + AsyncAPI).** O contrato dos bots existe em duas
formas: `bots/README.md` (leitura humana) e os documentos de máquina em
`bots/specification/` — OpenAPI 3.1 para o HTTP (`openapi.js` + `paths.js`) e
AsyncAPI 3.0 para o gateway (`asyncapi.js`), com os schemas separados. O
painel administrativo serve os três em `GET /api/bots/docs`, `/openapi.json` e
`/asyncapi.json` **na porta dele** (Basic auth; não é rota da API do bot, então
não aparece no OpenAPI nem no servidor principal), e a aba **Bots** tem os links.
Os `.json` versionados são gerados por `npm run spec:bots`. O que mantém o SDK honesto é
`contract-api.test.js`: ele lê o fonte do gateway e compara com o documento
(eventos via `enviar(estado, 0, "…")`, ações via `tipo === "…"`, códigos de
fechamento via `FECHAMENTOS`), confere que toda rota da matriz de políticas está
publicada e que nenhum `$ref` aponta para o vazio. Mudar o gateway sem atualizar
a especificação quebra a suíte — de propósito. A página `/api/bots/docs` é HTML
autossuficiente (sem CDN), no mesmo estilo do painel.

**Onde o autor está na voz.** `message.created` e `mention` levam `autorVoz:
{ code, nome } | null` — a sala de voz em que quem escreveu está naquele
instante. Quem responde é `portaDaVoz.ondeEsta` (busca por `contaId` e, para
visitante, pelo nome, percorrendo `rooms`), injetada no gateway; por isso o bot
consegue `!tocar` → entrar direto na sala em que a pessoa está. É retrato do
momento: não vai para o histórico nem para o banco.

**Curinga de canais (`*`).** No painel, “todos os canais de texto” e “todos os
canais de voz” salvam `{ code: "*" }` / `"*"` na lista. O contrato resolve isso
em `canalDoBot` (o explícito vence o curinga), `canalParaOuvir`/`canalParaFalar`
e `podeEntrarNaVoz`; assim a API, o webhook, as menções e a voz não precisam
saber do curinga, só chamar as mesmas funções de antes. A **inscrição** no chat é
o único ponto com estado: `canaisParaOuvir` expande o `*` para as salas de texto
existentes e `server.js` chama `bots.aoSalaCriada(code, "texto")` quando uma
nasce, reinscrevendo quem tem o curinga — sem isso, “todos” valeria só para as
salas do momento. Na descoberta, o `*` fica no fim da lista, depois dos canais
que existem agora.

**Autocompletar de comandos.** O bot anuncia os comandos no `identify` (e no
`resume`, para não perdê-los numa reconexão); o gateway guarda por conexão e o
`server.js` responde `sala:comandos` a quem vê a sala, listando só bots que
**escrevem** naquele canal e estão conectados. No cliente, `stores/commands.ts`
guarda por sala (como `pessoas`), `lib/rooms/commands.ts` fala com o socket e
`features/chat/commands.ts` tem a regra pura: comando só vale no **primeiro
token** da mensagem e com um prefixo do canal, daí `filtrarComandos` e
`aplicarComando`. O compositor reaproveita o menu das menções (uma lista por vez,
`@` tem prioridade) — ↑↓, Enter/Tab e Esc são os mesmos. Registrar comando depois
de conectar manda a ação `comandos` e a lista troca sem reconectar.

**Webhook de entrada.** Além do gateway, um bot pode publicar sem processo
nenhum: `POST /api/bots/webhook/<segredo>?canal=CODE`. O segredo (`vtw_…`) é
outra credencial, guardada como hash em `bots.webhook_segredo_hash`, gerada no
painel e mostrada uma vez; por isso está fora do header (`policies.js` marca a
rota como `publico` — a URL é a credencial). Corpo texto puro ou `{content}`, e
as regras de canal (`falar`) e a rajada são as mesmas da rota autenticada. Girar
o token do gateway não gira o webhook.

**Áudio como mensagem de voz.** A rota de mensagens aceita dois corpos: JSON
(texto) e **cru** com `Content-Type` de áudio, `X-Vertice-Nome` e
`X-Vertice-Tipo: voz` — o mesmo desenho do upload do chat, sem multipart e sem
segurar o arquivo na memória (`chat.enviarArquivoEm` grava em streaming via
`armazenamento.salvar`, publica com `publicarArquivoEm` e apaga o arquivo se a
permissão cair no meio). O item sai com `tipo: "voz"` e `arquivo.url` assinada,
que é o que o `<audio>` do cliente usa.

**No cliente** o único acréscimo é o selo: `chat-bot-tag` em `ChatItem` e
`people-bot` em `PeopleList` (quando o servidor mandar `bot: true` na
presença). Tipos: `autorBot` em `types/chat.ts`, `bot` em `PeerDoCanal`.

**Testes.** `server/bots/*.test.js` cobrem regra e serviço (SQLite em memória);
`server/bots.integration.test.js` sobe o servidor de verdade e exercita painel,
API e gateway (hello, ready, `message.created`, `4002`, `4003`, `4009`).

**O SDK** (`@vertice/bot-sdk`) mora em `bot-service-sdk/`, fora deste
repositório (está no `.gitignore`) e é versionado e publicado por ele mesmo.
O SDK já cobre texto, mensagem de voz e voz na sala: `Bot`
(start/on/command/enviar/enviarVoz/historico/apagar), `wavDeTom` e `Voz` com
`@roamhq/wrtc` (`criarTransporteWrtc`, `tocarTom`) e menção (`bot.on("mention")`).
O backlog do plano está fechado. O que fica de ideia para depois: comando de
barra com `/` (hoje o prefixo é o do canal), bot recebendo arquivos enviados em
canal liberado e um `bot.ajuda()` que monta a mensagem a partir de
`bot.comandos`.

---

## Publicar uma versão

```bash
# 1. versão em package.json E server/package.json (os dois juntos),
#    info-release.yml e notas de fallback em WHATS_NEW_RELEASES
# 2. validar
pnpm check
pnpm check:release-info
pnpm test
# 3. pacotes (builds locais)
pnpm build:linux      # .deb + AppImage x64/arm64
pnpm build:windows    # .exe (usa Wine fora do Windows)
pnpm build:server     # tar.gz de hospedagem (server/ + shared/ + client/dist)
VITE_SERVIDOR=https://seu-servidor.exemplo pnpm build:android
# 4. tag e imagem GHCR
git tag vX.Y.Z && git push origin vX.Y.Z   # docker.yml gera amd64+arm64
```

A tag dispara os workflows (`main.yml`/`release.yml` publicam a release em
`team-vertice/vertice-releases`; `docker.yml` publica a imagem multiarquitetura
no GHCR). Como artefatos do CI podem ficar indisponíveis, o fluxo manual usa os
builds locais como fonte de verdade e anexa o tarball do servidor e o APK à
mesma release. O atualizador desktop lê o feed fixo `latest*.yml` do repositório
público; o modal "O que há de novo" lê o `info-release.yml` pelo cache
`/api/releases` do servidor (com fallback na API do GitHub).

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
3. **Instabilidade ocasional nos testes.** `scripts/test-sweep.mjs` já deu 2/3
   uma vez e 3/3 nas seguintes, sem causa identificada.
   `scripts/test-reconnect.mjs` já falhou por o segundo cliente não reportar a
   tempo.
4. **Layout de celular só verificado pelo navegador.** A janela do Electron tem
   mínimo de 900×620; `pnpm test:mobile` usa o caminho do navegador para medir
   390×780 e 780×390.
5. **Roteiros antigos da era do SFU.** Cinco arquivos em `scripts/`
   (`test-groups.mjs`, `test-controls.mjs`, `listener/measure.js`,
   `drive-controls.js`, `drive-observe.js`) ainda têm comentários e asserções
   escritas quando a mídia passava por um SFU — não pela malha atual. O
   `test-groups` nem está no `test:e2e`. Vale reler esses roteiros antes de usar
   os números deles como prova de alguma coisa.

---

## Onde mexer para cada coisa

| Quero…                                    | Vá para                                                   |
| ----------------------------------------- | --------------------------------------------------------- |
| mudar o que aparece na tela               | `client/src/features/`                                    |
| adicionar uma ação que atravessa camadas  | `client/src/lib/runtime/` (o `runtime.ts` é só reexport)  |
| mexer no protocolo                        | `types/signaling.ts` **e** `server/server.js`             |
| mexer no áudio                            | `client/src/lib/audio/`                                   |
| mexer na captura de tela/sistema          | `desktop/electron-main.js`, `desktop/audio-capture.js`    |
| mexer no áudio do sistema (Linux/Windows) | `desktop/system-audio.js`, `desktop/windows-system-audio.js` |
| ajustar números (limiares, tempos)        | `client/src/config/index.ts`                              |
| mudar a janela, o seletor, a configuração | `desktop/electron-main.js`                                |
| mudar salas, autenticação, ICE            | `server/server.js`                                        |
| criar/ajustar bot, gateway, contrato      | `server/bots/` (contrato em `server/bots/README.md`)       |
| mudar o visual de uma tela                | o `.css` ao lado do componente, em `client/src/features/` |

### CSS

Não existe folha de componentes central. Cada componente dono importa o próprio
arquivo ao lado (ex.: `features/chat/ChatDrawer.css` é importado por
`ChatDrawer.tsx`), e o topo de cada arquivo diz quem é o dono. Só é global:

- `client/src/styles/base.css` — cores, tipografia e o layout da casca;
- `client/src/styles/scrollbars.css` — barras de rolagem;
- `client/src/styles/actions.css` — `.link-button`, usado por três features.

O CSS global entra antes do App em `main.tsx`; o dos componentes vem depois.
Quando uma regra precisa vencer outra sem depender dessa ordem (por exemplo a
largura de `.modal.modal--cargos` sobre `.modal`), o seletor já nasce com a
especificidade necessária.
