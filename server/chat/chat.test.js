// O chat inteiro pela sua interface pública: só o que o server.js usa. A porta
// das salas é falsa, o banco é SQLite em memória e os arquivos vão para uma
// pasta temporária — nada aqui depende do resto do servidor.
import { strict as assert } from "node:assert";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, beforeEach, describe, it } from "node:test";
import { criarChat } from "./index.js";

const DIA = 24 * 60 * 60 * 1000;

/** Salas em memória: sockets são objetos que guardam o que receberam. */
function salasFalsas() {
  const salas = new Map();
  const protegidas = new Set();
  const visitantes = new Set();
  const porta = {
    salaProtegida: (codigo) => protegidas.has(codigo),
    salaDe: (socket) => socket.sala ?? null,
    membros: (codigo) => [...(salas.get(codigo) ?? [])],
    enviar: (socket, mensagem) => socket.caixa.push(mensagem),
    socketPorToken: (token) =>
      [...salas.values(), visitantes].flatMap((s) => [...s]).find((s) => s.token === token) ?? null,
    salasExistentes: () => [...salas.keys()],
  };
  const entrar = (nome, sala) => {
    const socket = { name: nome, sala, token: `token-${nome}`, caixa: [] };
    if (!salas.has(sala)) salas.set(sala, new Set());
    salas.get(sala).add(socket);
    return socket;
  };
  // Quem não entrou em sala nenhuma, mas está conectado e com nome.
  const visitante = (nome) => {
    const socket = { name: nome, sala: null, token: `token-${nome}`, caixa: [] };
    visitantes.add(socket);
    return socket;
  };
  return { porta, entrar, salas, protegidas, visitante };
}

const ultima = (socket, tipo) =>
  [...socket.caixa].reverse().find((mensagem) => mensagem.type === tipo);

let pasta;
let relogio;
const abertos = [];

// Com esta variável, a mesma suíte roda contra Postgres — é o que prova que as
// queries valem igual nos dois bancos. Sem ela, SQLite em memória.
const POSTGRES = process.env.VERTICE_TESTE_DATABASE_URL;
// Os testes APAGAM a tabela a cada caso. Num banco de verdade isso destruiria
// a conversa de produção — já aconteceu. Só roda num banco "…_teste".
if (POSTGRES && !/_teste$/.test(new URL(POSTGRES).pathname.slice(1)))
  throw new Error(
    `VERTICE_TESTE_DATABASE_URL precisa apontar para um banco terminado em "_teste" (recebido: ${new URL(POSTGRES).pathname.slice(1)}). Os testes apagam a tabela.`,
  );

async function esvaziarPostgres() {
  const { default: pg } = await import("pg");
  const cliente = new pg.Client({ connectionString: POSTGRES });
  await cliente.connect();
  await cliente.query("delete from mensagens").catch(() => {}); // 1ª vez: tabela ainda não existe
  await cliente.end();
}

async function montar({ dias = null, maxMb = 1, salas = salasFalsas(), buscarPrevia = null } = {}) {
  pasta = await mkdtemp(join(tmpdir(), "vertice-chat-"));
  relogio = { agora: 1_000_000_000_000 };
  if (POSTGRES) await esvaziarPostgres();
  const chat = await criarChat({
    salas: salas.porta,
    dados: pasta,
    databaseUrl: POSTGRES,
    arquivoDoBanco: ":memory:",
    dias,
    maxMb,
    buscarPrevia,
    agora: () => relogio.agora,
  });
  abertos.push(chat);
  return { chat, ...salas };
}

after(async () => {
  for (const chat of abertos) await chat.encerrar();
});

