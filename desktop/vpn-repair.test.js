import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { copiarInstaladorParaTmp, createVpnAgent } from "./vpn/agent.js";

// The real agent answers `connect` before opening the TAP. The fake reproduces
// that order: it replies ok, then emits a helper/TAP error. With
// FAKE_ALWAYS_ERROR=0 the second connect succeeds; with 1 it always fails, to
// prove the bridge does not loop repairing.
const FAKE_AGENT = `#!/usr/bin/env node
import { appendFileSync } from "node:fs";
import readline from "node:readline";
appendFileSync(process.env.FAKE_CMDS, JSON.stringify({ argv: process.argv.slice(2) }) + "\\n");
console.log(JSON.stringify({ type: "hello", protocol: 1, agent: "fake-repair" }));
let connects = 0;
readline.createInterface({ input: process.stdin }).on("line", (line) => {
  let message;
  try { message = JSON.parse(line); } catch { return; }
  appendFileSync(process.env.FAKE_CMDS, JSON.stringify(message) + "\\n");
  if (message.cmd === "stop") process.exit(0);
  if (message.cmd === "connect") {
    connects += 1;
    console.log(JSON.stringify({ type: "response", id: message.id, ok: true }));
    const falhar = process.env.FAKE_ALWAYS_ERROR === "1" || connects === 1;
    setTimeout(() => {
      if (falhar) {
        console.log(JSON.stringify({
          type: "error",
          room: message.room,
          message: "nuvia helper failed (invalid configuration: nuvia helper is not installed); local TAP failed (invalid configuration: TAP indisponivel (Access is denied. (os error 5)))",
        }));
      } else {
        console.log(JSON.stringify({
          type: "status",
          room: message.room,
          phase: "connected",
          relay: false,
        }));
      }
    }, 10);
    return;
  }
  console.log(JSON.stringify({ type: "response", id: message.id, ok: true }));
});
`;

async function waitFor(check, timeout = 4000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (check()) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error("timeout");
}

const agents = [];

function montarAgente({ alwaysError }) {
  const folder = mkdtempSync(join(tmpdir(), "vertice-vpn-repair-"));
  const commandsFile = join(folder, "commands.log");
  const fake = join(folder, "fake-agent.mjs");
  writeFileSync(fake, FAKE_AGENT);
  chmodSync(fake, 0o755);

  process.env.VERTICE_VPN_AGENT_PATH = fake;
  process.env.FAKE_CMDS = commandsFile;
  process.env.FAKE_ALWAYS_ERROR = alwaysError ? "1" : "0";
  delete process.env.NUVIA_SERVER_URL;
  delete process.env.NUVIA_SERVER_UDP;
  delete process.env.NUVIA_MESH_BASE;

  let reparos = 0;
  const agent = createVpnAgent({
    app: {
      isPackaged: false,
      resourcesPath: folder,
      getPath: () => folder,
      getVersion: () => "test",
    },
    log: () => {},
    reparar: async () => {
      reparos += 1;
      return true;
    },
  });
  const commands = () => {
    try {
      return readFileSync(commandsFile, "utf8")
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line));
    } catch {
      return [];
    }
  };
  const limpar = () => {
    agent.stop();
    rmSync(folder, { recursive: true, force: true });
    delete process.env.VERTICE_VPN_AGENT_PATH;
    delete process.env.FAKE_CMDS;
    delete process.env.FAKE_ALWAYS_ERROR;
  };
  const entrada = { agent, commands, limpar, reparos: () => reparos };
  agents.push(entrada);
  return entrada;
}

afterEach(() => {
  while (agents.length > 0) agents.pop().limpar();
});

describe("installer staging", () => {
  it("copies the AppImage installer to a root-readable /tmp dir", () => {
    if (process.platform === "win32") return;
    const source = mkdtempSync(join(tmpdir(), "vertice-fuse-like-"));
    const stagedDirs = [];
    try {
      writeFileSync(
        join(source, "install-helper.sh"),
        "#!/usr/bin/env bash\necho ok\n",
        { mode: 0o755 },
      );
      writeFileSync(join(source, "setup-service.sh"), "#!/usr/bin/env bash\n", {
        mode: 0o755,
      });
      writeFileSync(join(source, "vertice-helper.socket"), "[Socket]\n");
      mkdirSync(join(source, "x64"));
      writeFileSync(join(source, "x64", "vertice-helper"), "binario", {
        mode: 0o755,
      });

      const preparado = copiarInstaladorParaTmp(join(source, "install-helper.sh"));
      stagedDirs.push(preparado.dir);
      assert.ok(existsSync(preparado.script));
      assert.match(readFileSync(preparado.script, "utf8"), /echo ok/);
      assert.ok(existsSync(join(preparado.dir, "x64", "vertice-helper")));
      // Root needs read/execute to run bash on the copied script.
      const modo = statSync(preparado.script).mode & 0o777;
      assert.ok(modo & 0o004, "script should be readable by root");
      assert.ok(modo & 0o001, "script should be executable by root");
    } finally {
      for (const dir of stagedDirs)
        rmSync(dir, { recursive: true, force: true });
      rmSync(source, { recursive: true, force: true });
    }
  });
});

describe("vpn agent helper repair", () => {
  it("repairs once and retries when the TAP error arrives as an event", async () => {
    const { agent, commands, reparos } = montarAgente({ alwaysError: false });
    const events = [];
    agent.onEvent((event) => events.push(event));

    await agent.connect({
      roomCode: "PATIO",
      networkId: "vertice-abc-PATIO",
      capacity: 8,
      secret: "segredo",
    });

    await waitFor(() => reparos() === 1);
    await waitFor(() =>
      events.some(
        (event) =>
          event.type === "status" &&
          event.roomCode === "PATIO" &&
          event.phase === "connected",
      ),
    );

    assert.equal(reparos(), 1);
    const connects = commands().filter((item) => item.cmd === "connect");
    assert.equal(connects.length, 2);
    assert.ok(connects.every((item) => item.room === "PATIO"));
    const erro = events.find((event) => event.type === "error");
    assert.ok(erro);
    assert.match(erro.message, /administrador|componente de rede/i);
  });

  it("does not keep repairing when the retry also fails", async () => {
    const { agent, commands, reparos } = montarAgente({ alwaysError: true });
    const events = [];
    agent.onEvent((event) => events.push(event));

    await agent.connect({
      roomCode: "PATIO",
      networkId: "vertice-abc-PATIO",
      capacity: 8,
      secret: "segredo",
    });

    await waitFor(() => reparos() === 1);
    await waitFor(
      () => events.filter((event) => event.type === "error").length >= 2,
    );
    // Give a hypothetical second repair time to happen.
    await new Promise((resolve) => setTimeout(resolve, 100));

    assert.equal(reparos(), 1);
    assert.equal(
      commands().filter((item) => item.cmd === "connect").length,
      2,
    );
  });
});
