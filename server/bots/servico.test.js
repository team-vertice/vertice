// Bot service with real database (SQLite in memory): creation, exchange of
// token per session, rotation, revocation and shutdown. This is where the rules of
// module access are proven.
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { criarBots } from "./index.js";

const SEGREDO = "segredo-de-teste-com-mais-de-32-caracteres";
const SALAS = {
  MURAL: { code: "MURAL", name: "Mural", tipo: "texto" },
  MUSICA: { code: "MUSICA", name: "Música", tipo: "voz" },
};

/**
 * One new module per test: `:memory:` is isolated and there is no file left.
 */
async function montar({ contas = [], agora = () => Date.now() } = {}) {
  return criarBots({
    dados: "/tmp",
    arquivoDoBanco: ":memory:",
    segredo: SEGREDO,
    contas: {
      perfisDasContas: async () =>
        contas.map((usuario) => ({ usuario, exibicao: usuario })),
    },
    resolverSala: (code) => SALAS[code] ?? null,
    iceServers: async () => [{ urls: ["stun:stun.l.google.com:19302"] }],
    agora,
  });
}

const criarMusica = (bots, extras = {}) =>
  bots.servico.criar({
    nome: "Música",
    exibicao: "Música",
    canaisTexto: [{ code: "MURAL", prefixo: "!" }],
    canaisVoz: ["MUSICA"],
    intents: ["MESSAGES", "ROOMS"],
    ...extras,
  });

describe("criação e configuração", () => {
  it("cria com token, login derivado do nome e canais normalizados", async () => {
    const bots = await montar();
    const { bot, token } = await criarMusica(bots);
    assert.match(token, /^vtb_/);
    assert.equal(bot.usuario, "musica");
    assert.deepEqual(bot.canaisTexto, [
      { code: "MURAL", escutar: true, falar: true, prefixo: "!" },
    ]);
    assert.deepEqual(bot.canaisVoz, ["MUSICA"]);
    assert.equal(bot.criadoEm > 0, true);
    await bots.encerrar();
  });

  it("a lista não devolve hash de token nem segredo", async () => {
    const bots = await montar();
    const { token } = await criarMusica(bots);
    const [publico] = await bots.servico.listar();
    assert.equal(JSON.stringify(publico).includes(token), false);
    assert.equal(JSON.stringify(publico).includes("hash"), false);
    await bots.encerrar();
  });

  it("recusa login repetido de outro bot", async () => {
    const bots = await montar();
    await criarMusica(bots);
    await assert.rejects(criarMusica(bots, { nome: "Outra" }), {
      codigo: "conflito",
    });
    await bots.encerrar();
  });

  it("recusa login que já é de uma pessoa", async () => {
    const bots = await montar({ contas: ["musica"] });
    await assert.rejects(criarMusica(bots), { codigo: "conflito" });
    await bots.encerrar();
  });

  it("exige nome", async () => {
    const bots = await montar();
    await assert.rejects(bots.servico.criar({ nome: "  " }), {
      codigo: "validacao",
    });
    await bots.encerrar();
  });

  it("atualiza canais, intents e prefixo — e o login novo não pode colidir", async () => {
    const bots = await montar();
    const { bot } = await criarMusica(bots);
    const outro = await bots.servico.criar({ nome: "Rádio" });
    const atualizado = await bots.servico.atualizar(bot.id, {
      canaisTexto: [{ code: "MURAL", escutar: false, prefixo: null }],
      intents: ["MESSAGES"],
      prefixo: "#",
    });
    assert.deepEqual(atualizado.canaisTexto, [
      { code: "MURAL", escutar: false, falar: true, prefixo: null },
    ]);
    assert.deepEqual(atualizado.intents, ["MESSAGES"]);
    assert.equal(atualizado.prefixo, "#");
    await assert.rejects(
      bots.servico.atualizar(bot.id, { usuario: outro.bot.usuario }),
      { codigo: "conflito" },
    );
    // The login itself is still valid.
    assert.equal((await bots.servico.atualizar(bot.id, { usuario: "musica" })).usuario, "musica");
    await bots.encerrar();
  });
});