describe("mensagens", () => {
  it("quem está na sala escreve e todos da sala recebem", async () => {
    const { chat, entrar } = await montar();
    const ana = entrar("ana", "PATIO");
    const bia = entrar("bia", "PATIO");
    const fora = entrar("caio", "ESTUDIO");

    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "oi", idLocal: "l1" });

    const recebida = ultima(bia, "chat:mensagem");
    assert.equal(recebida.mensagem.texto, "oi");
    assert.equal(recebida.mensagem.autor, "ana");
    assert.equal(ultima(ana, "chat:mensagem").idLocal, "l1");
    assert.equal(ultima(fora, "chat:mensagem"), undefined);
  });

  it("fora de sala não escreve", async () => {
    const { chat } = await montar();
    const solto = { name: "x", sala: null, caixa: [] };
    await chat.aoMensagem(solto, { type: "chat:enviar", texto: "oi" });
    assert.ok(ultima(solto, "chat:erro"));
  });

  it("texto vazio ou gigante é recusado", async () => {
    const { chat, entrar } = await montar();
    const ana = entrar("ana", "PATIO");
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "   " });
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "a".repeat(5000) });
    assert.equal(ultima(ana, "chat:mensagem"), undefined);
  });

  it("o histórico é só da própria sala, do mais antigo ao mais novo", async () => {
    const { chat, entrar } = await montar();
    const ana = entrar("ana", "PATIO");
    const caio = entrar("caio", "ESTUDIO");
    for (const texto of ["um", "dois"]) {
      relogio.agora += 1000;
      await chat.aoMensagem(ana, { type: "chat:enviar", texto });
    }
    await chat.aoMensagem(caio, { type: "chat:enviar", texto: "outra sala" });

    await chat.aoMensagem(ana, { type: "chat:historico" });
    const historico = ultima(ana, "chat:historico");
    assert.deepEqual(historico.mensagens.map((m) => m.texto), ["um", "dois"]);
    assert.equal(historico.temMais, false);
  });

  it("pagina o histórico para trás", async () => {
    const { chat, entrar } = await montar();
    const ana = entrar("ana", "PATIO");
    for (let i = 0; i < 120; i += 1) {
      relogio.agora += 1000;
      await chat.aoMensagem(ana, { type: "chat:enviar", texto: `m${i}` });
    }
    await chat.aoMensagem(ana, { type: "chat:historico" });
    const primeira = ultima(ana, "chat:historico");
    assert.equal(primeira.mensagens.length, 100);
    assert.equal(primeira.temMais, true);
    assert.equal(primeira.mensagens.at(-1).texto, "m119");

    await chat.aoMensagem(ana, {
      type: "chat:historico",
      antesDe: primeira.mensagens[0].criadaEm,
    });
    const segunda = ultima(ana, "chat:historico");
    assert.equal(segunda.mensagens.length, 20);
    assert.equal(segunda.temMais, false);
  });
});

describe("prévias de links", () => {
  const previaFalsa = (pedidos) => async (url) => {
    pedidos.push(url);
    return { url, titulo: "Título da página", descricao: null, imagem: null, site: "exemplo.com" };
  };
  const esperarPrevia = async (socket) => {
    for (let i = 0; i < 50 && !ultima(socket, "chat:previa"); i++) await new Promise((r) => setTimeout(r, 10));
    return ultima(socket, "chat:previa");
  };

  it("busca a prévia do link, avisa a sala e guarda no histórico", async () => {
    const pedidos = [];
    const { chat, entrar } = await montar({ buscarPrevia: previaFalsa(pedidos) });
    const ana = entrar("ana", "PATIO");
    const bia = entrar("bia", "PATIO");
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "olha https://exemplo.com/artigo." });
    const aviso = await esperarPrevia(bia);
    assert.equal(aviso.previa.titulo, "Título da página");
    assert.deepEqual(pedidos, ["https://exemplo.com/artigo"]);
    await chat.aoMensagem(bia, { type: "chat:historico" });
    assert.equal(ultima(bia, "chat:historico").mensagens[0].previa.site, "exemplo.com");
  });

  it("YouTube (tem player próprio) e links dentro de código não são buscados", async () => {
    const pedidos = [];
    const { chat, entrar } = await montar({ buscarPrevia: previaFalsa(pedidos) });
    const ana = entrar("ana", "PATIO");
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "https://youtu.be/dQw4w9WgXcQ" });
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "```\nhttps://interno.local/x\n```" });
    await new Promise((r) => setTimeout(r, 50));
    assert.deepEqual(pedidos, []);
  });

  it("sem buscador (prévias desligadas), nada é buscado", async () => {
    const { chat, entrar } = await montar({ buscarPrevia: null });
    const ana = entrar("ana", "PATIO");
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "https://exemplo.com" });
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(ultima(ana, "chat:previa"), undefined);
  });
});

