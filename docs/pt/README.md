# Vértice

**Português:** este arquivo · **English:** [README.md](../en/README.md) · **Español:** [README.md](../es/README.md)

Salas de voz com React, servidor Node.js e WebRTC. O servidor faz a
**sinalização** e entrega o cliente; a **mídia vai direto de um navegador para
o outro** (malha: cada par tem sua própria `RTCPeerConnection`, negociada por
oferta/resposta passando pelo WebSocket). O áudio e o vídeo são cifrados em
trânsito (DTLS-SRTP) e **não passam por quem hospeda** — quem opera o servidor
vê a sinalização, o chat e os dados de entrada, não a conversa.

O preço da malha é a banda de quem envia: numa sala de cinco, cada pessoa
**envia** para as outras quatro. Para uso com muita gente, o caminho é um SFU,
que este projeto ainda não tem.

```
client/     front-end React + TypeScript (Vite); a build sai em client/dist
server/     sinalização WebSocket, chat, efeitos, bots, painel admin e entrega do cliente
desktop/    embalagem Electron: captura de tela, áudio do sistema, janela, atualizador
shared/     constantes de versão/protocolo, parser de release-info e utilitários
scripts/    testes automatizados, builds e utilitários de desenvolvimento
docs/       traduções do README (Português, English, Español)
```

