# Vértice bots — contract

This document is the boundary between the server and the SDK (`@vertice/bot-sdk`, a
separate project in `bot-service-sdk/`). Nothing here depends on SDK code: a bot
written by hand, with `curl` and a WebSocket, must be able to follow only what is
written here.

**Contract version:** `2026-11` · **gateway version:** `1`

## English names (since 2026-10)

The canonical names are English. The old Portuguese names are still accepted on
input and are still sent next to the English ones on output, so bots built
against the previous contract keep working.

| English | Old name |
|---|---|
| `message` action | `mensagem` |
| `buttons` action | `botoes` |
| `commands` action | `comandos` |
| `voice.join` / `voice.leave` / `voice.presence` | `voz.entrar` / `voz.sair` / `voz.presenca` |
| `room` | `sala` |
| `text` | `texto` |
| `name` | `nome` |
| `username` | `usuario` |
| `displayName` | `exibicao` |
| `author` / `authorId` / `authorIsBot` / `authorVoice` | `autor` / `autorId` / `autorBot` / `autorVoz` |
| `kind` | `tipo` |
| `createdAt` / `pinnedAt` / `pinnedBy` | `criadaEm` / `fixadaEm` / `fixadaPor` |
| `attachment` / `preview` | `arquivo` / `previa` |
| `channels` / `textChannels` / `voiceChannels` | `canais` / `canaisTexto` / `canaisVoz` |
| `listen` / `speak` / `prefix` | `escutar` / `falar` / `prefixo` |
| `contract` / `version` / `limits` | `contrato` / `versao` / `limites` |
| `messagesPerMinute` / `identifyPerMinute` / `sessionSeconds` | `mensagensPorMinuto` / `identifyPorMinuto` / `sessaoSegundos` |
| `session` / `expiresAt` | `sessao` / `expiraEm` |
| `error` / `code` / `message` | `erro` / `codigo` / `mensagem` |

**Available:** token, session, discovery, text gateway (`ready`,
`message.created`, `message.deleted`, `mensagem` action), message routes
(including **audio as a voice message**), **voice** (the bot joins the room as one
more mesh peer), **`@` mentions** (which cross the channel prefix), **incoming
webhook**, the admin panel, the **BOT** badge in the client, and **command
autocomplete** in the composer (the bot announces commands in `identify`).

## Closed room, password and group: the bot joins

The bot **is not limited by room rules**. It has the same pass as the Owner:
`@all: deny`, a `conta:<botId>` exception denying access, a room inheriting group
permissions, a password-protected room — all of that applies to people, not to it.

The rule is simple: **the token is what limits the bot**, that is, the channel
list the panel gave it. The server filters by that list on every event (only a
channel with `escutar` produces `message.created`; actions only in a channel with
`falar`; `voz.entrar` only in a room on the list), and the list applies
**immediately**, including to bots already connected: removing the room from
`canaisVoz` removes the bot from voice at once (`voice.left { code, motivo:
"acesso" }`, with the corresponding `peer.left` for those who stayed), removing
the text channel stops delivering messages, and removing an intent drops the
connection with `4003`.

Why: without this, every room with `@all: deny` would need a `conta:<botId>`
line — and forgetting it made the bot "disappear" only in that room, with nothing
in the panel explaining why. The price is that **room exceptions are not a way to
prune bots**: to do that, edit the list in the panel.

The implementation is `perfil.bot` in `podeNaSala` (the same shortcut used by
`dono` and `administrador`), and the password is ignored for a bot socket — it
has no way to type one. The synthetic profile (`{ id, usuario, exibicao, bot:
true, … }`) still appears normally in `sala:pessoas`, mentions and `autorVoz`.

## The published contract (so the SDK does not drift)

This README is the human-readable version. The machine version is published in
**two places**, with the same content:

1. **on the admin panel port** (the same as `VERTICE_ADMIN_PORT`, with the panel
   password — it is operations documentation, not bot API documentation);
2. **versioned in this repository**, in `openapi.json` and `asyncapi.json` — that
   is what the SDK consumes in CI, without depending on a running server.

