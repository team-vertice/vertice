# Vértice

**Português:** [README.md](../pt/README.md) · **English:** this file · **Español:** [README.md](../es/README.md)

Voice rooms built with React, a Node.js server and WebRTC. The server handles
**signaling** and serves the client; **media travels directly from one browser to
another** (a mesh: each pair has its own `RTCPeerConnection`, negotiated through
offer/answer messages over the WebSocket). Audio and video are encrypted in
transit (DTLS-SRTP) and **never pass through the host** — whoever runs the server
sees signaling, chat and connection metadata, not the conversation.

The price of a mesh is the sender's bandwidth: in a room of five, each person
**sends** to the other four. For larger groups the answer is an SFU, which this
project does not have yet.

```
client/     React + TypeScript front end (Vite); the build goes to client/dist
server/     WebSocket signaling, chat, effects, bots, admin panel and client delivery
desktop/    Electron packaging: screen capture, system audio, window, updater
shared/     version/protocol constants, release-info parser and shared helpers
scripts/    automated tests, builds and development utilities
docs/       README translations (Português, English, Español)
```

**Contents:** [Running](#running) · [Scripts](#scripts) · [CI and releases](#ci-and-releases) · [Android](#android-application-capacitor) · [Desktop](#desktop-application) · [Hosting](#hosting-the-server) · [Servers in the desktop app](#servers-in-the-desktop-app) · [Troubleshooting](#when-someone-cannot-hear-anyone) · [Features](#features) · [Accounts and roles](#accounts-and-roles-server-mode)

To work on the code, start with the
[development guide](../../DEVELOPMENT.md): architecture, protocol, audio map,
testing strategy, the pitfalls that have already caused bugs and the known
open issues.

Inside `client/src`, the organization follows Bulletproof React:

```
app/         screen composition and the <body> classes
features/    auth, rooms, call, chat, audio, roles, effects, screenshare,
             notifications, shortcuts, downloads, window — each with its components
components/  reusable base pieces (modal, notice, slider, button, icon)
stores/      UI state (Zustand): call, audio, streaming, chat,
             people, groups, roles, roomPermissions, shortcuts, identity
lib/         everything that is not UI: signaling, WebRTC, audio graph, chat, bridge
config/      numbers and storage keys
hooks/       reusable behaviors (shortcuts, floating panel, who is speaking)
testing/     inspection surface used by the tests (?teste=1)
```

`lib/runtime/` is the only place that knows every part: features call its
actions and read the stores, never WebRTC directly. (`lib/runtime.ts` exists
only as a re-export of that directory.)

The client is the same in both paths. In the desktop app it gains the capture
bridge (`desktop/preload.cjs`), which enables the app's own screen picker and
system audio; in the browser, those features fall back to the native picker.

## Running

### Requirements

- **Node.js 22.5+** (the version required by `server/package.json`).
- **pnpm** recommended (there is a `pnpm-lock.yaml`); npm also works.
- Optional: **Docker + Docker Compose** for the hosting stack, **JDK 21+ and the
  Android SDK** for Android builds, and **Wine** on Linux to build the Windows
  installer.

The project uses pnpm (there is a `pnpm-lock.yaml`), but npm also works.

```bash
pnpm install
pnpm dev          # desktop app with an embedded server, in development mode
```

Server only, to use from the browser at http://localhost:8081:

```bash
pnpm start
```

Without a database, accounts are saved in `contas-locais.json` in the data folder (passwords hashed) and rooms live in memory while the server is up.
With `DATABASE_URL` (Postgres), the server enters **server mode**: accounts,
roles, rooms (name, password, permissions and temporary mode) and chat are stored
in the database — see [Accounts and roles](#accounts-and-roles-server-mode).

### Testing like the deployment

The root `.env` is the staging environment: Postgres, JWT + refresh, roles and
per-room permissions, chat and effects in MinIO. It is **not read automatically**
by `pnpm start` — the `*:deploy` scripts pass `--env-file=.env`:

```bash
pnpm deploy:local   # client build + server reading .env (http://localhost:8081)
pnpm start:deploy   # server only, reading .env
pnpm dev:deploy     # same, with --watch (restarts on save)
```

Open **http://localhost:8081** — the server publishes the same build that would
go to production. Terminal variables override the file (`PORT=9000 pnpm
start:deploy`), and the desktop app (`pnpm dev`) forces local mode, so it is not
useful for this test. The admin panel runs on a separate port
(`VERTICE_ADMIN_PORT`) with the password from `VERTICE_ADMIN_SENHA`. The staging
database is `vertice-test` and the bucket is `vertice-test`; no production data
is touched.

### Scripts

**Development**

| Script                                  | What it does                                                                 |
| --------------------------------------- | ---------------------------------------------------------------------------- |
| `pnpm dev`                              | Desktop app in development mode (embedded server, DevTools open).            |
| `pnpm dev:server`                       | Server only, with `node --watch` (restarts on save).                         |
| `pnpm dev:client`                       | Front end only, with instant reload (Vite) at http://localhost:5173.         |
| `pnpm start`                            | Server only, without watch.                                                  |
| `pnpm desktop`                          | Desktop app without DevTools, as the end user sees it.                       |
| `pnpm start:deploy` / `pnpm dev:deploy` | Server reading `.env` (server mode), with and without watch.                 |
| `pnpm deploy:local`                     | Client build + `start:deploy`, to open at localhost:8081.                    |
| `pnpm smoke`                            | Starts the real app, checks the server and the window, then exits.           |
| `pnpm shot`                             | Captures the interface at 1280x820 and 900x620 (`--share` opens the picker). |
| `pnpm check`                            | Client types (`tsc --noEmit`) and syntax checks of server/desktop/scripts JS. |
| `pnpm check:bundle`                     | Verifies the client bundle after a build.                                   |
| `pnpm check:release-info`               | Validates `info-release.yml` against the version in `package.json`.         |
| `pnpm spec:bots`                        | Exports the bots OpenAPI/AsyncAPI contract.                                  |

**Tests**

| Script                                       | What it does                                                                             |
| -------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `pnpm test`                                  | Unit + desktop + server + admin tests, then the end-to-end scripts.                      |
| `pnpm test:unit`                             | Vitest + Testing Library (stores, components and features).                              |
| `pnpm test:watch`                            | The same, in watch mode.                                                                 |
| `pnpm test:desktop`                          | `node --test` on the Electron shell/main-process modules.                                |
| `pnpm test:server`                           | `node --test` on the server modules (unit and integration).                              |
| `pnpm test:admin`                            | `node --test` on the admin panel.                                                        |
| `pnpm test:e2e`                              | Real windows/audio scripts below (builds the client first).                              |
| `pnpm test:signaling`                        | Real clients against the server: rooms, presence, handshake.                             |
| `pnpm test:sons`                             | Every notification sound comes out through the app's output.                             |
| `pnpm test:setup`                            | First run: the screen asks for the server and stores the choice.                         |
| `pnpm test:hosted`                           | Server running on its own and the desktop app acting only as a client.                   |
| `pnpm test:deeplink`                         | `vertice://` deep links, including VPN rooms and invitations.                            |
| `pnpm test:audio`                            | Plays a tone on the PC and checks that the app captures system audio.                    |
| `pnpm test:echo` / `pnpm test:echo:gate`     | Capture includes another app but not the call's own sound (the second forces gate mode). |
| `pnpm test:return` / `pnpm test:return:gate` | The listener's voice does not come back in the stream.                                   |
| `pnpm test:call`                             | Two clients in a call: the second must hear and see the first.                           |
| `pnpm test:chat`                             | Per-room chat with two clients: send, attach and pin.                                    |
| `pnpm test:controls`                         | Local volumes, microphone, deafen, quality and video modes.                              |
| `pnpm test:theme-local`                      | Local theme store, publishing and media serving.                                         |
| `pnpm test:mobile`                           | Interface fit on a phone screen, portrait and landscape.                                 |
| `pnpm test:turn`                             | Proves that TURN relays media (skipped without `TURN_URL`).                              |

`pnpm test:e2e` also runs scripts without a package alias for password-protected
rooms, heartbeat, reconnect, effects, voice/speech and screen sweep. Two scripts
exist in `scripts/` and are **not** part of `test:e2e`:
`node scripts/test-deaf-stream.mjs` (stream audio with a deafened sharer) and
`node scripts/test-groups.mjs` (four people in two rooms) — the latter was
written when media passed through an SFU and has not been rechecked for the
current mesh (see Open issues in the development guide).

**Packages**

| Script                                 | What it does                                                                       |
| -------------------------------------- | ---------------------------------------------------------------------------------- |
| `pnpm build:client`                    | Front-end build into `client/dist` (runs before packaging).                        |
| `pnpm build`                           | `build:client` + Linux packages + Windows installer.                               |
| `pnpm build:linux`                     | AppImage and `.deb` for x64 and arm64.                                             |
| `pnpm build:windows`                   | `.exe` installer (uses Wine outside Windows).                                      |
| `pnpm build:dir`                       | Packages without generating an installer (quick test; compiles the native helper). |
| `pnpm build:process-loopback`          | Compiles the C# system-audio capture helper on Windows.                            |
| `pnpm build:server`                    | `vertice-server-X.Y.Z.tar.gz` with `server/`, `shared/` and `client/dist`.         |
| `pnpm build:docker`                    | Docker image of the server.                                                        |
| `pnpm cap:sync` / `pnpm build:android` | Syncs the client into the Android shell / builds the debug APK.                    |
| `pnpm open:android`                    | Opens the Android project in Android Studio.                                       |
| `pnpm electron:install` / `pnpm icons` | Reinstalls the Electron binary / regenerates the icons.                            |

**Database and utilities**

| Script                                       | What it does                                     |
| -------------------------------------------- | ------------------------------------------------ |
| `pnpm db:migrate` / `pnpm db:migrate:dry`    | Applies / previews database migrations.          |
| `pnpm db:backup`                             | Creates a database backup.                       |
| `pnpm mock:users` / `pnpm mock:users:clean`  | Seeds / removes mock accounts for local testing. |

**Desktop updates**

The packaged app checks the official release feed of the
`team-vertice/vertice-releases` GitHub repository:

```text
https://github.com/team-vertice/vertice-releases/releases/latest/download/latest-linux.yml
https://github.com/team-vertice/vertice-releases/releases/latest/download/latest.yml
```

The download runs in the background; the update is installed when the app
quits, and the account settings show its status.

This feed is **fixed in the client** and is never derived from the connected
server. A self-hosted (or compromised) Vértice server cannot push an executable
update to its clients. The server and the admin panel no longer host
installers, update metadata or a download catalogue: the website and the
Android updater also read the public release repository directly.

The source repository can stay private. Only the release-only repository is
public: it contains no source code, just the installers and the `latest*.yml`
files. The client downloads anonymously and must never carry a GitHub token.

AppImage updates replace the AppImage itself; on Windows the NSIS installer
handles it **silently**, per-user (under `%LOCALAPPDATA%\Programs`), so there is
no UAC or wizard when updating. A `.deb` may ask for the system package manager,
depending on the Polkit configuration.

On Windows, upload both the `.exe` and its `.exe.blockmap`. The blockmap lets
electron-updater download only the changed parts when the previous blockmap is
cached; otherwise it falls back to the full installer.

The tests open real windows, so they need a graphical session
(`xvfb-run -a pnpm test` in CI) and, for audio, PipeWire or PulseAudio with
`paplay` available.

### CI and releases

The workflows live in `.github/workflows`:

- `ci.yml` runs `pnpm check`, builds the client, runs `pnpm check:bundle` and
  executes the full test suite under `xvfb` with virtual PulseAudio devices.
- `build-linux.yml` and `build-windows.yml` generate the Linux packages and the
  Windows installer as workflow artifacts.
- `main.yml` orchestrates CI/builds and calls `release.yml` for tags matching
  `v*`.
- `docker.yml` runs for `v*` tags (or manually with `workflow_dispatch`) and
  publishes the server image to GHCR as
  `ghcr.io/team-vertice/vertice-server:X.Y.Z` and `:latest`, multi-arch
  (`linux/amd64` + `linux/arm64`).
- `release.yml` validates that the tag matches `package.json`, generates the
  human-friendly `info-release.yml` with OpenCode from recent commits (falling
  back to the committed file when unavailable), validates it with
  `scripts/check-release-info.mjs` and publishes/updates the GitHub release in
  the public `team-vertice/vertice-releases` repository as `latest`, with the
  Linux/Windows artifacts and `info-release.yml`.

Secrets live in the `vertice` environment: `GH_TOKEN` (fine-grained PAT with
**Contents: read/write** on `team-vertice/vertice-releases`) and `AI_TOKEN` (for
OpenCode). `OPENCODE_MODEL` is optional. The client reads `info-release.yml`
from that public repository; the technical GitHub release body is not shown in
the "What's new" modal.

The source repository can stay private. The public release-only repository
contains no source code, just installers/updates and `info-release.yml`; the
desktop updater reads its fixed `latest*.yml` feed from there.

Manual artifacts that are not generated by CI (attach them to the same release):

```bash
pnpm build:server
VITE_SERVIDOR=https://your-server.example pnpm build:android
gh release upload vX.Y.Z dist/vertice-server-X.Y.Z.tar.gz \
  dist/Vertice-X.Y.Z-android-debug.apk \
  --repo team-vertice/vertice-releases --clobber
```

Before tagging, run at least `pnpm check`, `pnpm check:release-info` and the
test suites. Bump `package.json` (root) and `server/package.json` together and
keep `info-release.yml` aligned with the version.

A comfortable front-end workflow: run `pnpm dev:server` in one terminal and
`pnpm dev:client` in another, then open http://localhost:5173 — Vite applies
changes without reloading the page. To work on anything that depends on Electron
(screen picker, system audio), use `pnpm build:client` followed by `pnpm dev`:
the app loads the build from `client/dist`.

To change the port: `PORT=9000 pnpm dev`. If the port is taken by another
program, the app picks a free one and prints the URL in the terminal.

### Android application (Capacitor)

The Android shell bundles the same client and adds native permissions and a
foreground service, so a voice call keeps running when the app is in the
background.

```bash
pnpm cap:sync               # builds the client and copies it to android/
pnpm build:android          # debug APK
pnpm open:android           # opens Android Studio
```

The APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`.
Requires the Android SDK and JDK 21 or newer.

The client is built with `VITE_SERVIDOR`; the default is
`https://vertice.devcesar.com`. Override it when building:

```bash
VITE_SERVIDOR=https://your-server.example pnpm cap:sync
```

`CAPACITOR_SERVER_URL` is a shortcut for testing that loads the deployed web app
directly instead of the bundled client.

Camera and microphone use the normal WebView permissions. Screen capture is
still hidden on Android: it needs a native screen-capture/WebRTC module, which is
not part of this shell yet.

### Desktop application

The app starts the server inside its own process (or uses yours, see
[Servers in the desktop app](#servers-in-the-desktop-app))
and asks for native screen and system-audio capture.

```bash
pnpm build           # .deb + AppImage + .exe
pnpm build:linux     # Linux only
pnpm build:windows   # Windows only
```

The `.exe` can be built from Linux: electron-builder uses Wine to run the NSIS
compiler. Without Wine the build fails halfway and leaves a truncated `.exe`, so
`pnpm build:windows` checks first and removes leftovers:

```bash
sudo apt install wine     # Debian/Ubuntu
```

The Windows installer has no server-address page. It offers **Start with the
computer**, checked by default, which registers `HKCU\Software\Microsoft\Windows\CurrentVersion\Run\Vertice`
(the uninstaller removes it). On first launch the app starts with the embedded
server; remote servers (including `.nuuvia.vpn` entries) are added in the
server rail or opened with a `vertice://` invitation.

The green border on someone's card means that person is speaking now. Detection
is local, based on the audio that already arrives: nobody announces "I am
speaking" over the network. With the microphone closed — or with the sensitivity
gate closed — your border does not light up, because nobody is actually hearing
you.

### Handshake and versions

When the connection opens, server and client identify themselves: the server
sends its protocol number and version as the first message, and only continues
after the client does the same. Different protocols are refused on both sides,
with a message saying which side is out of date. The protocol number lives in
`shared/version.js` (`PROTOCOL`) and is imported by the client, server and
desktop; it goes up whenever a change breaks communication between the ends.
The version string comes from the root `package.json` for the client/Electron
and from `server/package.json` in the packaged server; the release process bumps
both together. `minimumVersion` (also in the package files) is the oldest client
the server accepts and is sent in the handshake so older clients can explain the
incompatibility.

This handshake is what validates the address on the settings screen. Replying to
an HTTP request proves nothing (any website replies); speaking the protocol does.
A website address, a dead address and an incompatible server are refused right
there, with the reason written out, and the screen stays open so it can be fixed.

The address can be entered without `http://` — `192.168.0.10:8081` or
`servidor.local` are enough, and the app assumes `http` when the scheme is
missing. If the configured server stops responding, the settings screen comes
back on its own explaining why, instead of leaving the app with no way out.

### Password-protected rooms

When creating a room you can require a password (4 characters or more). It
appears in the list with a padlock, and knowing only the code is still not
enough — the server stores the password derived with scrypt and salt, never the
plain text. The password you type is valid while the app is open, so a
connection drop does not make the app ask again; closing and reopening does.

A room marked **temporary** disappears from the list when it becomes empty, with
or without a password: once empty, the code is free for anyone who wants to
create another room with the same name. Without that mark (and in local mode,
where every voice room is temporary), the room stays in the list even when
empty.

The audio panel shows the sample rate used by playback, the microphone and the
stream, and warns when they differ — different rates mean resampling, which is
what makes sound metallic.

While you share, the stage shows a preview of what is being sent. It only draws
frames while the app has focus: outside it nobody is looking, and decoding your
own screen would steal frames from the stream. Sharing continues normally with
the preview paused.

On Windows, system audio capture uses Electron's loopback. On Linux, keep
PipeWire and `xdg-desktop-portal` running; under Wayland the app enables
`WebRTCPipeWireCapturer` automatically.

### If the app does not open

- **`does not provide an export named 'BrowserWindow'`**: the terminal exports
  `ELECTRON_RUN_AS_NODE=1` (the default in VS Code and Cursor integrated
  terminals), which makes Electron run as plain Node. Use `pnpm dev`, which
  clears that variable; running `electron .` directly does not work in those
  terminals.
- **`Electron failed to install correctly`**: pnpm blocks install scripts by
  default. Approve the Electron build and download it again:

  ```bash
  pnpm approve-builds electron
  pnpm rebuild electron
  ```

## System audio

Clicking **Screen + PC audio** opens the app's own picker: choose the screen or
window, turn on **System audio** and, on Linux, choose which output the sound
will be captured from. PC audio and the screen go together to the other
participants.

How it works on each platform:

- **Windows**: the app uses a native C# helper (`desktop/process-loopback.cs`,
  compiled by `pnpm build:process-loopback`) to capture system audio through
  **WASAPI process-loopback**, already excluding Vértice itself. It requires
  Windows 10 build 20348 or newer. Where that is not available, it falls back to
  Electron's `audio: "loopback"` and cancels the call audio with mix-minus.
- **Linux**: Chromium does not expose PulseAudio/PipeWire _monitors_ to the page,
  and on X11 there is no capture portal with audio. So the app builds its own
  path: a virtual sink that receives a copy of the audio from the other
  applications (via `pw-link`) and a virtual source on top of it, captured as if
  it were a microphone. Everything is removed when sharing ends — including
  leftovers from a forced shutdown, on the next run.

### Without echo

Sharing the monitor of the whole output would send the other participants' voices
back to them, because they also come out of your speaker. The app avoids that in
three ways, from best to most improvised:

1. **Exclusion at the source (Linux with `pw-link`, Windows 10 build 20348+).**
   On Linux, only the sound of _other_ applications goes to the virtual sink:
   Vértice's own streams are recognized by the process tree and left out
   (`desktop/system-audio.js`; the scan repeats every 1.2 s because programs open
   new streams all the time). On Windows, the native helper
   (`desktop/process-loopback.cs`) uses WASAPI process-loopback with
   `EXCLUDE_TARGET_PROCESS_TREE` and leaves the Electron process and its children
   out. Nothing to cancel afterwards — and the notice says "without the call
   sound".
2. **Mix-minus (Windows without the helper).** If native capture is not
   available, Windows falls back to `loopback-cancel`: the app's own audio is
   subtracted from what comes in (`client/public/mix-minus.js`), without lowering
   the other sounds. The notice says "sharing with feedback cancellation".
3. **Gate (Linux without `pw-link`)** — the last resort. The shared audio is
   **closed** whenever the app emits sound and reopens 0.4 s after the last
   sound; the gate measures the app's own output, which is exactly the signal
   that would leak. The notice says "the app sound is cut to avoid echo".

`VERTICE_SEM_PWLINK=1` forces Linux to use the gate. It is useful for testing
that path (`pnpm test:echo:gate` does this) and as an emergency exit if
`pw-link` causes problems on your machine.

Linux requirements: PipeWire or PulseAudio with `pactl` in `PATH` (the default
on practically every current distribution). `pw-link` (part of PipeWire) is what
enables exclusion at the source; without it the app still captures system audio,
using the gate from item 3.

In the browser, the native Chrome picker appears instead of the app picker —
check **share tab/screen audio** there. Firefox does not offer system audio
through that API.

## Audio controls

Volumes are **local**: changing them only changes what you hear, never what
others receive. The only exception is microphone gain, which naturally changes
what leaves your machine — that is why it lives in a separate section of the
panel.

In the bottom bar, the bordered group holds the microphone, the headphones and
the gear that configures both:

- **Microphone**: turns what you transmit on and off. It **starts on**, and
  joining a call does not change your choice: if you left it unmuted, it comes
  back unmuted (and the microphone actually opens when you join). Outside a room
  the button only stores the preference — the app does not hold the microphone
  for nothing.
- **Headphones**: mutes everything that arrives and, like Discord, closes the
  microphone as well. When you turn it back on, the microphone returns to its
  previous state.
- **Gear**: microphone gain and **sensitivity**, noise cancellation, echo
  cancellation and automatic gain, plus the overall volume of what you hear.

Sensitivity is a gate: below the threshold the microphone transmits nothing, so
it stops being open all the time. The meter below the control shows the current
level and turns green when sound is passing — that is how you find the right
point. In "always open" the gate is disabled.

If the browser accepts the noise-cancellation switch but does not apply it, the
app recaptures the microphone so the choice actually takes effect.

Each participant has a volume button on their card, with separate controls for
**voice** and **stream** (the sound of the screen that person shares) from 0 to
200%, plus a mute that affects only you. These adjustments are stored by name and
apply to future conversations.

## Language

The interface speaks Portuguese, English and Spanish. The instance starts in the
language from `VERTICE_IDIOMA` (default `pt`); the client build uses `VITE_IDIOMA`
when the server does not inject the runtime value. Each account can choose a
language in the settings, and the choice follows the account on any device.
Guests keep the choice in the browser.

Precedence: `?lang=` > account preference > browser storage > instance default >
browser/OS language > `pt`. Use `?lang=en` or `?lang=es` to open the interface in
a specific language without changing the saved preference.

The server keeps sending its protocol messages in Portuguese for compatibility
with old clients and bots; the client translates the known messages. The admin
panel has its own language selector, and the desktop app follows the instance
language and the operating system. The documentation is available in
[Portuguese](../pt/README.md), English and [Spanish](../es/README.md).

## Watching a stream

When someone shares their screen, the video gets a bar with the sharer's name,
that stream's volume and a fullscreen button (double-clicking the video does the
same). Three viewing modes sit next to "live":

| Mode        | What it is for                                                     |
| ----------- | ------------------------------------------------------------------ |
| Grid        | Everyone the same size, like a regular voice room.                 |
| Spotlight   | The video takes the stage and participants become a compact strip. |
| Stream only | Hides the participants and leaves the screen with the video.       |

When the first stream appears, the app switches to Spotlight on its own; if you
choose a mode manually, the choice is respected and remembered.

Before sharing, the picker lets you choose **resolution** (720p up to native),
**frame rate** (15, 30 or 60) and **sound quality** (64, 128 or 256 kbps). The
choice limits both capture and upload bandwidth, so you can stream lightly on a
poor network.

Stream audio is sent in stereo at the chosen rate. Without that, WebRTC
negotiates Opus in the voice profile — mono and around 32 kbps — which is what
made music and video sound muffled.

### On mobile

In portrait, the room list becomes a strip at the top. In landscape, the sidebar
shrinks to an icon rail and everything that is not the stream moves out of the
way, because there is little vertical space — that is where the video used to
disappear.

## Hosting the server

The server needs `server/`, `shared/` and the built client (`client/dist`) —
nothing from Electron is included.

### With Docker

Copy `.env.example` to `.env`, set at least `VERTICE_HOST`, `TURN_PASSWORD`,
`POSTGRES_PASSWORD`, `MINIO_ROOT_PASSWORD`, `VERTICE_ADMIN_PORT=8082` and
`VERTICE_ADMIN_SENHA`, then:

```bash
docker compose up -d --build
```

The stack starts the Vértice server (default public port `80` via
`VERTICE_PORT`, internal `8081`), PostgreSQL 17, MinIO and coturn. The admin
panel runs on `VERTICE_ADMIN_PORT` (`8082` by default) with Basic auth.

The admin panel is available on that separate port and includes live logs,
themes, users, bots, bans and the **Servidor** tab (server identity, installed
version, update availability and update button).

### Updating the server from the admin panel

The stack includes an opt-in Watchtower sidecar (`updater` profile). It is the
only service with access to the Docker socket; the admin panel calls its
internal HTTP API, and it watches only containers labelled with
`com.centurylinklabs.watchtower.scope=vertice`. To enable it:

```bash
export VERTICE_UPDATE_TOKEN=$(openssl rand -hex 32)
docker compose pull vertice
docker compose --profile update up -d
```

Put `VERTICE_UPDATE_TOKEN` in `.env` and keep `VERTICE_IMAGE_TAG=latest` to
follow new images (pin a version for a reproducible deployment). The server
needs `VERTICE_UPDATE_URL=http://updater:8080` (the compose default) and the
same token.

Open **Admin → Servidor**. The panel checks Watchtower's `/v1/check` endpoint
(image digest) and falls back to comparing the installed version with the latest
release when `/v1/check` is not enabled, showing **Update available** with the
new version (or that the server is up to date). Clicking **Update server**
calls Watchtower's `/v1/update`: the container is recreated from the configured
image and the `vertice-dados` volume, database and MinIO data are preserved.
The panel reconnects and shows the new version.

The **Publish server image** workflow publishes multi-arch images (`amd64` +
`arm64`) to GHCR as `ghcr.io/team-vertice/vertice-server:X.Y.Z` and `:latest`.
For a private GHCR image, run `docker login ghcr.io` on the host and uncomment
the `config.json` volume in the `updater` service.

To avoid GitHub API rate limits in the "What's new" modal, the server exposes a
cached `/api/releases` endpoint that fetches and embeds `info-release.yml` from
the public release repository. Set `VERTICE_GITHUB_TOKEN` (optional) to raise
the GitHub API limit; without it the server caches the list in memory and keeps
serving stale data if GitHub is unavailable.

### Editing the home screen

Owners and administrators edit the home screen **in place**: open the home
screen and click **Editar tela inicial**. The hero (eyebrow, title, description)
and the topic cards accept images, GIFs and videos (PNG/JPG/WebP/AVIF/GIF/BMP,
MP4/WebM/OGG/MOV/MKV/AVI/MPEG; 30 MB for images/GIFs, 100 MB for videos); choose a topic icon,
description and an optional link. Use the insert buttons between cards to add a
topic at the top, between two topics, or at the bottom, and the arrows to move a
topic. Leave a field empty to keep the translated default for the instance
language. The media is stored in MinIO under the `inicio/` prefix (reusing the
chat bucket by default) or in `dados/home` when S3 is not configured. Saving
persists the changes. The Owner and administrators have access automatically;
grant **Manage home screen** to other roles in the role editor to let them edit
too.

### Without Docker

Use the release tarball `vertice-server-X.Y.Z.tar.gz` (built with
`pnpm build:server`). It contains `server/`, `shared/` and `client/dist`, but no
`node_modules`:

```bash
scp vertice-server-2.15.6.tar.gz user@your-host:/opt/
ssh user@your-host
tar xzf vertice-server-2.15.6.tar.gz -C /opt/vertice
cd /opt/vertice/server && npm install --omit=dev
PORT=8081 node server.js
```

Alternatively copy `server/`, `shared/` and `client/` manually and run
`pnpm build:client` first. Node.js **22.5+** is required.

A systemd service keeps it running:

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

### HTTPS is not optional

Outside `localhost`, the browser only allows microphone and screen sharing in a
secure context. Put a reverse proxy with TLS in front — the server can also serve
TLS directly through `HTTPS_KEY` and `HTTPS_CERT`. The proxy must forward
WebSocket; in Nginx:

```nginx
location / {
    proxy_pass http://127.0.0.1:8081;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;

    # Without this nginx closes the connection after 60 s without traffic,
    # and in a quiet room the participant "leaves and comes back alone".
    # The server sends a heartbeat every 25 s, but this margin avoids
    # fighting the clock.
    proxy_read_timeout 300s;
    proxy_send_timeout 300s;
}
```

Between different networks, also configure TURN (section
[Production and restricted networks](#production-and-restricted-networks)); STUN
alone is not enough when both sides are behind a restrictive NAT.

### Server variables

The complete commented list is in [`.env.example`](../../.env.example). The main ones:

| Variable                                                                                                                       | What it is for                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| `PORT`                                                                                                                         | HTTP port (default 8081).                                                                        |
| `HTTPS_KEY` / `HTTPS_CERT`                                                                                                     | Serve HTTPS directly, without a proxy.                                                           |
| `VERTICE_CLIENT_DIR`                                                                                                           | Client folder, if it is not next to the server.                                                  |
| `ICE_SERVERS_JSON`                                                                                                             | List of ICE servers delivered to the browser (overrides the three below).                        |
| `TURN_URL` / `TURN_USER` / `TURN_PASSWORD`                                                                                     | Simple alternative to the JSON.                                                                  |
| `CLOUDFLARE_TURN_KEY_ID` / `CLOUDFLARE_TURN_API_TOKEN`                                                                         | Temporary Cloudflare TURN credentials.                                                           |
| `DATABASE_URL`                                                                                                                 | Postgres: enables server mode (accounts, roles, rooms and chat).                                 |
| `VERTICE_AUTH`                                                                                                                 | `local`/`servidor`: forces the mode even with Postgres.                                          |
| `VERTICE_JWT_SEGREDO`                                                                                                          | Required with `DATABASE_URL` (32 characters or more).                                            |
| `GOOGLE_CLIENT_ID`                                                                                                             | Enables Google sign-in (ID token, no client secret).                                             |
| `VERTICE_DONO` / `VERTICE_CONVIDADOS`                                                                                          | Who is the Owner / whether guests may join.                                                      |
| `VERTICE_SENHA_MINIMA`, `VERTICE_ACESSO_MIN`, `VERTICE_REFRESH_DIAS`, `VERTICE_CONVIDADO_HORAS`, `VERTICE_TROCAR_USUARIO_DIAS` | Sign-in and session lifetimes.                                                                   |
| `VERTICE_CHAT_DIAS`, `VERTICE_CHAT_MAX_MB`, `VERTICE_CHAT_DADOS`, `VERTICE_CHAT_S3_*`                                          | Retention, limit and where messages and attachments live.                                        |
| `VERTICE_CHAT_PREVIAS`                                                                                                         | `0` disables link previews in chat.                                                              |
| `VERTICE_INICIO_S3_*`                                                                                                          | Home-screen media storage (falls back to the chat bucket; disk when S3 is off).                   |
| `VERTICE_PING_MS` / `VERTICE_RETOMADA_MS`                                                                                      | Heartbeat and seat-resume timing (defaults: 25 s and 20 s).                                      |
| `VERTICE_ADMIN_PORT` / `VERTICE_ADMIN_SENHA`                                                                                   | Admin panel (separate port, Basic auth). The **Bots** tab creates bots and shows the token once. |
| `VERTICE_DEVELOPER_PORT` / `VERTICE_DEVELOPER_HOST` / `VERTICE_DEVELOPER_HOSTS` | Developer panel (separate port, same server accounts, deploy mode only). Developers request access; admins approve developer/app requests, download and test packages in a sandbox. Official panel: https://verticedeveloper.devcesar.com. |
| `VERTICE_LOG_DIAS`                                                                                                              | How many days of admin-panel history are kept.                                                   |
| `VERTICE_UPDATE_URL` / `VERTICE_UPDATE_TOKEN`                                                                                  | Watchtower sidecar API and shared token; enables the server update button/availability check.    |
| `VERTICE_IMAGE_TAG`                                                                                                            | Image tag pulled by Watchtower (`latest` follows new images; pin a version to reproduce).        |
| `VERTICE_GITHUB_TOKEN` / `VERTICE_RELEASES_TTL_MS`                                                                             | Optional token/TTL cache for the `/api/releases` notes proxy (avoids GitHub API rate limits).    |
| `VERTICE_OFFICIAL_PROVIDER_URL` / `VERTICE_IS_OFFICIAL_SERVER`                                                                  | Official provider base URL (central account, official themes, trusted issuer) and optional role override (`1`/`0`; empty = auto). |
| `VERTICE_CENTRAL_URL` / `VERTICE_OFFICIAL_THEMES_URL` / `VERTICE_CENTRAL_ISSUERS`                                               | Advanced overrides when those services live on different origins.                               |
| `VERTICE_NOME`                                                                                                                 | Server display name (also editable in Admin → Servidor → identity).                             |

### Running with Docker and TURN

When "No connection to so-and-so. On a restricted network a TURN server is
needed" appears, both sides are behind NAT and STUN alone cannot reach them. The
`docker-compose.yml` stack already starts the server and a coturn together:

```bash
export VERTICE_HOST=vertice.example.com   # public address clients use
export TURN_PASSWORD=a-long-password
docker compose up -d --build
```

`VERTICE_HOST` is the address announced to browsers as the TURN address: it must
be reachable from outside the machine, not an internal Docker name. coturn
discovers its own public address at startup; if it gets it wrong (cloud hosts
with several interfaces), pin it with `TURN_EXTERNAL_IP`.

On the firewall (and the cloud security group, if any), open **3478/UDP and TCP**
and the **49160-49200/UDP** range, which is where media flows. This is the part
people forget most: without the open ports coturn starts without complaining and
relays nothing.

A `turn:` TURN server works on a page served over HTTPS. The browser's mixed
content rule applies to page requests, not to WebRTC ICE — TURN does not need TLS
for an HTTPS site to work. On networks that block UDP, 3478/TCP itself is enough
as an exit.

#### Portainer

In Portainer, use **Stacks → Add stack → Repository**, pointing at this
repository: the repository method can build the image from the `Dockerfile`. In
_Environment variables_, provide `VERTICE_HOST` and `TURN_PASSWORD`. Through the
_Web editor_ Portainer does not have the code to build — in that case publish the
image to a registry and replace the `build:` block with
`image: your-registry/vertice-server:1.1.1`.

If you need to import a `.tar` file under **Images**, generate it with
`bash build.sh`. The script exports directly in Docker format, without
provenance; a file created by `docker save` may contain OCI metadata that
Portainer interprets as several images and therefore ignores the tag given during
import.

The TURN service uses `network_mode: host`, which Portainer accepts but which
does not exist in Docker Desktop for macOS and Windows — there coturn must run on
a Linux machine.

#### Checking that TURN works

Starting without errors is not enough: a wrong credential, a closed port or a
wrong external address leave coturn up and useless.

```bash
TURN_URL=turn:$VERTICE_HOST:3478 TURN_USER=vertice TURN_PASSWORD=$TURN_PASSWORD \
  pnpm test:turn
```

It forces WebRTC to use relay only and fails if no `relay` candidate appears. In
the interface, gear → Stream shows whether the client received TURN or is
"STUN only".

## Servers in the desktop app

The desktop app has a persistent rail on the left. The first item is **Local**
(the embedded server); the **+** button adds a server by URL. Added servers
appear below it, and selecting one changes only the content on the right — the
rail, the window and the selected server stay put.

The last selected server is remembered across restarts. If it is offline, it
stays selected and the content area shows the error with **Try again** and
**Open Local**; the rail keeps working. Old installs that only had `server` in
`config.json` are migrated automatically: that server becomes the first item
and stays selected.

The account tab no longer has a server address field; use the rail to add,
remove or switch servers.

`config.json` now stores the list and the selection:

```json
{
  "selected": "https://vertice.example.com",
  "servers": [
    {
      "id": "https://vertice.example.com",
      "url": "https://vertice.example.com",
      "name": "Vértice",
      "addedAt": 0
    }
  ]
}
```

`selected: null` means Local. The old `server` field is kept in sync for one
release so a rollback still opens the same address. `--server=` and
`VERTICE_SERVER` still override the saved selection for development.

### What goes in the URL

It is the same address you would open in the browser to use Vértice: scheme,
host and port, if not the default. The app stores only the origin — a trailing
path is ignored, and a leftover slash does not hurt.

```
https://vertice.example.com          # behind a TLS proxy
https://vertice.example.com:8443     # custom port
http://192.168.0.10:8081            # server on your local network
```

There is nothing to configure for WebSocket: the app derives `ws://`/`wss://`
from the origin itself.

About `http://` on a network address: Chromium only allows microphone and screen
capture in a secure context, so a page at `http://192.168.x.x` would normally
have no audio at all. The desktop app treats the origin **you configured** as
secure so it works on the local network — and warns in the terminal that
signaling (including account passwords) travels unencrypted. Outside your
network, use HTTPS. In the browser there is no such escape: no HTTPS, no
microphone.

One warning worth repeating: the capture bridge (screens, windows and system
audio) is exposed to the origin the app loads. Point the app only at servers you
trust.

## When someone cannot hear anyone

If **some pairs** can hear each other and others cannot, the problem is almost
always NAT: WebRTC tries a direct connection and, behind a restrictive NAT, there
is none. STUN alone does not solve it — you need TURN, which relays the media
(see [Production and restricted networks](#production-and-restricted-networks)).

The app shows this: the person's card gets a **disconnected** icon and a notice
explains why ("No connection to so-and-so. On a restricted network a TURN server
is needed"; with TURN configured, it says it is trying again). In gear → Stream,
the last line says whether TURN is configured or whether it is "STUN only".

A room where **everyone** stops hearing each other at the same time is usually
signaling going down — see `proxy_read_timeout` in the HTTPS section.

## Testing client to client

1. Open the address in two browsers or devices.
2. Sign in with different names.
3. In one client, create a room and copy the code shown in the header.
4. In the other, enter the code in `room code`.
5. Allow the microphone in both clients and test screen sharing.

On the same network, the server can be reached through the IP of the machine
running Node, for example `http://192.168.0.10:8081`. For microphone and screen
on other devices, prefer HTTPS.

Messages such as STUN's `Binding request timed out` are not an Electron crash.
They mean that network interface could not reach the STUN server. On the same
LAN, local candidates may still work; between different networks, configure
TURN.

## Features

- Sign in with a temporary name or create a local account.
- Create a room and share the code or invitation.
- Microphone over WebRTC with `echoCancellation`, `noiseSuppression` and `autoGainControl`.
- Screen sharing with the app's own picker: screens or windows, with thumbnails
  and quality selection.
- Per-participant volume (voice and stream separately), local mute and master volume.
- Per-room chat with attachments and pinned messages. The chat icon next to a
  room **reads the chat without joining**: the room appears in the center — even
  empty — highlighted in the sidebar, and the chat opens on the side; if you are
  already in a call, it stays up and the header reminds you which room you are
  in. What you type there **goes to the open room**, not to the call you are in —
  and going back to your room's chat writes there again.
- Microphone with configurable gain and noise/echo cancellation.
- Fonts served by the server itself (`client/public/fonts`), with no CDN. The
  client's only external contact is optional: the Google Identity Services
  script, loaded only when the person opens the Account tab (without
  `GOOGLE_CLIENT_ID` the button does not even appear), and link previews for
  links pasted in chat, fetched by the **server** (`VERTICE_CHAT_PREVIAS=0`
  disables them).
- System audio together with the screen on Linux (PipeWire/PulseAudio) and Windows.
- WebSocket signaling for users on different machines.
- **Bots** written by you, with the `@vertice/bot-sdk`: one token per bot in the
  admin panel, its own gateway at `wss://…/bots/gateway` and the same channel
  rules as people. A bot is not an account: it does not appear in member
  management, does not receive roles and only sees the channels allowed in the
  panel. It also **joins the voice room as one more mesh peer** (WebRTC, real
  audio) when the program asks — the server still only relays signaling — and
  sends **audio as a voice message** in chat. Bot messages and presence carry the
  **BOT** badge on screen. The contract is in
  [`server/bots/README.md`](../../server/bots/README.md).

## Production and restricted networks

WebRTC tries a direct connection with STUN. For users behind a restrictive NAT,
TURN is required — the `docker-compose.yml` stack already starts one together
with the server, and the recipe is in
[Running with Docker and TURN](#running-with-docker-and-turn).

To use an existing TURN server without the stack, point ICE at it:

```bash
export ICE_SERVERS_JSON='[{"urls":["stun:your-host:3478","turn:your-host:3478"],"username":"vertice","credential":"change-this-password"}]'
pnpm start
```

As an alternative to JSON, the server builds the configuration automatically:

```bash
export TURN_URL='turn:your-host:3478'
export TURN_USER='vertice'
export TURN_PASSWORD='change-this-password'
pnpm start
```

The browser receives these credentials only to negotiate the WebRTC connection.
In production, prefer temporary TURN credentials and use `turns:` with TLS when
the server is configured for it.

For HTTPS, set `HTTPS_KEY` and `HTTPS_CERT` as described in `.env.example`. In
production, use a valid certificate, a database for accounts/rooms and temporary
TURN credentials instead of a fixed password.

Details on how system audio is captured on each platform are in
[System audio](#system-audio).

## Accounts and roles (server mode)

The mode is decided at startup:

- **without `DATABASE_URL`** → local mode: accounts in `contas-locais.json`, no JWT and no
  roles. This is the desktop app and the standalone server, with the usual
  behavior. You can **create an account** in the app's **Account** tab (name,
  password and confirmation); that account organizes groups in local mode —
  guests can only look.
- **with `DATABASE_URL`** → server mode: accounts in Postgres, 15-minute access
  JWT, 30-day rotating refresh, Google sign-in and roles.
- `VERTICE_AUTH=local` disables roles even with Postgres; `VERTICE_AUTH=servidor`
  enables them even on SQLite. The desktop app always passes `auth: "local"`.

In server mode, the **first registered account becomes the Owner** (or the
account named in `VERTICE_DONO`, when it signs in). The Owner sits above every
role, cannot be edited, and is the one who creates the initial roles:

| Role          | Permissions                                   |
| ------------- | --------------------------------------------- |
| Administrator | `administrador` (everything except the Owner) |
| Moderator     | `moderar_chat`, `gerenciar_efeitos`           |
| Member        | none (the default for every new account)      |

Besides role permissions, **each room has its own**, Discord-style: `acessar`
and `conversar`, with exceptions for `@todos`, a role or an account. A room
starts open; an account exception wins over a role exception and, between roles,
"allow" wins over "deny". Owner and Administrator are not blocked by room
exceptions, and whoever created the room never loses their own access. A
**guest** has no role, so they only join where `@all` allows — a room closed to
`@todos` disappears from their list. The gear next to the room opens the editor
for whoever created the room or has `gerenciar_salas`.

**Groups also have permissions** — the same keys, with the same targets. The
gear in the group header opens the editor (Owner/Administrator only, since they
organize groups): what is decided there applies to rooms that **choose to
inherit**. Inheritance is a **separate option on each room**, on the room's
permissions screen, and it is **reversible**: the "Inherit permissions from
_group_" switch can be turned on and off at any time. When on, both layers apply
— the **room exception wins over the group exception**, key by key, and whatever
the room does not specify comes from the group (the row shows "From the group:
deny" when that is the case). A room that is not in any group has nothing to
inherit, and the screen says so. Turning inheritance on (or changing the group)
takes effect immediately: whoever lost access leaves the room and the room
disappears from their list.

**Display name and username are different things.** The **login** (`username`)
is what you type to sign in; the **display name** (the nick) is what others see.
Both live in the **Account** tab, while signed in:

- **Display name**: 2 to 20 characters, with letters (accents allowed), numbers,
  spaces, dots, hyphens or underscores. It appears in **chat**, in the list of
  **who can see** the channel (next to `@login`, when it is someone else) and in
  call names. You can change it as many times as you want — chat history stores
  the name of whoever wrote at the time, so old messages keep the old nick but
  still belong to the same author (the server stores the account, not the name).
- **Username (login)**: changes **every `VERTICE_TROCAR_USUARIO_DIAS` days**
  (default **30**; `0` allows a change at any time). Anyone who has never changed
  it can choose once, without waiting. Changing it requires the **current
  password** — a Google-only account, which has no password, changes it directly
  — and the screen shows the date of the next change. Renaming does not end the
  session: only the old name goes away.
- Both names are **unique**, and one cannot repeat the other: `@name` in chat
  must point to exactly one person, and nobody can impersonate a role. A nick
  also reserves the name for guests (a guest cannot use an account's nick).
- **Mentions**: typing `@` in the composer opens the list of people who can see
  the channel, filtering by nick and login (accent-insensitive, case-insensitive).
  The list shows the **display name** and, next to it, the `@login` — and it is
  the **`@login`** that goes into the text: no spaces, unique and stable
  (changing the nick breaks no mention). ↑↓ choose, Enter or Tab completes, Esc
  closes, and clicking also completes. In history, every mention of someone in
  the channel appears **in green**; when it is **you**, the `@` is solid green
  and the whole message gets a green border. **The person mentioned is notified
  wherever they are** — in another room, in a voice call, in no room at all, as
  long as the app is open — provided they are online and can see the channel
  where the message was written (notifying someone who cannot read the room would
  be notifying them about something they cannot open). It works with `@login` and
  with `@display name`, and `email@ana.com` does not count as a mention.

**Adding an effect** requires `adicionar_efeitos` (the Owner always can):
without it, `POST /efeitos` returns 403 and "+ New" does not even appear. Anyone
with `gerenciar_efeitos` can still delete other people's effects.

### Rooms

With a database, rooms live in the `salas` table (Postgres or SQLite): **name**,
code, password (scrypt hash), owner, permissions and temporary mode. The three
defaults — Pátio, Estúdio and Varanda — are permanent and cannot be deleted.

- **Create**: "New room" asks for the **name**, the **type** (voice or text), an
  optional **code** (without it, the server builds one from the name) and the
  password, if you want to lock it. A voice room is created with you already
  inside.
- **Text type is a channel, not a call**: opening the room shows the chat in the
  center for **reading and writing**, with the same history and the same room
  permissions (`acessar`/`conversar`) — without becoming a member and without
  touching the microphone. You can stay in a voice room (or outside one) while
  chatting in the channel; when there is a call, its controls stay in the footer
  and the panel's **×** returns to the stage. There is no "join" for a text room
  by code: the invitation is the room appearing in the list (`acessar`
  permission).
- **Who can see it**: the dot in the corner of a text room — and the chat's
  **People** tab, inside a voice room — lists every account with `acessar` on
  that channel and the connected guests, with **online** people at the top and
  each person's role tag. The list comes ready from the server and updates itself
  when someone joins, leaves or drops; in local mode it uses the in-memory
  accounts and guests.
- **List**: rooms live in **custom groups**, Discord-style — voice and text can
  share the same group. The person who organizes the server is the **Owner or an
  Administrator**: "+ New group" creates, ✎ renames and ✕ removes (removing does
  not delete the room: it goes to **No group**), and the handle (⠿) drags to
  reorder or move between groups — including an empty group, which shows "Drag a
  room here". The **group header** handle drags the whole category, with its
  rooms (↑↓ on the keyboard also works), and the gear next to it opens the
  group's permissions. Everyone sees the same groups; collapsing a group is a
  viewer preference (▾), and a room created later appears under "No group" until
  it is dragged. In **local mode** (no roles) the organizer is the **account
  created in the app** (Account tab) — guests can only look, as on the server.
  The layout lives in the server database (in local mode, while the server is
  up).
- **Temporary**: with the option checked, a voice room disappears when the last
  person leaves (and its chat with it). Without it, the room stays in the list
  even when empty. A text room is never temporary: it stays until deleted.
- **Delete**: room gear → **Delete room** (Owner, Administrator,
  `gerenciar_salas` or whoever created it). Chat history goes with it.
- **Guest** always creates a temporary voice room and does **not** create a text
  room (without an account there would be no way to delete it). In **local
  mode** a text room lasts while the server is up, since there is no database.

The hierarchy is positional: you only manage roles/members below your own role,
and nobody can grant a permission they do not have. The manager is in gear →
**Server roles**; tags appear in the sidebar and changes apply immediately to
connected people.

**Google sign-in** uses an ID token (Google Identity Services): it only requires
`GOOGLE_CLIENT_ID`, with no client secret. The Google script is loaded only when
the person opens the Account tab; without a network it warns and the password
keeps working. Authorize the app origin (`https://your-host` and
`http://localhost:8081`) in Google Cloud Console.

**Guest** receives a JWT without an account and without roles
(`VERTICE_CONVIDADOS=0` disables it). **Routes**: `/chat/arquivos` and `/efeitos`
(POST) require `Authorization: Bearer <access JWT>`; an unknown `/api` returns a
JSON 404; chat downloads use a signed URL and effect audio is public by UUID. The
admin panel remains on Basic auth, on a separate port.

The refresh token lives in the client's local storage (for "stay signed in") and
the access JWT only in memory. Serve the app over HTTPS: the refresh token travels
during sign-in and is what lets you come back without typing the password.

```bash
VERTICE_JWT_SEGREDO="32-characters-or-more"   # required with DATABASE_URL
GOOGLE_CLIENT_ID="...apps.googleusercontent.com"
VERTICE_DONO=your_user
```