**Índice:** [Executar](#executar) · [Scripts](#scripts) · [CI e releases](#ci-e-releases) · [Desktop](#aplicativo-desktop) · [Hospedar](#hospedar-o-servidor) · [Servidores no desktop](#servidores-no-app-desktop) · [Recursos](#recursos) · [Contas e cargos](#contas-e-cargos-servidor-publicado)

Para mexer no código, comece pelo
[guia de desenvolvimento](../../DEVELOPMENT.md): arquitetura, protocolo,
mapa do áudio, estratégia de testes, as armadilhas que já causaram bugs e as
pendências conhecidas.

Dentro de `client/src`, a organização segue o padrão Bulletproof React:

```
app/         composição da tela e as classes do <body>
features/    auth, rooms, call, chat, audio, roles, effects, screenshare,
             notifications, shortcuts, downloads, window — cada uma com seus componentes
components/  peças de base reutilizáveis (modal, aviso, slider, botão, ícone)
stores/      estado da interface (Zustand): call, audio, streaming, chat,
             people, groups, roles, roomPermissions, shortcuts, identity
lib/         o que não é interface: sinalização, WebRTC, grafo de áudio, chat, ponte
config/      números e chaves de armazenamento
hooks/       comportamentos reaproveitáveis (atalhos, painel flutuante, quem fala)
testing/     superfície de inspeção usada pelos testes (?teste=1)
```

`lib/runtime/` é o único ponto que conhece todas as peças: as features chamam
as ações dele e leem as stores, nunca o WebRTC direto. (`lib/runtime.ts` existe
só como reexport desse diretório.)

O cliente é o mesmo nos dois caminhos. No app desktop ele ganha a ponte de
captura (`desktop/preload.cjs`), que habilita o seletor de tela próprio e o
áudio do sistema; no navegador, esses recursos caem no seletor nativo.

## Executar

### Requisitos

- **Node.js 22.5+** (versão exigida por `server/package.json`).
- **pnpm** recomendado (há um `pnpm-lock.yaml`); npm também funciona.
- Opcional: **Docker + Docker Compose** para a pilha de hospedagem, **JDK 21+ e
  Android SDK** para builds Android, e **Wine** no Linux para gerar o instalador
  do Windows.

O projeto usa pnpm (há um `pnpm-lock.yaml`), mas npm também funciona.

```bash
pnpm install
pnpm dev          # app desktop com servidor embutido, em modo desenvolvimento
```

Só o servidor, para usar pelo navegador em http://localhost:8081:

```bash
pnpm start
```

Sem banco, as contas ficam salvas em `contas-locais.json` na pasta de dados (senhas com hash) e as salas vivem em memória enquanto o servidor estiver de pé.
Com `DATABASE_URL` (Postgres), o servidor entra no **modo publicado**: contas,
cargos, salas (nome, senha, permissões e o modo temporário) e chat ficam no
banco — veja [Contas e cargos](#contas-e-cargos-servidor-publicado).

### Testar como no deploy

O `.env` da raiz é o ambiente de homologação: Postgres, JWT + refresh, cargos e
permissões por sala, chat e efeitos no MinIO. Ele **não é lido sozinho** por
`pnpm start` — os scripts `*:deploy` passam `--env-file=.env`:

```bash
pnpm deploy:local   # build do cliente + servidor lendo o .env (http://localhost:8081)
pnpm start:deploy   # só o servidor, lendo o .env
pnpm dev:deploy     # idem, com --watch (reinicia ao salvar)
```

Abra **http://localhost:8081** — o servidor publica a mesma build que iria para
produção. Variáveis do terminal vencem o arquivo (`PORT=9000 pnpm start:deploy`),
e o app desktop (`pnpm dev`) força modo local, então não serve para este teste.
O painel administrativo sobe na porta separada (`VERTICE_ADMIN_PORT`) com a
senha de `VERTICE_ADMIN_SENHA`. O banco de homologação é o `vertice-test` e o
bucket é o `vertice-test`; nenhum dado de produção é tocado.


### Scripts

**Desenvolvimento**

| Script | O que faz |
| --- | --- |
| `pnpm dev` | App desktop em modo desenvolvimento (servidor embutido, DevTools abertos). |
| `pnpm dev:server` | Só o servidor, com `node --watch` (reinicia ao salvar). |
| `pnpm dev:client` | Só o front-end, com recarga instantânea (Vite) em http://localhost:5173. |
| `pnpm start` | Só o servidor, sem watch. |
| `pnpm desktop` | App desktop sem DevTools, como o usuário final vê. |
| `pnpm start:deploy` / `pnpm dev:deploy` | Servidor lendo o `.env` (modo publicado), com e sem watch. |
| `pnpm deploy:local` | Build do cliente + `start:deploy`, para abrir em localhost:8081. |
| `pnpm smoke` | Sobe o app de verdade, confere servidor e janela, e encerra. |
| `pnpm shot` | Captura a interface em 1280x820 e 900x620 (`--share` abre o seletor). |
| `pnpm check` | Tipos do cliente (`tsc --noEmit`) e sintaxe dos arquivos JS. |
| `pnpm check:bundle` | Confere o bundle do cliente depois do build. |
| `pnpm check:release-info` | Valida o `info-release.yml` contra a versão do `package.json`. |
| `pnpm spec:bots` | Exporta o contrato OpenAPI/AsyncAPI dos bots. |

**Testes**

| Script | O que faz |
| --- | --- |
| `pnpm test` | Unidade + desktop + servidor + admin e, por fim, os roteiros de ponta a ponta. |
| `pnpm test:unit` | Vitest + Testing Library (stores, componentes e features). |
| `pnpm test:watch` | O mesmo, em modo watch. |
| `pnpm test:desktop` | `node --test` nos módulos do shell/processo principal do Electron. |
| `pnpm test:server` | `node --test` nos módulos do servidor (unidade e integração). |
| `pnpm test:admin` | `node --test` no painel administrativo. |
| `pnpm test:e2e` | Os roteiros abaixo, com janelas e áudio de verdade (constrói o cliente antes). |
| `pnpm test:signaling` | Clientes reais contra o servidor: salas, presença, aperto de mão. |
| `pnpm test:sons` | Cada aviso sonoro sai pela saída do app. |
| `pnpm test:setup` | Primeira execução: a tela pergunta o servidor e guarda a escolha. |
| `pnpm test:hosted` | Servidor rodando sozinho e app desktop só como cliente. |
| `pnpm test:deeplink` | Links `vertice://`, incluindo salas VPN e convites. |
| `pnpm test:audio` | Toca um tom no PC e confere que o app captura o áudio do sistema. |
| `pnpm test:echo` / `pnpm test:echo:gate` | A captura traz outro app e não o som da própria chamada (o segundo força o modo portão). |
| `pnpm test:return` / `pnpm test:return:gate` | A voz de quem assiste não volta na transmissão. |
| `pnpm test:call` | Dois clientes numa chamada: o segundo precisa ouvir e ver o primeiro. |
| `pnpm test:chat` | Chat por sala com dois clientes: enviar, anexar e fixar. |
| `pnpm test:controls` | Volumes locais, microfone, surdez, qualidade e modos de vídeo. |
| `pnpm test:theme-local` | Biblioteca de temas local, publicação e entrega de mídia. |
| `pnpm test:mobile` | Encaixe da interface em tela de telefone, em pé e deitado. |
| `pnpm test:turn` | Prova que o TURN retransmite (pulado sem `TURN_URL`). |

O `pnpm test:e2e` também roda roteiros sem alias no package para salas com
senha, batimento, reconexão, efeitos, voz/fala e varredura de telas. Dois
roteiros existem em `scripts/` e **não** estão no `test:e2e`:
`node scripts/test-deaf-stream.mjs` (som da transmissão com quem compartilha
surdo) e `node scripts/test-groups.mjs` (quatro pessoas em duas salas) — este
último foi escrito quando a mídia passava por um SFU e não foi reverificado
para a malha atual (ver Pendências no guia de desenvolvimento).

**Pacotes**

| Script | O que faz |
| --- | --- |
| `pnpm build:client` | Build do front-end em `client/dist` (roda antes de empacotar). |
| `pnpm build` | `build:client` + pacotes Linux + instalador Windows. |
| `pnpm build:linux` | AppImage e `.deb` para x64 e arm64. |
| `pnpm build:windows` | Instalador `.exe` (usa Wine fora do Windows). |
| `pnpm build:dir` | Empacota sem gerar instalador (teste rápido; compila o helper nativo). |
| `pnpm build:process-loopback` | Compila o helper C# da captura de áudio no Windows. |
| `pnpm build:server` | `vertice-server-X.Y.Z.tar.gz` com `server/`, `shared/` e `client/dist`. |
| `pnpm build:docker` | Imagem Docker do servidor. |
| `pnpm cap:sync` / `pnpm build:android` | Sincroniza o cliente no shell Android / gera o APK debug. |
| `pnpm open:android` | Abre o projeto Android no Android Studio. |
| `pnpm electron:install` / `pnpm icons` | Reinstala o binário do Electron / regenera os ícones. |

**Banco e utilitários**

| Script | O que faz |
| --- | --- |
| `pnpm db:migrate` / `pnpm db:migrate:dry` | Aplica / pré-visualiza migrações do banco. |
| `pnpm db:backup` | Gera backup do banco. |
| `pnpm mock:users` / `pnpm mock:users:clean` | Cria / remove contas fictícias para testes locais. |

Os testes abrem janelas de verdade, então precisam de uma sessão gráfica
(`xvfb-run -a pnpm test` em CI) e, no caso do áudio, de PipeWire ou PulseAudio
com `paplay` disponível.

### CI e releases

Os workflows ficam em `.github/workflows`:

- `ci.yml` roda `pnpm check`, builda o cliente, roda `pnpm check:bundle` e a
  suíte completa sob `xvfb` com dispositivos PulseAudio virtuais.
- `build-linux.yml` e `build-windows.yml` geram os pacotes Linux e o instalador
  Windows como artefatos do workflow.
- `main.yml` orquestra CI/builds e chama `release.yml` para tags `v*`.
- `docker.yml` roda para tags `v*` (ou manualmente com `workflow_dispatch`) e
  publica a imagem do servidor no GHCR como
  `ghcr.io/team-vertice/vertice-server:X.Y.Z` e `:latest`, multi-arquitetura
  (`linux/amd64` + `linux/arm64`).
- `release.yml` valida se a tag bate com `package.json`, gera o
  `info-release.yml` em linguagem humana com o OpenCode a partir dos commits
  (usando o arquivo versionado se falhar), valida com
  `scripts/check-release-info.mjs` e publica/atualiza a release no repositório
  público `team-vertice/vertice-releases` como `latest`, com os artefatos
  Linux/Windows e o `info-release.yml`.

Os segredos ficam no environment `vertice`: `GH_TOKEN` (PAT fine-grained com
**Contents: read/write** em `team-vertice/vertice-releases`) e `AI_TOKEN` (para
o OpenCode). `OPENCODE_MODEL` é opcional. O cliente lê o `info-release.yml`
desse repositório público; o corpo técnico da release no GitHub não aparece no
modal "O que há de novo".

O repositório de código pode continuar privado. O repositório público guarda só
instaladores/atualizações e `info-release.yml`; o atualizador desktop lê o feed
fixo `latest*.yml` de lá.

Artefatos gerados manualmente (anexe na mesma release):

```bash
pnpm build:server
VITE_SERVIDOR=https://seu-servidor.exemplo pnpm build:android
gh release upload vX.Y.Z dist/vertice-server-X.Y.Z.tar.gz \
  dist/Vertice-X.Y.Z-android-debug.apk \
  --repo team-vertice/vertice-releases --clobber
```

Antes da tag rode pelo menos `pnpm check`, `pnpm check:release-info` e as
suítes de teste. Atualize `package.json` (raiz) e `server/package.json` juntos
e mantenha o `info-release.yml` com a versão.

Fluxo confortável para mexer no front-end: deixe `pnpm dev:server` rodando em um
terminal e `pnpm dev:client` em outro, e abra http://localhost:5173 — o Vite
aplica as mudanças sem recarregar a página. Para mexer no que depende do
Electron (seletor de tela, áudio do sistema), use `pnpm build:client` seguido de
`pnpm dev`: o app carrega a build de `client/dist`.

Para mudar a porta: `PORT=9000 pnpm dev`. Se a porta estiver ocupada por outro
programa, o app escolhe uma livre e informa a URL no terminal.

### Aplicativo desktop

O app sobe o servidor dentro do próprio processo (ou usa o seu, veja
[Servidores no app desktop](#servidores-no-app-desktop)) e pede
captura nativa de tela e áudio do sistema.

```bash
pnpm build           # .deb + AppImage + .exe
pnpm build:linux     # só Linux
pnpm build:windows   # só Windows
```

O `.exe` pode ser gerado a partir do Linux: o electron-builder usa o Wine para
rodar o compilador NSIS. Sem o Wine a build falha no meio e deixa um `.exe`
truncado, por isso `pnpm build:windows` confere antes e remove sobras:

```bash
sudo apt install wine     # Debian/Ubuntu
```

O instalador do Windows não tem página para informar servidor. Ele oferece
**Iniciar com o computador**, marcado por padrão, que registra
`HKCU\Software\Microsoft\Windows\CurrentVersion\Run\Vertice` (o desinstalador
remove). Ao abrir pela primeira vez o app usa o servidor embutido; servidores
remotos (incluindo `.nuuvia.vpn`) são adicionados no trilho de servidores ou
abertos por um convite `vertice://`.

A borda verde no cartão de alguém quer dizer que essa pessoa está falando
agora. A detecção é local, feita do áudio que já chega: ninguém anuncia "estou
falando" pela rede. Com o microfone fechado — ou com o portão da sensibilidade
fechado — sua borda não acende, porque ninguém está de fato ouvindo você.

### Aperto de mão e versões

Ao abrir a conexão, servidor e cliente se identificam: o servidor manda seu
número de protocolo e sua versão como primeira mensagem, e só conversa depois
de o cliente fazer o mesmo. Protocolos diferentes são recusados dos dois lados,
com uma mensagem dizendo quem está desatualizado. O número do protocolo fica em
`shared/version.js` (`PROTOCOL`) e é importado pelo cliente, servidor e desktop;
ele sobe quando uma mudança quebra a conversa entre as pontas. A versão vem do
`package.json` da raiz no cliente/Electron e do `server/package.json` no pacote
do servidor; o release atualiza os dois juntos. `minimumVersion` (também nos
package.json) é o cliente mais antigo que o servidor aceita e vai no aperto de
mão para os clientes antigos explicarem a incompatibilidade.

É esse aperto de mão que valida o endereço na tela de configuração. Responder a
uma requisição não prova nada (qualquer site responde); falar o protocolo, sim.
Endereço de site, endereço morto e servidor de versão incompatível são recusados
ali mesmo, com o motivo escrito, e a tela continua aberta para corrigir.

O endereço pode ser digitado sem `http://` — `192.168.0.10:8081` ou
`servidor.local` bastam, e o app assume `http` quando o esquema falta. Se o
servidor configurado deixar de responder, a tela de configuração volta sozinha
explicando o motivo, em vez de deixar o aplicativo sem saída.

### Salas com senha

Ao criar uma sala dá para exigir uma senha (4 caracteres ou mais). Ela aparece
na lista com um cadeado, e quem tiver só o código continua sendo barrado — o
servidor guarda a senha derivada com scrypt e sal, nunca o texto. A senha
digitada vale enquanto o aplicativo estiver aberto, então uma queda de conexão
não faz o app perguntar de novo; fechar e reabrir faz.

Uma sala marcada como **temporária** some da lista quando fica vazia, com senha
ou sem: ao esvaziar, o código fica livre para quem quiser criar outra com o
mesmo nome. Sem essa marca (e no modo local, onde toda sala de voz é
temporária), a sala fica na lista mesmo vazia.

O painel de áudio mostra em que taxa a reprodução, o microfone e a transmissão
estão rodando, e avisa quando elas divergem — taxas diferentes significam
reamostragem, que é o que faz o som parecer metálico.

Enquanto você compartilha, o palco mostra uma prévia do que está sendo enviado.
Ela só desenha imagem com o app em foco: fora dele ninguém está olhando, e
decodificar a própria tela tiraria quadros da transmissão. O compartilhamento
segue normalmente com a prévia pausada.

No Windows, a captura de áudio do sistema usa o loopback do Electron. No Linux,
mantenha PipeWire e `xdg-desktop-portal` ativos; sob Wayland o app habilita
`WebRTCPipeWireCapturer` automaticamente.

### Se o app não abrir

- **`does not provide an export named 'BrowserWindow'`**: o terminal exporta
  `ELECTRON_RUN_AS_NODE=1` (padrão nos terminais embutidos do VS Code e do
  Cursor) e isso faz o Electron rodar como Node puro. Use `pnpm dev`, que limpa
  essa variável; `electron .` direto não funciona nesses terminais.
- **`Electron failed to install correctly`**: o pnpm bloqueia scripts de
  instalação por padrão. Aprove o build do Electron e refaça o download:

  ```bash
  pnpm approve-builds electron
  pnpm rebuild electron
  ```

## Áudio do sistema

Ao clicar em `Tela + áudio do PC` o app abre seu próprio seletor: escolha a tela
ou janela, ligue **Áudio do sistema** e, no Linux, escolha de qual saída o som
será capturado. O áudio do PC e a tela vão juntos para os outros participantes.

Como funciona em cada plataforma:

- **Windows**: o app usa um helper nativo em C# (`desktop/process-loopback.cs`,
  compilado por `pnpm build:process-loopback`) para capturar o áudio do sistema
  por **WASAPI process-loopback**, já excluindo o próprio Vértice. Precisa de
  Windows 10 build 20348 ou mais novo. Onde isso não existe, ele cai no
  `audio: "loopback"` do Electron e cancela o som da chamada com mix-minus.
- **Linux**: o Chromium não expõe os _monitores_ do PulseAudio/PipeWire para a
  página, e em X11 não existe portal de captura com áudio. Então o app monta o
  próprio caminho: um sink virtual que recebe cópia do áudio dos outros
  aplicativos (via `pw-link`) e uma fonte virtual sobre ele, capturada como se
  fosse um microfone. Tudo é removido quando o compartilhamento termina —
  inclusive sobras de um encerramento à força, na execução seguinte.

### Sem eco

Compartilhar o monitor da saída inteira devolveria as vozes dos outros
participantes para eles próprios, porque elas também saem pelo seu alto-falante.
O app evita isso de três jeitos, do melhor para o mais improvisado:

1. **Exclusão na origem (Linux com `pw-link`, Windows 10 build 20348+).** No
   Linux, para o sink virtual vai apenas o som dos _outros_ aplicativos: os
   fluxos do próprio Vértice são reconhecidos pela árvore de processos e ficam de
   fora (`desktop/system-audio.js`; a varredura se repete a cada 1,2 s porque
   programas abrem fluxos novos o tempo todo). No Windows, o helper nativo
   (`desktop/process-loopback.cs`) usa WASAPI process-loopback em
   `EXCLUDE_TARGET_PROCESS_TREE` e deixa o processo do Electron e seus filhos de
   fora. Nada a cancelar depois — e o aviso diz "sem o som da chamada".
2. **Mix-minus (Windows sem o helper).** Se a captura nativa não estiver
   disponível, o Windows cai em `loopback-cancel`: o áudio do próprio app é
   subtraído do que entra (`client/public/mix-minus.js`), sem abaixar os outros
   sons. O aviso diz "compartilhando com cancelamento de retorno".
3. **Portão (Linux sem `pw-link`)** — a última instância. Aí o áudio
   compartilhado é **fechado** sempre que o app emite som e reabre 0,4 s depois do
   último; o portão mede a saída do próprio app, que é exatamente o sinal que
   vazaria. O aviso diz "o som do app é cortado para não dar eco".

`VERTICE_SEM_PWLINK=1` força o Linux a usar o portão. Serve para testar esse
caminho (`pnpm test:echo:gate` faz isso) e como saída de emergência se o
`pw-link` der problema na sua máquina.

Requisitos no Linux: PipeWire ou PulseAudio com `pactl` no PATH (padrão em
praticamente toda distribuição atual). O `pw-link` (pacote do PipeWire) é quem
permite a exclusão na origem; sem ele o app ainda captura o áudio do sistema,
com o portão do item 3.

No navegador, em vez do seletor do app, aparece o seletor nativo do Chrome —
marque **compartilhar áudio da guia/tela** ali. O Firefox não oferece áudio do
sistema nessa API.

## Controles de áudio

Os volumes são **locais**: mexer neles muda só o que você ouve, nunca o que os
outros recebem. A única exceção é o ganho do microfone, que naturalmente muda o
que sai de você — por isso ele fica numa seção separada no painel.

Na barra inferior, o grupo com borda reúne microfone, fone e a engrenagem que
configura os dois:

- **Microfone**: liga e desliga o que você transmite. Ele **nasce ligado** e
  entrar numa chamada não muda a sua escolha: saiu desmutado, volta desmutado
  (e o microfone abre de verdade ao entrar). Fora de uma sala o botão só guarda
  a preferência — o app não segura o microfone à toa.
- **Fone**: silencia tudo o que chega e, como no Discord, fecha o microfone
  junto. Ao voltar, o microfone retorna ao estado anterior.
- **Engrenagem**: ganho e **sensibilidade** do microfone, cancelamento de ruído,
  cancelamento de eco e ganho automático, mais o volume geral do que você ouve.

A sensibilidade é um portão: abaixo do limiar o microfone não transmite nada,
então ele para de ficar sempre aberto. O medidor embaixo do controle mostra o
nível atual e fica verde quando o som está passando — é por ele que se acha o
ponto certo. Em "sempre aberto" o portão fica desligado.

Se o navegador aceitar a troca de cancelamento de ruído mas não aplicar, o app
recaptura o microfone para a escolha valer de verdade.

Cada participante tem um botão de volume no próprio cartão, com controles
separados para **voz** e **transmissão** (o som da tela que a pessoa compartilha)
de 0 a 200%, além de silenciar só para você. Esses ajustes ficam guardados por
nome e valem nas próximas conversas.

## Idioma

A interface fala português, inglês e espanhol. A instância começa no idioma de
`VERTICE_IDIOMA` (padrão `pt`); a build do cliente usa `VITE_IDIOMA` quando o
servidor não injeta o valor em tempo de execução. Cada conta escolhe o idioma
nas configurações, e a escolha acompanha a conta em qualquer dispositivo.
Visitantes guardam a escolha no navegador.

Precedência: `?lang=` > preferência da conta > armazenamento do navegador >
padrão da instância > idioma do navegador/SO > `pt`. Use `?lang=en` ou
`?lang=es` para abrir a interface num idioma específico sem mudar a preferência
salva.

O servidor continua mandando as mensagens de protocolo em português para não
quebrar clientes antigos e bots; o cliente traduz as mensagens conhecidas. O
painel administrativo tem seletor próprio, e o app desktop segue o idioma da
instância e do sistema operacional. A documentação está disponível em
[português](README.md), [inglês](../en/README.md) e
[espanhol](../es/README.md).

## Assistir a uma transmissão

Quando alguém compartilha a tela, o vídeo ganha uma barra com o nome de quem
transmite, o volume daquela transmissão e o botão de tela cheia (duplo clique no
vídeo faz o mesmo). Três modos de visualização ficam ao lado de "ao vivo":

| Modo           | Para quê                                                           |
| -------------- | ------------------------------------------------------------------ |
| Grade          | Todo mundo do mesmo tamanho, como numa sala de voz comum.          |
| Destaque       | O vídeo ocupa o palco e os participantes viram uma faixa compacta. |
| Só transmissão | Esconde os participantes e deixa a tela com o vídeo.               |

Quando a primeira transmissão aparece, o app vai para Destaque sozinho; se você
escolher um modo na mão, a escolha é respeitada e lembrada.

Antes de compartilhar, o seletor deixa escolher **resolução** (720p a nativa),
**taxa de quadros** (15, 30 ou 60) e **qualidade do som** (64, 128 ou 256 kbps).
A escolha limita a captura e também a banda de envio, então dá para transmitir
leve numa rede ruim.

O som da transmissão sai em estéreo com a taxa escolhida. Sem isso o WebRTC
negocia Opus no perfil de voz — mono e por volta de 32 kbps —, que é o que fazia
música e vídeo soarem abafados.

### No celular

Em pé, a lista de salas vira uma faixa no topo. Deitado, a barra lateral encolhe
para um trilho de ícones e tudo que não é a transmissão sai da frente, porque a
altura disponível é pouca — era ali que o vídeo sumia.

## Hospedar o servidor

O servidor precisa de `server/`, `shared/` e do cliente buildado (`client/dist`)
— nada do Electron vai junto.

### Com Docker

Copie `.env.example` para `.env`, defina pelo menos `VERTICE_HOST`,
`TURN_PASSWORD`, `POSTGRES_PASSWORD`, `MINIO_ROOT_PASSWORD`,
`VERTICE_ADMIN_PORT=8082` e `VERTICE_ADMIN_SENHA`, e rode:

```bash
docker compose up -d --build
```

A pilha sobe o servidor Vértice (porta pública padrão `80` via `VERTICE_PORT`,
interna `8081`), PostgreSQL 17, MinIO e coturn. O painel administrativo roda em
`VERTICE_ADMIN_PORT` (`8082` por padrão) com Basic auth.

O painel administrativo fica nessa porta separada e inclui logs ao vivo, temas,
usuários, bots, banimentos e a aba **Servidor** (identidade do servidor, versão
instalada, disponibilidade de atualização e botão de atualizar).

### Atualizar o servidor pelo painel

A pilha inclui um Watchtower opcional (perfil `updater`). Ele é o único serviço
com acesso ao socket do Docker; o painel admin chama a API HTTP interna dele, e
ele observa apenas containers com o label
`com.centurylinklabs.watchtower.scope=vertice`. Para ativar:

```bash
export VERTICE_UPDATE_TOKEN=$(openssl rand -hex 32)
docker compose pull vertice
docker compose --profile update up -d
```

Coloque `VERTICE_UPDATE_TOKEN` no `.env` e mantenha `VERTICE_IMAGE_TAG=latest`
para acompanhar imagens novas (fixe uma versão para deploy reproduzível). O
servidor precisa de `VERTICE_UPDATE_URL=http://updater:8080` (padrão do compose)
e do mesmo token.

Abra **Admin → Servidor**. O painel consulta `/v1/check` do Watchtower (digest
da imagem) e, se `/v1/check` não estiver habilitado, compara a versão instalada
com a última release, mostrando **Atualização disponível** com a versão nova (ou
que o servidor está atualizado). Ao clicar em **Atualizar servidor**, o painel
chama `/v1/update` do Watchtower: o container é recriado com a imagem
configurada e o volume `vertice-dados`, banco e MinIO são preservados. O painel
reconecta e mostra a versão nova.

O workflow **Publish server image** publica imagens multi-arquitetura (`amd64` +
`arm64`) no GHCR como `ghcr.io/team-vertice/vertice-server:X.Y.Z` e `:latest`.
Para uma imagem privada no GHCR, rode `docker login ghcr.io` no host e
descomente o volume `config.json` do serviço `updater`.

Para evitar o limite de requisições do GitHub no modal "O que há de novo", o
servidor expõe o endpoint em cache `/api/releases`, que busca e embute o
`info-release.yml` do repositório público de releases. Defina
`VERTICE_GITHUB_TOKEN` (opcional) para aumentar o limite da API do GitHub; sem
token, o servidor guarda a lista em memória e continua servindo o último cache
se o GitHub ficar indisponível.

### Sem Docker

Use o tarball da release `vertice-server-X.Y.Z.tar.gz` (gerado com
`pnpm build:server`). Ele contém `server/`, `shared/` e `client/dist`, sem
`node_modules`:

```bash
scp vertice-server-2.15.6.tar.gz usuario@seu-host:/opt/
ssh usuario@seu-host
tar xzf vertice-server-2.15.6.tar.gz -C /opt/vertice
cd /opt/vertice/server && npm install --omit=dev
PORT=8081 node server.js
```

Alternativamente copie `server/`, `shared/` e `client/` manualmente e rode
`pnpm build:client` antes. É necessário Node.js **22.5+**.

Para manter no ar, um serviço systemd resolve:

```ini
[Unit]
Description=Vertice
After=network.target

[Service]
WorkingDirectory=/opt/vertice
ExecStart=/usr/bin/node server/server.js
Environment=PORT=8081
Restart=always
User=vertice

[Install]
WantedBy=multi-user.target
```

### HTTPS não é opcional

Fora de `localhost`, o navegador só libera microfone e compartilhamento de tela
em contexto seguro. Coloque um proxy reverso com TLS na frente — o servidor
também aceita certificado direto, via `HTTPS_KEY` e `HTTPS_CERT`. O proxy
precisa repassar WebSocket; no Nginx:

```nginx
location / {
    proxy_pass http://127.0.0.1:8081;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;

    # Sem isto o nginx derruba a conexão após 60 s sem tráfego, e numa sala
    # parada o participante "sai e volta sozinho". O servidor manda batimento
    # a cada 25 s, mas a folga aqui evita brigar com o relógio.
    proxy_read_timeout 300s;
    proxy_send_timeout 300s;
}
```

Entre redes diferentes, configure também um TURN (seção
[Produção e redes restritas](#produção-e-redes-restritas)); só STUN não basta
quando os dois lados estão atrás de NAT restrito.

### Variáveis do servidor

A lista completa e comentada está em [`.env.example`](../../.env.example). As
principais:

| Variável | Para quê |
| --- | --- |
| `PORT` | Porta HTTP (padrão 8081). |
| `HTTPS_KEY` / `HTTPS_CERT` | Servir HTTPS direto, sem proxy. |
| `VERTICE_CLIENT_DIR` | Pasta do cliente, se não estiver ao lado do servidor. |
| `ICE_SERVERS_JSON` | Lista de servidores ICE entregue ao navegador (vence as três abaixo). |
| `TURN_URL` / `TURN_USER` / `TURN_PASSWORD` | Alternativa simples ao JSON. |
| `CLOUDFLARE_TURN_KEY_ID` / `CLOUDFLARE_TURN_API_TOKEN` | Credenciais temporárias de TURN da Cloudflare. |
| `DATABASE_URL` | Postgres: liga o modo publicado (contas, cargos, salas e chat). |
| `VERTICE_AUTH` | `local`/`servidor`: força o modo, mesmo com Postgres. |
| `VERTICE_JWT_SEGREDO` | Obrigatório com `DATABASE_URL` (32 caracteres ou mais). |
| `GOOGLE_CLIENT_ID` | Liga o login com Google (ID token, sem client secret). |
| `VERTICE_DONO` / `VERTICE_CONVIDADOS` | Quem é o Dono / se visitante pode entrar. |
| `VERTICE_SENHA_MINIMA`, `VERTICE_ACESSO_MIN`, `VERTICE_REFRESH_DIAS`, `VERTICE_CONVIDADO_HORAS`, `VERTICE_TROCAR_USUARIO_DIAS` | Entrada e duração das sessões. |
| `VERTICE_CHAT_DIAS`, `VERTICE_CHAT_MAX_MB`, `VERTICE_CHAT_DADOS`, `VERTICE_CHAT_S3_*` | Retenção, limite e onde ficam as mensagens e os anexos. |
| `VERTICE_CHAT_PREVIAS` | `0` desliga a prévia de links no chat. |
| `VERTICE_PING_MS` / `VERTICE_RETOMADA_MS` | Batimento e tempo de retomada da vaga (padrões: 25 s e 20 s). |
| `VERTICE_ADMIN_PORT` / `VERTICE_ADMIN_SENHA` | Painel administrativo (porta separada, Basic auth). A aba **Bots** cria os bots e mostra o token uma vez. |
| `VERTICE_DEVELOPER_PORT` / `VERTICE_DEVELOPER_HOST` / `VERTICE_DEVELOPER_HOSTS` | Painel do desenvolvedor (porta separada, mesmas contas do servidor, só modo deploy). Desenvolvedores pedem acesso; admins aprovam solicitações de desenvolvedor/apps, baixam e testam pacotes em sandbox. Painel oficial: https://verticedeveloper.devcesar.com. |
| `VERTICE_LOG_DIAS` | Retenção dos logs do painel. |
| `VERTICE_UPDATE_URL` / `VERTICE_UPDATE_TOKEN` | API do sidecar Watchtower e token compartilhado; habilita o botão e a checagem de atualização. |
| `VERTICE_IMAGE_TAG` | Tag da imagem que o Watchtower puxa (`latest` acompanha builds; fixe para reproduzir). |
| `VERTICE_GITHUB_TOKEN` / `VERTICE_RELEASES_TTL_MS` | Token/TTL opcionais do cache `/api/releases` de novidades (evita limite da API do GitHub). |
| `VERTICE_OFFICIAL_PROVIDER_URL` / `VERTICE_IS_OFFICIAL_SERVER` | URL base do provedor oficial (conta central, temas oficiais e emissor confiável) e papel de servidor oficial (`1`/`0`; vazio = automático). |
| `VERTICE_CENTRAL_URL` / `VERTICE_OFFICIAL_THEMES_URL` / `VERTICE_CENTRAL_ISSUERS` | Substituições avançadas quando esses serviços ficam em origens diferentes. |
| `VERTICE_NOME` | Nome exibido do servidor (também editável em Admin → Servidor → identidade). |

### Subir com Docker, junto com o TURN

Quando aparece "Sem conexão com fulano. Em rede restrita é preciso um servidor
TURN", os dois lados estão atrás de NAT e só STUN não alcança. A pilha do
`docker-compose.yml` já sobe o servidor e um coturn juntos:

```bash
export VERTICE_HOST=vertice.exemplo.com   # endereço público que os clientes usam
export TURN_PASSWORD=uma-senha-longa
docker compose up -d --build
```

`VERTICE_HOST` é o endereço anunciado aos navegadores como o do TURN: precisa
ser alcançável de fora da máquina, e não um nome interno do Docker. O coturn
descobre o próprio endereço público na partida; se errar (nuvem com várias
interfaces), fixe com `TURN_EXTERNAL_IP`.

No firewall (e no grupo de segurança da nuvem, se houver), libere **3478/UDP e
TCP** e a faixa **49160-49200/UDP**, que é por onde a mídia passa. Esta é a
parte que mais esquece: sem as portas abertas o coturn sobe sem reclamar e não
retransmite nada.

O TURN em `turn:` funciona numa página servida por HTTPS. A regra de conteúdo
misto do navegador vale para requisições da página, não para o ICE do WebRTC —
não é preciso TLS no TURN para o site em HTTPS funcionar. Em redes que bloqueiam
UDP, o próprio 3478/TCP já serve de saída.

#### Portainer

Pelo Portainer, use **Stacks → Add stack → Repository**, apontando para este
repositório: o método de repositório sabe construir a imagem a partir do
`Dockerfile`. Em *Environment variables*, informe `VERTICE_HOST` e
`TURN_PASSWORD`. Pelo editor de texto (*Web editor*) o Portainer não tem o
código para construir — nesse caso publique a imagem num registro e troque o
bloco `build:` por `image: seu-registro/vertice-server:1.1.1`.

Se precisar importar um arquivo `.tar` em **Images**, gere-o com `bash build.sh`.
O script exporta diretamente no formato Docker, sem provenance; o arquivo
criado por `docker save` pode conter metadados OCI que o Portainer interpreta
como várias imagens e, por isso, ignora a tag informada na importação.

O serviço do TURN usa `network_mode: host`, que o Portainer aceita, mas que não
existe no Docker Desktop de macOS e Windows — lá o coturn precisa rodar numa
máquina Linux.

#### Conferir que o TURN funciona

Subir sem erro não basta: credencial errada, porta fechada ou endereço externo
errado deixam o coturn de pé e inútil.

```bash
TURN_URL=turn:$VERTICE_HOST:3478 TURN_USER=vertice TURN_PASSWORD=$TURN_PASSWORD \
  pnpm test:turn
```

Ele obriga o WebRTC a usar só retransmissão e falha se nenhum candidato
`relay` aparecer. Na interface, engrenagem → Transmissão mostra se o cliente
recebeu TURN ou está "só STUN".

## Servidores no app desktop

O app desktop tem uma barra lateral fixa. O primeiro item é **Local** (o
servidor embutido); o botão **+** adiciona um servidor por URL. Os servidores
adicionados aparecem abaixo, e selecionar um muda só o conteúdo da direita — a
barra, a janela e o servidor selecionado continuam no lugar.

O último servidor selecionado é lembrado ao fechar e abrir. Se ele estiver
offline, continua selecionado e o conteúdo mostra o erro com **Tentar
novamente** e **Abrir Local**; a barra continua funcionando. Instalações antigas
que só tinham `server` no `config.json` são migradas automaticamente: esse
servidor vira o primeiro item e continua selecionado.

A aba da conta não tem mais o campo de endereço do servidor; use a barra para
adicionar, remover ou trocar de servidor.

O `config.json` agora guarda a lista e a seleção:

```json
{
  "selected": "https://vertice.exemplo.com",
  "servers": [
    {
      "id": "https://vertice.exemplo.com",
      "url": "https://vertice.exemplo.com",
      "name": "Vértice",
      "addedAt": 0
    }
  ]
}
```

`selected: null` significa Local. O campo antigo `server` fica sincronizado por
uma versão para permitir rollback. `--server=` e `VERTICE_SERVER` continuam
tendo prioridade sobre a seleção salva em desenvolvimento.

### O que vai na URL

É o mesmo endereço que você abriria no navegador para usar o Vértice:
protocolo, host e porta, se não for a padrão. O app guarda só a origem — um
caminho no fim é ignorado, e barra sobrando não atrapalha.

```
https://vertice.exemplo.com          # atrás de proxy com TLS
https://vertice.exemplo.com:8443     # porta própria
http://192.168.0.10:8081            # servidor na sua rede local
```

Não precisa configurar nada de WebSocket: o app deriva `ws://`/`wss://` da
própria origem.

Sobre `http://` em endereço de rede: o Chromium só libera microfone e captura
de tela em contexto seguro, então uma página em `http://192.168.x.x` normalmente
ficaria sem áudio nenhum. O app desktop trata a origem que **você configurou**
como segura para que funcione na rede local — e avisa no terminal que a
sinalização (inclusive senhas de conta) vai sem criptografia. Fora da sua rede,--
use HTTPS. No navegador não há esse escape: sem HTTPS, sem microfone.

Um aviso que vale a pena: a ponte de captura (telas, janelas e áudio do
sistema) é liberada para a origem que o app carrega. Aponte o app apenas para
servidores em que você confia.

## Quando alguém não ouve ninguém

Se **alguns pares** se ouvem e outros não, o problema quase sempre é NAT: o
WebRTC tenta conexão direta e, atrás de NAT restrito, ela não existe. Só STUN
não resolve — é preciso um TURN, que retransmite a mídia (veja
[Produção e redes restritas](#produção-e-redes-restritas)).

O app mostra isso: o cartão da pessoa ganha um ícone de **desconexão** e um
aviso explica o motivo ("Sem conexão com fulano. Em rede restrita é preciso um
servidor TURN."; com TURN configurado, ele diz que está tentando de novo). Em
engrenagem → Transmissão, a última linha diz se há TURN configurado ou se está
"só STUN".

Já uma sala em que **todos** param de se ouvir ao mesmo tempo costuma ser a
sinalização caindo — veja o `proxy_read_timeout` na seção de HTTPS.

## Testar cliente x cliente

1. Abra o endereço em dois navegadores ou dispositivos.
2. Entre com nomes diferentes.
3. Em um cliente, crie uma sala e copie o código exibido no cabeçalho.
4. No outro, informe o código em `código da sala`.
5. Autorize o microfone nos dois clientes e teste o compartilhamento de tela.

Na mesma rede, o servidor pode ser acessado pelo IP da máquina que executa o Node, por exemplo `http://192.168.0.10:8081`. Para microfone e tela em outros dispositivos, prefira HTTPS.

Mensagens como `Binding request timed out` do STUN não são um crash do Electron. Elas significam que aquela interface de rede não conseguiu consultar o servidor STUN. Em uma mesma LAN, candidatos locais ainda podem funcionar; entre redes diferentes, configure TURN.

## Recursos

- Entre com nome temporário ou crie uma conta local.
- Crie uma sala e compartilhe o código ou convite.
- Microfone via WebRTC com `echoCancellation`, `noiseSuppression` e `autoGainControl`.
- Compartilhamento de tela com seletor próprio: telas ou janelas, com miniaturas
  e escolha de qualidade.
- Volume por participante (voz e transmissão separadas), mudo local e volume geral.
- Chat por sala, com anexos e mensagens fixadas. O ícone de chat ao lado de uma
  sala **lê o chat sem entrar**: a sala aparece no centro — mesmo vazia —,
  destacada na barra lateral, e o chat abre na lateral; se você já está numa
  chamada, ela continua de pé e o cabeçalho lembra em qual sala você está.
  O que você escreve ali **vai para a sala aberta**, não para a chamada em que
  você está — e voltar ao chat da sua sala volta a escrever nela.
- Microfone com ganho e cancelamento de ruído/eco configuráveis.
- Fontes servidas pelo próprio servidor (`client/public/fonts`), sem CDN. O único
  contato externo do cliente é opcional: o script do Google Identity Services,
  carregado só quando a pessoa abre a aba Conta (sem `GOOGLE_CLIENT_ID`, o botão
  nem aparece), e a busca de prévia dos links colados no chat, feita pelo
  **servidor** (`VERTICE_CHAT_PREVIAS=0` desliga).
- Áudio do sistema junto com a tela no Linux (PipeWire/PulseAudio) e no Windows.
- Sinalização WebSocket para usuários em máquinas diferentes.
- **Bots** escritos por você, com o SDK `@vertice/bot-sdk`: um token por bot no
  painel administrativo, gateway próprio em `wss://…/bots/gateway` e as mesmas
  regras de canal das pessoas. Bot não é conta: não aparece na gestão de
  membros, não recebe cargo e só vê os canais liberados no painel. Ele também
  **entra na sala de voz como mais um par da malha** (WebRTC, áudio de verdade)
  quando o programa pede — o servidor continua só repassando sinalização — e
  manda **áudio como mensagem de voz** no chat.
  Mensagens e presença de bot levam o selo **BOT** na tela. O contrato está em
  [`server/bots/README.md`](../../server/bots/README.md).

## Produção e redes restritas

O WebRTC tenta conexão direta com STUN. Para usuários atrás de NAT restrito,
é preciso um TURN — a pilha do `docker-compose.yml` já sobe um junto com o
servidor, e a receita está em
[Subir com Docker, junto com o TURN](#subir-com-docker-junto-com-o-turn).

Para usar um TURN que já existe, sem a pilha, aponte o ICE para ele:

```bash
export ICE_SERVERS_JSON='[{"urls":["stun:seu-host:3478","turn:seu-host:3478"],"username":"vertice","credential":"troque-esta-senha"}]'
pnpm start
```

Como alternativa ao JSON, o servidor monta a configuração automaticamente:

```bash
export TURN_URL='turn:seu-host:3478'
export TURN_USER='vertice'
export TURN_PASSWORD='troque-esta-senha'
pnpm start
```

O navegador recebe essas credenciais somente para negociar a conexão WebRTC. Em produção, prefira credenciais TURN temporárias e use `turns:` com TLS quando o servidor estiver configurado para isso.

Para HTTPS, defina `HTTPS_KEY` e `HTTPS_CERT` conforme o `.env.example`. Em produção, use certificado válido, banco de dados para contas/salas e credenciais TURN temporárias em vez de uma senha fixa.

Detalhes de como o áudio do sistema é capturado em cada plataforma estão na seção [Áudio do sistema](#áudio-do-sistema).

## Contas e cargos (servidor publicado)

O modo é decidido na partida:

- **sem `DATABASE_URL`** → modo local: contas em `contas-locais.json`, sem JWT e sem cargos.
  É o desktop e o servidor independente, com o comportamento de sempre. Dá para
  **criar conta** na aba **Conta** do app (nome, senha e a confirmação); é essa
  conta que organiza os grupos no modo local — visitante só olha.
- **com `DATABASE_URL`** → modo publicado: contas no Postgres, access JWT de
  15 minutos, refresh rotativo de 30 dias, login com Google e cargos.
- `VERTICE_AUTH=local` desliga os cargos mesmo com Postgres; `VERTICE_AUTH=servidor`
  liga mesmo em SQLite. O app desktop sempre passa `auth: "local"`.

No modo publicado, a **primeira conta registrada vira Dono** (ou a conta indicada
em `VERTICE_DONO`, ao entrar). O Dono fica acima de todos os cargos, não pode ser
editado e é quem cria os cargos iniciais:

| Cargo | Permissões |
| --- | --- |
| Administrador | `administrador` (tudo, menos o Dono) |
| Moderador | `moderar_chat`, `gerenciar_efeitos` |
| Membro | nenhuma (padrão de toda conta nova) |

Além das permissões de cargo, **cada sala tem as suas**, no estilo do Discord:
`acessar` e `conversar`, com exceção para `@todos`, para um cargo ou para uma
conta. A sala nasce aberta; a exceção de conta vence a de cargo e, entre cargos,
“permitir” vence “negar”. Dono e Administrador não são barrados por exceção de
sala, e quem criou a sala nunca perde o próprio acesso. O **convidado** não tem
cargo, então só entra onde `@all` deixa — sala fechada para `@todos` some da
lista dele. A engrenagem ao lado da sala abre o editor, para quem criou a sala
ou tem `gerenciar_salas`.

**Grupos também têm permissões** — as mesmas chaves, com os mesmos alvos. A
engrenagem no cabeçalho do grupo abre o editor (só Dono/Administrador, que é
quem organiza os grupos): o que se decide ali vale para as salas que
**escolherem herdar**. A herança é uma **opção à parte de cada sala**, na mesma
tela de permissões dela, e é **reversível**: o interruptor “Herdar as permissões
de *grupo*” liga e desliga quando quiser. Quando ligado, valem as duas camadas —
a exceção **da sala vence a do grupo**, chave por chave, e o que a sala não fala
fica valendo o do grupo (a linha mostra “Do grupo: negar” quando é o caso).
Sala que não está em nenhum grupo não tem o que herdar e a tela avisa isso.
Ligar a herança (ou mudar o grupo) vale na hora: quem perdeu o acesso sai da
sala e a sala some da lista dele.

**Nome de exibição e nome de usuário são coisas diferentes.** O **login**
(`nome de usuário`) é o que se digita para entrar; o **nome de exibição** (o
nick) é o que os outros veem. Os dois ficam na aba **Conta**, com a sessão
aberta:

- **Nome de exibição**: 2 a 20 caracteres, com letras (acento vale), números,
  espaço, ponto, hífen ou sublinhado. É ele que aparece no **chat**, na lista de
  **quem enxerga** o canal (ao lado do `@login`, quando é outro) e nos nomes da
  chamada. Pode mudar quantas vezes quiser — o histórico do chat guarda o nome
  de quem escreveu na hora, então mensagens antigas mantêm o nick antigo, mas
  continuam sendo de quem escreveu (o servidor guarda a conta, não o nome).
- **Nome de usuário (login)**: muda **a cada `VERTICE_TROCAR_USUARIO_DIAS`
  dias** (padrão **30**; `0` libera a troca a qualquer momento). Quem nunca
  trocou pode escolher uma vez, sem esperar. A troca pede a **senha atual** —
  conta só-Google, que não tem senha, troca direto — e a tela mostra a data da
  próxima troca. Renomear não derruba a sessão: sai do ar só o nome antigo.
- Os dois nomes são **únicos**, e um não pode repetir o outro: `@nome` no chat
  precisa apontar para uma pessoa só, e ninguém se passa por um cargo. Um nick
  também reserva o nome para convidado (visitante não pode usar o nick de uma
  conta).
- **Menções**: digitar `@` no compositor abre a lista de quem enxerga o canal,
  filtrando pelo nick e pelo login (sem acento, sem caixa). A lista mostra o
  **nome de exibição** e, ao lado, o `@login` — e é o **`@login`** que entra no
  texto: sem espaço, único e estável (trocar o nick não quebra menção nenhuma).
  ↑↓ escolhem, Enter ou Tab completam, Esc fecha, e clicar também completa.
  No histórico, toda menção a alguém do canal aparece **em verde**; quando é com
  **você**, o `@` fica em verde cheio e a mensagem inteira ganha a borda verde.
  **Quem foi marcado é avisado onde estiver** — em outra sala, numa chamada de
  voz, sem sala nenhuma, só com o app aberto —, desde que esteja online e
  enxergue o canal onde a mensagem foi escrita (avisar quem não pode ler a sala
  seria avisar de algo que a pessoa não abre). Vale tanto por `@login` quanto
  por `@nome de exibição`, e `email@ana.com` não conta como menção.

**Adicionar efeito** exige `adicionar_efeitos` (o Dono sempre pode): sem ela, o
POST `/efeitos` responde 403 e o “+ Novo” nem aparece. Quem tem
`gerenciar_efeitos` continua podendo apagar os dos outros.

### Salas

Com banco, as salas ficam na tabela `salas` (Postgres ou SQLite): **nome**,
código, senha (hash scrypt), dono, permissões e o modo temporário. As três
padrão — Pátio, Estúdio e Varanda — são permanentes e não podem ser apagadas.

- **Criar**: “Nova sala” pede o **nome**, o **tipo** (voz ou texto), um
  **código** opcional (sem ele, o servidor monta um a partir do nome) e a senha,
  se quiser trancar. Sala de voz é criada já com você dentro.
- **Tipo texto é canal, não chamada**: abrir a sala mostra o chat no centro
  para **ler e escrever**, com o mesmo histórico e as mesmas permissões da sala
  (`acessar`/`conversar`) — sem virar membro e sem mexer no microfone. Dá para
  continuar numa sala de voz (ou fora dela) enquanto conversa no canal; quando
  há uma chamada, os controles dela seguem no rodapé e o **×** do painel volta
  para o palco. Não existe “entrar” numa sala de texto por código: o convite é
  a sala aparecer na lista (permissão `acessar`).
- **Quem enxerga**: a bolinha no canto da sala de texto — e a aba **Pessoas**
  do chat, dentro de uma sala de voz — lista todas as contas com `acessar`
  naquele canal e os visitantes conectados, com quem está **online** no topo e
  a etiqueta de cargo de cada um. A lista vem pronta do servidor e se atualiza
  sozinha quando alguém entra, sai ou cai; no modo local valem as contas em
  memória e os visitantes.
- **Lista**: as salas ficam em **grupos personalizados**, como no Discord — voz e
  texto podem dividir o mesmo grupo. Quem organiza o servidor é o **Dono ou um
  Administrador**: “+ Novo grupo” cria, ✎ renomeia e ✕ remove (remover não apaga
  sala: ela vai para **Sem grupo**), e a alça (⠿) arrasta para reordenar ou
  trocar de grupo — inclusive para um grupo vazio, que mostra “Arraste uma sala
  para cá”. A alça do **cabeçalho do grupo** arrasta a categoria inteira, com as
  salas dentro (↑↓ no teclado também funciona), e a engrenagem ao lado abre as
  permissões do grupo. Todo mundo vê os mesmos grupos; recolher um grupo é
  preferência de quem olha (▾), e sala criada depois aparece em “Sem grupo” até
  ser arrastada. No **modo local** (sem cargos) quem organiza é a **conta criada
  no app** (aba Conta) — visitante só olha, como no servidor. O layout fica no
  banco do servidor (no modo local, enquanto ele estiver de pé).
- **Temporária**: marcando a opção, uma sala de voz some quando a última pessoa
  sai (e o chat dela junto). Sem marcar, fica na lista mesmo vazia. Sala de
  texto nunca é temporária: fica até ser apagada.
- **Apagar**: engrenagem da sala → **Apagar sala** (Dono, Administrador,
  `gerenciar_salas` ou quem criou). O histórico do chat vai junto.
- **Convidado** cria sempre sala de voz temporária e **não** cria sala de texto
  (sem conta não haveria como apagá-la). No **modo local** a sala de texto vale
  enquanto o servidor estiver de pé, já que não há banco.


A hierarquia é por posição: só se gerencia cargo/membro abaixo do próprio cargo,
e ninguém concede uma permissão que não tem. O gerenciador fica na engrenagem →
**Cargos do servidor**; as etiquetas aparecem na barra lateral e a mudança vale
na hora para quem está conectado.

**Login com Google** usa ID token (Google Identity Services): só exige
`GOOGLE_CLIENT_ID`, sem client secret. O script do Google é carregado apenas
quando a pessoa abre a aba Conta; sem rede ele avisa e a senha continua valendo.
Autorize a origem do app (`https://seu-host` e `http://localhost:8081`) no Google
Cloud Console.

**Convidado** recebe um JWT sem conta e sem cargos (`VERTICE_CONVIDADOS=0`
desliga). **Rotas**: `/chat/arquivos` e `/efeitos` (POST) exigem
`Authorization: Bearer <access JWT>`; `/api` desconhecida é 404 JSON; o download
do chat usa URL assinada e o áudio dos efeitos é público por UUID. O painel
administrativo continua em Basic auth, na porta separada.

O refresh fica no armazenamento local do cliente (para "manter conectado") e o
access JWT só em memória. Sirva o app por HTTPS: o refresh viaja no login e é o
que permite voltar sem digitar a senha.

```bash
VERTICE_JWT_SEGREDO="32-caracteres-ou-mais"   # obrigatório com DATABASE_URL
GOOGLE_CLIENT_ID="...apps.googleusercontent.com"
VERTICE_DONO=seu_usuario
```