| Address (panel port) | What |
| --- | --- |
| `GET /api/bots/docs` | readable reference for both (HTML, no CDN) |
| `GET /api/bots/openapi.json` | **OpenAPI 3.1** for HTTP (discovery, session, messages, webhook) |
| `GET /api/bots/asyncapi.json` | **AsyncAPI 3.1** for the gateway (`{op,t,d,s}`, events, actions, closes) |

The **Bots** tab in the panel has all three links ready. On the main server these
routes **do not exist**: `/api/bots/*` there is only the bot API (404 for
everything else).

The files in this folder are generated from `specification/`:

```bash
npm run spec:bots     # rewrites both .json files from server/bots/specification/
```

Validate both with the official tools (this is what the SDK CI should run):

```bash
npx --yes @redocly/cli lint --config server/bots/redocly.yaml server/bots/openapi.json
npx --yes @asyncapi/cli validate server/bots/asyncapi.json
```

**How synchronization is guaranteed.** `contract-api.test.js` compares the code
with the documents and fails when something diverges: a route in `policies.js`
without a path in OpenAPI, an event dispatched by the gateway without a message
in AsyncAPI (and the reverse), an op 4 action without `x-tipo`, a close code
different from `FECHAMENTOS`, a broken `$ref`, or a versioned `.json` out of sync
with the module. In other words: changing the gateway without updating the
specification **breaks the suite**.

**Versioning.** OpenAPI `info.version` is the contract version (`2026-11`);
AsyncAPI's is the gateway version (`1`). It only goes up when the change
**breaks** existing integrations — adding a field is compatible and does not
change the number.

## The model

A bot **is not an account**: it has its own table, its own token and a synthetic
profile (`{ id, usuario, exibicao, bot: true, cargos: [], permissoes: [] }`).
With that, it enters the same room rules as people — including `conta:<botId>` in
access exceptions — without appearing in member management.

- **Token** (`vtb_…`): generated in the panel, shown **once**, stored as SHA-256.
  One per bot, rotatable; rotating or revoking it drops open sessions.
- **Session** (HS256 JWT, audience `vertice:bot`, 15 min): what the SDK uses to
  open the gateway and call the API. The SDK renews it by exchanging the token
  again.
- **Channels**: a list of text channels (with `escutar`, `falar`, `prefixo`) and
  a list of allowed voice channels. In each list, `"*"` means **all** channels of
  that type — including those created later (see "Wildcard" below). The server
  **filters**: events only from channels with `escutar`; actions only in channels
  with `falar`; joining voice only in a channel on the list.
- **Intents**: `MESSAGES`, `MEMBERS`, `ROOMS`, `PRESENCE`. Requesting an intent
  the bot does not have closes the connection with `4003`.

## HTTP

All routes accept `Authorization: Bot <token>`; session routes also accept
`Authorization: Bearer <session>`.

### `GET /api/bots/gateway` — discovery

```json
{
  "contrato": "2026-11",
  "bot": { "id": "…", "usuario": "musica", "exibicao": "Música" },
  "gateway": {
    "versao": 1,
    "url": "wss://host/bots/gateway",
    "heartbeatMs": 30000
  },
  "canais": {
    "texto": [{ "code": "MUSICA", "nome": "Música", "escutar": true, "falar": true, "prefixo": "!" }],
    "voz": [{ "code": "MUSICA", "nome": "Música" }]
  },
  "intents": ["MESSAGES", "ROOMS"],
  "iceServers": [{ "urls": ["stun:stun.l.google.com:19302"] }],
  "limites": { "mensagensPorMinuto": 30, "identifyPorMinuto": 1, "sessaoSegundos": 900 }
}
```

### `POST /api/bots/session`

```json
{ "sessao": "eyJ…", "expiraEm": 1730000000000, "gateway": { "url": "wss://…", "heartbeatMs": 30000, "versao": 1 } }
```
Errors: `401` invalid/revoked token, `403` bot disabled, `429` too many starts.

