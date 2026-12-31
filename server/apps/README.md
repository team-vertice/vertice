# Visual apps

Room activities run inside a sandboxed `<iframe>` on the client. The server
never executes app code: it keeps active sessions, relays opaque events, stores
host snapshots and manages the app catalog/packages.

## Session lifecycle

A voice room can host several games at the same time, including several
independent sessions of the same app (up to `APP_LIMITS.maxSessionsPerRoom`).
Each session has its own host, participants, relay and snapshot. A member
participates in at most one session at a time. The server broadcasts
`app:sessions` with the complete list whenever anything changes.

| Client → server | What |
| --- | --- |
| `app:start { appId }` | Starts an app available on this server (built-in, local approved, or cached official provider app) in a new session. |
| `app:join { sessionId }` | Enters a session; leaves any other session in the room. |
| `app:leave { sessionId }` | Leaves; the session stays alive and host migrates if needed. |
| `app:end { sessionId }` | Ends that session for everyone (host or room manager). |
| `app:message { sessionId, data }` | Relays an opaque JSON value to the other participants. |
| `app:snapshot { sessionId, data }` | Host only: replaces the snapshot for late joiners and host migration. |

Limits in `shared/apps.js`: 8 KiB per event, 32 KiB per snapshot, 30 messages
per second per socket, 16 participants, 8 active sessions per room.

## Modes and catalog tabs

When any app is started or joined in a room, the server records its recent
usage (`GET /api/apps/recent`, persisted in `catalog.json`). The App Center then
shows a **Recentes** tab first, listing the apps used most recently on that
server (newest first, deduplicated; unavailable/suspended apps are omitted).
The name search and star filter also apply to the recent list.

The App Center modal changes by server mode:

- **Local/desktop mode** (`VERTICE_AUTH=local` / no accounts):
  1. **Do servidor**: built-in apps + locally published apps, with inline ZIP
     upload by the host and disable/enable/delete management.
  2. **Oficial**: read-only official provider catalog split into **Do servidor
     oficial** and **Da comunidade oficial**.
- **Deploy/server mode** (accounts enabled):
  1. **Do servidor**: built-in apps + apps published by the server Owner/Admin
     (`scope: "server"`).
  2. **Comunidade**: third-party developer apps approved on this server
     (`scope: "community"`).
  3. **Oficial**: only shown when this is not the official server; read-only
     sections **Do servidor oficial** and **Da comunidade oficial** coming from
     the official provider (`VERTICE_OFFICIAL_APPS_URL` /
     `VERTICE_OFFICIAL_PROVIDER_URL`, default `https://vertice.devcesar.com`).

In deploy mode the App Center has no upload or moderation controls: all app
publishing/update/removal goes through the **developer panel**.

The main server exposes `GET /api/apps` (local catalog, also pushed as
`app:catalog` over WebSocket) and `GET /api/apps/official`. The latter returns
this server's own split catalog when the request is on the official server, or
proxies/caches the official provider catalog on other deployments. Official
provider apps are started by the local server using the cached manifest; their
files are loaded directly from the provider inside the sandboxed iframe.

## Developer panel (deploy mode)

Official hosted panel: https://verticedeveloper.devcesar.com.

Started by the main server on its own port when `VERTICE_DEVELOPER_PORT` is set.
It requires server/deploy mode with accounts; it uses the **same Vértice
accounts** as the app, not a separate password. The login screen accepts the
account username/password and also **Entrar com Vértice**: the official
provider window signs in to the central account and returns a one-time code
(PKCE), the panel server verifies the signed link token and opens the panel
session for the linked local account — asking for a local `@` when this
central account has never been linked to this server. The official password
never reaches the panel.

Environment:

- `VERTICE_DEVELOPER_PORT` (e.g. `8083`; empty disables the panel)
- `VERTICE_DEVELOPER_HOST` (default `127.0.0.1`)
- `VERTICE_DEVELOPER_HOSTS` (comma-separated Host allowlist; default
  `localhost,127.0.0.1`; `*` accepts any)

### Developer access requests

1. A logged-in account without developer status fills in **Nome completo**,
   **E-mail** and a structured address by country (**País**, postal code, street,
   number, complement, neighborhood, city and state/province) with
   country-specific postal validation; the request becomes pending. Existing
   legacy string addresses remain visible for administrators until edited.
