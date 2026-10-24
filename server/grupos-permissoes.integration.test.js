// Permissões de grupo e a herança opcional por sala, com o servidor de verdade
// (SQLite, VERTICE_AUTH=servidor): o grupo guarda exceções, a sala escolhe
// herdar (e pode voltar atrás), e a exceção da sala sempre vence a do grupo.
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
const pasta = mkdtempSync(join(tmpdir(), "vertice-grupos-permissoes-"));
process.env.VERTICE_CHAT_DADOS = pasta;
process.env.VERTICE_AUTH = "servidor";
process.env.VERTICE_JWT_SEGREDO = "segredo-de-teste-com-mais-de-32-caracteres";
const { startVerticeServer } = await import("./server.js");

const SENHA = "senha-boa-123";
const SALA = "COFRE";
const GRUPO = "g-voz";
let servidor;
const abertos = [];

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
  await c.esperar((m) => m.type === "auth");
  await c.esperar((m) => m.type === "authenticated");
  return c;
}

const naLista = (m, codigo) =>
  m.type === "rooms" && m.rooms.some((sala) => sala.code === codigo);
const foraDaLista = (m, codigo) =>
  m.type === "rooms" && !m.rooms.some((sala) => sala.code === codigo);

describe("permissões de grupo e herança por sala", () => {
  let dono;
  let marina;

  before(async () => {
    dono = await registrar("dono");
    dono.falar({ type: "create-room", code: SALA });
    await dono.esperar((m) => m.type === "room-created" && m.code === SALA);
    await dono.esperar((m) => m.type === "room-joined" && m.room.code === SALA);

    // A sala mora no grupo: é o layout que o Dono salva.
    dono.falar({
      type: "sala:grupos:salvar",
      layout: { grupos: [{ id: GRUPO, nome: "Salas de voz", salas: [SALA] }], soltas: [] },
    });
    await dono.esperar(
      (m) => m.type === "sala:grupos" && m.layout?.grupos?.[0]?.salas?.[0] === SALA,
    );

    marina = await registrar("marina");
  });

  it("quem não é Dono nem Administrador não mexe nas permissões do grupo", async () => {
    marina.falar({
      type: "sala:grupo:permissao",
      grupoId: GRUPO,
      alvo: "@all",
      chave: "acessar",
      valor: "negar",
    });
    const erro = await marina.esperar(
      (m) => m.type === "sala:erro" && /Dono|Administrador/i.test(m.message),
    );
    assert.ok(erro);

    marina.falar({ type: "sala:grupo:permissoes", grupoId: GRUPO });
    const erroLeitura = await marina.esperar(
      (m) => m.type === "sala:erro" && /Dono|Administrador/i.test(m.message),
    );
    assert.ok(erroLeitura);
  });

  it("o Dono lê e define exceções do grupo", async () => {
    dono.falar({ type: "sala:grupo:permissoes", grupoId: GRUPO });
    const resposta = await dono.esperar(
      (m) => m.type === "sala:grupo:permissoes" && m.grupoId === GRUPO,
    );
    assert.deepEqual(resposta.permissoes, {});
    assert.equal(resposta.nome, "Salas de voz");
    assert.ok(resposta.cargos.some((cargo) => cargo.id === "membro"));

    dono.falar({
      type: "sala:grupo:permissao",
      grupoId: GRUPO,
      alvo: "@all",
      chave: "acessar",
      valor: "negar",
    });
    const atualizado = await dono.esperar(
      (m) =>
        m.type === "sala:grupo:permissoes" &&
        m.grupoId === GRUPO &&
        m.permissoes?.["@all"]?.acessar === "negar",
    );
    assert.ok(atualizado);
  });

  it("enquanto a sala não herda, o grupo não muda nada nela", async () => {
    // A sala continua aberta: a herança é uma opção à parte, desligada.
    const lista = await marina.esperar((m) => naLista(m, SALA));
    assert.ok(lista);
    marina.falar({ type: "join-room", code: SALA });
    await marina.esperar((m) => m.type === "room-joined" && m.room.code === SALA);
    marina.falar({ type: "leave-room" });
    // Sair não manda recibo; a folga deixa o servidor fechar a vaga antes do
    // próximo passo (o Dono continua na sala, então ela não fica vazia).
    await new Promise((r) => setTimeout(r, 60));
  });

  it("ligar a herança aplica o grupo: quem não pode entra fica de fora", async () => {
    dono.falar({ type: "sala:herdar", code: SALA, herdar: true });
    const resposta = await dono.esperar(
      (m) => m.type === "sala:permissoes" && m.code === SALA && m.herdaGrupo === true,
    );
    assert.equal(resposta.grupo?.id, GRUPO);
    assert.deepEqual(resposta.grupo?.permissoes, { "@all": { acessar: "negar" } });
    // A sala guarda só as próprias exceções: a herança é uma camada.
    assert.deepEqual(resposta.permissoes, {});

    const fora = await marina.esperar((m) => foraDaLista(m, SALA));
    assert.ok(fora, "a sala trancada pelo grupo some da lista");
    marina.falar({ type: "join-room", code: SALA });
    await marina.esperar((m) => m.type === "acesso-negado" && m.code === SALA);
  });

  it("a exceção da sala vence a do grupo (cargo liberado continua entrando)", async () => {
    dono.falar({
      type: "sala:permissao",
      code: SALA,
      alvo: "cargo:membro",
      chave: "acessar",
      valor: "permitir",
    });
    await dono.esperar(
      (m) =>
        m.type === "sala:permissoes" &&
        m.code === SALA &&
        m.permissoes?.["cargo:membro"]?.acessar === "permitir",
    );
    const deVolta = await marina.esperar((m) => naLista(m, SALA));
    assert.ok(deVolta, "a exceção da sala devolve o acesso");
    marina.falar({ type: "join-room", code: SALA });
    await marina.esperar((m) => m.type === "room-joined" && m.room.code === SALA);
  });

  it("quem perde o acesso com a mudança é retirado na hora", async () => {
    // Marina está dentro pelo cargo; tirar o cargo a deixa só com o grupo (@all nega).
    dono.falar({
      type: "sala:permissao",
      code: SALA,
      alvo: "cargo:membro",
      chave: "acessar",
      valor: null,
    });
    const removida = await marina.esperar(
      (m) => m.type === "acesso-removido" && m.code === SALA,
    );
    assert.match(removida.message, /acesso/i);
  });

  it("desligar a herança devolve o que a sala era antes (reversível)", async () => {
    dono.falar({ type: "sala:herdar", code: SALA, herdar: false });
    const resposta = await dono.esperar(
      (m) => m.type === "sala:permissoes" && m.code === SALA && m.herdaGrupo === false,
    );
    assert.ok(resposta);
    const deVolta = await marina.esperar((m) => naLista(m, SALA));
    assert.ok(deVolta, "sem herança, vale só o que está na sala (aberta)");
  });

  it("só quem organiza os grupos vê as exceções deles no layout", async () => {
    dono.falar({ type: "sala:grupos" });
    const doDono = await dono.esperar(
      (m) => m.type === "sala:grupos" && m.layout?.grupos?.[0]?.permissoes,
    );
    assert.deepEqual(doDono.layout.grupos[0].permissoes, { "@all": { acessar: "negar" } });

    marina.falar({ type: "sala:grupos" });
    const daMarina = await marina.esperar(
      (m) => m.type === "sala:grupos" && m.layout?.grupos?.[0]?.salas?.[0] === SALA,
    );
    assert.equal(daMarina.layout.grupos[0].permissoes, undefined);
  });

  it("sala fora de grupo não pode herdar", async () => {
    dono.falar({ type: "create-room", code: "SOLTA1" });
    await dono.esperar((m) => m.type === "room-created" && m.code === "SOLTA1");
    dono.falar({ type: "sala:herdar", code: "SOLTA1", herdar: true });
    const erro = await dono.esperar((m) => m.type === "sala:erro" && m.code === "SOLTA1");
    assert.match(erro.message, /não está em nenhum grupo/i);
  });
});
