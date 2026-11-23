import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import {
  chmodSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createVpnAgent } from "./vpn/agent.js";

// A tiny stand-in for the Rust agent: records its argv (startup flags) and
// answers every JSON command, so the bridge's process/restart logic can be
// tested without the Nuuvia binary.
const FAKE_AGENT = `#!/usr/bin/env node
import { appendFileSync } from "node:fs";
import readline from "node:readline";
appendFileSync(process.env.FAKE_ARGS, JSON.stringify(process.argv.slice(2)) + "\\n");
console.log(JSON.stringify({ type: "hello", protocol: 1, agent: "fake" }));
readline.createInterface({ input: process.stdin }).on("line", (line) => {
  let message;
  try { message = JSON.parse(line); } catch { return; }
  if (message.cmd === "stop") process.exit(0);
  console.log(JSON.stringify({ type: "response", id: message.id, ok: true }));
});
`;

describe("vpn agent bridge", () => {
  let folder;
  let argsFile;
  let agent;
  let previousPath;
  let previousArgs;

  const flags = () => {
    try {
      return readFileSync(argsFile, "utf8")
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line));
    } catch {
      return [];
    }
  };

  before(() => {
    folder = mkdtempSync(join(tmpdir(), "vertice-vpn-agent-"));
    argsFile = join(folder, "argv.log");
    const fake = join(folder, "fake-agent.mjs");
    writeFileSync(fake, FAKE_AGENT);
    chmodSync(fake, 0o755);

    previousPath = process.env.VERTICE_VPN_AGENT_PATH;
    previousArgs = process.env.FAKE_ARGS;
    process.env.VERTICE_VPN_AGENT_PATH = fake;
    process.env.FAKE_ARGS = argsFile;
    delete process.env.NUVIA_SERVER_URL;
    delete process.env.NUVIA_SERVER_UDP;
    delete process.env.NUVIA_MESH_BASE;

    agent = createVpnAgent({
      app: {
        isPackaged: false,
        resourcesPath: folder,
        getPath: () => folder,
        getVersion: () => "test",
      },
      log: () => {},
    });
  });

  after(() => {
    agent?.stop();
    if (previousPath === undefined) delete process.env.VERTICE_VPN_AGENT_PATH;
    else process.env.VERTICE_VPN_AGENT_PATH = previousPath;
    if (previousArgs === undefined) delete process.env.FAKE_ARGS;
    else process.env.FAKE_ARGS = previousArgs;
    rmSync(folder, { recursive: true, force: true });
  });

  it("reports availability without spawning the agent", () => {
    assert.equal(agent.disponivel(), true);
    assert.deepEqual(flags(), []);
  });

  it("passes relay, UDP endpoint and mesh subnet as startup flags", async () => {
    await agent.connect({
      roomCode: "PATIO",
      networkId: "vertice-abc-PATIO",
      capacity: 8,
      secret: "segredo",
      server: "https://relay.exemplo",
      serverUdp: "relay.exemplo:443",
      subnet: "10.99.0.0/16",
    });

    const [primeiro] = flags();
    assert.ok(primeiro.some((arg) => arg === "--server=https://relay.exemplo"));
    assert.ok(primeiro.some((arg) => arg === "--server-udp=relay.exemplo:443"));
    assert.ok(primeiro.some((arg) => arg === "--subnet=10.99.0.0/16"));
    assert.ok(primeiro.some((arg) => arg.startsWith("--identity=")));
  });

  it("restarts the agent when the network configuration changes", async () => {
    await agent.connect({
      roomCode: "PATIO",
      networkId: "vertice-abc-PATIO",
      capacity: 8,
      secret: "segredo",
      server: "https://relay.exemplo",
      serverUdp: "relay.exemplo:443",
      subnet: "10.100.0.0/16",
    });

    const inicializacoes = flags();
    assert.equal(inicializacoes.length, 2);
    assert.ok(
      inicializacoes[1].some((arg) => arg === "--subnet=10.100.0.0/16"),
    );
  });
});
