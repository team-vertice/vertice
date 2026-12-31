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
├── releases.js      cached proxy for release notes (/api/releases)
├── identity.js      editable server name/icon
├── host-identity.js signed server identity for central links
├── central-*.js     central account linking/authorization flow
├── chat/            messages, attachments, link previews, retention
├── effects/         sound effects panel
├── home/            editable home screen content and media
├── themes/          event/account themes and official catalogue
├── uploads/         upload sanitization
├── accounts/        accounts, JWT, Google, guests, roles, identity, policies
├── rooms/           room persistence, groups and permission inheritance
├── config/          local/server mode resolution and language
├── admin/           admin panel (Basic auth, separate port)
├── developer/       developer panel (server accounts, separate port)
├── apps/            visual room apps, packages, catalog and official proxy
├── bots/            bot contract, gateway, webhooks and repository
├── vpn/             virtual LAN network/credentials per room
├── logger.js        structured server log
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
  Its **Servidor** tab shows the installed version and update availability
  (Watchtower `/v1/check`, with version comparison fallback) and triggers
  `/v1/update` on the internal sidecar.
- `releases.js` caches the public release list and embeds `info-release.yml`
  for `GET /api/releases`; the optional `VERTICE_GITHUB_TOKEN` raises the GitHub
  API limit. `home/` and `themes/` expose their own public routes.

The bot contract is served **on the admin port** (not the public one):
`GET /api/bots/docs` (reference), `/api/bots/openapi.json` and
`/api/bots/asyncapi.json`, behind the panel's Basic auth. The **Bots** tab already
has the links. The same documents are versioned in `bots/openapi.json` and
`bots/asyncapi.json`, generated from `bots/specification/` with `npm run spec:bots`
— that is what the SDK consumes in CI.

## Running

```bash
node server.js                        # port 8081, client in ../client/dist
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
| `VERTICE_DEVELOPER_PORT`, `VERTICE_DEVELOPER_HOST`, `VERTICE_DEVELOPER_HOSTS` | developer panel (deploy mode, same server accounts) |
| `VERTICE_UPDATE_URL`, `VERTICE_UPDATE_TOKEN`, `VERTICE_IMAGE_TAG` | Watchtower sidecar update check/button and pulled image tag |
| `VERTICE_GITHUB_TOKEN`, `VERTICE_RELEASES_TTL_MS` | optional token/TTL for the `/api/releases` proxy cache |
| `VERTICE_VPN_SECRET`, `VERTICE_VPN_RELAY`, `VERTICE_VPN_UDP`, `VERTICE_VPN_SUBNET` | virtual LAN: server key, relay URL, relay UDP endpoint and mesh /16 |
| `VERTICE_NOME` | name shown in the signed host identity |
| `VERTICE_OFFICIAL_PROVIDER_URL` | official provider base URL used for central account login/linking, the official themes/apps catalogs and the trusted issuer origin (default `https://vertice.devcesar.com`) |
| `VERTICE_IS_OFFICIAL_SERVER` | `1`/`0` forces the official-server role; empty derives it by matching the request's public origin with `VERTICE_OFFICIAL_PROVIDER_URL` |
| `VERTICE_CENTRAL_URL`, `VERTICE_OFFICIAL_THEMES_URL`, `VERTICE_OFFICIAL_APPS_URL` | advanced overrides when those services live on different origins |
| `VERTICE_CENTRAL_ISSUERS` | comma-separated origins allowed to issue central account links; empty trusts only the central provider origin |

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
`server/server.js`, `server/package.json`, the live root modules
(`releases.js`, `identity.js`, `host-identity.js`, `central-*.js`, `logger.js`,
`repository-utils.js`, etc.), the live directories (`chat`, `effects`, `admin`,
`bots`, `accounts`, `config`, `home`, `rooms`, `themes`, `uploads`, `vpn`),
`shared/` and `client/dist`. Desktop code and tests are left out. On the target
(Node 22.5+):

```bash
tar xzf vertice-server-<version>.tar.gz
cd server && npm install --omit=dev && node server.js
```

For Docker/Portainer deployments, `docker-compose.yml` builds from the
`Dockerfile` (or uses the multi-arch GHCR image `ghcr.io/team-vertice/vertice-server`).
The release tarball is for manual hosting without Docker; it is not used by the
admin panel updater.

