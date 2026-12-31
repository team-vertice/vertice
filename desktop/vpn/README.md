# Vértice local network (agent + helper)

The virtual LAN uses Nuuvia's mesh/relay, but **without** the Nuuvia GUI. Two
processes and one privileged service:

| piece | where it runs | what it does |
|---|---|---|
| `nuvia-agent` | separate, unprivileged process | mesh, relay, identity and JSON-over-stdio protocol with Electron |
| `vertice-helper` | root/Administrator service | creates the `vertice0` adapter, IP/routes and firewall; delivers frames to the agent |
| `agent.js` | Electron main process | starts the agent, speaks JSON and re-emits events to the renderer |

The Vértice helper is **separate** from the Nuuvia helper:

| | Nuuvia | Vértice |
|---|---|---|
| binary | `/usr/bin/nuvia-helper` | `/usr/bin/vertice-helper` |
| service | `nuvia-helper` | `vertice-helper` |
| state/token | `/etc/nuvia/helper.json` | `/etc/vertice/helper.json` |
| loopback port | 4647 | 4648 |
| adapter | `nuvia0` / `nuvia-vpn0` | `vertice0` |
| firewall rules (Windows) | `nuvia-*` | `vertice-*` |

This way the Nuuvia client can stay installed and connected: neither one
replaces, stops or reconfigures the other. For LAN discovery (Minecraft), use
one VPN at a time — multicast routes belong to the kernel.

## Joining the VPN

The room **has no people limit**; the 2–8 limit only applies to those connected
to the VPN. Joining is explicit: the **VPN** button next to the room name sends
`sala:rede:entrar`, and only then does the server hand out credentials (and
refuse if the VPN is full). Each client reports its mesh IP in
`sala:rede:conexao`; the badge next to the name, in the room and in the corner
of the stage card, shows the agent's IP and ping (copyable).

## Global firewall