### `GET /api/bots/me`
Resolved identity, channels and intents (for diagnostics).

### Wildcard: all channels of a type

`canaisTexto: [{ "code": "*", "falar": true, "escutar": true, "prefixo": "!" }]`
and `canaisVoz: ["*"]` allow **all** channels of that type. Rules:

- the **explicit channel wins** over the wildcard: you can allow everything and
  remove one channel (`{ "code": "MURAL", "falar": false }` next to `*`);
- it applies to rooms created **later**: the server resubscribes the bot when a
  text room is created, so it receives `message.created` from it without
  reconnecting;
- the prefix still applies: with `prefixo: "!"`, a message without `!` does not
  become an event — only `@bot` (mention) crosses it;
- the wildcard's `escutar`/`falar` are those of the item itself (you can "listen
  to everything and speak in nothing");
- in discovery, `canais.texto` lists the channels that exist **now** and keeps
  `*` at the end — it is what covers what does not exist yet;
- for **voice**, the rule on the other side is the same: `*` means "any room", so
  a code outside the list still works and the server checks it when joining. It
  is worth implementing it that way in your bot: discovery is a snapshot of the
  connection, and a room created later **is not in it**.

### Actions (phase 4)

All with `Authorization: Bot …` or `Bearer <session>`.

| Route | What |
| --- | --- |
| `POST /api/bots/channels/:code/messages` | `{ "content": "…" }` → `201 { mensagem }` |
| `POST /api/bots/channels/:code/messages` (audio) | **raw** body, `Content-Type: audio/wav` (or another), `X-Vertice-Nome`, `X-Vertice-Tipo: voz` → `201 { mensagem }` with `tipo: "voz"` and a signed `arquivo.url` |
| `GET /api/bots/channels/:code/messages?antesDe=` | `{ sala, mensagens, temMais }` |
| `DELETE /api/bots/messages/:id?canal=CODE` | only what the **bot itself** sent → `204` |

### Commands in autocomplete

`identify` (and `resume`) accept `comandos: [{ nome, descricao? }]` — up to 25,
name `[a-z0-9_-]{1,24}` (the prefix `!` does not go in the name) and description
up to 80 characters. Registering a command after connecting does not require
reconnecting: send `{ "op": 4, "d": { "tipo": "comandos", "comandos": [...] } }`
and the list is replaced.

What the server does with this is only advertising: it keeps the names while the
connection is up and answers `sala:comandos` to those in the room, so the client
composer can complete `!to` → `!tocar`. **The bot executes** — the server does
not interpret commands.

### Audio as a voice message

The body goes **raw** (no multipart), with the type in `Content-Type` and two
headers — the same design as chat uploads:

```bash
curl -X POST https://host/api/bots/channels/MURAL/messages   -H "Authorization: Bot vtb_…"   -H "Content-Type: audio/wav"   -H "X-Vertice-Nome: recado.wav"   -H "X-Vertice-Tipo: voz"   --data-binary @recado.wav
```

