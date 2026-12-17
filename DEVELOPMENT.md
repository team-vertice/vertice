# Vértice development guide

**Português:** [DEVELOPMENT.md](docs/pt/DEVELOPMENT.md) · **English:** this file · **Español:** [DEVELOPMENT.md](docs/es/DEVELOPMENT.md)

For anyone who is going to change the code: what exists, why it is the way it
is, and where the traps are. The [README](README.md) covers usage and hosting;
this is the inside story.

Read [Pitfalls learned the hard way](#pitfalls-learned-the-hard-way) before
touching audio or video. Almost all of it was written after a production bug.

---

## The four parts

```
client/     React + TypeScript front end (Vite). Build in client/dist.
server/     server.js — WebSocket signaling, HTTP APIs and static file delivery.
desktop/    Electron: window, screen capture, system audio, configuration, updater.
shared/     version/protocol constants and helpers shared by client/server.
scripts/    end-to-end tests, builds and utilities.
```

The client is **the same** in the browser and in the desktop app. The difference
is a bridge (`desktop/preload.cjs`) that, when present, enables the app's own
screen picker and system-audio capture. Without it, the client falls back to the
browser's native picker. That is why `lib/desktop/bridge.ts` exists: every
"desktop or browser?" decision goes through `obterPonte()`.

### Inside the client

Organization follows Bulletproof React:

```
app/         screen composition and <body> classes
features/    auth, rooms, call, chat, audio, roles, effects, screenshare,
             notifications, shortcuts, downloads, window
components/  base pieces (modal, notice, slider, button, icon)
stores/      UI state (Zustand): call, audio, streaming, chat,
             people, groups, roles, roomPermissions, shortcuts, identity
lib/         everything that is not UI — and it is most of the code
config/      numbers and storage keys, in one place
hooks/       reusable behavior pieces (shortcuts, floating panel,
             focused window, who is speaking)
testing/     inspection surface for the tests (only with ?teste=1)
```

**`lib/runtime/` is the center.** It is the only module that knows signaling,
WebRTC and audio at the same time. Features call its actions and read the
stores; none of them talks to WebRTC directly. If you need a new action that
crosses layers, it is born there. (`lib/runtime.ts` is just a one-line re-export
for that directory.)

Stores keep **only what causes a render**. Microphone level, audio-node gain and
similar values are sampled (`features/audio/useMicrophoneLevel.ts`,
`hooks/useSpeaking.ts`), never stored — otherwise the whole room would render ten
times per second.

---

**In production**, what matters is ICE: without TURN, two restrictive networks
cannot reach each other (`ICE_SERVERS_JSON` or
`TURN_URL`/`TURN_USER`/`TURN_PASSWORD`; `CLOUDFLARE_TURN_KEY_ID` +
`CLOUDFLARE_TURN_API_TOKEN` for temporary credentials). **The server has no
media port**: it only signals, and media goes browser to browser — in Docker,
only coturn uses `network_mode: host`, because it is the one that needs the UDP
ports.

## The protocol

WebSocket, JSON, one message per frame. The types are in
`client/src/types/signaling.ts` and are the living documentation — the server is
JavaScript and does not share them, so **both sides must move together by hand**.
The matrix that guarantees coverage (every message and every route has a policy)
is in `server/accounts/policies.js`.

### Handshake

Every connection starts like this, and nothing else happens before it:

```
server → { type: "vertice", protocolo, versao }    first message, always
client → { type: "cliente", protocolo, versao }
server → session, ice-config, rooms               only after this
```

Different protocols are refused on both sides with `incompativel`, stating both
versions. The protocol number lives in `shared/version.js` (`PROTOCOL`) and is
imported by client, server and desktop; it goes up together when a change breaks
communication. Client/Electron take the version from the root `package.json`;
the packaged server uses `server/package.json` (both are bumped together on
releases). `minimumVersion` in the package files is the oldest accepted client.

This handshake is what validates the address on the settings screen: replying to
a request proves nothing (any website replies), speaking the protocol proves it.

### Messages

The complete list with access policy is `MENSAGENS`, in
`server/accounts/policies.js` — a new message outside it is refused and breaks
`policies.test.js`. By family:

| Family | Client → server | Server → client |
| --- | --- | --- |
| Handshake and measurement | `cliente`, `eco`, `pong` | `vertice`, `incompativel`, `session`, `ice-config`, `eco`, `ping` |
| Sign-in and session | `register`, `login`, `guest`, `login:google`, `google:desafio`, `autenticar`, `renovar`, `logout`, `retomar` | `auth`, `auth-error`, `authenticated`, `deslogado`, `sessao-expirada`, `google:desafio`, `retomado`, `retomada-falhou` |
| Account identity | `conta:exibicao`, `conta:usuario` | `conta:perfil`, `conta:erro` (with `origem`) |
| Roles and members | `cargo:listar/criar/editar/remover/reordenar`, `membro:listar/cargos/atribuir/retirar` | `cargo:lista`, `cargo:criado`, `cargo:atualizado`, `cargo:removido`, `membro:lista`, `membro:atualizado` |
| Rooms and call | `create-room`, `join-room`, `leave-room`, `presence`, `signal`, `shake` | `rooms`, `room-created`, `room-joined`, `senha-necessaria`, `acesso-negado`, `acesso-removido`, `sala-apagada`, `peer-joined`, `peer-updated`, `peer-left`, `shake`, `signal` |
| Permissions and groups | `sala:permissoes`, `sala:permissao`, `sala:herdar`, `sala:grupo:permissoes`, `sala:grupo:permissao`, `sala:grupos`, `sala:grupos:salvar`, `sala:pessoas`, `sala:abrir`, `sala:apagar` | `sala:permissoes`, `sala:grupo:permissoes`, `sala:pessoas`, `sala:grupos`, `sala:erro`, `sala-aberta` |
| Chat | `chat:historico`, `chat:espiar`, `chat:parar-de-espiar`, `chat:enviar`, `chat:fixar`, `chat:apagar` | `chat:historico`, `chat:mensagem`, `chat:mencao`, `chat:fixacao`, `chat:excluida`, `chat:previa`, `chat:removidas`, `chat:erro` |
| Effects | `efeito:listar`, `efeito:tocar`, `efeito:remover` | `efeito:lista`, `efeito:novo`, `efeito:removido`, `efeito:tocou` |
| Generic | — | `error`, `incompativel` |

### Connection loss

Signaling going down does **not** end the call: media connections are between
browsers (`RTCPeerConnection` per pair, in `lib/webrtc/peers.ts`) and stay up
without the WebSocket. The server holds the seat for `VERTICE_RETOMADA_MS`
(default 20 s) and the client tries `retomar` with the token. Nobody in the room
sees a leave or join. If resuming fails, the client joins again through the
normal path — which is why it keeps the room password in memory for the session.

---

## Language

The interface is translated by `i18next`/`react-i18next`. The catalogs live in
`shared/i18n/locales/{pt,en,es}/common.json` and are shared by the client and
the server-side admin panel. `client/src/i18n/index.ts` resolves the language in
this order: `?lang=`, the account preference (`perfil.idioma`), browser storage
(`vertice-idioma`), `window.__VERTICE_IDIOMA__` (served by `/config.js` from
`VERTICE_IDIOMA`), the browser/OS language and finally `pt`.

The account preference travels in `conta:idioma` and comes back in
`perfil.idioma`; the `accounts.language` column stores it. Guests only have the
local storage. The server still emits protocol messages in Portuguese — old
clients and bots depend on them — and `client/src/lib/serverMessages.ts`
maps the known messages to catalog keys. The admin panel has its own inline
catalog and saves the choice in `vertice-admin-idioma`; the desktop main process
uses `desktop/i18n.js` and follows `VERTICE_IDIOMA`, then the OS locale, then
`pt`.

## Audio: the map

The hardest part of the project. The main modules in `lib/audio/`:

**`graph.ts`** — a single `AudioContext` for everything the app plays.
Deliberately single: the protection meter must listen to the SAME output that
goes to the speakers, and nodes from different contexts do not connect. Each
participant has two channels (`voz` and `transmissao`), each with its own gain
node — that is how per-person volume works.

**`microphone.ts`** — capture → gain → sensitivity gate → destination. Gain comes
before the gate, and the meter reads after gain: the level you see is the same
one that decides whether to open or close.

**Microphone × call** — `mudo` in `stores/audio.ts` is the person's *preference*
and starts `false` (unmuted). `sairDaSala` closes capture but keeps the
preference; on join, `room-joined` calls `aplicarMicrofoneNaSala()`
(`lib/runtime/audio.ts`), which reopens capture when unmuted and, if permission
is missing, warns and marks muted — without that, someone who left unmuted came
back with an open icon and no track at all. Outside a room, `alternarMicrofone`
only flips the preference: no holding the microphone (or asking permission)
without talking to someone.

**`protection.ts`** — mix-minus: subtracts from captured audio what the app itself
is playing (with `echoEstimator.ts` measuring latency). It is what avoids echo
on Windows without the native helper and on Linux without `pw-link`.

**`speech.ts`** — decides when the "speaking" border lights up, from the audio that
already arrives (nobody announces "I am speaking" over the network).

### System audio: two worlds

**Linux** — `desktop/system-audio.js` creates a virtual source and links to it,
with `pw-link`, **only the applications that are not Vértice**. The app's audio
is never captured. It is exclusion at the source, and it is the best path:
nothing to cancel afterwards.

`desktop/audio-capture.js` selects the backend by platform. The main process uses
only the same interface (`start`, `stop`, availability and diagnostics) for both;
Linux stays in `system-audio.js` and Windows code lives in
`windows-system-audio.js`.

**Windows** — `desktop/process-loopback.cs` uses WASAPI process-loopback in
`EXCLUDE_TARGET_PROCESS_TREE` mode, excluding the Electron process and its
children at the source. Audio from other applications stays whole; there is no
ducking or mix-minus on that route. It requires Windows 10 build 20348 or later.
The helper is compiled by `pnpm build:process-loopback` and packaged outside
`asar`.

If native capture is not available (old build or missing helper), the path is
`loopback-cancel`: Electron delivers `audio: "loopback"` and **mix-minus**
(`client/public/mix-minus.js`, via `lib/audio/protection.ts`) subtracts the app's
own sound — without lowering the other sounds. `lib/runtime/streaming.ts`
decides, and the on-screen notice says which mode was used.

The **gate** (closing shared audio while the app emits sound) is restricted to
**Linux without `pw-link`**, the only capture case that neither excludes nor
cancels. Gear → Stream shows which mode is active.

---

## Tests

Three layers, with different purposes.

### Unit — `pnpm test:unit`

Vitest + Testing Library, next to the code (`*.test.ts[x]`). They cover pure
rules and component behavior. Fast: they run in seconds.

### Server — `pnpm test:server` and `pnpm test:admin`

`node --test` directly on the modules: pure-rule units (roles, permissions,
inheritance, identity, chat markdown…) and `*.integration.test.js` files that
start the real server with `VERTICE_AUTH=servidor` and speak WebSocket like a
client. They use in-memory SQLite and fake ports; none opens a window.

### End to end — `pnpm test:e2e`

They open **real Electron windows**, with real audio. They need a graphical
session (`xvfb-run -a pnpm test` in CI) and PipeWire/PulseAudio with `paplay`.

| Test | What it proves |
| --- | --- |
| `test:signaling` | rooms, presence, authentication, handshake |
| `node scripts/test-rooms.mjs` | password-protected rooms, through the interface, with two clients |
| `node scripts/test-heartbeat.mjs` | the channel survives silent proxies |
| `node scripts/test-reconnect.mjs` | a signaling drop does not end the call |
| `test:sons` | every notification sound comes out through the app output |
| `test:setup` | settings screen refuses invalid addresses and random websites |
| `test:hosted` | desktop app as a client of an external server |
| `test:deeplink` | `vertice://` links, VPN rooms and invitations |
| `test:audio` | system audio reaches the app with signal |
| `test:echo` (`test:echo:gate`) | the app's own sound does not go with the stream |
| `test:return` (`test:return:gate`) | the listener's voice does not return in the stream |
| `node scripts/test-voice.mjs` | voice quality: clarity, continuity, gain |
| `node scripts/test-speech.mjs` | the "speaking" mark turns on and off with the voice |
| `test:call` | the second participant hears and sees the first |
| `node scripts/test-effects.mjs` | the effects panel: create, play, remove (with audio arriving) |
| `test:chat` | per-room chat between two clients: send, attach an image and pin |
| `node scripts/test-groups.mjs` | four people in two rooms (old SFU-era script — see Open issues) |
| `test:controls` | volumes, microphone, deafen, quality, modes, preview |
| `test:theme-local` | local theme store, publishing and media serving |
| `node scripts/test-sweep.mjs` | opens every screen and fails if one throws |
| `test:mobile` | interface fit on a phone screen |
| `test:turn` | TURN actually relays (skipped without `TURN_URL`) |

Run `pnpm test:desktop` for the Electron shell/main-process unit tests. A few
scripts (`test-rooms.mjs`, `test-heartbeat.mjs`, `test-reconnect.mjs`,
`test-effects.mjs`, `test-voice.mjs`, `test-speech.mjs`, `test-sweep.mjs`) are
invoked directly by `pnpm test:e2e` rather than through a package alias.

### How the tests drive the app

The client exposes an inspection surface **only** when the page is opened with
`?teste=1` (`client/src/testing/exposure.ts`). The harness flips the flag —
`desktop/electron-main.js` when `VERTICE_TEST_SCRIPT` is set, and
`scripts/listener/main.cjs`. In normal use none of it exists on `window`.

The surface provides:

- `state` — room, participants, muted, deafened, quality, mode, microphone,
  connection status, streams…
- `ui` — `clicar`, `definir`, `marcar`, `texto`, `existe`, `elemento`
  (dispatching the events React listens to)
- `playback`, `duck`, `mixMinus` — audio nodes and reports
- `share` — whether system capture already excludes the app itself
- `acoes` — `falarTom`, `definirVolumeDoTom`, `alternarSurdez` and similar
- `avisos` — play and inspect notification sounds
- `trilhasEnviadas()` — what this client is actually sending to each peer

**Writing a new test**: a script in `scripts/drive-*.js` (runs inside the page,
returns an object) and a harness in `scripts/test-*.mjs` (starts the processes,
reads `RESULTADO` and asserts). For two clients, the second comes from
`scripts/listener/`, which is the "browser" path — without the desktop bridge.

Two habits that came from mistakes made here:

1. **Clean the `--user-data-dir` on every run.** A preference left by a previous
   run has already made a test pass without exercising anything.
2. **Break the code on purpose and watch the test fail.** A test that never
   failed proves nothing — two tests in this suite passed with the bug present
   before they were fixed.

---

## Pitfalls learned the hard way

Each of these cost a production bug. They are here so they do not come back.

### The remote `<video>` needs `muted`

The remote stream carries audio tracks together with the image. A `<video>`
without `muted` plays that audio **in parallel** with the graph — doubled sound,
and the copy escapes per-person volume, master volume and deafen, which only act
on the graph. Guarded by a test in `features/call/RemoteVideo.test.tsx`.

### A muted track does not bring the panel down

A remote video track goes mute when the encoder pauses, and it pauses whenever
the shared screen is **still**. Removing the panel there makes the stream
disappear and come back on its own. The rule is isolated in
`lib/webrtc/stage.ts`: muted only prevents the panel from being born, it never
brings it down.

### `confiavel` is not `reducao_dB`

Mix-minus publishes both. `confiavel` only says the estimator accepted a gain
several times in a row; `reducao_dB` measures energy in against energy out. There
has already been `confiavel: true` with `reducao_dB: 0` — it converged without
cancelling anything. **Decide by the measured reduction.**

### Opus: both m-lines share payload 111

Voice and stream go in the same BUNDLE group and the browser requires
**identical** parameters for a payload there; diverging breaks negotiation with
`codec collision for payload_type` and degrades both channels at once. That is
why `lib/webrtc/sdp.ts` (`ajustarSdpDoAudio`, called from `peers.ts` in the offer
and the answer) writes stereo and rate on **all** audio m-lines, not only on the
stream's. The fine per-track bandwidth limit remains `setParameters`. Anyone
touching that file must remember this: the test (`sdp.test.ts`) covers exactly
the case where both m-lines must be identical.

### The `AudioContext` is born on the first sound

The sample rate locks at creation. Creating it when the app opens ties it to the
rate of whichever device is active at that instant; if the person changes
headphones later, everything is resampled and sounds metallic.

### Sensitivity control units

The control goes from 0 to 30; the gate threshold is **amplitude from 0 to 1**.
Passing the raw value closes the microphone forever. The store converts and
migrates old values that were stored wrong.

### The stylesheet is the original one

The look came from the pre-React app and **depends on the old class names** and
on classes in `<body>` (`in-room`, `tem-transmissao`, `view-*`,
`em-tela-cheia`), which `app/useBodyClasses.ts` maintains. Renaming a class to
a "prettier" one silently erases the style — that is how the floating notice
became loose text in the footer for weeks.

### Floating panels are positioned in JS

`.floating-panel` is `position: fixed` with no coordinates in the stylesheet:
`hooks/useFloatingPanel.ts` positions it. Rendering one without it leaves the
panel off screen.

### There are two `package.json` files, and both are versioned

The root one (scripts, devDependencies, app version) and the one in `server/`
(only what hosting installs: `ws`, `kysely`, `pg`, `minio`, `jose`, Node 22.5+).
They go out of sync easily, so **the version goes up in both together** — it is
the first step of [Publishing a version](#publishing-a-version). The root
`package.json` has already been saved truncated once, taking scripts and
devDependencies with it (recovery came from `pnpm-lock.yaml`); today it is in
git, and it is worth checking its `git diff` before committing.

---

## Accounts, JWT and roles (server mode)

The mode is resolved once in `server/config/accounts.js`:

- `DATABASE_URL` present → **server**: accounts in Postgres, JWT, Google, guest
  and roles. `VERTICE_AUTH=local` disables it; `VERTICE_AUTH=servidor` enables it
  even on SQLite. The desktop passes `auth: "local"` and never turns it on by
  itself.
- without `DATABASE_URL` → **local**: the in-memory `users` from `server.js`,
  without JWT and without roles. This is the historical behavior and must not
  change.

The `server/accounts/` module receives only the `conexoes` port from the server
(`enviar`, `todos`, `aoDeslogar`, `aoTrocarNome`, `anunciarSalas`,
`anunciarSalasPara`) and returns `aoMensagem`, `pode`, `socketPorAcesso`,
`cargoPrincipalDe`, `perfisDasContas` and `membrosPublicos`. `server.js` does not
know role rules; chat and effects receive `podeAcessar`/`podeConversar`/
`podeModerar`/`podeFixar` as functions, without importing the module.

- **Access JWT** HS256 (15 min) + **rotating opaque refresh** (30 days); refresh
  is stored only as SHA-256 and reusing it revokes the session. `tv` on the
  account invalidates all access tokens.
- **Google**: GIS ID token verified against JWKS, with a single-use nonce tied to
  the socket; there is no `client_secret`.
- **Guest**: JWT without an account and without roles (`VERTICE_CONVIDADOS=0`
  disables it).
- **Roles**: positions + permissions; you only manage below your own role and
  nobody grants what they do not have. The Owner is implicit and immutable.
- **Creating an account in local mode**: the Account tab form (`LoginModal`)
  compares both passwords before sending, and the confirmation field appears in
  both modes — before, it only existed in server mode and, without it, "Create
  account" in local mode was always refused with "Passwords do not match".
- **Per-room permissions** (`server/accounts/room-permissions.js`, pure module):
  `acessar` and `conversar`, with exceptions per `@all`, role or account. Order:
  default → `@all` → roles (allow wins deny) → account. Owner/Administrator rise
  above, and whoever created the room keeps access to their own room. `server.js`
  resolves and hands them to chat and effects through the `portaDasSalas` port
  (`podeAcessar`/`podeConversar`), so no module imports roles.
- **Group permissions and inheritance** (`server/rooms/inheritance.js`, pure module):
  the group stores the same exception map (inside the JSON layout, cleaned by
  `limparLayout`), and each room has the `herda_grupo` option (a column in the
  `salas` table, migration `004_salas_herda_grupo`). `permissoesDaSala(room)` in
  `server.js` is the only place that resolves the layer: without inheritance only
  the room exceptions apply; with inheritance, the group's come in **underneath**
  and the room wins key by key. Everything that decides access goes through it —
  list, join, chat, effects and the list of who can see the channel. Messages:
  `sala:grupo:permissoes` (read) and `sala:grupo:permissao` (write), both only
  for whoever organizes groups, and `sala:herdar { code, herdar }` for the room
  switch (whoever manages the room). Changing either layer recalculates the list
  and removes whoever lost access (`expulsarQuemPerdeuAcesso`). Group exceptions
  only travel to Owner/Administrator in `sala:grupos`; for everyone else, the
  group goes without them.
- **Adding effects** is a role permission (`adicionar_efeitos`): without it,
  `POST /efeitos` returns 403 and the panel hides the button.
- **Rooms** (`server/rooms/`): `salas` table, with its own migrations. In server
  mode `server.js` loads everything at startup **before chat** (orphan cleanup
  uses `salasExistentes()`) and stores name, type (`voz`/`texto`), password
  (scrypt in base64), owner, permissions and `temporaria`. `sala:apagar` removes
  it from memory, from the database and the chat, telling those inside with
  `sala-apagada`. A temporary room left in the database (a crash with people
  inside) is discarded at startup: a temporary room only exists while it has
  people. Without a database (desktop), rooms live in memory and every created
  room is temporary; a guest also only creates temporary rooms, because there
  would be no way to manage them later.
- **Text room**: it is a channel, not a call. `sala:abrir { code, password }`
  checks `acessar` and the password and calls `chat.abrirLeitura` (the same
  mechanism as `chat:espiar`, with the password already validated); the
  `sala-aberta` response opens `TextRoom` in the center. Nobody becomes a
  member, `room-joined` does not happen, and `join-room` on a text room is
  refused — whoever is already in a voice room stays there (the call continues,
  with controls in the footer). History uses the chat store, and permissions
  still apply: denied `conversar` hides the composer. A text room is never
  temporary, and a guest (without an account) cannot create one; in local mode
  it lives while the process is up.
- **Who can see the channel**: `sala:pessoas { code }` only answers those with
  `acessar` (otherwise it returns `sala:pessoas` with `erro` and an empty list),
  subscribes the socket to that room and returns `pessoas`: the accounts with
  `acessar`, the main role and `online`, plus connected guests that @all allows
  to see. `anunciarPessoas()` resends the list to whoever has it open after
  joining, leaving, going offline or changing permissions — and does not query
  the database when nobody is looking. The client stores per room in
  `stores/people.ts`, requests in `lib/rooms/people.ts` and draws in
  `PeopleList`, used in the **People** tab of the chat drawer and in
  `PeopleDrawer`, which the dot opens in a text room — the same `.chat-drawer`
  (width, fit, animation and `body.pessoas-aberto` pushing the room), only with
  the title in place of the tabs.
- **Reading chat without joining**: `chat:espiar` does not just open the drawer.
  The client closes the text room, if there was one (the center panel and the
  drawer would show different chats), marks `deFora` and `RoomPreview` draws the
  room in the center — participants from the public list, without volume, "call
  attention" or video — even when empty. The drawer pushes the room
  (`body.chat-aberto`, which no longer depends on being in a call), the sidebar
  highlights the room being read (with the chat icon lit) and `Top` shows "in
  voice in X" when the call is another one. Closing the drawer ends reading and
  returns the call stage; automatic chat cleanup only happens without a call,
  without a channel and without outside reading. **Whoever reads from outside
  writes there**: `salaDoChat` is the room the person opened (`espiando`) and
  only then the room they are in — before it was the opposite, and someone in a
  call who opened another room's chat wrote in their own. Joining a room ends
  outside reading (`chat.aoEntrar`), so after changing rooms, writing goes back
  to the new room.
- **Sidebar groups**: `sala:grupos` delivers `{ layout, podeEditar }` to whoever
  is logged in (it goes with login and resume) and `sala:grupos:salvar` stores
  the entire layout — only for Owner/Administrator (`podeEditarGrupos`; in local
  mode, where there are no roles, the account created in the app counts — a guest
  never). The layout passes through `server/rooms/groups.js` (valid and unique
  id, name ≤ 30, uppercase code, duplicate room removed) and lives in
  `salas_grupos` (one JSON row; migration `003_grupos`), with broadcast to
  everyone. On the client, `lib/rooms/groups.ts` speaks the protocol and
  `stores/groups.ts` stores it; the local layout (`vertice-grupos-das-salas`) is
  only a cache for the first paint. `features/rooms/Sidebar.tsx` draws it:
  without `podeEditar` there is no handle or group controls (collapsing remains
  a viewer preference, stored in `vertice-grupos-recolhidos`). Dragging follows
  the pointer on the **window** (changing groups remounts the row and the old
  handle leaves the document) and the target is the room under the pointer, the
  group label or the `room-group-vazio` notice — which exists precisely so an
  empty group accepts the drag. The **header** has the group handle
  (`mover-grupo-<id>`): it drags the whole category (`moverGrupo` compares the
  pointer with the middle of each group; `moverGrupoNaLista` does the same with
  the keyboard) and sends the layout on `pointerup`, like room dragging. The
  group gear opens the same `RoomPermissionsModal`, now with a target:
  `alvo = { tipo: "sala" | "grupo" }` in the `stores/roomPermissions` store and
  `abrirPermissoesDaSala`/`abrirPermissoesDoGrupo` in `lib/rooms/client.ts`. On
  the room screen, the inheritance strip (`sala-herdar-grupo`) sends
  `sala:herdar`; rows that come from the group are marked "From the group: …".
- **Routes**: `/chat/arquivos` and `/efeitos` (POST) validate the JWT and resolve
  the socket by `sid`; unknown `/api` is a JSON 404; chat download uses a signed
  URL and effect audio is public by UUID. The admin panel remains on Basic auth,
  on a separate port.
- The route/message matrix is in `server/accounts/policies.js`; a new route or
  message without a policy is refused and breaks
  `server/accounts/policies.test.js`.

Variables: `VERTICE_JWT_SEGREDO` (required with Postgres), `GOOGLE_CLIENT_ID`,
`VERTICE_DONO`, `VERTICE_CONVIDADOS`, `VERTICE_SENHA_MINIMA`,
`VERTICE_ACESSO_MIN`, `VERTICE_REFRESH_DIAS`, `VERTICE_CONVIDADO_HORAS`,
`VERTICE_TROCAR_USUARIO_DIAS`.

- **Identity**: `perfil.usuario` is the login and `perfil.exibicao` is the nick;
  what becomes `socket.name` (and therefore the chat `autor`, the peers' `name`
  and the name in the who-can-see list) is the **nick**.
  `server/accounts/identity.js` is pure (`limparExibicao`, `chaveDeExibicao`,
  `proximaTrocaDeUsuario`, `diasAte`) and the service only applies it: unique
  nick against nick and against login, unique login with a deadline
  (`VERTICE_TROCAR_USUARIO_DIAS`, default 30, `0` = free), counted from the last
  change (`contas.usuario_trocado_em`, migration `006`). The `conta:exibicao` and
  `conta:usuario` messages are in the matrix and errors come back in `conta:erro`
  with `origem` — roles and identity share that type, and each screen shows only
  what belongs to it. After changing the name, the server fixes what stored names:
  the resume seat, the participant in the room (`peer-updated`) and the
  who-can-see list (`conexoes.aoTrocarNome`).
- **Chat authorship**: the message stores `autor` (the nick at the time) **and**
  `autor_conta` (chat migration `004`). "Only the sender deletes" compares the
  account, so changing the nick does not remove the right to delete what was
  already written, nor gives the message to whoever takes the old name; old
  messages, without an account, fall back to the name.
- **Local mode**: no database or roles, but the same ruler — the in-memory
  account has `exibicao` and `usuarioTrocadoEm`, login sends a complete `perfil`
  in `authenticated` (the Account tab is a single one) and `aplicarNomeLocal`
  does the work of `aoTrocarNome`. `logout` is also handled here; before, the
  socket kept the old name after leaving.
- **Mentions**: `features/chat/mentions.ts` finds the snippet around the cursor
  (`mencaoEmCurso`), filters who can see the channel (`filtrarMencoes`, nick and
  login, accent-insensitive), replaces the text (`aplicarMencao`) and separates
  what to paint (`realcarMencoes`); the composer only draws and handles the
  keyboard (↑↓, Enter, Tab, Esc). **What goes into the text is the `@login`**, not
  the display name: it has no space (the text remains selectable), is unique and
  survives a new nick. The list comes from `sala:pessoas`, which now sends
  `exibicao` for each person, and is requested by the composer (when typing `@`)
  and by the chat list (`useDiretorioDoChat`), because that is where the green in
  history comes from: only someone who can see the channel counts as a mention,
  same as the notification rule. The message that mentions you gets `is-mencao`
  (green border) and the notice accepts both names (`mencionaAlgum`, used by
  `ChatItem` and by `notifications/notify`).
- **Mention notice crosses the room**: `chat:mensagem` only goes to whoever is in
  the room (or reading from outside), so a mention cannot depend on it. In
  `publicar`, chat hands `{ id, sala, texto, autor, autorConta }` to the
  `mencionar` hook; `server.js` resolves it (`avisarMencoes`), walking connected
  sockets, matching `usuario` **and** `exibicao` (same border rule as the client,
  `mencionaNoTexto`) and delivering `chat:mencao` to each account that can see the
  room — wherever they are. The author is not notified about themselves, and a
  guest has no `@`, so they stay on the old path. On the client,
  `lib/chat/client.ts` sends `chat:mencao` to `avisarMencao` (sound + app card
  or system notification, respecting the preference); `avisarSeNecessario` steps
  aside when the account was mentioned, so the same message is not announced
  twice.

---

## Bots (`server/bots/`)

A bot **is not an account**: it has its own table, token and profile, and does
not appear in member management or receive roles. What it has is a synthetic
profile (`{ id, usuario, exibicao, bot: true, cargos: [], permissoes: [] }`) that
enters the server as if it were a person's — that is why `podeVerSala`, the
room's `conta:<id>` exceptions and the mention notice work without any special
case.

**Pieces** (`server/bots/`):

| File | What it is |
| --- | --- |
| `contract.js` | pure rules: channel code, login, channels with `escutar`/`falar`/`prefixo`, intents, profile, token |
| `migrations.js` | `bots` and `bots_tokens` tables (`bots_` prefix, separate migrations) |
| `repository.js` | queries (Kysely, SQLite or Postgres) |
| `service.js` | create/configure, rotate and revoke token, exchange token for session, discovery |
| `api.js` | `/api/bots/*`: discovery, session, `me` and messages (text and audio) |
| `gateway.js` | `wss://host/bots/gateway`: hello/identify/ready/dispatch/heartbeat/resume, messages and voice |
| `index.js` | assembles everything and returns the hooks (`aoHttp`, `aoUpgrade`, `servico`, `perfilDe`) |
| `README.md` | **the contract** — what a hand-made bot must follow |

**Token and session.** The panel generates `vtb_…` and shows it **once**; the
database stores only the SHA-256. The bot program exchanges that token for a
15-minute JWT session (audience `vertice:bot`, key derived with HKDF in
`accounts/jwt.js`) and opens the gateway with it. Rotating or revoking the token
raises `tv` and drops sessions and the open connection (`4009`) immediately —
`service.aoEncerrarSessao` notifies the gateway.

**The upgrade is routed by path.** In `createVerticeServer`, `ws` stopped being
`{ server }` and became `noServer`: the `upgrade` listener asks the bots module
first (`/bots/gateway`) and, if it is not its own, hands it to the usual
`handleUpgrade`. It is the only point where signaling and bots meet.

**The bot in chat is a virtual socket.** `gateway.js` assembles
`{ id, name, conta, readyState: 1, send }`; `send` unwraps the JSON and becomes a
gateway event. With that, chat delivers `chat:mensagem` to it like it does to any
person. On the chat side three hooks were added (without a parallel path):

- `observar(socket, codigos)` — subscription to **several** channels (different
  from `espiar`, which is a single room and becomes a write target);
- `enviarTextoEm(socket, codigo, texto)` and `apagarEm(socket, codigo, id)`;
- `historicoDe(socket, codigo, { antesDe })`.

The `autor_bot` column (migration `005_autor_bot`) stores the mark, so the badge
survives in history; `paraCliente` returns `autorBot`. `chat:mensagem` now carries
`sala` in the envelope — whoever listens to several channels needs to know which
one each message belongs to.

**The bot's voice is the same mesh as people's.** `server.js` exposes `portaDaVoz`
(`entrar`, `sair`, `enviarPara`) and the gateway only relays: `voz.entrar` puts
the virtual socket inside the room with `joinRoom` — so `peer-joined`,
`peer-left`, `roomSnapshot`, the people list and the `signal` relay work without
a new path. The bot does not live in the `sockets` map, so the `signal` handler
falls back to `bots.socketDe(id)` when the target is not a person; and
`peer-joined`, `roomSnapshot` and `sala:pessoas` carry `bot: true`. Closing the
gateway releases the seat (`peer-left`). No audio passes through the server: the
bot negotiates WebRTC like any participant, with the ICE from `ready`.

**Buttons on the bot card.** The bot announces `botoes` in `identify` (cleaned by
`limparBotoes`) and changes them with action op 4 `botoes`; the gateway stores
them in `estado.botoes` and `server.js` injects `peer.botoes` into `roomSnapshot`,
`peer-joined` and `peer-updated` — the stage card asks nothing more. Two formats:
icon (direct click) and text `{texto, actions}`, where each `[key]` matched with
`actions` becomes a button inside the popup — on the card it appears as a hint for
the label. `gateway.acionar` flattens both forms (`acoesDeBotoes`) to find the
clicked action, which is unique in the whole bot. The client click becomes
`bot:acao`, the server checks the room (`roomCode` + `acessar`) and the action in
the current list, and calls `bots.acionar` → `interaction.created` event on the
bot, with `autorVoz` the same as `message.created`. Changing the list notifies
the room immediately via `portaDaVoz.reanunciar`. On the client, the SVG goes
through `svgSeguro` (DOMParser + tag/attribute allowlist) and `styles` through
`estilosSeguros` — string or object, always filtered.

**The bot receives no media (media policy).** The bot publishes on `audio[0]`
(`sendonly`) and, when streaming, on `video[0]`; `audio[1]` and stopped video stay
`inactive`. No m-line receives: **the bot neither hears nor watches anyone**.
What sends is the SDP — the bot writes the direction in the offer *and* in the
answer, and the browser adjusts the other side. In parallel the client does the
same on its own (`direcaoDoPar(ehBot)` in `webrtc/peers.ts`: the three m-lines
become `recvonly` and no local track is attached), so even a bot that asks for
`sendrecv` receives nothing. A side effect the tests cover: **bot ↔ bot exchanges
no media** (`testes/voz.mjs` proved it), and the video proof (`testes/video.mjs`)
uses a browser-type peer, not another bot. The SDK's `aoReceberTrack` stayed in
the API for compatibility and is not called.

**Bot video: the m-line is already there.** The mesh layout always reserved
`video[0]` = screen, and the server does not look at SDP. Publishing is swapping
the track of that m-line and renegotiating with each peer — the SDK does it in
`Voz.transmitir(track)` (`replaceTrack` + `createOffer` per connection; with
`null`, the m-line becomes `recvonly`, because wrtc keeps the `msid` and would
keep sending the last frame). The announcement is separate and mandatory:
`{op:4, tipo:"voz.presenca", transmitindo}` lands in `portaDaVoz.presenca`, which
repeats the `presence` message path (`socket.presence` → `updateMember` →
`peer-updated`, plus `announceRooms`). Without it the client receives the track
and does **not** mount the panel (`stage.ts`: presence decides). On entering the
room presence resets — the SDK announces again if there was already video.

The `testes/video.mjs` test (SDK) proved the whole path and revealed a mesh bug:
an ICE candidate that arrived before the remote description was discarded
("Failed to set ICE candidate"), so two bots never closed any connection. Now
`Voz` queues per peer and flushes after applying offer/answer —
`server/bots-voice.integration.test.js` (browser ↔ bot) keeps passing.

**The bot is not locked by room.** `podeNaSala` has the `perfil.bot` shortcut
along with `dono`/`administrador`: `@all` exception, `conta:<id>`, inherited
group and password do not apply to a bot. What limits it is the **token** — the
panel channel list, checked on every event (`podeAcessar`) and in
`podeEntrarNaVoz` — and the room password is ignored for a bot socket (`joinRoom`
and `portaDaVoz.entrar`), because it has no way to type it.

Editing the bot in the panel applies to open connections: `service.atualizar`
notifies (`aoMudarConfiguracao`) and the gateway applies it
(`gateway.aoMudarConfiguracao`) — resubscribes text channels, removes from voice
the room that left `canaisVoz` (`voice.left { motivo: "acesso" }`) and drops the
connection if an intent requested in `identify` no longer exists (4003). Without
that, "restricted by token" would only apply after restarting the bot.

**Mention crosses the prefix.** `contract.js` gained
`mencionaNome`/`mencionaOBot` (same rule as the client and the people notice,
case-insensitive and **accent-insensitive**), and the gateway uses it in
`aoChat`: a channel with `escutar` delivers `message.created` only for what
starts with the prefix, but an `@bot` delivers the `mention` event either way. If
the message has a prefix *and* a mention, both come, with the same `id` — the SDK
documents `mention` as a notice, not as a second message. The bot is filtered
from its own mentions so it does not call itself in a loop.

**Published contract (OpenAPI + AsyncAPI).** The bots contract exists in two
forms: `bots/README.md` (human reading) and the machine documents in
`bots/specification/` — OpenAPI 3.1 for HTTP (`openapi.js` + `paths.js`) and
AsyncAPI 3.0 for the gateway (`asyncapi.js`), with schemas separated. The admin
panel serves all three at `GET /api/bots/docs`, `/openapi.json` and
`/asyncapi.json` **on its own port** (Basic auth; it is not a bot API route, so
it does not appear in OpenAPI or on the main server), and the **Bots** tab has
the links. The versioned `.json` files are generated by `npm run spec:bots`. What
keeps the SDK honest is `contract-api.test.js`: it reads the gateway source and
compares it with the document (events via `enviar(estado, 0, "…")`, actions via
`tipo === "…"`, close codes via `FECHAMENTOS`), checks that every route in the
policy matrix is published and that no `$ref` points to nothing. Changing the
gateway without updating the specification breaks the suite — on purpose. The
`/api/bots/docs` page is self-contained HTML (no CDN), in the same style as the
panel.

**Where the author is in voice.** `message.created` and `mention` carry
`autorVoz: { code, nome } | null` — the voice room where the writer is at that
instant. `portaDaVoz.ondeEsta` answers (search by `contaId` and, for a guest, by
name, walking `rooms`), injected into the gateway; that is why the bot can
`!play` → join directly the room the person is in. It is a snapshot of the
moment: it does not go to history or the database.

**Channel wildcard (`*`).** In the panel, "all text channels" and "all voice
channels" store `{ code: "*" }` / `"*"` in the list. The contract resolves it in
`canalDoBot` (the explicit one wins over the wildcard),
`canalParaOuvir`/`canalParaFalar` and `podeEntrarNaVoz`; that way the API, the
webhook, mentions and voice do not need to know about the wildcard, only call the
same functions as before. Chat **subscription** is the only stateful point:
`canaisParaOuvir` expands `*` to existing text rooms and `server.js` calls
`bots.aoSalaCriada(code, "texto")` when one is born, resubscribing whoever has
the wildcard — without that, "all" would only apply to the rooms of the moment.
In discovery, `*` stays at the end of the list, after the channels that exist
now.

**Command autocomplete.** The bot announces commands in `identify` (and in
`resume`, so they are not lost on a reconnect); the gateway stores them per
connection and `server.js` replies `sala:comandos` to whoever sees the room,
listing only bots that **write** on that channel and are connected. On the
client, `stores/commands.ts` stores per room (like `pessoas`),
`lib/rooms/commands.ts` talks to the socket and `features/chat/commands.ts` has
the pure rule: a command only counts in the **first token** of the message and
with a channel prefix, hence `filtrarComandos` and `aplicarComando`. The composer
reuses the mentions menu (one list at a time, `@` has priority) — ↑↓, Enter/Tab
and Esc are the same. Registering a command after connecting sends the `comandos`
action and the list changes without reconnecting.

**Inbound webhook.** Besides the gateway, a bot can publish without any process:
`POST /api/bots/webhook/<secret>?canal=CODE`. The secret (`vtw_…`) is another
credential, stored as a hash in `bots.webhook_segredo_hash`, generated in the
panel and shown once; that is why it is outside the header (`policies.js` marks
the route as `publico` — the URL is the credential). Body is plain text or
`{content}`, and the channel rules (`falar`) and burst limits are the same as the
authenticated route. Rotating the gateway token does not rotate the webhook.

**Audio as a voice message.** The messages route accepts two bodies: JSON (text)
and **raw** with an audio `Content-Type`, `X-Vertice-Nome` and
`X-Vertice-Tipo: voz` — the same design as chat upload, without multipart and
without holding the file in memory (`chat.enviarArquivoEm` writes in streaming
via `armazenamento.salvar`, publishes with `publicarArquivoEm` and deletes the
file if permission drops midway). The item comes out with `tipo: "voz"` and a
signed `arquivo.url`, which is what the client's `<audio>` uses.

**On the client** the only addition is the badge: `chat-bot-tag` in `ChatItem`
and `people-bot` in `PeopleList` (when the server sends `bot: true` in
presence). Types: `autorBot` in `types/chat.ts`, `bot` in `PeerDoCanal`.

**Tests.** `server/bots/*.test.js` cover rule and service (in-memory SQLite);
`server/bots.integration.test.js` starts the real server and exercises panel, API
and gateway (hello, ready, `message.created`, `4002`, `4003`, `4009`).

**The SDK** (`@vertice/bot-sdk`) lives in `bot-service-sdk/`, outside this
repository (it is in `.gitignore`) and is versioned and published by itself. The
SDK already covers text, voice message and voice in the room: `Bot`
(start/on/command/send/sendVoice/history/delete), `wavDeTom` and `Voz` with
`@roamhq/wrtc` (`criarTransporteWrtc`, `tocarTom`) and mention
(`bot.on("mention")`). The plan backlog is closed. Ideas for later: slash
commands with `/` (today the prefix is the channel's), a bot receiving files sent
on an allowed channel and a `bot.ajuda()` that builds the message from
`bot.comandos`.

---

## Database migration script

The server applies pending migrations on startup, but a database can also be
migrated explicitly, without starting the server:

```bash
# Local logical backup (schema + one JSON file per table)
DATABASE_URL=postgres://… npm run db:backup

# Lists what would run
DATABASE_URL=postgres://… npm run db:migrate:dry

# Applies every module (chat, accounts, rooms, bots, admin, effects)
DATABASE_URL=postgres://… npm run db:migrate -- --yes

# Optional Postgres backup before touching anything
DATABASE_URL=postgres://… npm run db:migrate -- --yes --backup backup.sql

# Only some modules
DATABASE_URL=postgres://… npm run db:migrate -- --yes --only chat,accounts
```

The control tables keep their historical names (`chat_migracoes`,
`contas_migracoes`, `salas_migracoes`, …), so the script is idempotent and an
already-migrated database only gets verified. `--dry-run` never writes.

## Publishing a version

```bash
# 1. version in package.json AND server/package.json (both together),
#    info-release.yml and WHATS_NEW_RELEASES fallback notes
# 2. validate
pnpm check
pnpm check:release-info
pnpm test
# 3. packages (local builds)
pnpm build:linux      # .deb + AppImage x64/arm64
pnpm build:windows    # .exe (uses Wine outside Windows)
pnpm build:server     # hosting tar.gz (server/ + shared/ + client/dist)
VITE_SERVIDOR=https://your-server.example pnpm build:android
# 4. tag and GHCR image
git tag vX.Y.Z && git push origin vX.Y.Z   # docker.yml builds amd64+arm64
```

The tag triggers the CI workflows (`main.yml` / `release.yml` publish the
release in `team-vertice/vertice-releases`; `docker.yml` publishes the
multi-arch server image to GHCR). Because CI artifacts can be unavailable, the
manual release flow keeps local builds as the source of truth and attaches the
server tarball and Android APK to the same release. The desktop updater reads
the fixed `latest*.yml` feed from the public release repository; the "What's
new" modal reads `info-release.yml` via the server's `/api/releases` cache (with
GitHub API fallback).

**Check the artifacts, not just the suite.** Three defects have escaped the tests
and only appeared when running what was packaged: the hosting package carrying
the wrong server, the server crashing at startup because it read the root
`package.json` (which does not exist in that layout) and the version coming out
`undefined` in the Docker image. Extract the tarball into a clean directory and
start it; run the image and check the handshake.

---

## Known open issues

Honestly, what is open:

1. **Fallback on Windows older than build 20348.** On those systems WASAPI
   process-loopback does not exist; the app uses Electron loopback and mix-minus,
   without a gate. The native helper must be compiled on Windows with `csc.exe`.
2. **Return on Linux.** Reported but not reproduced: with exclusion at the source
   neither the canceller nor the gate acts. If it happens, the hypothesis is that
   exclusion is failing — gear → Stream says which mode is active.
3. **Occasional test instability.** `scripts/test-sweep.mjs` once gave 2/3 and
   3/3 on the following runs, with no identified cause.
   `scripts/test-reconnect.mjs` has failed because the second client did not
   report in time.
4. **Mobile layout only verified through the browser.** The Electron window has a
   minimum of 900×620; `pnpm test:mobile` uses the browser path to measure
   390×780 and 780×390.
5. **Old SFU-era scripts.** Five files in `scripts/` (`test-groups.mjs`,
   `test-controls.mjs`, `listener/measure.js`, `drive-controls.js`,
   `drive-observe.js`) still have comments and assertions written when media
   passed through an SFU — not through the current mesh. `test-groups` is not
   even in `test:e2e`. It is worth rereading those scripts before using their
   numbers as proof of anything.

---

## Where to change each thing

| I want to… | Go to |
| --- | --- |
| change what appears on screen | `client/src/features/` |
| add an action that crosses layers | `client/src/lib/runtime/` (`runtime.ts` is only a re-export) |
| touch the protocol | `types/signaling.ts` **and** `server/server.js` |
| touch audio | `client/src/lib/audio/` |
| touch screen/system capture | `desktop/electron-main.js`, `desktop/audio-capture.js` |
| touch system audio (Linux/Windows) | `desktop/system-audio.js`, `desktop/windows-system-audio.js` |
| tune numbers (thresholds, timings) | `client/src/config/index.ts` |
| change the window, picker, configuration | `desktop/electron-main.js` |
| change rooms, authentication, ICE | `server/server.js` |
| create/adjust a bot, gateway, contract | `server/bots/` (contract in `server/bots/README.md`) |
| change the look of a screen | the `.css` next to the component, in `client/src/features/` |

### CSS

There is no central component stylesheet. Each owning component imports its own
file next to it (for example `features/chat/ChatDrawer.css` is imported by
`ChatDrawer.tsx`), and the top of each file says who owns it. Only these are
global:

- `client/src/styles/base.css` — colors, typography and the shell layout;
- `client/src/styles/scrollbars.css` — scrollbars;
- `client/src/styles/actions.css` — `.link-button`, used by three features.

Global CSS enters before App in `main.tsx`; component CSS comes after. When a
rule needs to beat another without depending on that order (for example the
width of `.modal.modal--cargos` over `.modal`), the selector is already born
with the necessary specificity.
