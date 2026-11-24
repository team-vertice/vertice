// Vértice ↔ nuvia-agent bridge.
//
// The agent is a separate process (Rust) that owns the Nuuvia mesh and talks
// JSON lines over stdio. This module only starts it, forwards requests and
// re-emits its events. No Nuuvia code is imported into Electron.
import { execFile, execFileSync, spawn } from "node:child_process";
import { connect as conectarTcp } from "node:net";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
} from "node:fs";
import { machine, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import readline from "node:readline";

const here = dirname(fileURLToPath(import.meta.url));
const PLATFORM_DIR =
  process.platform === "win32"
    ? "win32"
    : process.platform === "darwin"
      ? "darwin"
      : "linux";
// Linux ships one static bundle per architecture (x64 and arm64). Windows ships
// x64; the ARM64 system has no TAP kernel driver, so the VPN is hidden there
// even though the x64 app itself runs under emulation.
const ARCH = process.arch === "arm64" ? "arm64" : "x64";
const BINARY = process.platform === "win32" ? "Vertice Agent.exe" : "nuvia-agent";

const identificadorDaCpu = () => {
  try {
    return `${process.env.PROCESSOR_IDENTIFIER ?? ""} ${
      process.env.PROCESSOR_ARCHITECTURE ?? ""
    } ${process.env.PROCESSOR_ARCHITEW6432 ?? ""} ${machine()}`;
  } catch {
    return `${process.env.PROCESSOR_IDENTIFIER ?? ""}`;
  }
};
// Windows on ARM64 runs this x64 build under emulation. tap-windows6 is a
// kernel driver and has no ARM64 variant, so the tunnel can never start: hide
// it instead of offering a button that always fails.
const WINDOWS_ARM = process.platform === "win32" && /arm/i.test(identificadorDaCpu());
const AVISO_WINDOWS_ARM =
  "A VPN não está disponível no Windows em ARM64: o driver TAP-Windows não tem versão para ARM64. O restante do Vértice funciona normalmente.";
// x64 and arm64 are the only bundles we build. The x64 app runs on Windows
// ARM64 under emulation, but the kernel TAP driver does not, hence the extra
// check above.
const PLATAFORMA_SUPORTADA =
  (process.platform === "linux" &&
    (process.arch === "x64" || process.arch === "arm64")) ||
  (process.platform === "win32" && process.arch === "x64" && !WINDOWS_ARM);
const AVISO_PLATAFORMA = WINDOWS_ARM
  ? AVISO_WINDOWS_ARM
  : "A VPN não está disponível nesta arquitetura. Use a versão x64 (Windows) ou x64/arm64 (Linux).";

// The agent reports raw errors from nuvia-core. Translate the ones that need a
// user action (installing or updating the privileged TAP helper) so the UI does
// not show a Rust error string.
function explicarErro(mensagem) {
  const texto = String(mensagem ?? "");
  if (/unexpected TAP name/i.test(texto))
    return "O helper do Vértice está desatualizado e não conhece o adaptador vertice0. Rode de novo o install-helper e tente outra vez.";
  if (/Access is denied|os error 5/i.test(texto))
    return "O Windows recusou o acesso ao TAP/componente de rede (precisa de administrador). O Vértice vai solicitar autorização para instalar/consertar; aceite o UAC.";
  if (/TAP indisponível|TAP open failed|open TAP|tap-windows|TAP adapter/i.test(texto))
    return "O driver TAP-Windows não está disponível. O pacote do Vértice já traz o driver; rode o install-helper como administrador e tente de novo.";
  if (/\/dev\/net\/tun|no such file or directory.*tun|tun.*no such/i.test(texto))
    return "O dispositivo /dev/net/tun não está disponível. Rode `sudo modprobe tun` (ou habilite o módulo no kernel/host) e tente de novo.";
  if (/operation not permitted|EPERM/i.test(texto) && /tap|tun|adapter|helper/i.test(texto))
    return "O sistema recusou o acesso ao TAP. O helper precisa de root (instale com sudo install-helper.sh) e o container/host precisa expor /dev/net/tun.";
  if (/helper is not installed/i.test(texto))
    return "O componente de rede do Vértice (vertice-helper) não está instalado. O Vértice vai pedir autorização (UAC no Windows, polkit/sudo no Linux) para instalar; aceite para conectar.";
  if (/Connection refused|os error 111|os error 10061/i.test(texto))
    return "O serviço vertice-helper não está em execução. Instale/repare o componente de rede do Vértice.";
  if (/Permission denied|permission denied/i.test(texto))
    return "O helper do Vértice recusou a conexão. Reinstale o componente de rede.";
  return texto;
}

/**
 * The AppImage runs from a user-owned FUSE mount. pkexec/sudo becomes root,
 * which usually cannot read that mount (bash reports "Permissão negada").
 * Copy the small installer bundle to a world-readable /tmp directory first.
 * Exported for the regression test.
 */
export function copiarInstaladorParaTmp(script) {
  const staged = mkdtempSync(join(tmpdir(), "vertice-installer-"));
  try {
    cpSync(dirname(script), staged, { recursive: true });
    chmodSync(staged, 0o755);
    execFileSync("chmod", ["-R", "a+rX", staged]);
    return { dir: staged, script: join(staged, "install-helper.sh") };
  } catch (error) {
    try {
      rmSync(staged, { recursive: true, force: true });
    } catch {
      /* best effort */
    }
    throw error;
  }
}

// The Windows helper is registered as an auto-start service, but an update
// stops it to replace the binary and a failed boot can leave it stopped; the
// agent would then fail with "Connection refused". The helper SDDL lets this
// user start it, so try before every connect. Already running (1056) and not
// installed (1060) are harmless.
function iniciarServicoDoHelper() {
  if (process.platform !== "win32") return Promise.resolve();
  const sc = join(
    process.env.SystemRoot ?? "C:\\Windows",
    "System32",
    "sc.exe",
  );
  return new Promise((resolve) => {
    execFile(sc, ["start", "vertice-helper"], { windowsHide: true }, () => {
      // SCM returns before the service opens the loopback port.
      setTimeout(resolve, 1200);
    });
  });
}

export function createVpnAgent({
  app,
  log = () => {},
  onSpawn = () => {},
  // Test hook: the real repair runs an elevated installer and would prompt.
  reparar = null,
}) {
  let child = null;
  let starting = null;
  let nextId = 1;
  let hello = null;
  // Each spawn gets a generation. Killing the old agent while starting a new
  // one must not let the old exit handler clear the new child/hello/pending.
  let geracao = 0;
  // Relay, UDP endpoint and mesh subnet are startup flags of the agent; keep
  // what is running so a different server configuration restarts it.
  const configDoAmbiente = () => ({
    server: process.env.NUVIA_SERVER_URL || null,
    serverUdp: process.env.NUVIA_SERVER_UDP || null,
    subnet: process.env.NUVIA_MESH_BASE || null,
  });
  let configDoAgente = configDoAmbiente();
  const pending = new Map();
  const listeners = new Set();
  // The agent answers `connect` before opening the TAP; a missing helper/TAP
  // failure arrives later as an `error` event. Keep the last payload per room
  // and repair once per manual connect, then retry automatically.
  const ultimoConnect = new Map();
  const reparos = new Set();

  const emit = (event) => {
    for (const listener of listeners) {
      try {
        listener(event);
      } catch {
        /* one listener must not break the others */
      }
    }
  };

  const agentDir = () =>
    process.platform === "linux" ? join(PLATFORM_DIR, ARCH) : PLATFORM_DIR;

  const agentPath = () => {
    const candidates = [
      process.env.VERTICE_VPN_AGENT_PATH,
      app.isPackaged
        ? join(process.resourcesPath, "vpn", process.platform === "linux" ? ARCH : "", BINARY)
        : null,
      join(here, "bin", agentDir(), BINARY),
      // 2.8.16 and older shipped a flat linux/ directory.
      app.isPackaged ? join(process.resourcesPath, "vpn", BINARY) : null,
      join(here, "bin", PLATFORM_DIR, BINARY),
    ].filter(Boolean);
    return candidates.find((path) => existsSync(path)) ?? null;
  };

  const helperInstallerPath = () => {
    const nome = process.platform === "win32" ? "install-helper.ps1" : "install-helper.sh";
    const candidates = [
      app.isPackaged ? join(process.resourcesPath, "vpn", nome) : null,
      join(here, "bin", PLATFORM_DIR, nome),
    ].filter(Boolean);
    return candidates.find((path) => existsSync(path)) ?? null;
  };

  // The helper is a demand-start service and the TAP driver/service may be
  // missing after a Windows reinstall or an update that replaced the binary.
  // install-helper.ps1 elevates itself (one UAC prompt), installs the service
  // under C:\ProgramData\Vertice and starts it. Then we wait for its port.
  const esperarPorta = (porta, prazo) => {
    const fim = Date.now() + prazo;
    return new Promise((resolve) => {
      const tentar = () => {
        const socket = conectarTcp({ port: porta, host: "127.0.0.1" });
        socket.setTimeout(700);
        const falhou = () => {
          socket.destroy();
          if (Date.now() > fim) resolve(false);
          else setTimeout(tentar, 600);
        };
        socket.once("connect", () => {
          socket.destroy();
          resolve(true);
        });
        socket.once("error", falhou);
        socket.once("timeout", falhou);
      };
      tentar();
    });
  };

  const repararHelper = () => {
    if (process.platform === "linux") {
      // AppImage installs do not run a post-install script: repair with the
      // bundled installer through polkit. The .deb already did this in
      // postinst, so this only runs when the helper/service is missing.
      const script = helperInstallerPath();
      if (!script) {
        log("install-helper.sh não encontrado; não dá para reparar o helper");
        return Promise.resolve(false);
      }
      const pkexec = ["/usr/bin/pkexec", "/bin/pkexec"].find((path) => existsSync(path));
      if (!pkexec) {
        log("pkexec não encontrado; instale o helper com sudo install-helper.sh");
        return Promise.resolve(false);
      }
      // The AppImage is a FUSE mount visible only to the logged-in user. Root
      // (pkexec) gets EACCES when bash tries to read the script, which shows up
      // as "Permissão negada". Copy the tiny installer bundle to a normal
      // world-readable /tmp directory first.
      let staged = null;
      let scriptParaRodar = script;
      try {
        const preparado = copiarInstaladorParaTmp(script);
        staged = preparado.dir;
        scriptParaRodar = preparado.script;
        log(`instalador copiado para ${staged} (pkexec não consegue ler o AppImage)`);
      } catch (error) {
        log(
          `não foi possível copiar o instalador para /tmp: ${error.message}; tentando direto`,
        );
        scriptParaRodar = script;
      }
      log(`reparando o helper com ${scriptParaRodar} (vai pedir autorização)`);
      return new Promise((resolve) => {
        execFile(pkexec, ["bash", scriptParaRodar], { timeout: 120000 }, (error) => {
          if (error) log(`install-helper falhou: ${error.message}`);
          void esperarPorta(4648, 20000).then((ok) => {
            if (staged) {
              try {
                rmSync(staged, { recursive: true, force: true });
              } catch {
                /* /tmp is cleaned by the system anyway */
              }
            }
            resolve(ok);
          });
        });
      });
    }
    if (process.platform !== "win32") return Promise.resolve(false);
    const script = helperInstallerPath();
    if (!script) {
      log("install-helper.ps1 não encontrado; não dá para reparar o helper");
      return Promise.resolve(false);
    }
    const powershell = join(
      process.env.SystemRoot ?? "C:\\Windows",
      "System32",
      "WindowsPowerShell",
      "v1.0",
      "powershell.exe",
    );
    log(`reparando o helper com ${script} (vai pedir administrador)`);
    return new Promise((resolve) => {
      // The script elevates itself and exits; wait for the loopback port.
      execFile(
        powershell,
        ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script],
        { windowsHide: true, timeout: 120000 },
        () => {
          void esperarPorta(4648, 90000).then(resolve);
        },
      );
    });
  };

  const erroDeHelper = (error) =>
    /helper is not installed|Connection refused|os error 10061|os error 111|Access is denied|unexpected TAP name|Permission denied|nuvia helper failed|TAP indisponível|TAP open failed|devcon falhou/i.test(
      String(error?.message ?? error),
    );

  const start = () => {
    if (child && !child.killed && hello) return Promise.resolve(hello);
    if (starting) return starting;

    starting = new Promise((resolve, reject) => {
      const path = agentPath();
      if (!path) {
        starting = null;
        reject(new Error("componente VPN não instalado"));
        return;
      }

      const identityPath = join(app.getPath("userData"), "vpn", "identity.toml");
      try {
        mkdirSync(dirname(identityPath), { recursive: true });
      } catch {
        /* the agent reports the real error */
      }

      const args = [`--identity=${identityPath}`];
      if (configDoAgente.server) args.push(`--server=${configDoAgente.server}`);
      if (configDoAgente.serverUdp)
        args.push(`--server-udp=${configDoAgente.serverUdp}`);
      if (configDoAgente.subnet) args.push(`--subnet=${configDoAgente.subnet}`);

      // Never log the room secret: only the executable and identity location.
      log(`iniciando ${path} (identidade ${identityPath})`);
      const minhaGeracao = ++geracao;
      const proc = spawn(path, args, {
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true,
      });
      child = proc;
      // Join the Windows Job Object: if the app dies, this process dies too.
      try {
        onSpawn(proc.pid);
      } catch {
        /* the job object is best effort */
      }
      let settled = false;

      const finish = (error) => {
        if (settled) return;
        settled = true;
        if (minhaGeracao === geracao) starting = null;
        if (error) reject(error);
      };

      readline.createInterface({ input: proc.stdout }).on("line", (line) => {
        let message;
        try {
          message = JSON.parse(line);
        } catch {
          return;
        }

        if (message.type === "hello") {
          hello = message;
          finish();
          resolve(message);
          return;
        }

        if (message.type === "response" && message.id != null) {
          const waiter = pending.get(message.id);
          if (!waiter) return;
          pending.delete(message.id);
          if (message.ok) waiter.resolve(message);
          else waiter.reject(new Error(message.error || "erro no componente VPN"));
          return;
        }

        if (
          message.type === "status" ||
          message.type === "peers" ||
          message.type === "peer" ||
          message.type === "ping" ||
          message.type === "error"
        ) {
          log(
            `evento ${message.type}` +
              (message.room ? ` sala=${message.room}` : "") +
              (message.phase ? ` fase=${message.phase}` : "") +
              (message.relay === undefined ? "" : ` relay=${message.relay}`) +
              (message.message ? ` erro=${message.message}` : ""),
          );
          // `request("connect")` already resolved; helper/TAP failures only
          // appear here. Repair once and retry, so a fresh Windows install
          // asks for UAC instead of dying with "helper is not installed".
          if (
            message.type === "error" &&
            message.room &&
            erroDeHelper(message.message)
          ) {
            void recuperarHelper(message.room);
          }
          emit({
            ...message,
            ...(message.type === "error"
              ? { message: explicarErro(message.message) }
              : {}),
            roomCode: message.room,
          });
        }
      });

      proc.stderr.on("data", (data) => {
        const text = String(data).trim();
        if (text) {
          console.warn(`[vpn] ${text}`);
          log(`stderr ${text}`);
        }
      });

      proc.on("error", (error) => {
        log(`falha ao iniciar: ${error.message}`);
        finish(error);
        emit({ type: "error", phase: "error", message: error.message });
      });

      proc.on("exit", (code) => {
        log(`encerrou com código ${code ?? "?"}`);
        const atual = child === proc;
        if (atual) {
          child = null;
          hello = null;
        }
        // Only reject requests belonging to this process; a request issued to
        // the replacement must survive the old process exiting.
        for (const [id, waiter] of pending) {
          if (waiter.geracao !== minhaGeracao) continue;
          pending.delete(id);
          waiter.reject(new Error("o componente VPN encerrou"));
        }
        if (minhaGeracao === geracao) starting = null;
        if (!settled) finish(new Error("o componente VPN encerrou ao iniciar"));
        if (atual)
          emit({
            type: "status",
            phase: "stopped",
            roomCode: null,
            code: code ?? null,
          });
      });
    });

    return starting;
  };

  const request = async (cmd, payload = {}, timeout = 15000) => {
    await start();
    log(`comando ${cmd}${payload.room ? ` sala=${payload.room}` : ""}`);
    const id = nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error("tempo esgotado no componente VPN"));
      }, timeout);
      pending.set(id, {
        geracao,
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });
      try {
        child.stdin.write(`${JSON.stringify({ id, cmd, ...payload })}\n`);
      } catch (error) {
        pending.delete(id);
        clearTimeout(timer);
        reject(error);
      }
    });
  };

  // Runs at most once per manual connect. The agent's error event has no
  // request id, so a successful repair is retried with the same payload; if
  // the person leaves or reconnects meanwhile, the newer payload wins.
  async function recuperarHelper(room) {
    const payload = ultimoConnect.get(room);
    if (!payload || reparos.has(room)) return;
    reparos.add(room);
    log(`erro de TAP/helper na sala ${room}; reparando o componente de rede`);
    let reparado = false;
    try {
      reparado = await (reparar ?? repararHelper)();
    } catch (error) {
      log(`reparo do componente de rede falhou: ${error.message}`);
    }
    if (!reparado || ultimoConnect.get(room) !== payload) return;
    log(`componente de rede reparado; reconectando a sala ${room}`);
    try {
      await request("connect", payload);
    } catch (error) {
      log(`reconexão após o reparo falhou: ${error.message}`);
    }
  }

  return {
    // Only checks whether the bundle carries the agent; unlike `status()`, it
    // never starts the process (the room button hides itself on platforms
    // without binaries, e.g. Windows ARM64 or a Linux arch without a bundle).
    disponivel: () => PLATAFORMA_SUPORTADA && Boolean(agentPath()),

    async status() {
      if (!PLATAFORMA_SUPORTADA)
        return {
          installed: false,
          agent: null,
          protocol: null,
          rooms: [],
          error: AVISO_PLATAFORMA,
        };
      const installed = Boolean(agentPath());
      if (!installed)
        return {
          installed: false,
          agent: null,
          protocol: null,
          rooms: [],
          error: "componente VPN não instalado",
        };
      try {
        const value = await request("status", {}, 5000);
        return {
          installed: true,
          agent: hello?.agent ?? null,
          protocol: hello?.protocol ?? null,
          fingerprint: hello?.fingerprint ?? null,
          rooms: value.rooms ?? [],
          error: null,
        };
      } catch (error) {
        return {
          installed: true,
          agent: hello?.agent ?? null,
          protocol: hello?.protocol ?? null,
          fingerprint: hello?.fingerprint ?? null,
          rooms: [],
          error: String(error?.message ?? error),
        };
      }
    },

    async connect(input) {
      if (!PLATAFORMA_SUPORTADA) throw new Error(AVISO_PLATAFORMA);
      const desejado = {
        server: input.server || process.env.NUVIA_SERVER_URL || null,
        serverUdp: input.serverUdp || process.env.NUVIA_SERVER_UDP || null,
        subnet: input.subnet || process.env.NUVIA_MESH_BASE || null,
      };
      if (
        desejado.server !== configDoAgente.server ||
        desejado.serverUdp !== configDoAgente.serverUdp ||
        desejado.subnet !== configDoAgente.subnet
      ) {
        // Stop the current agent; the relay only changes with a new process.
        if (child) {
          try {
            child.stdin.write('{"cmd":"stop"}\n');
          } catch {
            /* already closed */
          }
          try {
            child.kill();
          } catch {
            /* already closed */
          }
          child = null;
          hello = null;
          starting = null;
        }
        configDoAgente = desejado;
      }
      await iniciarServicoDoHelper();
      const payload = {
        room: input.roomCode,
        networkId: input.networkId,
        secret: input.secret ?? input.password ?? "",
        capacity: input.capacity,
        ...(input.create !== undefined ? { create: input.create } : {}),
        ...(input.firewall ? { firewall: input.firewall } : {}),
      };
      // A manual connect is a new attempt: allow one repair again. The
      // automatic retry below calls `request` directly and keeps this set.
      reparos.delete(input.roomCode);
      ultimoConnect.set(input.roomCode, payload);
      try {
        await request("connect", payload);
      } catch (error) {
        if (!erroDeHelper(error)) throw error;
        // Missing/stopped helper or an old TAP name: repair once and retry.
        if (!(await repararHelper())) throw error;
        await request("connect", payload);
      }
      return { ok: true };
    },

    async listApps() {
      // Listening TCP/UDP sockets owned by local processes; the settings tab
      // imports their ports into the custom firewall allowlist.
      const resposta = await request("apps", {}, 20000);
      return { ok: true, apps: resposta.apps ?? [] };
    },

    async setFirewall(profile) {
      // Global for every room: the agent applies it to active meshes without
      // reconnecting and keeps it for the next connect.
      await request("firewall", { profile });
      return { ok: true };
    },

    async disconnect(roomCode) {
      reparos.delete(roomCode);
      ultimoConnect.delete(roomCode);
      await request("disconnect", { room: roomCode });
      return { ok: true };
    },

    async install() {
      // The installer travels next to the agent (resources/vpn). Elevation is
      // the system's job: UAC on Windows, polkit/sudo on Linux. The renderer
      // only gets the precise missing piece until the UI drives this call.
      return {
        ok: false,
        error:
          "Instale o componente de rede do Vértice com o install-helper que acompanha o aplicativo (precisa de administrador/sudo).",
      };
    },

    onEvent(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    stop() {
      try {
        child?.stdin.write('{"cmd":"stop"}\n');
      } catch {
        /* already closed */
      }
      try {
        child?.kill();
      } catch {
        /* already closed */
      }
      child = null;
      hello = null;
      reparos.clear();
      ultimoConnect.clear();
      emit({ type: "status", phase: "stopped", roomCode: null, code: null });
    },
  };
}