Response: `201 { mensagem }` with `tipo: "voz"` and `arquivo: { nome, mime,
 tamanho, url }` (signed URL, which the client's `<audio>` uses directly).
`X-Vertice-Tipo: voz` is what makes the item appear as a voice message; without
it, it becomes a regular attachment. The size limit is the chat's
(`VERTICE_CHAT_MAX_MB`, 100 MB by default) and the per-minute message cap applies
equally.

### `sala:comandos` (client protocol, not bot)

```json
{ "type": "sala:comandos", "code": "MURAL" }
→ { "type": "sala:comandos", "code": "MURAL", "bots": [{ "id", "usuario", "exibicao", "prefixo": "!", "comandos": [{ "nome", "descricao" }] }] }
```

Only a bot that **writes** to the channel (`falar`), with a connected gateway and
at least one announced command, is included. A bot that only listens to the room
does not appear.

### Incoming webhook (without a running process)

`POST /api/bots/webhook/<secret>?canal=CODE` — the secret goes in the URL, as in
Slack and Discord: it is the credential, so there is no bot header. Body: plain
text (`curl --data "hi"`) or `{ "content": "…" }`; response `201 { mensagem }`,
identical to the authenticated route.

- The secret (`vtw_…`) is generated in the panel (Bots tab → **Create webhook**)
  and shown **once**; the database stores only the SHA-256. Generating another
  invalidates the previous one.
- Channel rules apply equally: it must exist and have `falar`; `escutar` does not
  matter here.
- A disabled bot disables the webhook. **Rotating the gateway token does not
  affect it** — they are separate credentials (one for the bot to connect,
  another for someone to publish on its behalf).
- Same burst of 30 messages per minute.

```bash
curl -X POST "https://host/api/bots/webhook/vtw_…?canal=MURAL" --data "deploy green"
```

## Gateway — `wss://host/bots/gateway`

One connection per bot, identified by the session. It is the **only** real-time
path: HTTP is for discovery, opening a session and publishing on demand; events
(messages, mentions, voice) only arrive here.

```
server                                     bot
   │  hello   {op:10, d:{heartbeatMs, versao}}  │   (on open, always)
   │ ◄───────────────────────────────────────── │
   │  identify {op:2, d:{sessao, intents, comandos}}   │
   │ ─────────────────────────────────────────► │
   │  ready    {op:0, t:"ready", s:1, d:{canais, ouvindo, comandos, iceServers}} │
   │ ◄───────────────────────────────────────── │
   │                                            │
   │  ◄─ heartbeat {op:1, d:<last s>}            │  every heartbeatMs
   │  ─ heartbeat_ack {op:11} ─────────────────► │
   │                                            │
   │  ─ dispatch {op:0, t, s} ─────────────────► │  message.created, mention, voice.*, error
   │  ◄─ action {op:4, d:{tipo, …}} ───────────── │  mensagem, comandos, voz.entrar/sair, voice.signal
```

Envelope: `{ op, t, d, s }` — `t` and `s` only exist in `dispatch` (op 0).

| op | Name | Direction | Content |
| --- | --- | --- | --- |
| 10 | `hello` | server → bot | `{ heartbeatMs, versao }` |
| 2 | `identify` | bot → server | `{ sessao, intents: ["MESSAGES"], comandos: [{ nome, descricao }] }` |
| 0 | `dispatch` | server → bot | `t` = event name, `s` = sequence |
| 1 | `heartbeat` | bot → server | `s` of the last received sequence |
| 11 | `heartbeat_ack` | server → bot | `null` |
| 6 | `resume` | bot → server | `{ sessao, seq, comandos? }` |
| 4 | `action` | bot → server | `{ tipo, … }` (see "Actions") |

**States and rules.**

- Before `identify`, only `hello` happens. Any other op closes with `4001`.
- `identify` with an expired session closes with `4002`; with a rejected
  token/disabled bot, `4001`; requesting an intent the panel did not grant,
  `4003`; repeating `identify` on the same connection, `4005`.
- **One connection per bot**: identifying again drops the previous one with
  `4000`. The SDK treats this as final (does not reconnect) — two processes with
  the same token would fight forever.
- With nothing from the bot for **90 s** (three heartbeats), the server closes
  with `4009`.
- Rotating/revoking the token or disabling the bot closes with `4009`
  **immediately**.
- The sequence (`s`) is per bot, not per connection: that is what `resume` uses.

Events (`op 0`):

```json
{ "op": 0, "s": 7, "t": "ready",            "d": { "bot": {…}, "canais": {…}, "intents": […], "ouvindo": ["MURAL"], "iceServers": […], "sessao": "…" } }
{ "op": 0, "s": 8, "t": "message.created",  "d": { "id", "sala", "autor", "autorId", "autorBot", "autorVoz": { "code", "nome" } | null, "tipo", "texto", "criadaEm", "arquivo": { "nome", "mime", "tamanho", "url" } } }
{ "op": 0, "s": 9, "t": "message.deleted",  "d": { "id", "sala" } }
{ "op": 0, "s": 10, "t": "voice.joined",    "d": { "code", "nome", "eu": "bot:<id>", "peers": [{ "id", "nome", "bot" }] } }
{ "op": 0, "s": 11, "t": "voice.left",      "d": { "code", "motivo": "pedido" } }
{ "op": 0, "s": 12, "t": "voice.signal",    "d": { "de", "signal": { "type", … } } }
{ "op": 0, "s": 13, "t": "voice.peer.joined", "d": { "id", "nome", "bot" } }
{ "op": 0, "s": 14, "t": "voice.peer.left",   "d": { "id" } }
{ "op": 0, "s": 15, "t": "mention",         "d": { "id", "sala", "autor", "autorId", "autorBot", "autorVoz": { "code", "nome" } | null, "tipo", "texto", "criadaEm" } }
{ "op": 0, "s": 16, "t": "error",           "d": { "codigo": "canal|intent|limite|chat|acao|voz", "mensagem": "…" } }
```

`error` does not close the connection: it is a refused action (channel out of
scope, missing intent, burst exceeded, chat refusing). Closing is only for what
prevents continuing (see the codes at the end).

The bot's own `message.created` also arrives: filtering by `autorBot` (and by
`autorId`) is what prevents a response loop.