describe("sessão, giro e revogação", () => {
  it("troca o token por uma sessão curta e a sessão identifica o bot", async () => {
    const bots = await montar();
    const { bot, token } = await criarMusica(bots);
    const { sessao, expiraEm, bot: devolvido } = await bots.servico.trocarToken(token);
    assert.equal(devolvido.id, bot.id);
    assert.equal(expiraEm > Date.now(), true);
    const autenticado = await bots.servico.autenticar(sessao);
    assert.equal(autenticado.id, bot.id);
    assert.equal((await bots.perfilDe(autenticado.id)).bot, true);
    await bots.encerrar();
  });

  it("token inválido não abre sessão", async () => {
    const bots = await montar();
    await criarMusica(bots);
    await assert.rejects(bots.servico.trocarToken("vtb_nao-existe"), {
      codigo: "credencial",
    });
    await assert.rejects(bots.servico.autenticar("nao-e-jwt"), {
      codigo: "sessao-invalida",
    });
    await bots.encerrar();
  });

  it("limita partidas por minuto e libera depois", async () => {
    let relogio = 1_700_000_000_000;
    const bots = await montar({ agora: () => relogio });
    const { token } = await criarMusica(bots);
    await bots.servico.trocarToken(token);
    await assert.rejects(bots.servico.trocarToken(token), { codigo: "limite" });
    relogio += 61_000;
    const { sessao } = await bots.servico.trocarToken(token);
    assert.ok(sessao);
    await bots.encerrar();
  });

  it("girar o token derruba token e sessão antigos", async () => {
    const bots = await montar();
    const { bot, token } = await criarMusica(bots);
    const { sessao } = await bots.servico.trocarToken(token);
    const girado = await bots.servico.girarToken(bot.id);
    assert.notEqual(girado.token, token);
    await assert.rejects(bots.servico.autenticar(sessao), { codigo: "sessao-encerrada" });
    await assert.rejects(bots.servico.botDoToken(token), { codigo: "credencial" });
    assert.equal((await bots.servico.botDoToken(girado.token)).id, bot.id);
    await bots.encerrar();
  });

  it("revogar deixa o bot sem token; girar devolve o acesso", async () => {
    const bots = await montar();
    const { bot, token } = await criarMusica(bots);
    const { sessao } = await bots.servico.trocarToken(token);
    await bots.servico.revogarTokens(bot.id);
    await assert.rejects(bots.servico.botDoToken(token), { codigo: "credencial" });
    await assert.rejects(bots.servico.autenticar(sessao), { codigo: "sessao-encerrada" });
    const novo = await bots.servico.girarToken(bot.id);
    assert.equal((await bots.servico.botDoToken(novo.token)).id, bot.id);
    await bots.encerrar();
  });

  it("desativar recusa o token; ativar exige token novo", async () => {
    const bots = await montar();
    const { bot, token } = await criarMusica(bots);
    const desativado = await bots.servico.desativar(bot.id, true);
    assert.ok(desativado.desativadoEm);
    await assert.rejects(bots.servico.botDoToken(token), { codigo: "credencial" });
    const ativado = await bots.servico.desativar(bot.id, false);
    assert.equal(ativado.desativadoEm, null);
    await assert.rejects(bots.servico.botDoToken(token), { codigo: "credencial" });
    const novo = await bots.servico.girarToken(bot.id);
    assert.ok(await bots.servico.botDoToken(novo.token));
    await bots.encerrar();
  });

  it("apagar some com o bot e com o token", async () => {
    const bots = await montar();
    const { bot, token } = await criarMusica(bots);
    await bots.servico.remover(bot.id);
    assert.deepEqual(await bots.servico.listar(), []);
    await assert.rejects(bots.servico.botDoToken(token), { codigo: "credencial" });
    await assert.rejects(bots.servico.atualizar(bot.id, { nome: "x" }), {
      codigo: "nao-encontrado",
    });
    await bots.encerrar();
  });
});

describe("descoberta", () => {
  it("resolve nome das salas e entrega gateway, intents e limites", async () => {
    const bots = await montar();
    const { bot, token } = await criarMusica(bots);
    const descoberta = bots.servico.descobrir(await bots.servico.botDoToken(token), {
      origem: "wss://vertice.exemplo",
      iceServers: [{ urls: ["stun:x"] }],
    });
    assert.equal(descoberta.contrato, "2026-10");
    assert.equal(descoberta.bot.id, bot.id);
    assert.equal(descoberta.gateway.url, "wss://vertice.exemplo/bots/gateway");
    assert.deepEqual(descoberta.canais.texto, [
      { code: "MURAL", nome: "Mural", escutar: true, falar: true, prefixo: "!" },
    ]);
    assert.deepEqual(descoberta.canais.voz, [{ code: "MUSICA", nome: "Música" }]);
    assert.deepEqual(descoberta.intents, ["MESSAGES", "ROOMS"]);
    assert.equal(descoberta.iceServers[0].urls[0], "stun:x");
    assert.equal(descoberta.limites.sessaoSegundos, 900);
    assert.equal(descoberta.limites.identifyPorMinuto, 1);
    await bots.encerrar();
  });

  it("curinga: a descoberta lista os canais de hoje e mantém o `*`", async () => {
    const bots = await montar();
    const { token } = await criarMusica(bots, {
      canaisTexto: [{ code: "*", prefixo: "!" }],
      canaisVoz: ["*"],
    });
    const descoberta = bots.servico.descobrir(await bots.servico.botDoToken(token), {
      origem: "ws://localhost:8080",
      salas: [
        { code: "MURAL", name: "Mural", tipo: "texto" },
        { code: "MUSICA", name: "Música", tipo: "voz" },
      ],
    });
    assert.deepEqual(
      descoberta.canais.texto.map((canal) => canal.code),
      ["MURAL", "*"],
      "as salas de hoje entram na frente e o curinga fica no fim",
    );
    assert.equal(descoberta.canais.texto[0].prefixo, "!");
    assert.deepEqual(
      descoberta.canais.voz.map((canal) => canal.code),
      ["MUSICA", "*"],
    );
    await bots.encerrar();
  });

  it("canal que ainda não existe aparece com o código no lugar do nome", async () => {
    const bots = await montar();
    const { token } = await criarMusica(bots, { canaisVoz: ["NOVA"] });
    const descoberta = bots.servico.descobrir(await bots.servico.botDoToken(token), {
      origem: "ws://localhost:8080",
    });
    assert.deepEqual(descoberta.canais.voz, [{ code: "NOVA", nome: "NOVA" }]);
    assert.deepEqual(descoberta.iceServers, []);
    await bots.encerrar();
  });
});
