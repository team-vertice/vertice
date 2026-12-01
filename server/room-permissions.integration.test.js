// Permissions per room in published mode, with the real server: entry, chat, effects and the
// guest who only enters where @all leaves. Runs on SQLite (VERTICE_AUTH=server), without
// needing Postgres.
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
const folder = mkdtempSync(join(tmpdir(), "vertice-permissoes-sala-"));
process.env.VERTICE_CHAT_DADOS = folder;
process.env.VERTICE_AUTH = "servidor";
process.env.VERTICE_JWT_SEGREDO = "segredo-de-teste-com-mais-de-32-caracteres";
const { startVerticeServer } = await import("./server.js");

const PASSWORD = "senha-boa-123";
const ROOM = "COFRE";
let server;
const abertos = [];

before(async () => {
  server = await startVerticeServer({ port: 0, chat: { dataDir: folder } });
});

after(async () => {
  for (const ws of abertos) ws.terminate();
  await server.close();
  delete process.env.VERTICE_AUTH;
  delete process.env.VERTICE_JWT_SEGREDO;
  rmSync(folder, { recursive: true, force: true });
});

async function client() {
  const ws = new WebSocket(`ws://localhost:${server.port}`);
  const received = [];
  ws.on("message", (bruto) => received.push(JSON.parse(String(bruto))));
  abertos.push(ws);
  await new Promise((r) => ws.once("open", r));
  const speak = (m) => ws.send(JSON.stringify(m));
  const esperar = async (teste, ms = 4000) => {
    const fim = Date.now() + ms;
    while (Date.now() < fim) {
      const achada = [...received].reverse().find(teste);
      if (achada) return achada;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error("the expected message did not arrive");
  };
  speak({ type: "client", protocol: 2, version: "2.10.1" });
  await esperar((m) => m.type === "auth-config");
  return { ws, falar: speak, esperar, recebidas: received };
}

async function registrar(name) {
  const c = await client();
  c.falar({ type: "register", username: name, password: PASSWORD });
  const auth = await c.esperar((m) => m.type === "auth");
  await c.esperar((m) => m.type === "authenticated");
  return { ...c, auth };
}

/**
 * Log in to an account that already exists (the Owner is born in the first describe).
 */
async function entrar(name) {
  const c = await client();
  c.falar({ type: "login", username: name, password: PASSWORD });
  const auth = await c.esperar((m) => m.type === "auth");
  await c.esperar((m) => m.type === "authenticated");
  return { ...c, auth };
}

async function guest(name) {
  const c = await client();
  c.falar({ type: "guest", guestName: name });
  await c.esperar((m) => m.type === "authenticated");
  return c;
}

const naLista = (m, codigo) =>
  m.type === "rooms" && m.rooms.some((room) => room.code === codigo);
const foraDaLista = (m, codigo) =>
  m.type === "rooms" && !m.rooms.some((room) => room.code === codigo);

it("does not send the room list before the identity is known", async () => {
  const c = await client();
  await new Promise((r) => setTimeout(r, 250));
  assert.equal(
    c.recebidas.some((m) => m.type === "rooms"),
    false,
    "hidden rooms must not leak during the handshake",
  );
  c.falar({ type: "guest", guestName: "curioso" });
  await c.esperar((m) => m.type === "authenticated");
  const list = await c.esperar((m) => m.type === "rooms");
  assert.ok(Array.isArray(list.rooms));
});

describe("permissions per room", () => {
  let owner;
  let marina;
  let visita;

  before(async () => {
    owner = await registrar("dono");
    marina = await registrar("marina");
    visita = await guest("visita");
    owner.falar({ type: "create-room", code: ROOM });
    await owner.esperar((m) => m.type === "room-created" && m.code === ROOM);
    await owner.esperar((m) => m.type === "room-joined" && m.room.code === ROOM);
  });

  it("the creator sees the room and can manage permissions", async () => {
    const list = await owner.esperar(
      (m) => m.type === "rooms" && m.rooms.some((s) => s.code === ROOM && s.manage),
    );
    const room = list.rooms.find((s) => s.code === ROOM);
    assert.equal(room.canChat, true);

    owner.falar({ type: "room:permissions", code: ROOM });
    const resposta = await owner.esperar(
      (m) => m.type === "room:permissions" && m.code === ROOM,
    );
    assert.deepEqual(resposta.permissions, {});
    assert.ok(resposta.roles.some((role) => role.id === "membro"));
    assert.ok(resposta.members.some((member) => member.userName === "marina"));
  });

  it("whoever does not manage the room cannot even read the exception map", async () => {
    marina.falar({ type: "room:permissions", code: ROOM });
    const error = await marina.esperar((m) => m.type === "room:error" && m.code === ROOM);
    assert.match(error.message, /não pode gerenciar/i);
  });

  it("@all deny locks the room for a member without an exception and for a guest", async () => {
    owner.falar({
      type: "room:permission",
      code: ROOM,
      target: "@all",
      key: "acessar",
      value: "negar",
    });
    await owner.esperar(
      (m) => m.type === "room:permissions" && m.permissions?.["@all"]?.acessar === "negar",
    );

    marina.falar({ type: "join-room", code: ROOM });
    const negado = await marina.esperar(
      (m) => m.type === "access-denied" && m.code === ROOM,
    );
    assert.match(negado.message, /não tem acesso/i);

    visita.falar({ type: "join-room", code: ROOM });
    await visita.esperar((m) => m.type === "access-denied" && m.code === ROOM);
    assert.ok(await marina.esperar((m) => foraDaLista(m, ROOM)));
    assert.ok(await visita.esperar((m) => foraDaLista(m, ROOM)));

    // New guests enter with the filtered list, without waiting for an announcement.
    const other = await guest("outra");
    const ultimaLista = await other.esperar((m) => m.type === "rooms");
    assert.ok(!ultimaLista.rooms.some((s) => s.code === ROOM));
  });

  it("an allowed role beats the closed @all, but does not reach the guest", async () => {
    owner.falar({
      type: "room:permission",
      code: ROOM,
      target: "cargo:membro",
      key: "acessar",
      value: "permitir",
    });
    await owner.esperar(
      (m) =>
        m.type === "room:permissions" &&
        m.permissions?.["cargo:membro"]?.acessar === "permitir",
    );
    // The list of those who hold the role returns to the room.
    assert.ok(await marina.esperar((m) => naLista(m, ROOM)));

    marina.falar({ type: "join-room", code: ROOM });
    await marina.esperar((m) => m.type === "room-joined" && m.room.code === ROOM);

    visita.falar({ type: "join-room", code: ROOM });
    await visita.esperar((m) => m.type === "access-denied" && m.code === ROOM);
  });

  it("restricted chat blocks the message and the sidebar reflects it", async () => {
    owner.falar({
      type: "room:permission",
      code: ROOM,
      target: "@all",
      key: "conversar",
      value: "negar",
    });
    const daMarina = await marina.esperar(
      (m) =>
        m.type === "rooms" &&
        m.rooms.some((s) => s.code === ROOM && s.canChat === false),
    );
    assert.equal(daMarina.rooms.find((s) => s.code === ROOM).canChat, false);

    marina.falar({ type: "chat:send", messageText: "oi", idLocal: "1" });
    await marina.esperar(
      (m) => m.type === "chat:error" && /não pode enviar mensagens/i.test(m.message),
    );

    // The Owner manages: the exception does not close the room for him.
    owner.falar({ type: "chat:send", messageText: "eu posso", idLocal: "2" });
    const message = await owner.esperar(
      (m) => m.type === "chat:message" && m.message?.messageText === "eu posso",
    );
    assert.equal(message.message.messageText, "eu posso");
  });

  it("chat uploads are also blocked by the role permission", async () => {
    owner.falar({
      type: "room:permission",
      code: ROOM,
      target: "cargo:membro",
      key: "conversar",
      value: "negar",
    });
    await owner.esperar(
      (m) => m.type === "room:permissions" && m.permissions?.["cargo:membro"]?.conversar === "negar",
    );

    const resposta = await fetch(`http://localhost:${server.port}/chat/arquivos`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${marina.auth.access}`,
        "Content-Type": "text/plain",
        "X-Vertice-Nome": "recado.txt",
      },
      body: "x",
    });
    assert.equal(resposta.status, 403);
    assert.match((await resposta.json()).erro, /não pode enviar/i);

    // O Dono continua podendo subir.
    const doDono = await fetch(`http://localhost:${server.port}/chat/arquivos`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${owner.auth.access}`,
        "Content-Type": "text/plain",
        "X-Vertice-Nome": "recado.txt",
      },
      body: "x",
    });
    assert.equal(doDono.status, 201);
  });

  it("removing access from someone inside removes them from the room", async () => {
    owner.falar({
      type: "room:permission",
      code: ROOM,
      target: "cargo:membro",
      key: "acessar",
      value: "negar",
    });
    const removido = await marina.esperar(
      (m) => m.type === "access-removed" && m.code === ROOM,
    );
    assert.match(removido.message, /acesso .* removido/i);
    assert.ok(await marina.esperar((m) => foraDaLista(m, ROOM)));
    assert.ok(
      await owner.esperar(
        (m) =>
          m.type === "rooms" &&
          m.rooms.some(
            (s) => s.code === ROOM && s.participants?.every((p) => p.displayName !== "marina"),
          ),
      ),
    );
  });

  it("adding an effect requires the role permission", async () => {
    const body = JSON.stringify({
      texto: "aplausos",
      icone: "👏",
      mime: "audio/mpeg",
      audio: Buffer.from("ID3").toString("base64"),
    });
    const semPermissao = await fetch(`http://localhost:${server.port}/efeitos`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${marina.auth.access}`,
        "Content-Type": "application/json",
      },
      body: body,
    });
    assert.equal(semPermissao.status, 403);
    assert.match((await semPermissao.json()).erro, /permissão/i);

    const comPermissao = await fetch(`http://localhost:${server.port}/efeitos`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${owner.auth.access}`,
        "Content-Type": "application/json",
      },
      body: body,
    });
    assert.equal(comPermissao.status, 201);
    const { efeito } = await comPermissao.json();
    assert.equal(efeito.texto, "aplausos");
  });

  it("whoever created the room manages it and does not lock themselves out", async () => {
    const room = "CANTO";
    marina.falar({ type: "create-room", code: room });
    await marina.esperar((m) => m.type === "room-created" && m.code === room);
    await marina.esperar((m) => m.type === "room-joined" && m.room.code === room);
    assert.ok(
      await marina.esperar(
        (m) => m.type === "rooms" && m.rooms.some((s) => s.code === room && s.manage),
      ),
    );

    marina.falar({
      type: "room:permission",
      code: room,
      target: "@all",
      key: "acessar",
      value: "negar",
    });
    await marina.esperar(
      (m) => m.type === "room:permissions" && m.code === room && m.permissions?.["@all"]?.acessar === "negar",
    );
    // The creator continues to see the room itself...
    assert.ok(
      await marina.esperar((m) => m.type === "rooms" && m.rooms.some((s) => s.code === room)),
    );
    // ...and the guest doesn't enter.
    visita.falar({ type: "join-room", code: room });
    await visita.esperar((m) => m.type === "access-denied" && m.code === room);
  });
});