**`mention`** is the "someone called me" channel. It arrives when someone writes
`@login` or `@display name` (case- and accent-insensitive) and the bot has the
channel with `escutar`. Two rules worth knowing:

- **it crosses the prefix**: in a channel with `prefixo: "!"`, `message.created`
  only arrives for what starts with `!`; `@bot` arrives anyway;
- **it is additive**: if the message has a prefix *and* a mention, both events
  arrive with the same `id` — treat `mention` as a notice, not as a second
  message.

The bot does not receive `mention` from its own messages.

**`autorVoz`** comes in `message.created` and `mention`: it is the **voice** room
the author is in **at that moment** (`null` = not in voice). It serves the
classic case of `!play` written from inside a call — the bot already knows where
to join, without asking:

```ts
bot.command("tocar", async ({ mensagem, responder }) => {
  const sala = mensagem.autorVoz?.code ?? "PATIO";
  await voz.entrar(sala);
  await responder(`no ar em ${sala}`);
});
```

It is a snapshot of the message instant, not history: the history route does not
include this field (it is not stored). Guests are also resolved — by name.


### Actions (op 4)

Same channel, no HTTP — this is how the bot responds and joins voice:

```json
{ "op": 4, "d": { "tipo": "mensagem", "code": "MUSICA", "texto": "oi" } }
{ "op": 4, "d": { "tipo": "comandos", "comandos": [{ "nome": "tocar" }] } }
{ "op": 4, "d": { "tipo": "botoes", "botoes": [{ "action": "tocar", "Icone": "<svg…>", "actionText": "Tocar" }] } }
{ "op": 4, "d": { "tipo": "voz.entrar", "code": "MUSICA" } }
{ "op": 4, "d": { "tipo": "voz.sair" } }
{ "op": 4, "d": { "tipo": "voz.presenca", "transmitindo": true } }
{ "op": 4, "d": { "tipo": "voice.signal", "para": "idDoPeer", "signal": { "type": "offer", "sdp": "…" } } }
```

| `tipo` | Fields | When |
| --- | --- | --- |
| `mensagem` | `code`, `texto` | publishes to the channel (same rules as HTTP, including the burst limit) |
| `comandos` | `comandos: [{ nome, descricao }]` | replaces the announced list without reconnecting |
| `botoes` | `botoes: [{ action, Icone?, texto?, actionText?, styles? }]` | replaces the card buttons (see "Buttons on the bot card") |
| `voz.entrar` | `code` | joins the voice room (the bot becomes one more mesh peer) |
| `voz.sair` | — | leaves the voice room |
| `voz.presenca` | `transmitindo: boolean` | announces video streaming (see "Video") |
| `voice.signal` | `para`, `signal` | relays an offer/answer/candidate to a peer in the same room |

A refused action responds with `error` (op 0) and does **not** close the
connection — closing is only for the codes below. The exception is sending an
action without identifying: `4001`.

