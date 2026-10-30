// Desktop forces local mode even if the environment has VERTICE_AUTH=server and DATABASE_URL:
// accounts in memory, without role tables, without JWT.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { WebSocket } from "ws";

delete process.env.DATABASE_URL;
process.env.VERTICE_AUTH = "servidor";
const pasta = mkdtempSync(join(tmpdir(), "vertice-contas-local-"));
process.env.VERTICE_CHAT_DADOS = pasta;
const { startVerticeServer } = await import("./server.js");

let servidor;
const abertos = [];

before(async () => {
  servidor = await startVerticeServer({
    port: 0,
    auth: "local",
    chat: { dataDir: pasta },
  });
});

after(async () => {
  for (const ws of abertos) ws.terminate();
  await servidor.close();
  delete process.env.VERTICE_AUTH;
  rmSync(pasta, { recursive: true, force: true });
});

async function cliente() {
  const ws = new WebSocket(`ws://localhost:${servidor.port}`);
  const received = [];
  ws.on("message", (bruto) => received.push(JSON.parse(String(bruto))));
  abertos.push(ws);
  await new Promise((r) => ws.once("open", r));
  const speak = (m) => ws.send(JSON.stringify(m));
  const esperar = async (teste, ms = 3000) => {
    const fim = Date.now() + ms;
    while (Date.now() < fim) {
      const achada = [...received].reverse().find(teste);
      if (achada) return achada;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error("não chegou a mensagem esperada");
  };
  speak({ type: "cliente", protocolo: 1, versao: "teste" });
  return { falar: speak, esperar, recebidas: received };
}

describe("forced local mode", () => {
  it("announces local mode and does not create account tables", async () => {
    const c = await cliente();
    const config = await c.esperar((m) => m.type === "auth-config");
    assert.equal(config.modo, "local");
    assert.equal(config.cargos, false);
    assert.equal(existsSync(join(pasta, "contas.sqlite")), false);
  });

  it("guest continues to enter memory, with the usual opaque token", async () => {
    const c = await cliente();
    const session = await c.esperar((m) => m.type === "session");
    assert.ok(session.token);
    c.falar({ type: "guest", name: "visita" });
    const auth = await c.esperar((m) => m.type === "authenticated");
    assert.equal(auth.account, false);
    assert.equal(auth.perfil, undefined);
  });
});