The **VPN** tab in settings controls a single policy for every room on this
machine (like Nuuvia GUI's global policy): `all`, `games`, `block` or
`custom:tcp:25565,udp:19132-19133,icmp`. The renderer persists the choice in
`localStorage`, sends it on every `connect` and, while the VPN is connected,
sends `firewall` to the agent; it applies the change immediately to every active
mesh through the `watch` channel, without reconnecting.

In custom mode, the **APPS** button lists processes with listening TCP/UDP ports
on this machine (agent `apps` command, via `nuvia-core::apps`) and imports/removes
each app's ports as rules.

## Installation

### Debian/Ubuntu (`.deb`)

`postinst` detects the architecture (`amd64`/`arm64`), installs the right helper
and registers the service in the available init system (systemd, OpenRC, runit or
sysvinit). `postrm` removes everything only on `remove`/`purge`; an upgrade keeps
the service and the token.

```bash
sudo dpkg -i Vertice-X.Y.Z-amd64.deb   # or ...-arm64.deb
```

### AppImage or development checkout

The AppImage is portable and installs no services by itself. On the first VPN
error the app copies the installer to `/tmp/vertice-installer-*` and runs it
through **polkit** (`pkexec`) — root cannot read the AppImage FUSE mount. If you
prefer (or if polkit is unavailable), run once:

```bash
# in the repository
sudo scripts/install-vpn-helper.sh

# AppImage: extract first (sudo/pkexec cannot read the FUSE mount as root)
cd /tmp
/path/Vertice-*.AppImage --appimage-extract
sudo /tmp/squashfs-root/resources/vpn/install-helper.sh
```

The installer picks `x64/` or `arm64/` from `uname -m`. Check:

```bash
systemctl status vertice-helper.socket --no-pager | head -4   # systemd
# OpenRC: rc-service vertice-helper status
# runit:  sv status vertice-helper
ip -brief addr show vertice0
```

### Windows

After installing Vértice, run as administrator:

```powershell
powershell -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\Programs\Vertice\resources\vpn\install-helper.ps1"
```

The TAP driver is the shared `tap-windows6`. The desktop package already ships
the signed driver in `resources/vpn/driver`; `install-helper.ps1` installs the
driver **and** creates/renames a `vertice0` adapter when the machine has no free
TAP adapter. It also copies the driver to `C:\ProgramData\Vertice\driver` so the
service can self-repair. `-DriverDir` is only needed to point at another folder.

## System requirements

| System | Status |
|---|---|
| Windows 10 1809+ / 11 x64 | supported; the package ships the `tap-windows6` driver and the helper (UAC) |
| Windows 11 ARM64 | the x64 app runs under emulation (chat, voice, screen); VPN is hidden because there is no ARM64 kernel TAP driver |
| Linux x86_64 (glibc >= 2.25) | Electron 38 technical floor (Debian 10 / Ubuntu 18.04); Ubuntu 20.04+/Debian 11+ recommended; static agent/helper (musl) |
| Linux ARM64 (glibc >= 2.25) | supported by the `arm64` package/AppImage; static agent/helper |
| Linux with OpenRC, runit or sysvinit | supported: `setup-service.sh` registers the helper instead of requiring systemd |
| Pure Alpine/musl | the Electron app is glibc: it does not run without `gcompat`. The static agent/helper work when the app runs |
| 32-bit Linux (ia32/armhf) | not supported: Electron 38 does not publish those binaries |
| macOS | not supported; the UI hides the VPN |
| Browser / mobile | no VPN by design |

The helper is a service: the `.deb` installs it in `postinst`; Windows and
AppImage/dev need `install-helper` (UAC/root). The app tries `sc start` before
connecting and, if the helper/TAP fails, runs the installer elevated (Windows) or
through `pkexec` (Linux). `/dev/net/tun` must exist on the host/container.

### Known limits (with alternatives)

- **AppImage**: requires FUSE 2; without it use `--appimage-extract-and-run` or
  the `.deb`. On Ubuntu 24.04+ prefer the `.deb`, which installs the AppArmor
  profile and `chrome-sandbox` with the right permissions.
- **Wayland**: screen capture uses PipeWire through `xdg-desktop-portal`; global
  shortcuts use the portal (`GlobalShortcutsPortal`). Without the portal,
  shortcuts fall back to Electron's exclusive mode.
- **Pure Alpine/musl**: Electron is glibc; it needs `gcompat` or a glibc distro.
  The static agent/helper do not have that limitation.
- **Linux ARM64**: global shortcuts use exclusive mode because
  `uiohook-napi` 1.5.5 publishes an x64 binary inside `prebuilds/linux-arm64`
  (upstream bug). The rest of the VPN and voice works.
- **Windows ARM64**: the x64 app runs under emulation, but there is no ARM64
  kernel TAP driver; the VPN is hidden and the rest works.
- **Windows 7/8.1 and 32-bit Linux**: Electron 38 does not support them.

## Key, fingerprint and replicas

- `VERTICE_VPN_SECRET` (env) or `/app/dados/vpn.key` (volume) is the server's
  master key. Only **public** rooms depend on it; password-protected rooms use
  their own password as the secret.
- The relay `networkId` is `vertice-<key fingerprint>-<CODE>`. The server logs
  `[vpn] network key fingerprint ...` at startup.
- **More than one replica**: all of them need the **same** `VERTICE_VPN_SECRET`
  (or the same volume). Different fingerprints = peers never meet; client
  2.8.15+ stops reconnecting and shows `vpn.networkFlapping`.
- Rotating the key rotates public rooms. Client 2.8.15+ notices the new
  `networkId` (room state) and reconnects by itself; older clients must leave
  and rejoin.
- A `VERTICE_VPN_SECRET` shorter than 16 bytes is ignored with a warning; the
  file is used instead.
- `/app/dados` must be writable by the container user (`node`). If `vpn.key`
  cannot be written, the key changes on every restart.

## Relay and network

- The VPN uses a Nuuvia relay (HTTP + UDP, default port `8443`; the endpoint is
  configured by the server). A network that blocks 8443/UDP, inspects TLS or
  only allows 443 cannot connect to the default relay unless `VERTICE_VPN_RELAY`
  and `VERTICE_VPN_UDP` are overridden.
- The relay is configurable **on the server** and travels in the credentials:

  ```bash
  VERTICE_VPN_RELAY=https://relay.example      # HTTP (and UDP host)
  VERTICE_VPN_UDP=relay.example:443            # explicit UDP endpoint
  VERTICE_VPN_SUBNET=10.99.0.0/16              # mesh /16 base
  ```

  `NUVIA_SERVER_URL`/`NUVIA_SERVER_UDP`/`NUVIA_MESH_BASE` are also accepted as
  desktop environment variables. The agent restarts by itself when any of them
  changes.
- `VERTICE_VPN_UDP` is what allows a relay on **443/UDP** (or any port): changing
  only the HTTP URL does not change UDP, which stays on 8443 without an override.
- The mesh uses `10.240.0.0/16` by default. If the client's LAN or another VPN
  already uses that range, set `VERTICE_VPN_SUBNET=10.99.0.0/16`; **every client**
  in the room must receive the same credential (the server provides it).
- Vértice does **not** carry the traffic: the server only issues credentials and
  counts connected peers.

## Desktop local VPN

Local mode does not use the published server: the host opens the **VPN** tab and
creates a Nuuvia room directly on the mesh.

- name: `<identity-tag>[-port].nuuvia.vpn`. The tag is the first 8 bytes of the
  `identity.toml` public key; the port is the embedded server's port (no suffix
  when 8080, because Steam and other programs usually occupy 8080).
