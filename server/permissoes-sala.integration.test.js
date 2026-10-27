// Permissões por sala no modo publicado, com o servidor de verdade: entrada,
// chat, efeitos e o convidado que só entra onde @all deixa. Roda em SQLite
// (VERTICE_AUTH=servidor), sem precisar de Postgres.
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
const pasta = mkdtempSync(join(tmpdir(), "vertice-permissoes-sala-"));
process.env.VERTICE_CHAT_DADOS = pasta;
process.env.VERTICE_AUTH = "servidor";
process.env.VERTICE_JWT_SEGREDO = "segredo-de-teste-com-mais-de-32-caracteres";
const { startVerticeServer } = await import("./server.js");

const SENHA = "senha-boa-123";
const SALA = "COFRE";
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
  const auth = await c.esperar((m) => m.type === "auth");
  await c.esperar((m) => m.type === "authenticated");
  return { ...c, auth };
}

/** Entra numa conta que já existe (o Dono nasce no primeiro describe). */
async function entrar(nome) {
  const c = await cliente();
  c.falar({ type: "login", username: nome, password: SENHA });
  const auth = await c.esperar((m) => m.type === "auth");
  await c.esperar((m) => m.type === "authenticated");
  return { ...c, auth };
}

async function visitante(nome) {
  const c = await cliente();
  c.falar({ type: "guest", name: nome });
  await c.esperar((m) => m.type === "authenticated");
  return c;
}

const naLista = (m, codigo) =>
  m.type === "rooms" && m.rooms.some((sala) => sala.code === codigo);
const foraDaLista = (m, codigo) =>
  m.type === "rooms" && !m.rooms.some((sala) => sala.code === codigo);