Closes the connection with: `4000` another connection from the same bot took over
· `4001` rejected token (or disabled bot) · `4002` expired session (exchange the
token) · `4003` intent not allowed · `4005` repeated identify · `4009` session
ended (token rotated/revoked, bot disabled) or missed heartbeat.

On reconnect, `resume` with `{ sessao, seq }` resends what came after that
sequence (the last 200); without `seq`, the server sends `ready` again.

## Buttons on the bot card

The bot can put buttons under its own name on the voice stage. It announces the
list in `identify` (`botoes`) and replaces it whenever it wants with the `botoes`
action — the change applies immediately: everyone in the room receives
`peer-updated` with the new list.

```json
[
  { "action": "tocar", "Icone": "<svg viewBox=\"0 0 24 24\">…</svg>", "actionText": "Tocar",
    "styles": "background:#1f2937;color:#c7f277" },
  {
    "texto": "[a1] texto exemplo que vai dentro [a2] de um pop [a3]",
    "Icone": "<svg …>",
    "label": "Pedir música",
    "actions": {
      "a1": { "action": "pedir", "Icone": "<svg …>", "actionText": "Pedir" },
      "a2": { "action": "fechar", "actionText": "Fechar", "styles": "border-color:#ef806b" },
      "a3": { "action": "abrir", "Icone": "<svg …>" }
    }
  }
]
```

Two formats in the same array:

- **icon**: `{ action, Icone, actionText?, styles? }` — a round button on the
  card's bottom row, and clicking it triggers the `action` directly;
- **text**: `{ texto, actions }` — the card shows the `texto` (each `[key]`
  appears as the action label, as a hint) and the **popup** repeats the same
  text, replacing each `[key]` with the **button** for that key. The action is
  triggered in the popup, each key with its own.

`Icone` and `label` on the text item change **what appears on the card**: icon
only (round button), label only (pill), both together, or neither — then the card
shows the `texto` with the keys as hints. In all cases, clicking opens the popup,
which is always the full `texto` with buttons in place of the keys.

The key is compared **case-insensitively, without accents and without extra
spaces**: `[Abrir Música]`, `[abrir musica]` and `[ ABRIR MÚSICA ]` match the
same key in `actions`. A repeated action **within the text** is allowed (two keys
can trigger the same `action`); what cannot repeat is the icon item, which is one
per action.

Limits and defense (`limparBotoes` in `contract.js`): up to 24 buttons, `action`
unique across the whole bot (`[a-z0-9_.-]{1,32}`) — including among `actions`
keys, because `action` identifies the button on click — `texto` up to **5000**
characters (line breaks preserved, the popup scrolls internally) with at most 3
valid keys, `actions` up to 6 entries, `actionText` up to 24, and each action must
show something (**icon or label**): without that the item (or the key) is
discarded. A key marked in the text without an entry in `actions` remains text,
with the brackets.

In `styles` (object **or** string, `"background:#111;color:#fff"`), `url()`,
`expression` and `javascript:` are not allowed. `Icone` only passes if it is
`<svg …>`, short and without `<script`, `on*=`, `<foreignObject` or an external
`href` — and the client still sanitizes it before it becomes DOM.

**The click.** The client sends `{ "type":"bot:acao", "bot", "sala", "action" }`.
The server requires the clicker to be **in the bot's room** (and with `acessar`)
and the action to be in the current list; then it delivers to the bot:

```json
{ "op": 0, "t": "interaction.created", "s": 12, "d": {
  "id": "int_…", "sala": "PATIO", "action": "tocar", "actionText": "Tocar",
  "texto": null, "autor": "maicon", "autorId": "…",
  "autorVoz": { "code": "PATIO", "nome": "Pátio" } } }
```

The clicker receives `bot:acao:resultado` with `ok` and, on failure, the reason
(bot offline, action it no longer has, wrong room). The bot does not need to
respond: if it wants to speak, it is `mensagem` as usual.

## Voice: the bot is one more mesh peer