2. Owner/Administrator accounts see developer requests in the panel and can
   approve or reject them (with optional reason).
3. Until approved the account sees only the request status and cannot submit
   apps. Rejected requests can be corrected and resubmitted.
4. Approved developers can edit their personal data in the **Meus dados**
   tab (`PUT /api/developer/profile` with the same structured address fields);
   changes are audited (`developer_profile_updated`).
5. Developer status, contact data and decisions are persisted in
   `<data>/apps/developers.json`; actions are appended to
   `<data>/apps/audit.jsonl`.
6. The panel header has a language selector (Português/English/Español) that
   translates the interface for developers and administrators and persists the
   choice in the browser; `?lang=pt|en|es` also works.

### Developer moderation

In the same **Desenvolvedores** tab, administrators can also moderate developer
access:

- **Dar timeout**: suspends an approved developer for a chosen duration (UI
  presets from 1 hour to 30 days; the API accepts hours from 1 to 8760) with an
  optional reason. While suspended the account can still enter the panel but
  sees the suspension notice and cannot publish, update or request removal
  (`403 developer-timeout`). The access resumes automatically when the time
  expires; **Remover timeout** ends it immediately.
- **Banir**: blocks developer actions and new developer requests
  (`403 developer-banned`). A banned account sees the ban notice and reason
  when signing in to the panel; **Desbanir** restores its previous status
  (usually `approved`). Existing apps are not deleted automatically —
  administrators still decide pending app requests individually.
- Every timeout, removal, ban and unban is recorded in the audit trail.

### App requests

Approved developers and administrators can upload apps (ZIP with
`vertice-app.json`). Apps submitted by Owner/Administrator get `scope: "server"`;
apps submitted by other developers get `scope: "community"`. Every action goes
through approval:

- **publish**: new app id → pending; nothing appears publicly until approved.
- **update**: same app id owned by the same account → pending while the current
  published version stays live; approval replaces it and cleans the old files.
- **remove**: creates a pending removal request and **immediately disables** the
  app (removed from the public catalog, active sessions ended). Rejecting or
  cancelling the request re-enables it; approving the request removes the app
  and its files permanently. Audit/history records remain.

Administrators see the review queue with developer contact data, download the
original ZIP, open a **sandbox test** (iframe with `sandbox="allow-scripts"`,
strict CSP, simulated room context and event/snapshot inspector), then
**approve** or **reject** with a note/reason.

### App catalog moderation (admin)

Administrators also see an **Aplicativos** tab in the developer panel with all
catalog apps (built-in, server and community), searchable by name/ID/author and
sortable by score, review count or name. Each card shows:

- average score and review count, comments with stars and open/resolved reports;
- **Solicitar alteração**: suspends the app immediately (hidden from the catalog
  and active sessions are ended) with a required description of the change.
  The developer keeps access to the app in **Meus apps**, sees the request and
  can submit an update; approving that update reactivates the app. The admin can
  also reactivate it manually.
- **Suspensão permanente**: hides the app and blocks further update submissions
  until an administrator explicitly reactivates it.
- **Reativar**: clears the suspension and makes the published version visible
  again.

The admin panel also has a dedicated **Denúncias** tab listing app reports and
review reports with status filters (open/all/resolved/dismissed) and type filters
(apps/reviews). App reports can be resolved or dismissed there; review reports
can be resolved, dismissed or used to hide the reported review. Data comes from
`GET /api/admin/reports`.

All suspensions, reactivations and report resolutions are audited. Built-in
apps can also be suspended/reactivated; their files return 404 while suspended.

### Ratings, comments and reports

Signed-in users can rate an app from 1 to 5 stars with an optional comment and
report a problem while using it in the room app panel. Each account has one
editable review per app; reports stay open until an administrator resolves or
dismisses them. In local mode the host machine is the local actor.

| Route | What |
| --- | --- |
| `GET /api/apps/:id/reviews` | Public summary (`rating.average`, `rating.count`), comments and the signed-in user's review when authenticated. |
| `POST /api/apps/:id/reviews` | Authenticated account (or local host): `{ rating: 1..5, comment?: string }`. Creates or updates the account's review and returns the new summary. |
| `POST /api/apps/:id/reports` | Authenticated account (or local host): `{ reason: string }`. Creates/updates the account's open report for the app. |