describe("permissões por sala", () => {
  let dono;
  let marina;
  let visita;

  before(async () => {
    dono = await registrar("dono");
    marina = await registrar("marina");
    visita = await visitante("visita");
    dono.falar({ type: "create-room", code: SALA });
    await dono.esperar((m) => m.type === "room-created" && m.code === SALA);
    await dono.esperar((m) => m.type === "room-joined" && m.room.code === SALA);
  });

  it("o criador vê a sala e pode gerenciar as permissões", async () => {
    const lista = await dono.esperar(
      (m) => m.type === "rooms" && m.rooms.some((s) => s.code === SALA && s.gerenciar),
    );
    const sala = lista.rooms.find((s) => s.code === SALA);
    assert.equal(sala.podeConversar, true);

    dono.falar({ type: "sala:permissoes", code: SALA });
    const resposta = await dono.esperar(
      (m) => m.type === "sala:permissoes" && m.code === SALA,
    );
    assert.deepEqual(resposta.permissoes, {});
    assert.ok(resposta.cargos.some((cargo) => cargo.id === "membro"));
    assert.ok(resposta.membros.some((membro) => membro.usuario === "marina"));
  });

  it("quem não gerencia a sala nem lê o mapa de exceções", async () => {
    marina.falar({ type: "sala:permissoes", code: SALA });
    const erro = await marina.esperar((m) => m.type === "sala:erro" && m.code === SALA);
    assert.match(erro.message, /não pode gerenciar/i);
  });

  it("@all negar tranca a sala para membro sem exceção e para convidado", async () => {
    dono.falar({
      type: "sala:permissao",
      code: SALA,
      alvo: "@all",
      chave: "acessar",
      valor: "negar",
    });
    await dono.esperar(
      (m) => m.type === "sala:permissoes" && m.permissoes?.["@all"]?.acessar === "negar",
    );

    marina.falar({ type: "join-room", code: SALA });
    const negado = await marina.esperar(
      (m) => m.type === "acesso-negado" && m.code === SALA,
    );
    assert.match(negado.message, /não tem acesso/i);

    visita.falar({ type: "join-room", code: SALA });
    await visita.esperar((m) => m.type === "acesso-negado" && m.code === SALA);
    assert.ok(await marina.esperar((m) => foraDaLista(m, SALA)));
    assert.ok(await visita.esperar((m) => foraDaLista(m, SALA)));

    // Convidado novo já entra com a lista filtrada, sem esperar um anúncio.
    const outra = await visitante("outra");
    const ultimaLista = await outra.esperar((m) => m.type === "rooms");
    assert.ok(!ultimaLista.rooms.some((s) => s.code === SALA));
  });

  it("cargo liberado vence o @all fechado, mas não alcança o convidado", async () => {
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
        m.permissoes?.["cargo:membro"]?.acessar === "permitir",
    );
    // A lista de quem tem o cargo volta a mostrar a sala.
    assert.ok(await marina.esperar((m) => naLista(m, SALA)));

    marina.falar({ type: "join-room", code: SALA });
    await marina.esperar((m) => m.type === "room-joined" && m.room.code === SALA);

    visita.falar({ type: "join-room", code: SALA });
    await visita.esperar((m) => m.type === "acesso-negado" && m.code === SALA);
  });

  it("conversar restrito barra a mensagem e a barra lateral reflete", async () => {
    dono.falar({
      type: "sala:permissao",
      code: SALA,
      alvo: "@all",
      chave: "conversar",
      valor: "negar",
    });
    const daMarina = await marina.esperar(
      (m) =>
        m.type === "rooms" &&
        m.rooms.some((s) => s.code === SALA && s.podeConversar === false),
    );
    assert.equal(daMarina.rooms.find((s) => s.code === SALA).podeConversar, false);

    marina.falar({ type: "chat:enviar", texto: "oi", idLocal: "1" });
    await marina.esperar(
      (m) => m.type === "chat:erro" && /não pode enviar mensagens/i.test(m.message),
    );

    // O Dono administra: a exceção não fecha a sala para ele.
    dono.falar({ type: "chat:enviar", texto: "eu posso", idLocal: "2" });
    const mensagem = await dono.esperar(
      (m) => m.type === "chat:mensagem" && m.mensagem?.texto === "eu posso",
    );
    assert.equal(mensagem.mensagem.texto, "eu posso");
  });

  it("o upload do chat também é barrado pela permissão de cargo", async () => {
    dono.falar({
      type: "sala:permissao",
      code: SALA,
      alvo: "cargo:membro",
      chave: "conversar",
      valor: "negar",
    });
    await dono.esperar(
      (m) => m.type === "sala:permissoes" && m.permissoes?.["cargo:membro"]?.conversar === "negar",
    );

    const resposta = await fetch(`http://localhost:${servidor.port}/chat/arquivos`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${marina.auth.acesso}`,
        "Content-Type": "text/plain",
        "X-Vertice-Nome": "recado.txt",
      },
      body: "x",
    });
    assert.equal(resposta.status, 403);
    assert.match((await resposta.json()).erro, /não pode enviar/i);

    // O Dono continua podendo subir.
    const doDono = await fetch(`http://localhost:${servidor.port}/chat/arquivos`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${dono.auth.acesso}`,
        "Content-Type": "text/plain",
        "X-Vertice-Nome": "recado.txt",
      },
      body: "x",
    });
    assert.equal(doDono.status, 201);
  });

  it("tirar o acesso de quem está dentro tira a pessoa da sala", async () => {
    dono.falar({
      type: "sala:permissao",
      code: SALA,
      alvo: "cargo:membro",
      chave: "acessar",
      valor: "negar",
    });
    const removido = await marina.esperar(
      (m) => m.type === "acesso-removido" && m.code === SALA,
    );
    assert.match(removido.message, /acesso .* removido/i);
    assert.ok(await marina.esperar((m) => foraDaLista(m, SALA)));
    assert.ok(
      await dono.esperar(
        (m) =>
          m.type === "rooms" &&
          m.rooms.some(
            (s) => s.code === SALA && s.participantes?.every((p) => p.name !== "marina"),
          ),
      ),
    );
  });

  it("adicionar efeito exige a permissão de cargo", async () => {
    const corpo = JSON.stringify({
      texto: "aplausos",
      icone: "👏",
      mime: "audio/mpeg",
      audio: Buffer.from("ID3").toString("base64"),
    });
    const semPermissao = await fetch(`http://localhost:${servidor.port}/efeitos`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${marina.auth.acesso}`,
        "Content-Type": "application/json",
      },
      body: corpo,
    });
    assert.equal(semPermissao.status, 403);
    assert.match((await semPermissao.json()).erro, /permissão/i);

    const comPermissao = await fetch(`http://localhost:${servidor.port}/efeitos`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${dono.auth.acesso}`,
        "Content-Type": "application/json",
      },
      body: corpo,
    });
    assert.equal(comPermissao.status, 201);
    const { efeito } = await comPermissao.json();
    assert.equal(efeito.texto, "aplausos");
  });

  it("quem criou a sala gerencia e não se tranca fora dela", async () => {
    const sala = "CANTO";
    marina.falar({ type: "create-room", code: sala });
    await marina.esperar((m) => m.type === "room-created" && m.code === sala);
    await marina.esperar((m) => m.type === "room-joined" && m.room.code === sala);
    assert.ok(
      await marina.esperar(
        (m) => m.type === "rooms" && m.rooms.some((s) => s.code === sala && s.gerenciar),
      ),
    );

    marina.falar({
      type: "sala:permissao",
      code: sala,
      alvo: "@all",
      chave: "acessar",
      valor: "negar",
    });
    await marina.esperar(
      (m) => m.type === "sala:permissoes" && m.code === sala && m.permissoes?.["@all"]?.acessar === "negar",
    );
    // A criadora continua vendo a própria sala...
    assert.ok(
      await marina.esperar((m) => m.type === "rooms" && m.rooms.some((s) => s.code === sala)),
    );
    // ...e o convidado não entra.
    visita.falar({ type: "join-room", code: sala });
    await visita.esperar((m) => m.type === "acesso-negado" && m.code === sala);
  });
});