describe("conversar pelo chat sem entrar na chamada", () => {
  it("quem está de fora lê o histórico de uma sala sem senha", async () => {
    const { chat, entrar, visitante } = await montar();
    const ana = entrar("ana", "PATIO");
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "oi para quem chegar" });
    const fora = visitante("caio");

    await chat.aoMensagem(fora, { type: "chat:espiar", sala: "patio" });

    const historico = ultima(fora, "chat:historico");
    assert.equal(historico.sala, "PATIO");
    assert.deepEqual(historico.mensagens.map((m) => m.texto), ["oi para quem chegar"]);
  });

  it("e recebe, ao vivo, o que for dito depois", async () => {
    const { chat, entrar, visitante } = await montar();
    const ana = entrar("ana", "PATIO");
    const fora = visitante("caio");
    await chat.aoMensagem(fora, { type: "chat:espiar", sala: "PATIO" });

    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "agora sim" });

    assert.equal(ultima(fora, "chat:mensagem").mensagem.texto, "agora sim");
  });

  it("sala com senha: recusa, como está hoje — nada vaza", async () => {
    const { chat, entrar, visitante, protegidas } = await montar();
    const ana = entrar("ana", "COFRE");
    protegidas.add("COFRE");
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "segredo" });
    const fora = visitante("caio");

    await chat.aoMensagem(fora, { type: "chat:espiar", sala: "COFRE" });
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "outro segredo" });

    assert.ok(ultima(fora, "chat:erro"));
    assert.equal(ultima(fora, "chat:historico"), undefined);
    assert.equal(ultima(fora, "chat:mensagem"), undefined);
  });

  it("sala que não existe: recusa", async () => {
    const { chat, visitante } = await montar();
    const fora = visitante("caio");
    await chat.aoMensagem(fora, { type: "chat:espiar", sala: "NADA" });
    assert.ok(ultima(fora, "chat:erro"));
  });

  // O caso que dava errado: numa chamada, abrir o chat de outra sala e
  // escrever. Vale o chat que está na tela, não a sala em que a pessoa está.
  it("quem está numa sala e abre o chat de outra escreve na sala aberta", async () => {
    const { chat, entrar, salas } = await montar();
    const ana = entrar("ana", "PATIO");
    const caio = entrar("caio", "PATIO");
    const bia = entrar("bia", "ESTUDIO");

    await chat.aoMensagem(ana, { type: "chat:espiar", sala: "ESTUDIO" });
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "oi do estúdio", idLocal: "l7" });

    assert.equal(ultima(bia, "chat:mensagem").mensagem.texto, "oi do estúdio");
    assert.equal(ultima(ana, "chat:mensagem").idLocal, "l7");
    // Nada foi para o Pátio, onde ela está de fato.
    assert.equal(ultima(caio, "chat:mensagem"), undefined);
    await chat.aoMensagem(ana, { type: "chat:historico", sala: "ESTUDIO" });
    assert.deepEqual(
      ultima(ana, "chat:historico").mensagens.map((m) => m.texto),
      ["oi do estúdio"],
      "o histórico é o da sala aberta",
    );
    assert.ok(salas.get("PATIO").has(ana), "ela continua no Pátio (a chamada não muda)");
  });

  it("ao entrar numa sala, a leitura de fora termina", async () => {
    const { chat, entrar } = await montar();
    const ana = entrar("ana", "PATIO");
    const bia = entrar("bia", "ESTUDIO");
    await chat.aoMensagem(ana, { type: "chat:espiar", sala: "ESTUDIO" });

    // Trocar de sala encerra a leitura de fora: a partir daqui, escrever é na
    // sala em que ela entrou.
    ana.sala = "ESTUDIO";
    chat.aoEntrar(ana);
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "agora aqui" });

    assert.equal(ultima(bia, "chat:mensagem").mensagem.texto, "agora aqui");
  });

  it("de fora também escreve: todos da sala, e quem lê de fora, recebem", async () => {
    const { chat, entrar, visitante } = await montar();
    const ana = entrar("ana", "PATIO");
    const fora = visitante("caio");
    const outro = visitante("duda");
    await chat.aoMensagem(fora, { type: "chat:espiar", sala: "PATIO" });
    await chat.aoMensagem(outro, { type: "chat:espiar", sala: "PATIO" });

    await chat.aoMensagem(fora, { type: "chat:enviar", texto: "oi, falando de fora", idLocal: "l9" });

    const dentro = ultima(ana, "chat:mensagem");
    assert.equal(dentro.mensagem.texto, "oi, falando de fora");
    assert.equal(dentro.mensagem.autor, "caio");
    assert.equal(ultima(fora, "chat:mensagem").idLocal, "l9", "quem mandou reconhece o seu id local");
    assert.equal(ultima(outro, "chat:mensagem").mensagem.texto, "oi, falando de fora");
    assert.equal(ultima(outro, "chat:mensagem").idLocal, undefined);
  });

  it("de fora fixa e apaga a própria mensagem — e não a dos outros", async () => {
    const { chat, entrar, visitante } = await montar();
    const ana = entrar("ana", "PATIO");
    const fora = visitante("caio");
    await chat.aoMensagem(fora, { type: "chat:espiar", sala: "PATIO" });
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "da ana" });
    const daAna = ultima(ana, "chat:mensagem").mensagem.id;
    await chat.aoMensagem(fora, { type: "chat:enviar", texto: "do caio" });
    const doCaio = ultima(fora, "chat:mensagem").mensagem.id;

    await chat.aoMensagem(fora, { type: "chat:fixar", id: daAna, fixar: true });
    assert.ok(ultima(ana, "chat:fixacao"), "qualquer um na sala pode fixar");
    await chat.aoMensagem(fora, { type: "chat:apagar", id: daAna });
    assert.ok(ultima(fora, "chat:erro"), "apagar só a própria");
    await chat.aoMensagem(fora, { type: "chat:apagar", id: doCaio });
    assert.equal(ultima(ana, "chat:excluida").mensagem.id, doCaio);
  });

  it("de fora sobe arquivo e voz pela mesma rota de arquivos", async () => {
    const { chat, entrar, visitante } = await montar();
    const ana = entrar("ana", "PATIO");
    const fora = visitante("caio");
    await chat.aoMensagem(fora, { type: "chat:espiar", sala: "PATIO" });
    const servidor = await subir(chat);
    await enviarArquivo(servidor, fora, "foto.png", "image/png", Buffer.from("png"));
    assert.equal(ultima(ana, "chat:mensagem").mensagem.autor, "caio");
    assert.equal(ultima(ana, "chat:mensagem").mensagem.arquivo.nome, "foto.png");
    fechar(servidor);
  });

  it("sem espiar nem estar na sala, continua sem escrever", async () => {
    const { chat, entrar, visitante } = await montar();
    entrar("ana", "PATIO");
    const solto = visitante("caio");
    await chat.aoMensagem(solto, { type: "chat:enviar", texto: "intruso" });
    assert.ok(ultima(solto, "chat:erro"));
  });

  it("pedir o histórico de uma sala que não está espiando é recusado", async () => {
    const { chat, entrar, visitante } = await montar();
    entrar("ana", "PATIO");
    const fora = visitante("caio");
    await chat.aoMensagem(fora, { type: "chat:historico", sala: "PATIO" });
    assert.ok(ultima(fora, "chat:erro"));
    assert.equal(ultima(fora, "chat:historico"), undefined);
  });

  it("parar de espiar, desconectar ou entrar na sala encerra a leitura de fora", async () => {
    const { chat, entrar, visitante } = await montar();
    const ana = entrar("ana", "PATIO");
    const a = visitante("a");
    const b = visitante("b");
    const c = visitante("c");
    for (const f of [a, b, c]) await chat.aoMensagem(f, { type: "chat:espiar", sala: "PATIO" });

    await chat.aoMensagem(a, { type: "chat:parar-de-espiar" });
    chat.aoDesconectar(b);
    c.sala = "PATIO"; // entrou na sala: o pedido de histórico dela, sem `sala`, encerra o espiar
    await chat.aoMensagem(c, { type: "chat:historico" });
    for (const f of [a, b, c]) f.caixa.length = 0;
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "depois" });

    assert.equal(ultima(a, "chat:mensagem"), undefined);
    assert.equal(ultima(b, "chat:mensagem"), undefined);
    assert.equal(ultima(c, "chat:mensagem"), undefined, "c não está mais na lista de fora (e o fake não o põe nos membros)");
  });

  it("fixar e excluir de quem está dentro também chegam a quem espia", async () => {
    const { chat, entrar, visitante } = await montar();
    const ana = entrar("ana", "PATIO");
    const fora = visitante("caio");
    await chat.aoMensagem(fora, { type: "chat:espiar", sala: "PATIO" });
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "x" });
    const id = ultima(ana, "chat:mensagem").mensagem.id;
    await chat.aoMensagem(ana, { type: "chat:fixar", id, fixar: true });
    assert.ok(ultima(fora, "chat:fixacao"));
    await chat.aoMensagem(ana, { type: "chat:apagar", id });
    assert.ok(ultima(fora, "chat:excluida"));
  });
});

