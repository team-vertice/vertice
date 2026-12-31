# Visual apps

Room activities run inside a sandboxed `<iframe>` on the client. The server
never executes app code: it only keeps the active sessions, relays opaque
events and stores host snapshots. Built-in apps ship with the client; community
apps are uploaded as ZIP packages and approved before appearing in the catalog.

## Session lifecycle

A voice room can host several games at the same time, including several
independent sessions of the same app (for example two Quiz tables and one
Tic-Tac-Toe running together). Each session has its own host, participants,
relay and snapshot. A member participates in at most one session at a time:
joining or starting another game leaves the previous one (with host migration
if needed).

The server broadcasts `app:sessions` with the complete list whenever anything
changes; a socket that joins or resumes the room receives the same list right
after `room-joined`/`resumed`.

| Client → server | What |
| --- | --- |
| `app:start { appId }` | Starts a built-in app in a new session (even if the same app already has another session in the room); fails with `roomFull` at the per-room limit. The sender becomes host. |
| `app:join { sessionId }` | Enters a session; leaves any other session of the same room, then receives `app:joined` with the current snapshot. |
| `app:leave { sessionId }` | Leaves; the session stays alive for the others and the host is migrated if needed. |
| `app:end { sessionId }` | Ends that session for everyone (host or room manager). |
| `app:message { sessionId, data }` | Relays an opaque JSON value to the other participants of that session. |
| `app:snapshot { sessionId, data }` | Host only: replaces that session's snapshot, broadcast to its participants and sent to late joiners. |

| Server → client | What |
| --- | --- |
| `app:sessions { sessions }` | Complete list of active sessions: `{ id, appId, hostId, hostName, participants: [{ id, name }] }`. |
| `app:joined { session, you, snapshot }` | Sent to the socket that started/joined; opens the app panel. |
| `app:event { sessionId, from, data }` | Event relayed from another participant of that session. |
| `app:snapshot { sessionId, snapshot }` | New snapshot from the session host (or sent to the promoted host). |
| `app:error { code, appId?, sessionId? }` | `room`, `permission`, `unknownApp`, `missing`, `notJoined`, `full`, `roomFull`, `rate`, `tooLarge`, `hostOnly`, `invalid`, `disabled`. |

The `usar_apps` room permission governs starting, joining and sending in an app.
Leaving is always allowed. A member removed from the room (or a socket whose
resume window expires) is removed from every session in that room; if a host
disappears, the next participant becomes host and receives the last snapshot.

## Limits

Defined in `shared/apps.js`: 8 KiB per event, 32 KiB per snapshot, 30 messages
per second per socket (events and snapshots share the bucket), 16 participants
(and the app manifest's own `maxPlayers`) and 8 active sessions per room.

## Sandbox and hosting

Built-in apps are static HTML files in `client/public/apps/` served under
`/apps/*`. Community packages are stored in the server data folder
(`apps/catalog.json` and `apps/files/<token>/`) and served under
`/community-apps/<id>/<token>/...`.

Both use the same strict headers: `connect-src 'none'`, `frame-ancestors
'self'`, `nosniff`, restrictive `Permissions-Policy` and `default-src 'none'`.
Built-in and community HTML may use inline scripts/styles; community packages
may also load their own packaged CSS, JS, images, fonts and media through
`'self'`. The client renders the iframe with `sandbox="allow-scripts"` only,
so its origin is opaque: it cannot read the parent DOM, cookies, localStorage,
tokens, chat or microphone, and it has no network access.

The iframe bridge uses a private `MessageChannel` transferred after the app
posts `{ type: "vertice-app:ready" }`. The parent sends `vertice-app:init`
(context + snapshot), then `vertice-app:context`, `vertice-app:snapshot` and
`vertice-app:event`. The app sends `vertice-app:send` and, when host,
`vertice-app:snapshot`.

## Community packages (phase 2)

A package is a ZIP (up to 4 MB compressed, 8 MB uncompressed, 100 files, 2 MB
per file) with `vertice-app.json` at the root:

```json
{
  "format": "vertice-app",
  "id": "minha-trivia",
  "name": "Minha Trivia",
  "description": "Perguntas para a sala",
  "version": "1.0.0",
  "entry": "index.html",
  "icon": "🎯",
  "color": "#f0c674",
  "minPlayers": 1,
  "maxPlayers": 8,
  "permissions": ["room.participants", "session.sync"]
}
```

- `id`: lowercase slug (2–32 chars, letters/numbers/hyphen), cannot reuse a
  built-in id.
- `entry`: an `.html` file inside the ZIP. Relative packaged assets resolve
  under `/community-apps/<id>/<token>/`, and the same ready/init bridge is used.
- Allowed files: HTML, JS/MJS, CSS, JSON, TXT/MD, SVG/PNG/JPEG/GIF/WebP/AVIF/ICO,
  WOFF/WOFF2/TTF/OTF, MP3/OGG/WAV, WebM/MP4. Paths are normalized and traversal
  is rejected.

### HTTP routes

| Route | What |
| --- | --- |
| `GET /api/apps` | Public catalog: built-ins plus approved community apps. Sent over WebSocket as `app:catalog` at handshake and whenever the public catalog changes. |
| `POST /api/apps` | Authenticated account uploads a ZIP body (`application/zip`). Creates a pending submission; Owner/Administrator or `gerenciar_apps` uploads publish immediately. Local/desktop mode accepts the host machine and publishes immediately. |
| `GET /api/apps/submissions` | Authenticated: own pending submissions, or all pending/managed apps for a moderator. |
| `POST /api/apps/:id/approve` | Moderator approves the pending version (replacing any previous published version). |
| `POST /api/apps/:id/reject` | Moderator rejects the pending version. |
| `PATCH /api/apps/:id` | Moderator disables (`{"disabled":true}`) or re-enables a published app. Disabling ends active sessions of that app. |
| `DELETE /api/apps/:id` | Moderator removes the app and its files, ending active sessions. |

The global role permission `gerenciar_apps` can be granted to moderators in
addition to the Owner/Administrator. Users submit through the Central de
Aplicativos ("Enviar app (.zip)"), where moderators also approve, reject,
disable or remove packages. Disabled/replaced package files are not served and
old version folders are cleaned up.

## Adding a built-in app

1. Add the manifest entry to `BUILTIN_APPS` in `shared/apps.js`.
2. Add the static HTML to `client/public/apps/<id>/index.html` with the same
   CSP meta tag and the ready/init bridge handshake.
3. Add localized name/description/player labels in
   `shared/i18n/locales/{pt,en,es}/common.json` and map visuals in
   `client/src/features/apps/catalog.ts`.

Participants in an activity get the controller icon in the presence indicators;
hovering/focusing it shows the app name and a button to join that game.