describe("salas no banco", () => {
  let dono;
  let visita;

  const abrirBancoDeSalas = async () => {
    const { DatabaseSync } = await import("node:sqlite");
    const conexao = new DatabaseSync(join(pasta, "salas.sqlite"));
    return {
      linha(code) {
        const achada = conexao
          .prepare(
            "select code, name, kind, temporary, permissions from rooms where code = ?",
          )
          .get(code);
        return achada ? { ...achada } : null;
      },
      fechar: () => conexao.close(),
    };
  };

  /** A gravação é assíncrona; espera o banco refletir antes de cobrar. */
  const esperarNoBanco = async (teste, ms = 2500) => {
    const fim = Date.now() + ms;
    while (Date.now() < fim) {
      const bd = await abrirBancoDeSalas();
      const achado = teste(bd);
      bd.fechar();
      if (achado) return achado;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error("o banco não refletiu a mudança a tempo");
  };

  before(async () => {
    dono = await entrar("dono");
    visita = await visitante("visita-do-banco");
  });

  it("cria com nome, mostra na lista e grava no banco", async () => {
    dono.falar({ type: "create-room", name: "Sala do Cesar" });
    const criada = await dono.esperar(
      (m) => m.type === "room-created" && m.name === "Sala do Cesar",
    );
    assert.equal(criada.code, "SALADOCE");
    assert.equal(criada.temporaria, false);

    const lista = await visita.esperar(
      (m) => m.type === "rooms" && m.rooms.some((s) => s.code === "SALADOCE"),
    );
    assert.equal(lista.rooms.find((s) => s.code === "SALADOCE").name, "Sala do Cesar");

    const linha = await esperarNoBanco((bd) => bd.linha("SALADOCE"));
    assert.equal(linha.name, "Sala do Cesar");
    assert.equal(linha.temporary, 0);
  });

  it("sala de texto: canal na criação, na lista e no banco, sem entrar na chamada", async () => {
    dono.falar({ type: "create-room", code: "MURAL", name: "Mural", kind: "texto" });
    const criada = await dono.esperar(
      (m) => m.type === "room-created" && m.code === "MURAL",
    );
    assert.equal(criada.tipo, "texto");
    assert.equal(criada.name, "Mural");
    assert.equal(criada.temporaria, false);
    // Quem cria já fica com o canal aberto; não "entra" nele como numa chamada.
    await dono.esperar((m) => m.type === "sala-aberta" && m.code === "MURAL");
    assert.equal(
      dono.recebidas.some((m) => m.type === "room-joined" && m.room.code === "MURAL"),
      false,
    );

    const lista = await visita.esperar(
      (m) =>
        m.type === "rooms" &&
        m.rooms.some((s) => s.code === "MURAL" && s.tipo === "texto"),
    );
    assert.equal(lista.rooms.find((s) => s.code === "MURAL").name, "Mural");
    assert.equal(lista.rooms.find((s) => s.code === "MURAL").count, 0);

    const linha = await esperarNoBanco((bd) => bd.linha("MURAL"));
    assert.equal(linha.kind, "text");
  });

  it("sala de texto: abre para ler e escrever sem ser membro, e join-room é recusado", async () => {
    // Uma convidada nova, que não está em nenhuma chamada.
    const leitora = await visitante("leitora");
    leitora.falar({ type: "sala:abrir", code: "MURAL" });
    await leitora.esperar((m) => m.type === "sala-aberta" && m.code === "MURAL");
    await leitora.esperar((m) => m.type === "chat:historico" && m.sala === "MURAL");

    leitora.falar({ type: "chat:enviar", texto: "oi do convidado", idLocal: "g1" });
    const minha = await leitora.esperar(
      (m) => m.type === "chat:mensagem" && m.mensagem?.texto === "oi do convidado",
    );
    assert.equal(minha.mensagem.autor, "leitora");
    // Quem está lendo o canal também recebe (a sala é a mesma).
    await dono.esperar(
      (m) => m.type === "chat:mensagem" && m.mensagem?.texto === "oi do convidado",
    );

    // A sala de texto não é uma chamada: quem já está numa sala de voz continua nela.
    dono.falar({ type: "join-room", code: "MURAL" });
    assert.ok(
      await dono.esperar((m) => m.type === "error" && /só de texto/i.test(m.message)),
    );
  });

  it("sala de texto com senha só abre com a senha certa", async () => {
    dono.falar({
      type: "create-room",
      code: "DIARIO",
      name: "Diário",
      kind: "texto",
      password: "1234",
    });
    await dono.esperar((m) => m.type === "sala-aberta" && m.code === "DIARIO");

    const bento = await registrar("bento");
    bento.falar({ type: "sala:abrir", code: "DIARIO" });
    const semSenha = await bento.esperar(
      (m) => m.type === "senha-necessaria" && m.code === "DIARIO",
    );
    assert.equal(semSenha.texto, true);
    assert.equal(semSenha.tentativaErrada, false);

    bento.falar({ type: "sala:abrir", code: "DIARIO", password: "errada" });
    assert.ok(
      await bento.esperar(
        (m) => m.type === "senha-necessaria" && m.code === "DIARIO" && m.tentativaErrada === true,
      ),
    );

    bento.falar({ type: "sala:abrir", code: "DIARIO", password: "1234" });
    await bento.esperar((m) => m.type === "sala-aberta" && m.code === "DIARIO");
  });

  it("convidado não cria sala de texto: não teria como apagar", async () => {
    const outro = await visitante("outro");
    outro.falar({ type: "create-room", code: "GUESTE", kind: "texto" });
    assert.ok(
      await outro.esperar(
        (m) => m.type === "error" && /conta para criar uma sala de texto/i.test(m.message),
      ),
    );
  });

  it("sala persistente continua na lista depois de esvaziar", async () => {
    dono.falar({ type: "create-room", code: "FIXA", name: "Fixa" });
    await dono.esperar((m) => m.type === "room-created" && m.code === "FIXA");
    await dono.esperar((m) => m.type === "room-joined" && m.room.code === "FIXA");
    dono.falar({ type: "leave-room" });

    const lista = await visita.esperar(
      (m) => m.type === "rooms" && m.rooms.some((s) => s.code === "FIXA"),
    );
    assert.equal(lista.rooms.find((s) => s.code === "FIXA").name, "Fixa");

    visita.falar({ type: "join-room", code: "FIXA" });
    await visita.esperar((m) => m.type === "room-joined" && m.room.code === "FIXA");
    visita.falar({ type: "leave-room" });
  });

  it("sala temporária some quando a última pessoa sai (e sai do banco)", async () => {
    dono.falar({ type: "create-room", code: "RAPIDA", name: "Rápida", temporary: true });
    const criada = await dono.esperar(
      (m) => m.type === "room-created" && m.code === "RAPIDA",
    );
    assert.equal(criada.name, "Rápida");
    assert.equal(criada.temporaria, true);
    await visita.esperar(
      (m) => m.type === "rooms" && m.rooms.some((s) => s.code === "RAPIDA"),
    );
    assert.ok(await esperarNoBanco((bd) => bd.linha("RAPIDA")));

    dono.falar({ type: "leave-room" });
    await visita.esperar(
      (m) => m.type === "rooms" && !m.rooms.some((s) => s.code === "RAPIDA"),
    );
    await esperarNoBanco((bd) => bd.linha("RAPIDA") === null);

    visita.falar({ type: "join-room", code: "RAPIDA" });
    await visita.esperar((m) => m.type === "error" && /não encontrada/i.test(m.message));
  });

  it("as permissões da sala vão para o banco", async () => {
    dono.falar({ type: "create-room", code: "PERM", name: "Perm" });
    await dono.esperar((m) => m.type === "room-created" && m.code === "PERM");
    dono.falar({
      type: "sala:permissao",
      code: "PERM",
      alvo: "@all",
      chave: "conversar",
      valor: "negar",
    });
    await dono.esperar(
      (m) =>
        m.type === "sala:permissoes" &&
        m.code === "PERM" &&
        m.permissoes?.["@all"]?.conversar === "negar",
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

  it("quem gerencia apaga a sala e quem está dentro sai", async () => {
    dono.falar({ type: "create-room", code: "LIXO", name: "Lixo" });
    await dono.esperar((m) => m.type === "room-created" && m.code === "LIXO");
    visita.falar({ type: "join-room", code: "LIXO" });
    await visita.esperar((m) => m.type === "room-joined" && m.room.code === "LIXO");

    dono.falar({ type: "sala:apagar", code: "LIXO" });
    const apagada = await visita.esperar(
      (m) => m.type === "sala-apagada" && m.code === "LIXO",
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

  it("sala padrão não pode ser apagada", async () => {
    dono.falar({ type: "sala:apagar", code: "PATIO" });
    const erro = await dono.esperar((m) => m.type === "sala:erro" && m.code === "PATIO");
    assert.match(erro.message, /padrão/i);
  });
});

