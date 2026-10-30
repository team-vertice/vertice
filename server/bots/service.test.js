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
        contas.map((user) => ({ usuario: user, exibicao: user })),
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

describe("creation and configuration", () => {
  it("creates with a token, a login derived from the name and normalized channels", async () => {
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

  it("the list returns neither the token hash nor the secret", async () => {
    const bots = await montar();
    const { token } = await criarMusica(bots);
    const [publico] = await bots.servico.listar();
    assert.equal(JSON.stringify(publico).includes(token), false);
    assert.equal(JSON.stringify(publico).includes("hash"), false);
    await bots.encerrar();
  });

  it("rejects a login already used by another bot", async () => {
    const bots = await montar();
    await criarMusica(bots);
    await assert.rejects(criarMusica(bots, { nome: "Outra" }), {
      codigo: "conflito",
    });
    await bots.encerrar();
  });

  it("rejects a login that already belongs to a person", async () => {
    const bots = await montar({ contas: ["musica"] });
    await assert.rejects(criarMusica(bots), { codigo: "conflito" });
    await bots.encerrar();
  });

  it("requires a name", async () => {
    const bots = await montar();
    await assert.rejects(bots.servico.criar({ nome: "  " }), {
      codigo: "validacao",
    });
    await bots.encerrar();
  });

  it("updates channels, intents and prefix — and the new login cannot collide", async () => {
    const bots = await montar();
    const { bot } = await criarMusica(bots);
    const outro = await bots.servico.criar({ nome: "Rádio" });
    const updated = await bots.servico.atualizar(bot.id, {
      canaisTexto: [{ code: "MURAL", escutar: false, prefixo: null }],
      intents: ["MESSAGES"],
      prefixo: "#",
    });
    assert.deepEqual(updated.canaisTexto, [
      { code: "MURAL", escutar: false, falar: true, prefixo: null },
    ]);
    assert.deepEqual(updated.intents, ["MESSAGES"]);
    assert.equal(updated.prefixo, "#");
    await assert.rejects(
      bots.servico.atualizar(bot.id, { usuario: outro.bot.usuario }),
      { codigo: "conflito" },
    );
    // The login itself is still valid.
    assert.equal((await bots.servico.atualizar(bot.id, { usuario: "musica" })).usuario, "musica");
    await bots.encerrar();
  });
});

describe("session, rotation and revocation", () => {
  it("exchanges the token for a short session and the session identifies the bot", async () => {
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

  it("an invalid token does not open a session", async () => {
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

  it("limits matches per minute and releases afterwards", async () => {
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

  it("rotating the token drops the old token and session", async () => {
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
    const newItem = await bots.servico.girarToken(bot.id);
    assert.equal((await bots.servico.botDoToken(newItem.token)).id, bot.id);
    await bots.encerrar();
  });

  it("disabling refuses the token; enabling requires a new token", async () => {
    const bots = await montar();
    const { bot, token } = await criarMusica(bots);
    const desativado = await bots.servico.desativar(bot.id, true);
    assert.ok(desativado.desativadoEm);
    await assert.rejects(bots.servico.botDoToken(token), { codigo: "credencial" });
    const ativado = await bots.servico.desativar(bot.id, false);
    assert.equal(ativado.desativadoEm, null);
    await assert.rejects(bots.servico.botDoToken(token), { codigo: "credencial" });
    const newItem = await bots.servico.girarToken(bot.id);
    assert.ok(await bots.servico.botDoToken(newItem.token));
    await bots.encerrar();
  });

  it("deleting removes the bot and the token", async () => {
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

describe("discovery", () => {
  it("resolves room names and delivers gateway, intents and limits", async () => {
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

  it("wildcard: discovery lists today's channels and keeps `*`", async () => {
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

  it("a channel that does not exist yet appears with the code instead of the name", async () => {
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