describe("exclusão", () => {
  it("quem enviou apaga para toda a sala, inclusive arquivo e fixado", async () => {
    const { chat, entrar } = await montar();
    const ana = entrar("ana", "PATIO");
    const bia = entrar("bia", "PATIO");
    const servidor = await subir(chat);
    await enviarArquivo(servidor, ana, "foto.png", "image/png", Buffer.from("png"));
    const mensagem = ultima(ana, "chat:mensagem").mensagem;
    await chat.aoMensagem(ana, { type: "chat:fixar", id: mensagem.id, fixar: true });

    await chat.aoMensagem(ana, { type: "chat:apagar", id: mensagem.id });

    const excluida = ultima(bia, "chat:excluida").mensagem;
    assert.deepEqual(excluida, {
      id: mensagem.id,
      autor: "ana",
      // Sem conta (socket de teste), o autor é só o nome.
      autorId: null,
      // Ninguém aqui é bot: o selo vem desligado.
      autorBot: false,
      criadaEm: mensagem.criadaEm,
      excluidaEm: relogio.agora,
    });
    const baixado = await fetch(new URL(mensagem.arquivo.url, servidor.url));
    assert.equal(baixado.status, 404);
    await chat.aoMensagem(ana, { type: "chat:historico" });
    const guardada = ultima(ana, "chat:historico").mensagens[0];
    assert.deepEqual(guardada, excluida);
    assert.deepEqual(ultima(ana, "chat:historico").fixados, []);
    fechar(servidor);
  });

  it("outra pessoa não apaga a mensagem", async () => {
    const { chat, entrar } = await montar();
    const ana = entrar("ana", "PATIO");
    const bia = entrar("bia", "PATIO");
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "minha" });
    const id = ultima(ana, "chat:mensagem").mensagem.id;

    await chat.aoMensagem(bia, { type: "chat:apagar", id });

    assert.ok(ultima(bia, "chat:erro"));
    await chat.aoMensagem(ana, { type: "chat:historico" });
    assert.equal(ultima(ana, "chat:historico").mensagens[0].id, id);
  });

  it("não apaga item de outra sala", async () => {
    const { chat, entrar } = await montar();
    const ana = entrar("ana", "PATIO");
    const caio = entrar("caio", "ESTUDIO");
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "minha" });
    const id = ultima(ana, "chat:mensagem").mensagem.id;
    await chat.aoMensagem(caio, { type: "chat:apagar", id });
    assert.ok(ultima(caio, "chat:erro"));
  });

  // O nick muda; a mensagem é da conta. Sem isto, quem trocasse de nome
  // perdia o direito de apagar o que escreveu — e quem pegasse o nome antigo
  // ganhava esse direito.
  it("quem trocou o nome de exibição continua dono do que escreveu", async () => {
    const { chat, entrar } = await montar();
    const ana = entrar("ana", "PATIO");
    ana.conta = { id: "conta-ana" };
    const bia = entrar("bia", "PATIO");
    bia.conta = { id: "conta-bia" };
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "minha" });
    const { id, autorId } = ultima(ana, "chat:mensagem").mensagem;
    assert.equal(autorId, "conta-ana");

    ana.name = "Ana Nova";
    await chat.aoMensagem(ana, { type: "chat:apagar", id });
    assert.equal(ultima(bia, "chat:excluida").mensagem.id, id);

    // Quem tem outra conta não ganha a mensagem por usar o mesmo nome.
    const outra = entrar("ana", "PATIO");
    outra.conta = { id: "conta-outra" };
    await chat.aoMensagem(outra, { type: "chat:enviar", texto: "não é dela" });
    const segunda = ultima(outra, "chat:mensagem").mensagem.id;
    await chat.aoMensagem(ana, { type: "chat:apagar", id: segunda });
    assert.ok(ultima(ana, "chat:erro"));
  });
});

