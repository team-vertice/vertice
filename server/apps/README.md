# Visual apps (phase 1)

Room activities run inside a sandboxed `<iframe>` on the client. The server
never executes app code: it only keeps the active session of each voice room,
relays opaque events and stores the host snapshot so late joiners (or a new
host) can resume.

## Session lifecycle

One active session per voice room. The server sends `app:session` to the room
whenever the host, participants or session change; a socket that joins or
resumes the room also receives the current `app:session` right after
`room-joined`/`resumed`.

| Client → server | What |
| --- | --- |
| `app:start { appId }` | Starts a built-in app; the sender becomes host. Fails with `active` if a session exists. |
| `app:join { sessionId }` | Enters the active session; receives `app:joined` with the current snapshot. |
| `app:leave { sessionId }` | Leaves; the session stays alive for the others and the host is migrated if needed. |
| `app:end { sessionId }` | Ends the session for everyone (host or room manager). |
| `app:message { sessionId, data }` | Relays an opaque JSON value to the other participants. |
| `app:snapshot { sessionId, data }` | Host only: replaces the snapshot broadcast to participants and sent to late joiners. |

| Server → client | What |
| --- | --- |
| `app:session { session \| null }` | Room-wide summary: `{ id, appId, hostId, hostName, participants: [{ id, name }] }`. |
| `app:joined { session, you, snapshot }` | Sent to the socket that started/joined; opens the app panel. |
| `app:left { sessionId }` | Acknowledgement for the socket that left. |
| `app:event { sessionId, from, data }` | Event relayed from another participant. |
| `app:snapshot { sessionId, snapshot }` | New snapshot from the host (or sent to the promoted host). |
| `app:error { code, appId?, sessionId? }` | `room`, `permission`, `unknownApp`, `active`, `missing`, `notJoined`, `full`, `rate`, `tooLarge`, `hostOnly`, `invalid`, `disabled`. |

The `usar_apps` room permission governs starting, joining and sending in an app.
Leaving is always allowed. A member removed from the room (or a socket whose
resume window expires) is removed from the session; if the host disappears, the
next participant becomes host and receives the last snapshot.

## Limits

Defined in `shared/apps.js`: 8 KiB per event, 32 KiB per snapshot, 30 messages
per second per socket (events and snapshots share the bucket), 16 participants
(and the app manifest's own `maxPlayers`).

## Sandbox and hosting

Built-in apps are static single-page HTML files in `client/public/apps/`.
The server serves `/apps/*` with a strict CSP (`connect-src 'none'`, inline
scripts/styles only, `frame-ancestors 'self'`, `nosniff`, restrictive
`Permissions-Policy`). The client renders the iframe with
`sandbox="allow-scripts"` only, so its origin is opaque: it cannot read the
parent DOM, cookies, localStorage, tokens, chat or microphone.

The iframe bridge uses a private `MessageChannel` transferred after the app
posts `{ type: "vertice-app:ready" }`. The parent sends `vertice-app:init`
(context + snapshot), then `vertice-app:context`, `vertice-app:snapshot` and
`vertice-app:event`. The app sends `vertice-app:send` and, when host,
`vertice-app:snapshot`.

## Adding an app in phase 1

1. Add the manifest entry to `BUILTIN_APPS` in `shared/apps.js`.
2. Add the static HTML to `client/public/apps/<id>/index.html` with the same
   CSP meta tag and the ready/init bridge handshake.
3. Add localized name/description/player labels in
   `shared/i18n/locales/{pt,en,es}/common.json` and map visuals in
   `client/src/features/apps/catalog.ts`.

The community catalog (packages, external origin, moderation) is phase 2.
