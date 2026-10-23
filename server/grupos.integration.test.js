// Grupos da barra lateral, com o servidor de verdade (SQLite, VERTICE_AUTH=
// servidor): o layout é do servidor, vai para todo mundo e só Dono/Administrador
// pode mudar — o resto só olha.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { WebSocket } from "ws";

delete process.env.DATABASE_URL;
delete process.env.VERTICE_CHAT_S3_ENDPOINT;
delete process.env.VERTICE_ADMIN_PORT;
delete process.env.GOOGLE_CLIENT_ID;
delete process.env.VERTICE_CONVIDADOS;
delete process.env.VERTICE_DONO;
const pasta = mkdtempSync(join(tmpdir(), "vertice-grupos-"));
process.env.VERTICE_CHAT_DADOS = pasta;
process.env.VERTICE_AUTH = "servidor";
process.env.VERTICE_JWT_SEGREDO = "segredo-de-teste-com-mais-de-32-caracteres";
const { startVerticeServer } = await import("./server.js");

const SENHA = "senha-boa-123";
let servidor;
const abertos = [];

const LAYOUT = {
  grupos: [
    { id: "g-voz", nome: "Salas de voz", salas: ["PATIO", "MURAL"] },
    { id: "g-texto", nome: "Canais de texto", salas: [] },
  ],
  soltas: ["ESTUDIO"],
};

before(async () => {
  servidor = await startVerticeServer({ port: 0, chat: { dados: pasta } });
});

after(async () => {
  for (const ws of abertos) ws.terminate();
  await servidor.close();
  delete process.env.VERTICE_AUTH;
  delete process.env.VERTICE_JWT_SEGREDO;
  rmSync(pasta, { recursive: true, force: true });
});

async function cliente() {
  const ws = new WebSocket(`ws://localhost:${servidor.port}`);
  const recebidas = [];
  ws.on("message", (bruto) => recebidas.push(JSON.parse(String(bruto))));
  abertos.push(ws);
  await new Promise((r) => ws.once("open", r));
  const falar = (m) => ws.send(JSON.stringify(m));
  const esperar = async (teste, ms = 4000) => {
    const fim = Date.now() + ms;
    while (Date.now() < fim) {
      const achada = [...recebidas].reverse().find(teste);
      if (achada) return achada;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error("não chegou a mensagem esperada");
  };
  falar({ type: "cliente", protocolo: 1, versao: "teste" });
  await esperar((m) => m.type === "auth-config");
  return { ws, falar, esperar, recebidas };
}

async function registrar(nome) {
  const c = await cliente();
  c.falar({ type: "register", username: nome, password: SENHA });
  await c.esperar((m) => m.type === "authenticated");
  return c;
}

async function visitante(nome) {
  const c = await cliente();
  c.falar({ type: "guest", name: nome });
  await c.esperar((m) => m.type === "authenticated");
  return c;
}

const layoutCom = (tamanho) => (m) => m.type === "sala:grupos" && m.layout?.grupos?.length === tamanho;

describe("grupos da barra lateral", () => {
  let dono;
  let marina;

  before(async () => {
    dono = await registrar("dono");
    marina = await registrar("marina");
  });

  it("começa sem grupos, e o Dono recebe o direito de editar", async () => {
    dono.falar({ type: "sala:grupos" });
    const grupos = await dono.esperar((m) => m.type === "sala:grupos");
    assert.equal(grupos.layout, null);
    assert.equal(grupos.podeEditar, true);
  });

  it("o Dono salva e o layout vai para todo mundo; só ele pode editar", async () => {
    dono.falar({ type: "sala:grupos:salvar", layout: LAYOUT });

    const noDono = await dono.esperar(layoutCom(2));
    assert.equal(noDono.podeEditar, true);
    assert.deepEqual(noDono.layout, LAYOUT);

    const naMarina = await marina.esperar(layoutCom(2));
    assert.equal(naMarina.podeEditar, false);
    assert.deepEqual(naMarina.layout, LAYOUT);
  });

  it("quem não é Dono nem Administrador não muda nada", async () => {
    marina.falar({ type: "sala:grupos:salvar", layout: { grupos: [], soltas: [] } });
    const erro = await marina.esperar((m) => m.type === "sala:erro");
    assert.match(erro.message, /Dono ou um Administrador/i);

    marina.falar({ type: "sala:grupos" });
    const atual = await marina.esperar(layoutCom(2));
    assert.deepEqual(atual.layout, LAYOUT);
  });

  it("convidado vê os grupos, mas não edita", async () => {
    const visita = await visitante("visita-grupos");
    const aoEntrar = await visita.esperar((m) => m.type === "sala:grupos");
    assert.equal(aoEntrar.podeEditar, false);
    assert.deepEqual(aoEntrar.layout, LAYOUT);

    visita.falar({ type: "sala:grupos:salvar", layout: { grupos: [], soltas: [] } });
    await visita.esperar((m) => m.type === "sala:erro" && /Administrador/i.test(m.message));

    dono.falar({ type: "sala:grupos" });
    const atual = await dono.esperar(layoutCom(2));
    assert.deepEqual(atual.layout, LAYOUT);
  });

  it("o layout fica no banco", async () => {
    const fim = Date.now() + 3000;
    let linha = null;
    while (Date.now() < fim && !linha) {
      const { DatabaseSync } = await import("node:sqlite");
      const conexao = new DatabaseSync(join(pasta, "salas.sqlite"));
      linha = conexao.prepare("select valor from salas_grupos where chave = 'layout'").get() ?? null;
      conexao.close();
      if (!linha) await new Promise((r) => setTimeout(r, 50));
    }
    assert.ok(linha, "o layout não chegou ao banco");
    assert.deepEqual(JSON.parse(linha.valor), LAYOUT);
  });

  it("antes de guardar, o servidor limpa: id repetido, sala em dois lugares e código torto", async () => {
    dono.falar({
      type: "sala:grupos:salvar",
      layout: {
        grupos: [
          { id: "g1", nome: "  Um  ", salas: ["patio", "MURAL"] },
          { id: "g1", nome: "repetido", salas: ["PATIO"] },
          { id: "id com espaço", nome: "x", salas: [] },
        ],
        soltas: ["MURAL", "ESTUDIO"],
      },
    });
    const grupos = await dono.esperar(
      (m) => m.type === "sala:grupos" && m.layout?.grupos?.[0]?.nome === "Um",
    );
    assert.deepEqual(grupos.layout, {
      grupos: [{ id: "g1", nome: "Um", salas: ["PATIO", "MURAL"] }],
      soltas: ["ESTUDIO"],
    });
  });
});