describe("fixados", () => {
  it("qualquer um na sala fixa, e a sala inteira fica sabendo", async () => {
    const { chat, entrar } = await montar();
    const ana = entrar("ana", "PATIO");
    const bia = entrar("bia", "PATIO");
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "importante" });
    const { id } = ultima(ana, "chat:mensagem").mensagem;

    await chat.aoMensagem(bia, { type: "chat:fixar", id, fixar: true });
    const fixacao = ultima(ana, "chat:fixacao").mensagem;
    assert.equal(fixacao.fixadaPor, "bia");
    assert.ok(fixacao.fixadaEm);

    await chat.aoMensagem(ana, { type: "chat:historico" });
    assert.deepEqual(ultima(ana, "chat:historico").fixados.map((m) => m.id), [id]);

    await chat.aoMensagem(ana, { type: "chat:fixar", id, fixar: false });
    assert.equal(ultima(bia, "chat:fixacao").mensagem.fixadaEm, null);
  });

  it("não fixa item de outra sala", async () => {
    const { chat, entrar } = await montar();
    const ana = entrar("ana", "PATIO");
    const caio = entrar("caio", "ESTUDIO");
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "meu" });
    const { id } = ultima(ana, "chat:mensagem").mensagem;
    await chat.aoMensagem(caio, { type: "chat:fixar", id, fixar: true });
    assert.equal(ultima(ana, "chat:fixacao"), undefined);
  });
});

