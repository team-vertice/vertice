// The list of rooms that the server sends to everyone: who is in each room, and only
// in rooms without a password. Up the real server, with WebSocket clients.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { WebSocket } from "ws";

delete process.env.DATABASE_URL;
delete process.env.VERTICE_AUTH;
delete process.env.VERTICE_JWT_SEGREDO;
delete process.env.VERTICE_CHAT_S3_ENDPOINT;
delete process.env.VERTICE_ADMIN_PORT;
const pasta = mkdtempSync(join(tmpdir(), "vertice-salas-"));
process.env.VERTICE_CHAT_DADOS = pasta;
const { startVerticeServer } = await import("./server.js");

let servidor;
const abertos = [];
before(async () => {
  servidor = await startVerticeServer({ port: 0, chat: { dataDir: pasta } });
});
after(async () => {
  for (const ws of abertos) ws.terminate();
  await servidor.close();
  rmSync(pasta, { recursive: true, force: true });
});

async function cliente(name) {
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
  await esperar((m) => m.type === "rooms");
  speak({ type: "guest", name: name });
  await esperar((m) => m.type === "authenticated");
  return { falar: speak, esperar, recebidas: received };
}

const sala = (m, codigo) => m.rooms.find((r) => r.code === codigo);
const aListaCom = (codigo, teste) => (m) => m.type === "rooms" && teste(sala(m, codigo));

describe("lista de salas com participantes", () => {
  it("cada sala sem senha traz quem está nela, com o estado de cada um", async () => {
    const ana = await cliente("ana");
    const bia = await cliente("bia");
    ana.falar({ type: "join-room", code: "PATIO" });
    bia.falar({ type: "join-room", code: "PATIO" });
    const list = await bia.esperar(aListaCom("PATIO", (s) => s?.participantes?.length === 2));
    assert.deepEqual(sala(list, "PATIO").participantes.map((p) => p.name).sort(), ["ana", "bia"]);
    assert.equal(sala(list, "PATIO").count, 2);
    assert.deepEqual(Object.keys(sala(list, "PATIO").participantes[0]).sort(), ["account", "cargo", "deafened", "id", "muted", "name", "screenSharing"]);
    // Anyone outside any room also receives it.
    const fora = await cliente("caio");
    const vista = await fora.esperar(aListaCom("PATIO", (s) => s?.participantes?.length === 2));
    assert.equal(sala(vista, "ESTUDIO").participantes.length, 0);
  });

  it("mudar o estado (mudo, tela) chega a todos pela própria lista", async () => {
    const dani = await cliente("dani");
    const eva = await cliente("eva");
    dani.falar({ type: "join-room", code: "VARANDA" });
    await eva.esperar(aListaCom("VARANDA", (s) => s?.participantes?.some((p) => p.name === "dani")));
    dani.falar({ type: "presence", muted: false, screenSharing: true, deafened: false });
    const list = await eva.esperar(aListaCom("VARANDA", (s) => s?.participantes?.find((p) => p.name === "dani")?.screenSharing === true));
    assert.equal(sala(list, "VARANDA").participantes.find((p) => p.name === "dani").muted, false);
  });

  it("sala com senha: só a quantidade, sem nomes", async () => {
    const owner = await cliente("dono");
    owner.falar({ type: "create-room", code: "COFRE", password: "abcd" });
    const list = await owner.esperar(aListaCom("COFRE", (s) => s?.count === 1));
    assert.equal(sala(list, "COFRE").protegida, true);
    assert.deepEqual(sala(list, "COFRE").participantes, []);
    const curioso = await cliente("curioso");
    const vista = await curioso.esperar(aListaCom("COFRE", (s) => s?.count === 1));
    assert.deepEqual(sala(vista, "COFRE").participantes, []);
    assert.equal(JSON.stringify(curioso.recebidas).includes("dono\",\"account"), false, "o nome do dono não vaza para quem não entrou");
  });

  it("espiar o chat de uma sala com senha é recusado pelo servidor de verdade", async () => {
    const owner = await cliente("dono2");
    owner.falar({ type: "create-room", code: "TRANCA", password: "abcd" });
    await owner.esperar((m) => m.type === "room-joined");
    owner.falar({ type: "chat:enviar", texto: "só para dentro" });
    const curioso = await cliente("curioso2");
    curioso.falar({ type: "chat:espiar", sala: "TRANCA" });
    await curioso.esperar((m) => m.type === "chat:erro");
    assert.equal(curioso.recebidas.some((m) => m.type === "chat:historico"), false);
  });
});
