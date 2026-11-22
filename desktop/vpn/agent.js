// Vértice ↔ nuvia-agent bridge.
//
// The agent is a separate process (Rust) that owns the Nuuvia mesh and talks
// JSON lines over stdio. This module only starts it, forwards requests and
// re-emits its events. No Nuuvia code is imported into Electron.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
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
// Windows binary is named like the app so it is recognisable in the task
// manager; Linux keeps the upstream name.
const BINARY = process.platform === "win32" ? "Vertice Agent.exe" : "nuvia-agent";

// The agent reports raw errors from nuvia-core. Translate the ones that need a
// user action (installing or updating the privileged TAP helper) so the UI does
// not show a Rust error string.
function explicarErro(mensagem) {
  const texto = String(mensagem ?? "");
  if (/unexpected TAP name/i.test(texto))
    return "O helper do Vértice está desatualizado e não conhece o adaptador vertice0. Rode de novo o install-helper e tente outra vez.";
  if (/helper is not installed/i.test(texto))
    return "O componente de rede do Vértice (vertice-helper) não está instalado. Rode o install-helper e tente outra vez.";
  if (/Connection refused|os error 111|os error 10061/i.test(texto))
    return "O serviço vertice-helper não está em execução. Instale/repare o componente de rede do Vértice.";
  if (/Permission denied|permission denied/i.test(texto))
    return "O helper do Vértice recusou a conexão. Reinstale o componente de rede.";
  return texto;
}

export function createVpnAgent({ app, log = () => {}, onSpawn = () => {} }) {
  let child = null;
  let starting = null;
  let nextId = 1;
  let hello = null;
  const pending = new Map();
  const listeners = new Set();

  const emit = (event) => {
    for (const listener of listeners) {
      try {
        listener(event);
      } catch {
        /* one listener must not break the others */
      }
    }
  };

  const agentPath = () => {
    const candidates = [
      process.env.VERTICE_VPN_AGENT_PATH,
      app.isPackaged ? join(process.resourcesPath, "vpn", BINARY) : null,
      join(here, "bin", PLATFORM_DIR, BINARY),
    ].filter(Boolean);
    return candidates.find((path) => existsSync(path)) ?? null;
  };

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
      if (process.env.NUVIA_SERVER_URL)
        args.push(`--server=${process.env.NUVIA_SERVER_URL}`);

      // Never log the room secret: only the executable and identity location.
      log(`iniciando ${path} (identidade ${identityPath})`);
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
        starting = null;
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
        child = null;
        hello = null;
        for (const waiter of pending.values())
          waiter.reject(new Error("o componente VPN encerrou"));
        pending.clear();
        starting = null;
        if (!settled) finish(new Error("o componente VPN encerrou ao iniciar"));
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

  return {
    async status() {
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
          rooms: value.rooms ?? [],
          error: null,
        };
      } catch (error) {
        return {
          installed: true,
          agent: hello?.agent ?? null,
          protocol: hello?.protocol ?? null,
          rooms: [],
          error: String(error?.message ?? error),
        };
      }
    },

    async connect(input) {
      await request("connect", {
        room: input.roomCode,
        networkId: input.networkId,
        secret: input.secret ?? input.password ?? "",
        capacity: input.capacity,
        ...(input.firewall ? { firewall: input.firewall } : {}),
      });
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
    },
  };
}