describe("validade", () => {
  it("apaga o que venceu, menos os fixados, e avisa a sala", async () => {
    const { chat, entrar } = await montar({ dias: 7 });
    const ana = entrar("ana", "PATIO");
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "velha" });
    const velha = ultima(ana, "chat:mensagem").mensagem.id;
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "fixada" });
    const fixada = ultima(ana, "chat:mensagem").mensagem.id;
    await chat.aoMensagem(ana, { type: "chat:fixar", id: fixada, fixar: true });

    relogio.agora += 7 * DIA + 1;
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "nova" });
    await chat.limpar();

    assert.deepEqual(ultima(ana, "chat:removidas").ids, [velha]);
    await chat.aoMensagem(ana, { type: "chat:historico" });
    assert.deepEqual(
      ultima(ana, "chat:historico").mensagens.map((m) => m.texto),
      ["fixada", "nova"],
    );
  });

  it("sem validade configurada, nada expira", async () => {
    const { chat, entrar } = await montar({ dias: null });
    const ana = entrar("ana", "PATIO");
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "para sempre" });
    relogio.agora += 3650 * DIA;
    await chat.limpar();
    await chat.aoMensagem(ana, { type: "chat:historico" });
    assert.equal(ultima(ana, "chat:historico").mensagens.length, 1);
  });
});