The public catalog (`GET /api/apps` and `app:catalog`) includes
`rating: { average, count }` on built-in and published package apps.
Administrators can read all scores, comments and reports via
`GET /api/admin/apps` and moderate them with
`POST /api/admin/apps/:id/suspend` (`{ kind: "change_request" | "permanent", reason }`),
`POST /api/admin/apps/:id/reactivate` and
`POST /api/admin/apps/:id/reports/:reportId/resolve` (`{ status: "resolved" | "dismissed" }`).

### Package format

A ZIP (up to 4 MB compressed, 8 MB uncompressed, 100 files, 2 MB/file) with
`vertice-app.json` at the root:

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
- Allowed files: HTML, JS/MJS, CSS, JSON, TXT/MD, SVG/PNG/JPEG/GIF/WebP/AVIF/ICO,
  WOFF/WOFF2/TTF/OTF, MP3/OGG/WAV, WebM/MP4. Paths are normalized and traversal
  is rejected.

## Sandbox and hosting

Built-in apps are static HTML in `client/public/apps/` served under `/apps/*`.
Approved packages live under `<data>/apps/files/<token>/` and are served under
`/community-apps/<id>/<token>/...`. Both use strict CSP (`default-src 'none'`,
`connect-src 'none'`, `base-uri 'none'`, `form-action 'none'`,
`frame-ancestors *` for community packages so official provider packages can be
embedded by other servers, `nosniff`, restrictive `Permissions-Policy`). The
client iframe uses `sandbox="allow-scripts"` only, making its origin opaque: no
parent DOM, cookies, localStorage, tokens, chat, microphone or network access.

The iframe bridge uses a private `MessageChannel` after the app posts
`{ type: "vertice-app:ready" }`. The parent sends `vertice-app:init`,
`vertice-app:context`, `vertice-app:snapshot` and `vertice-app:event`; the app
sends `vertice-app:send` and (when host) `vertice-app:snapshot`.

## User storage and media bridge

Apps keep running inside the same strict CSP/sandbox. Two opt-in bridges extend
what an app can do without giving it network or account access:

- **User storage** (`vertice-app:storage` on the private port): `get`, `set` and
  `remove` JSON values (64 KiB max per value, 64 keys per app/account). The parent
  checks the current user, scopes the data by server + account + app and mirrors
  signed-in accounts to the server:
  `GET|PUT|DELETE /api/apps/storage/<appId>/<key>` (Bearer JWT). Local/guest users
  stay in the browser storage. Server tables: `account_app_storage`.
- **Media** (`media.youtube` permission, used by the built-in **Ourtube**):
  the app reports a player rectangle (`vertice-app:media` `layout`) and sends
  `load`, `play`, `pause`, `seek`, `set-prefs`, `notice` and `unload`; the
  parent renders the official YouTube IFrame player above the iframe and replies
  with `vertice-app:media-state` and media events. Native YouTube controls
  handle play/pause, seek, volume, captions and the native fullscreen button;
  their changes are forwarded as shared actions (`play`/`pause`/`seek`). While
  the YouTube iframe is in native fullscreen, action notices are shown through
  a top-layer popover so they remain visible over the fullscreen video.

Ourtube syncs playlist order, current video, play/pause/seek and action
notifications through the regular `app:message`/`app:snapshot` relay. Every play
increments the seek revision and broadcasts the host time, forcing all
participants to seek and restart together (a fresh resynchronization). The first
user who starts its session loads the saved playlist from their user storage
and keeps saving changes back to it, so a later session on the same server
resumes the list.

## Adding a built-in app

1. Add the manifest entry to `BUILTIN_APPS` in `shared/apps.js`.
2. Add the static HTML to `client/public/apps/<id>/index.html` with the CSP meta
   tag and ready/init bridge handshake (or submit a community package through
   the developer panel).
3. Add translations/visuals in `shared/i18n/locales/{pt,en,es}/common.json` and
   `client/src/features/apps/catalog.ts`.

See `examples/apps/hello-community/` for a minimal package using external CSS
and JS files.