describe("rooms in the database", () => {
  let owner;
  let visita;

  const openDatabaseDeSalas = async () => {
    const { DatabaseSync } = await import("node:sqlite");
    const connection = new DatabaseSync(join(folder, "salas.sqlite"));
    return {
      linha(code) {
        const achada = connection
          .prepare(
            "select code, name, kind, temporary, permissions from rooms where code = ?",
          )
          .get(code);
        return achada ? { ...achada } : null;
      },
      fechar: () => connection.close(),
    };
  };

  /**
   * Recording is asynchronous; wait for the database to reflect before charging.
   */
  const esperarNoBanco = async (teste, ms = 2500) => {
    const fim = Date.now() + ms;
    while (Date.now() < fim) {
      const bd = await openDatabaseDeSalas();
      const achado = teste(bd);
      bd.fechar();
      if (achado) return achado;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error("o banco não refletiu a mudança a tempo");
  };

  before(async () => {
    owner = await entrar("dono");
    visita = await guest("visita-do-banco");
  });

  it("creates with a name, shows it in the list and saves it to the database", async () => {
    owner.falar({ type: "create-room", roomName: "Sala do Cesar" });
    const criada = await owner.esperar(
      (m) => m.type === "room-created" && m.roomName === "Sala do Cesar",
    );
    assert.equal(criada.code, "SALADOCE");
    assert.equal(criada.temporary, false);

    const list = await visita.esperar(
      (m) => m.type === "rooms" && m.rooms.some((s) => s.code === "SALADOCE"),
    );
    assert.equal(list.rooms.find((s) => s.code === "SALADOCE").roomName, "Sala do Cesar");

    const linha = await esperarNoBanco((bd) => bd.linha("SALADOCE"));
    assert.equal(linha.name, "Sala do Cesar");
    assert.equal(linha.temporary, 0);
  });

  it("text room: channel on creation, in the list and in the database, without joining the call", async () => {
    owner.falar({ type: "create-room", code: "MURAL", roomName: "Mural", kind: "text" });
    const criada = await owner.esperar(
      (m) => m.type === "room-created" && m.code === "MURAL",
    );
    assert.equal(criada.kind, "text");
    assert.equal(criada.roomName, "Mural");
    assert.equal(criada.temporary, false);
    // Whoever creates already has the channel open; it doesn't "enter" it like a call.
    await owner.esperar((m) => m.type === "room:opened" && m.code === "MURAL");
    assert.equal(
      owner.recebidas.some((m) => m.type === "room-joined" && m.room.code === "MURAL"),
      false,
    );

    const list = await visita.esperar(
      (m) =>
        m.type === "rooms" &&
        m.rooms.some((s) => s.code === "MURAL" && s.kind === "text"),
    );
    assert.equal(list.rooms.find((s) => s.code === "MURAL").roomName, "Mural");
    assert.equal(list.rooms.find((s) => s.code === "MURAL").count, 0);

    const linha = await esperarNoBanco((bd) => bd.linha("MURAL"));
    assert.equal(linha.kind, "text");
  });

  it("text room: opens for reading and writing without being a member, and join-room is refused", async () => {
    // A new guest, who is not on any call.
    const leitora = await guest("leitora");
    leitora.falar({ type: "room:open", code: "MURAL" });
    await leitora.esperar((m) => m.type === "room:opened" && m.code === "MURAL");
    await leitora.esperar((m) => m.type === "chat:history" && m.room === "MURAL");

    leitora.falar({ type: "chat:send", messageText: "oi do convidado", idLocal: "g1" });
    const minha = await leitora.esperar(
      (m) => m.type === "chat:message" && m.message?.messageText === "oi do convidado",
    );
    assert.equal(minha.message.author, "leitora");
    // Whoever is reading the channel also receives it (the room is the same).
    await owner.esperar(
      (m) => m.type === "chat:message" && m.message?.messageText === "oi do convidado",
    );

    // The text room is not a call: anyone who is already in a voice room remains in it.
    owner.falar({ type: "join-room", code: "MURAL" });
    assert.ok(
      await owner.esperar((m) => m.type === "error" && /só de texto/i.test(m.message)),
    );
  });

  it("a password-protected text room only opens with the right password", async () => {
    owner.falar({
      type: "create-room",
      code: "DIARIO",
      roomName: "Diário",
      kind: "text",
      password: "1234",
    });
    await owner.esperar((m) => m.type === "room:opened" && m.code === "DIARIO");

    const bento = await registrar("bento");
    bento.falar({ type: "room:open", code: "DIARIO" });
    const semSenha = await bento.esperar(
      (m) => m.type === "password-required" && m.code === "DIARIO",
    );
    assert.equal(semSenha.text, true);
    assert.equal(semSenha.wrongAttempt, false);

    bento.falar({ type: "room:open", code: "DIARIO", password: "errada" });
    assert.ok(
      await bento.esperar(
        (m) => m.type === "password-required" && m.code === "DIARIO" && m.wrongAttempt === true,
      ),
    );

    bento.falar({ type: "room:open", code: "DIARIO", password: "1234" });
    await bento.esperar((m) => m.type === "room:opened" && m.code === "DIARIO");
  });

  it("a guest cannot create a text room: there would be no way to delete it", async () => {
    const other = await guest("outro");
    other.falar({ type: "create-room", code: "GUESTE", kind: "texto" });
    assert.ok(
      await other.esperar(
        (m) => m.type === "error" && /conta para criar uma sala de texto/i.test(m.message),
      ),
    );
  });

  it("a persistent room stays in the list after it empties", async () => {
    owner.falar({ type: "create-room", code: "FIXA", roomName: "Fixa" });
    await owner.esperar((m) => m.type === "room-created" && m.code === "FIXA");
    await owner.esperar((m) => m.type === "room-joined" && m.room.code === "FIXA");
    owner.falar({ type: "leave-room" });

    const list = await visita.esperar(
      (m) => m.type === "rooms" && m.rooms.some((s) => s.code === "FIXA"),
    );
    assert.equal(list.rooms.find((s) => s.code === "FIXA").roomName, "Fixa");

    visita.falar({ type: "join-room", code: "FIXA" });
    await visita.esperar((m) => m.type === "room-joined" && m.room.code === "FIXA");
    visita.falar({ type: "leave-room" });
  });

  it("a temporary room disappears when the last person leaves (and leaves the database)", async () => {
    owner.falar({ type: "create-room", code: "RAPIDA", roomName: "Rápida", temporary: true });
    const criada = await owner.esperar(
      (m) => m.type === "room-created" && m.code === "RAPIDA",
    );
    assert.equal(criada.roomName, "Rápida");
    assert.equal(criada.temporary, true);
    await visita.esperar(
      (m) => m.type === "rooms" && m.rooms.some((s) => s.code === "RAPIDA"),
    );
    assert.ok(await esperarNoBanco((bd) => bd.linha("RAPIDA")));

    owner.falar({ type: "leave-room" });
    await visita.esperar(
      (m) => m.type === "rooms" && !m.rooms.some((s) => s.code === "RAPIDA"),
    );
    await esperarNoBanco((bd) => bd.linha("RAPIDA") === null);

    visita.falar({ type: "join-room", code: "RAPIDA" });
    await visita.esperar((m) => m.type === "error" && /não encontrada/i.test(m.message));
  });

  it("room permissions go to the database", async () => {
    owner.falar({ type: "create-room", code: "PERM", roomName: "Perm" });
    await owner.esperar((m) => m.type === "room-created" && m.code === "PERM");
    owner.falar({
      type: "room:permission",
      code: "PERM",
      target: "@all",
      key: "conversar",
      value: "negar",
    });
    await owner.esperar(
      (m) =>
        m.type === "room:permissions" &&
        m.code === "PERM" &&
        m.permissions?.["@all"]?.conversar === "negar",
    );

    const linha = await esperarNoBanco((bd) => {
      const achada = bd.linha("PERM");
      return achada &&
        JSON.parse(achada.permissions)?.["@all"]?.conversar === "negar"
        ? achada
        : null;
    });
    assert.equal(linha.code, "PERM");
  });

  it("whoever manages deletes the room and those inside leave", async () => {
    owner.falar({ type: "create-room", code: "LIXO", roomName: "Lixo" });
    await owner.esperar((m) => m.type === "room-created" && m.code === "LIXO");
    visita.falar({ type: "join-room", code: "LIXO" });
    await visita.esperar((m) => m.type === "room-joined" && m.room.code === "LIXO");

    owner.falar({ type: "room:delete", code: "LIXO" });
    const apagada = await visita.esperar(
      (m) => m.type === "room-deleted" && m.code === "LIXO",
    );
    assert.match(apagada.message, /apagada/i);
    assert.ok(
      await visita.esperar(
        (m) => m.type === "rooms" && !m.rooms.some((s) => s.code === "LIXO"),
      ),
    );
    visita.falar({ type: "join-room", code: "LIXO" });
    await visita.esperar((m) => m.type === "error" && /não encontrada/i.test(m.message));
  });

  it("a default room cannot be deleted", async () => {
    owner.falar({ type: "room:delete", code: "PATIO" });
    const error = await owner.esperar((m) => m.type === "room:error" && m.code === "PATIO");
    assert.match(error.message, /padrão/i);
  });
});


describe("catalog of text and voice permissions", () => {
  const SALA = "CATALOGO";
  let owner;
  let alvo;
  let visita;
  let visitaId;

  before(async () => {
    owner = await entrar("dono");
    alvo = await registrar("catalogo-alvo");
    visita = await guest("catalogo-visita");
    owner.falar({ type: "create-room", code: SALA });
    await owner.esperar((m) => m.type === "room-created" && m.code === SALA);
    await owner.esperar((m) => m.type === "room-joined" && m.room.code === SALA);
    visitaId = visita.recebidas.find((m) => m.type === "session")?.id ?? null;
  });

  const definir = async (chave, valor, target = "@all") => {
    owner.falar({ type: "room:permission", code: SALA, target, key: chave, value: valor });
    await owner.esperar(
      (m) =>
        m.type === "room:permissions" &&
        m.code === SALA &&
        (m.permissions?.[target]?.[chave] ?? null) === valor,
    );
  };

  it("connect and speak are separate from seeing the room", async () => {
    visita.falar({ type: "join-room", code: SALA });
    await visita.esperar((m) => m.type === "room-joined" && m.room.code === SALA);

    await definir("conectar", "negar");
    visita.falar({ type: "join-room", code: SALA });
    const negado = await visita.esperar(
      (m) => m.type === "access-denied" && m.code === SALA,
    );
    assert.match(negado.message, /entrar nesta chamada/i);
    await definir("conectar", "permitir");

    await definir("falar", "negar");
    visita.falar({ type: "join-room", code: SALA });
    const entrada = await visita.esperar(
      (m) =>
        m.type === "room-joined" &&
        m.room.code === SALA &&
        m.room.canSpeak === false,
    );
    assert.ok(entrada.room.canSpeak === false);
    visita.falar({ type: "presence", muted: false, screenSharing: false, deafened: false, camera: false });
    const aviso = await visita.esperar((m) => m.type === "room:error" && m.code === SALA);
    assert.match(aviso.message, /não pode falar/i);
    await owner.esperar(
      (m) =>
        m.type === "peer-updated" &&
        m.peer.id === visitaId &&
        m.peer.muted === true,
    );
    await definir("falar", "permitir");
  });

  it("history, attachments and @todos obey the room", async () => {
    alvo.falar({ type: "join-room", code: SALA });
    await alvo.esperar((m) => m.type === "room-joined" && m.room.code === SALA);

    await definir("ler_historico", "negar");
    alvo.falar({ type: "chat:history" });
    const semHistorico = await alvo.esperar((m) => m.type === "chat:error");
    assert.match(semHistorico.message, /histórico/i);
    await definir("ler_historico", "permitir");

    await definir("anexar_arquivos", "negar");
    const semAnexo = await fetch(`http://localhost:${server.port}/chat/arquivos`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${alvo.auth.access}`,
        "Content-Type": "text/plain",
        "X-Vertice-Nome": "nota.txt",
      },
      body: "x",
    });
    assert.equal(semAnexo.status, 403);
    await definir("anexar_arquivos", "permitir");

    await definir("mencionar_todos", "negar");
    alvo.falar({ type: "chat:send", messageText: "oi @todos" });
    const semTodos = await alvo.esperar(
      (m) => m.type === "chat:error" && /@todos/i.test(m.message),
    );
    assert.ok(semTodos);

    await definir("mencionar_todos", "permitir");
    alvo.falar({ type: "chat:send", messageText: "oi @todos", idLocal: "todos-1" });
    await alvo.esperar(
      (m) => m.type === "chat:message" && m.message?.messageText === "oi @todos",
    );
    await visita.esperar(
      (m) => m.type === "chat:mention" && m.messageText === "oi @todos",
    );
  });

  it("pin and delete start closed and open with an explicit role exception", async () => {
    alvo.falar({ type: "chat:send", messageText: "da marina", idLocal: "pin-1" });
    const daAlvo = await alvo.esperar(
      (m) => m.type === "chat:message" && m.message?.messageText === "da marina",
    );

    alvo.falar({ type: "chat:pin", id: daAlvo.message.id, pin: true });
    const semFixar = await alvo.esperar(
      (m) => m.type === "chat:error" && /fixar/i.test(m.message),
    );
    assert.ok(semFixar);

    await definir("fixar_mensagens", "permitir", "cargo:membro");
    alvo.falar({ type: "chat:pin", id: daAlvo.message.id, pin: true });
    await alvo.esperar(
      (m) => m.type === "chat:pinned" && m.message.id === daAlvo.message.id,
    );

    owner.falar({ type: "chat:send", messageText: "do dono", idLocal: "del-1" });
    const doDono = await owner.esperar(
      (m) => m.type === "chat:message" && m.message?.messageText === "do dono",
    );

    alvo.falar({ type: "chat:delete", id: doDono.message.id });
    const semApagar = await alvo.esperar(
      (m) => m.type === "chat:error" && /quem enviou/i.test(m.message),
    );
    assert.ok(semApagar);

    await definir("apagar_mensagens", "permitir", "cargo:membro");
    alvo.falar({ type: "chat:delete", id: doDono.message.id });
    await alvo.esperar(
      (m) => m.type === "chat:deleted" && m.message.id === doDono.message.id,
    );
  });
});