describe("sala que some", () => {
  it("leva o chat inteiro, fixados e arquivos inclusive", async () => {
    const { chat, entrar } = await montar();
    const ana = entrar("ana", "MINHA");
    const servidor = await subir(chat);
    await enviarArquivo(servidor, ana, "foto.png", "image/png", Buffer.from("png"));
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "oi" });
    const { id } = ultima(ana, "chat:mensagem").mensagem;
    await chat.aoMensagem(ana, { type: "chat:fixar", id, fixar: true });

    await chat.aoSalaRemovida("MINHA");

    await chat.aoMensagem(ana, { type: "chat:historico" });
    const historico = ultima(ana, "chat:historico");
    assert.equal(historico.mensagens.length, 0);
    assert.equal(historico.fixados.length, 0);
    assert.deepEqual(await arquivosEmDisco(), []);
    fechar(servidor);
  });

  it("ao iniciar, apaga o chat de salas que não existem mais", async () => {
    const salas = salasFalsas();
    const ana = salas.entrar("ana", "EFEMERA");
    const { chat } = await montar({ salas });
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "oi" });
    salas.salas.delete("EFEMERA");

    await chat.limparOrfas();

    const volta = salas.entrar("ana", "EFEMERA");
    await chat.aoMensagem(volta, { type: "chat:historico" });
    assert.equal(ultima(volta, "chat:historico").mensagens.length, 0);
  });
});

describe("arquivos sem dono", () => {
  it("ao iniciar, apaga do armazenamento o que nenhum item referencia", async () => {
    const { chat, entrar } = await montar();
    const ana = entrar("ana", "PATIO");
    const servidor = await subir(chat);
    await enviarArquivo(servidor, ana, "fica.txt", "text/plain", Buffer.from("x"));
    fechar(servidor);
    const [referenciado] = await arquivosEmDisco();
    // Sobra de um banco trocado, e meio upload de uma queda.
    await writeFile(join(pasta, "arquivos", "11111111-1111-4111-8111-111111111111"), "órfão");
    await writeFile(join(pasta, "arquivos", "22222222-2222-4222-8222-222222222222.parcial"), "meio");

    await chat.limparOrfas();

    assert.deepEqual(await readdir(join(pasta, "arquivos")), [referenciado]);
  });
});