- password: optional, set by the host; the joiner types the same one. The
  password is the Nuuvia room secret, not the server account password.
- the joiner enters with `create=false`: wrong name/password fail instead of
  creating a ghost room.
- the app discovers the host's virtual IP by matching the tag against the `tag`
  peer and points signaling at `http://<host-ip>:<port>`. The page is still
  served by the local server; only signaling/chat go over the TAP.
- in the server rail, the VPN host page is opened through a loopback tunnel
  (`http://127.0.0.1:<port>`): Chromium only grants microphone, camera and
  screen capture in a secure context, and the host's plain HTTP mesh IP is not
  one. The tunnel listens on loopback only and forwards TCP (HTTP, WebSocket,
  uploads) to the host through the VPN.
- capacity: 32 peers in the Nuuvia room. The agent sends `max_peers=32`; the
  relay must accept that limit.
- the room is persisted in `localStorage` to reconnect on boot; a boot failure
  falls back to the local server and can be retried from the VPN tab.

## TAP and port

- The helper uses port **4648** and adapter **`vertice0`**. Another service on
  the port or an adapter with a different name produces "helper is not
  installed" or "unexpected TAP name".
- On Windows the service is created with `start= auto` (2.8.15+); the app also
  runs `sc start` before every connection.
- When leaving the **last** room, the agent closes the link with the helper: the
  `vertice0` adapter is removed immediately (on Windows `tap-windows6` deletes
  the instance; on Linux the kernel removes the interface) and `RouteGuard`
  restores the routes. The driver and service remain; the next connection
  recreates the adapter. Closing the app is not necessary.

## Updating the binaries

The Vértice-owned sources live in the private repository
`team-vertice/vertice-nuuvia-vpn`:

- `crates/nuvia-agent` — headless agent (`nuvia-agent` / `Vertice Agent.exe`)
- `crates/vertice-helper` — privileged helper (`vertice-helper`)
- `crates/vertice-session` — Windows Job Object helper (`Vertice Session.exe`)

That repository depends on `nuvia-core` and `nuvia-protocol` from the public
Nuuvia repository (`cesarzxk/nuuvia-vpn`), pinned to the `vertice-support`
branch commit `86f5146` (custom TAP/firewall, `TapHub::unregister`,
`nuvia_core::apps` and `NUVIA_MESH_BASE`).

Linux binaries are **static (musl)** so they do not depend on the build
machine's glibc or the user's. This covers Debian 10, Ubuntu 18.04 and any
distro with glibc >= 2.25 (Electron's floor), plus ARM64.

Build from a checkout of `vertice-nuuvia-vpn`:

```bash
scripts/build-binaries.sh linux-x64     # nuvia-agent + vertice-helper
scripts/build-binaries.sh linux-arm64   # Docker musl cross build
scripts/build-binaries.sh windows-x64   # nuvia-agent + vertice-helper + vertice-session
scripts/build-binaries.sh all
```

The outputs under `dist/` replace the binaries in `desktop/vpn/bin/`:

- `dist/linux/{x64,arm64}/{nuvia-agent,vertice-helper}` →
  `desktop/vpn/bin/linux/{x64,arm64}/`
- `dist/win32/{Vertice Agent.exe,vertice-helper.exe,Vertice Session.exe}` →
  `desktop/vpn/bin/win32/`

Run `npm run check`, `npm run test:desktop`, and build the installers with
`npm run build:linux` (x64 + arm64) and `npm run build:windows`.

The agent accepts `--server=`, `--server-udp=`, `--subnet=` and `--identity=`;
the helper accepts `--foreground`/`--init-state` on Linux and
`--install-service`/`--uninstall-service`/`--service` on Windows.