The server does **not** mix audio: it relays `signal` (offer, answer, candidate)
between sockets in the same room. The bot follows the same contract as clients
(`client/src/lib/webrtc/peers.ts`):

1. **Joining is an explicit request** (`voz.entrar`, only in a channel allowed in
   the panel); leaving is `voz.sair` — and the gateway dropping also frees the
   slot. `voice.joined` brings `eu` (the bot id in the room) and who was already
   there; `voice.peer.joined/left` report arrivals and departures after that.
2. **Fixed layout:** `audio[0]` = microphone (where the bot speaks), `audio[1]` =
   stream audio, `video[0]` = screen. The bot uses `audio[0]` and, when
   streaming, also `video[0]` (see "Video" below).
3. **The offerer creates the transceivers** — all three, `sendrecv`. **The
   answerer** uses those in the received SDP and forces `sendrecv` before
   attaching the track.
4. **The joiner offers to everyone**; on a crossed offer, the lexicographically
   smaller id rolls back and the larger one ignores it.

**The sequence, from the bot's point of view:**

1. `{ op:4, d:{ tipo:"voz.entrar", code } }` → `voice.joined` with `eu` and
   `peers`.
2. For **each** peer in `peers`, create the connection and send `voice.signal`
   with `{ type:"offer", sdp }`.
3. Receive `voice.signal` from each peer: `offer` → respond with `answer`;
   `answer` → finish negotiation; `candidate` → `addIceCandidate`.
4. `voice.peer.joined` when someone joins later — offer to them too (on a
   crossed offer, the larger id ignores it).
5. `voice.sair` (or the gateway dropping) → `voice.left` for the requester and
   `peer-left` for the rest of the room.

ICE comes from `ready` (`iceServers`): without TURN, two restricted networks
cannot reach each other. The bot sends one copy per participant — it is a mesh,
not an SFU.

## Video: the m-line already exists, announcing is mandatory

The bot's video follows the same path as voice — peer-to-peer media, the server
only relays `voice.signal`. `video[0]` is already negotiated from the first offer
(without a track, it sends nothing), so publishing does **not** need a new
m-line:

1. the bot puts the track in `video[0]` and sends `{ op:4, d:{
   tipo:"voz.presenca", transmitindo:true } }`;
2. the server stores it in `socket.presence` and notifies the room
   (`peer-updated`) and the sidebar (`rooms`) — it is the same path as people's
   `presence` message;
3. the client builds the video panel **only from presence**
   (`client/src/lib/webrtc/stage.ts`): a track without an announcement arrives
   and does not appear;
4. to stop: `transmitindo:false` (and the track leaves the m-line).

`voz.presenca` outside a voice room responds with `error` (does not close the
connection). Joining the room again resets presence: if the bot was already
streaming, announce again after `voice.joined` — the SDK does this on its own in
`voz.transmitir(...)`.

What the server **does not** do: count frames, measure bandwidth, record,
transcode. One video copy per participant is the mesh — a full room calls for low
resolution.

**Media policy: the bot publishes, it does not consume.** It is deaf and blind to
people — it never receives a microphone, screen audio or anyone's screen:

| m-line | bot sends | bot receives |
| --- | --- | --- |
| `audio[0]` microphone | ✅ (`sendonly`) | ❌ |
| `audio[1]` screen audio | ❌ (`inactive`) | ❌ |
| `video[0]` screen | ✅ when streaming | ❌ |

The bot writes this in the **offer and the answer**, and the SDP is authoritative:
the sharer adjusts the other side and sends nothing to it. On the other end, the
client does the same on its own (`direcaoDoPar` in
`client/src/lib/webrtc/peers.ts`): with a **bot** peer, all three m-lines become
`recvonly` and no local track is attached — so even a bot that asks for
`sendrecv` receives no audio or screen. The SDK's `aoReceberTrack` still exists
for compatibility, but is not called.

## What the bot can never do

Join outside allowed channels, speak in a channel without `falar`, delete someone
else's message, manage a room, receive a role or appear in member management.
