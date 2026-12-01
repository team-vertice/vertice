# Vértice server

WebSocket signaling, rooms with permissions, chat, effects and client delivery.
**The server does not relay media**: audio and video travel directly from one
browser to another (WebRTC mesh), and only offer, answer and candidate messages
leave the server. `server/package.json` lists only what must exist on the host
(`ws`, `kysely`, `pg`, `minio`, `jose`) and requires Node 22.5+.

```
server/
├── server.js        ENTRYPOINT — this is what `node server.js` runs
├── package.json     hosting dependencies (npm install --omit=dev)
├── chat/            messages, attachments, link previews, retention
├── effects/         sound effects panel
├── accounts/        accounts, JWT, Google, guests, roles, identity, policies
├── rooms/           room persistence, groups and permission inheritance
├── config/          local/server mode resolution (accounts.js)
├── admin/           admin panel (Basic auth, separate port)
└── *.test.js        unit and integration tests (node --test)
```

## How the pieces fit together

`server.js` owns the room map, sockets and presence. The modules below it do not
import one another: they receive **ports** (functions) and return hooks. That is
what makes each one testable without starting the server.

- `chat/` receives the `rooms` port (`salaDe`, `membros`, `enviar`, …) plus
  `podeAcessar`, `podeConversar`, `podeModerar`, `podeFixar` and the `mencionar`
  hook (used to notify mentioned people, in any room).
- `effects/` receives the same permission idea (`podeRemover`, `podeAdicionar`).
- `accounts/` knows only the `conexoes` port (`enviar`, `todos`, `aoDeslogar`,
  `aoTrocarNome`, `anunciarSalas`, `anunciarSalasPara`) and returns `aoMensagem`,
  `pode`, `socketPorAcesso`, `cargoPrincipalDe`, `perfisDasContas` and
  `membrosPublicos`. It only exists in published mode.
- `rooms/` stores what must survive a restart: rooms, the group layout and the
  `herda_grupo` column. Permission resolution itself (`inheritance.js`,
  `groups.js`) is pure.
- `bots/` (`server/bots/`) is the only module that speaks WebSocket on its own:
  the `/bots/gateway` upgrade is routed to it before signaling. It receives
  `accounts` (so a bot login cannot collide with a person), `chat` (the bot reads
  and writes through it), `resolverSala` and `iceServers`; it returns `aoHttp`
  (`/api/bots/*`), `aoUpgrade`, `servico` (token, session, discovery) and
  `perfilDe`. The full contract is in `bots/README.md`.
- `admin/` starts on its own port and does not share a session with the app. The
  **Bots** tab is the only way to create a bot: the token is shown there once.

The bot contract is served **on the admin port** (not the public one):
`GET /api/bots/docs` (reference), `/api/bots/openapi.json` and
`/api/bots/asyncapi.json`, behind the panel's Basic auth. The **Bots** tab already
has the links. The same documents are versioned in `bots/openapi.json` and
`bots/asyncapi.json`, generated from `bots/specification/` with `npm run spec:bots`
— that is what the SDK consumes in CI.

## Running

```bash
node server.js                        # port 8080, client in ../client/dist
PORT=9000 node server.js              # another port
node --env-file=../.env server.js     # like `pnpm start:deploy`
```

Without `DATABASE_URL`, the server runs in **local mode**: accounts in memory,
no JWT and no roles. With `DATABASE_URL` (Postgres) it enters **published mode**:
accounts, roles, rooms and chat in the database. `VERTICE_AUTH=local|servidor`
forces one of the two.

Most-used variables (the full commented list is in `../.env.example`):

| Variable | Purpose |
| --- | --- |
| `PORT`, `HTTPS_KEY`, `HTTPS_CERT` | port and direct TLS (no proxy) |
| `VERTICE_CLIENT_DIR` | client folder, when it is not next to the server |
| `ICE_SERVERS_JSON` / `TURN_URL`+`TURN_USER`+`TURN_PASSWORD` | STUN/TURN handed to the browser |
| `CLOUDFLARE_TURN_KEY_ID` + `CLOUDFLARE_TURN_API_TOKEN` | temporary TURN credentials |
| `DATABASE_URL`, `VERTICE_JWT_SEGREDO`, `GOOGLE_CLIENT_ID` | published mode |
| `VERTICE_DONO`, `VERTICE_CONVIDADOS`, `VERTICE_SENHA_MINIMA` | login |
| `VERTICE_ACESSO_MIN`, `VERTICE_REFRESH_DIAS`, `VERTICE_CONVIDADO_HORAS` | sessions |
| `VERTICE_TROCAR_USUARIO_DIAS` | interval between login changes (30; `0` = free) |
| `VERTICE_CHAT_DIAS`, `VERTICE_CHAT_MAX_MB`, `VERTICE_CHAT_DADOS`, `VERTICE_CHAT_S3_*` | chat and attachments |
| `VERTICE_PING_MS`, `VERTICE_RETOMADA_MS` | heartbeat and seat-resume time |
| `VERTICE_ADMIN_PORT`, `VERTICE_ADMIN_SENHA`, `VERTICE_LOG_DIAS` | admin panel |
| `VERTICE_VPN_SECRET`, `VERTICE_VPN_RELAY`, `VERTICE_VPN_UDP`, `VERTICE_VPN_SUBNET` | virtual LAN: server key, relay URL, relay UDP endpoint and mesh /16 |

## Tests

```bash
pnpm test:server    # node --test in server/**/*.test.js (unit and integration)
pnpm test:admin     # node --test in server/admin
pnpm check          # JS syntax + client types
```

Unit tests use in-memory SQLite and fake ports; `*.integration.test.js` starts
the real server (`startVerticeServer`) with `VERTICE_AUTH=servidor` and talks
WebSocket like a client.

## Hosting package

`pnpm build:server` creates `dist/vertice-server-<version>.tar.gz` with
`server/server.js`, `server/package.json`, the live modules (`chat`, `effects`,
`admin`, `bots`, `accounts`, `config`, `rooms`) and `client/dist`. On the target:

```bash
tar xzf vertice-server-<version>.tar.gz
cd server && npm install --omit=dev && node server.js
```

## The `app/` + `features/` + `infrastructure/` + `shared/` tree is legacy

Those directories (and the `index.js` here) are leftovers from a reverted
refactor and **are not loaded by anything**: `node server.js`, the desktop app
and the tests use `server/server.js`. They have no handshake, password rooms,
chat or accounts, and are deliberately left out of the hosting package. Do not
add anything there — new code belongs in the matching module (`chat/`,
`accounts/`, `rooms/`, …) or in `server.js` itself.