describe("arquivos", () => {
  let servidor;
  beforeEach(() => fechar(servidor));
  after(() => fechar(servidor));

  it("envia, anuncia na sala e baixa pela URL assinada", async () => {
    const { chat, entrar } = await montar();
    const ana = entrar("ana", "PATIO");
    const bia = entrar("bia", "PATIO");
    servidor = await subir(chat);

    const resposta = await enviarArquivo(servidor, ana, "nota 1.ogg", "audio/ogg", Buffer.from("som"), "voz");
    assert.equal(resposta.status, 201);
    const { mensagem } = ultima(bia, "chat:mensagem");
    assert.equal(mensagem.tipo, "voz");
    assert.equal(mensagem.arquivo.nome, "nota 1.ogg");
    assert.equal(mensagem.arquivo.tamanho, 3);

    const baixado = await fetch(new URL(mensagem.arquivo.url, servidor.url));
    assert.equal(baixado.status, 200);
    assert.equal(await baixado.text(), "som");
    assert.equal(baixado.headers.get("content-type"), "audio/ogg");
    assert.equal(baixado.headers.get("x-content-type-options"), "nosniff");
  });

  it("áudio que chega sem tipo ganha o tipo pela extensão e toca no app", async () => {
    const { chat, entrar } = await montar();
    const ana = entrar("ana", "PATIO");
    servidor = await subir(chat);
    await enviarArquivo(servidor, ana, "musica.mp3", "", Buffer.from("ID3"));
    const { mensagem } = ultima(ana, "chat:mensagem");
    assert.equal(mensagem.arquivo.mime, "audio/mpeg");
    const resposta = await fetch(new URL(mensagem.arquivo.url, servidor.url));
    assert.equal(resposta.headers.get("content-type"), "audio/mpeg");
    assert.match(resposta.headers.get("content-disposition"), /^inline/);
  });

  it("entrega trechos (Range): é o que deixa pular dentro do áudio e do vídeo", async () => {
    const { chat, entrar } = await montar();
    const ana = entrar("ana", "PATIO");
    servidor = await subir(chat);
    await enviarArquivo(servidor, ana, "voz.webm", "audio/webm", Buffer.from("0123456789"), "voz");
    const url = new URL(ultima(ana, "chat:mensagem").mensagem.arquivo.url, servidor.url);
    const trecho = (faixa) => fetch(url, { headers: { Range: faixa } });

    const meio = await trecho("bytes=2-5");
    assert.equal(meio.status, 206);
    assert.equal(meio.headers.get("content-range"), "bytes 2-5/10");
    assert.equal(meio.headers.get("accept-ranges"), "bytes");
    assert.equal(await meio.text(), "2345");
    assert.equal(await (await trecho("bytes=7-")).text(), "789");
    assert.equal(await (await trecho("bytes=-3")).text(), "789");
    // Fim além do arquivo é cortado no fim, como o navegador espera.
    assert.equal(await (await trecho("bytes=8-99")).text(), "89");
    const fora = await trecho("bytes=50-");
    assert.equal(fora.status, 416);
    assert.equal(fora.headers.get("content-range"), "bytes */10");
    const inteiro = await fetch(url);
    assert.equal(inteiro.status, 200);
    assert.equal(inteiro.headers.get("accept-ranges"), "bytes");
  });

  it("sem token de quem está na sala, não envia", async () => {
    const { chat } = await montar();
    servidor = await subir(chat);
    const intruso = { token: "inventado" };
    const resposta = await enviarArquivo(servidor, intruso, "a.txt", "text/plain", Buffer.from("x"));
    assert.equal(resposta.status, 401);
    assert.deepEqual(await arquivosEmDisco(), []);
  });

  it("acima do limite é recusado e nada fica no disco", async () => {
    const { chat, entrar } = await montar({ maxMb: 1 });
    const ana = entrar("ana", "PATIO");
    servidor = await subir(chat);
    const grande = Buffer.alloc(1024 * 1024 + 1);
    const resposta = await enviarArquivo(servidor, ana, "g.bin", "application/octet-stream", grande);
    assert.equal(resposta.status, 413);
    assert.deepEqual(await arquivosEmDisco(), []);
    assert.equal(ultima(ana, "chat:mensagem"), undefined);
  });

  it("URL adulterada não baixa", async () => {
    const { chat, entrar } = await montar();
    const ana = entrar("ana", "PATIO");
    servidor = await subir(chat);
    await enviarArquivo(servidor, ana, "a.txt", "text/plain", Buffer.from("x"));
    const url = new URL(ultima(ana, "chat:mensagem").mensagem.arquivo.url, servidor.url);
    url.searchParams.set("sig", "0".repeat(64));
    assert.equal((await fetch(url)).status, 403);
  });

  it("SVG e tipos desconhecidos vão como download, nunca na página", async () => {
    const { chat, entrar } = await montar();
    const ana = entrar("ana", "PATIO");
    servidor = await subir(chat);
    await enviarArquivo(servidor, ana, "x.svg", "image/svg+xml", Buffer.from("<svg/>"));
    const url = new URL(ultima(ana, "chat:mensagem").mensagem.arquivo.url, servidor.url);
    const resposta = await fetch(url);
    assert.match(resposta.headers.get("content-disposition"), /^attachment/);
    assert.equal(resposta.headers.get("content-type"), "application/octet-stream");
  });
});

// ---------------------------------------------------------------------------

/** close() sozinho espera as conexões keep-alive do fetch, que não terminam. */
function fechar(servidor) {
  servidor?.closeAllConnections();
  servidor?.close();
}

function subir(chat) {
  return new Promise((resolve) => {
    const servidor = http.createServer(async (pedido, resposta) => {
      if (!(await chat.aoHttp(pedido, resposta))) resposta.writeHead(404).end();
    });
    servidor.listen(0, "127.0.0.1", () => {
      servidor.url = `http://127.0.0.1:${servidor.address().port}`;
      resolve(servidor);
    });
  });
}

function enviarArquivo(servidor, socket, nome, mime, corpo, tipo = "arquivo") {
  return fetch(`${servidor.url}/chat/arquivos`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${socket.token}`,
      // Vazio simula o arquivo que o sistema entrega sem tipo.
      "Content-Type": mime || "application/octet-stream",
      "X-Vertice-Nome": encodeURIComponent(nome),
      "X-Vertice-Tipo": tipo,
    },
    body: corpo,
  });
}

async function arquivosEmDisco() {
  try {
    return (await readdir(join(pasta, "arquivos"))).filter((n) => !n.endsWith(".parcial"));
  } catch {
    return [];
  }
}

after(() => rm(pasta, { recursive: true, force: true }));
