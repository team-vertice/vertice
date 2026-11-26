// Bot service with real database (SQLite in memory): creation, exchange of
// token per session, rotation, revocation and shutdown. This is where the rules of
// module access are proven.
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createBots } from "./index.js";

const SECRET = "segredo-de-teste-com-mais-de-32-caracteres";
const ROOMS = {
  MURAL: { code: "MURAL", name: "Mural", tipo: "texto" },
  MUSICA: { code: "MUSICA", name: "Música", tipo: "voz" },
};

/**
 * One new module per test: `:memory:` is isolated and there is no file left.
 */
async function setup({ accounts = [], now = () => Date.now() } = {}) {
  return createBots({
    dataDir: "/tmp",
    databaseFile: ":memory:",
    secret: SECRET,
    accounts: {
      profilesByAccount: async () =>
        accounts.map((user) => ({ usuario: user, exibicao: user })),
    },
    resolveRoom: (code) => ROOMS[code] ?? null,
    iceServers: async () => [{ urls: ["stun:stun.l.google.com:19302"] }],
    now,
  });
}

const createMusic = (bots, extras = {}) =>
  bots.service.create({
    nome: "Música",
    exibicao: "Música",
    canaisTexto: [{ code: "MURAL", prefixo: "!" }],
    canaisVoz: ["MUSICA"],
    intents: ["MESSAGES", "ROOMS"],
    ...extras,
  });

describe("creation and configuration", () => {
  it("creates with a token, a login derived from the name and normalized channels", async () => {
    const bots = await setup();
    const { bot, token } = await createMusic(bots);
    assert.match(token, /^vtb_/);
    assert.equal(bot.usuario, "musica");
    assert.deepEqual(bot.canaisTexto, [
      { code: "MURAL", escutar: true, falar: true, prefix: "!" },
    ]);
    assert.deepEqual(bot.canaisVoz, ["MUSICA"]);
    assert.equal(bot.criadoEm > 0, true);
    await bots.close();
  });

  it("the list returns neither the token hash nor the secret", async () => {
    const bots = await setup();
    const { token } = await createMusic(bots);
    const [publico] = await bots.service.list();
    assert.equal(JSON.stringify(publico).includes(token), false);
    assert.equal(JSON.stringify(publico).includes("hash"), false);
    await bots.close();
  });

  it("rejects a login already used by another bot", async () => {
    const bots = await setup();
    await createMusic(bots);
    await assert.rejects(createMusic(bots, { nome: "Outra" }), {
      code: "conflito",
    });
    await bots.close();
  });

  it("rejects a login that already belongs to a person", async () => {
    const bots = await setup({ accounts: ["musica"] });
    await assert.rejects(createMusic(bots), { code: "conflito" });
    await bots.close();
  });

  it("requires a name", async () => {
    const bots = await setup();
    await assert.rejects(bots.service.create({ nome: "  " }), {
      code: "validacao",
    });
    await bots.close();
  });

  it("updates channels, intents and prefix — and the new login cannot collide", async () => {
    const bots = await setup();
    const { bot } = await createMusic(bots);
    const other = await bots.service.create({ nome: "Rádio" });
    const updated = await bots.service.update(bot.id, {
      canaisTexto: [{ code: "MURAL", escutar: false, prefixo: null }],
      intents: ["MESSAGES"],
      prefix: "#",
    });
    assert.deepEqual(updated.canaisTexto, [
      { code: "MURAL", escutar: false, falar: true, prefix: null },
    ]);
    assert.deepEqual(updated.intents, ["MESSAGES"]);
    assert.equal(updated.prefix, "#");
    await assert.rejects(
      bots.service.update(bot.id, { usuario: other.bot.usuario }),
      { code: "conflito" },
    );
    // The login itself is still valid.
    assert.equal((await bots.service.update(bot.id, { usuario: "musica" })).usuario, "musica");
    await bots.close();
  });
});

describe("session, rotation and revocation", () => {
  it("exchanges the token for a short session and the session identifies the bot", async () => {
    const bots = await setup();
    const { bot, token } = await createMusic(bots);
    const { sessao, expiraEm, bot: devolvido } = await bots.service.changeToken(token);
    assert.equal(devolvido.id, bot.id);
    assert.equal(expiraEm > Date.now(), true);
    const autenticado = await bots.service.authenticate(sessao);
    assert.equal(autenticado.id, bot.id);
    assert.equal((await bots.profileOf(autenticado.id)).bot, true);
    await bots.close();
  });

  it("an invalid token does not open a session", async () => {
    const bots = await setup();
    await createMusic(bots);
    await assert.rejects(bots.service.changeToken("vtb_nao-existe"), {
      code: "credencial",
    });
    await assert.rejects(bots.service.authenticate("nao-e-jwt"), {
      code: "sessao-invalida",
    });
    await bots.close();
  });

  it("limits matches per minute and releases afterwards", async () => {
    let clock = 1_700_000_000_000;
    const bots = await setup({ now: () => clock });
    const { token } = await createMusic(bots);
    await bots.service.changeToken(token);
    await assert.rejects(bots.service.changeToken(token), { code: "limite" });
    clock += 61_000;
    const { sessao } = await bots.service.changeToken(token);
    assert.ok(sessao);
    await bots.close();
  });

  it("rotating the token drops the old token and session", async () => {
    const bots = await setup();
    const { bot, token } = await createMusic(bots);
    const { sessao } = await bots.service.changeToken(token);
    const girado = await bots.service.rotateToken(bot.id);
    assert.notEqual(girado.token, token);
    await assert.rejects(bots.service.authenticate(sessao), { code: "sessao-encerrada" });
    await assert.rejects(bots.service.botByToken(token), { code: "credencial" });
    assert.equal((await bots.service.botByToken(girado.token)).id, bot.id);
    await bots.close();
  });

  it("revoking leaves the bot without a token; rotating restores access", async () => {
    const bots = await setup();
    const { bot, token } = await createMusic(bots);
    const { sessao } = await bots.service.changeToken(token);
    await bots.service.revokeTokens(bot.id);
    await assert.rejects(bots.service.botByToken(token), { code: "credencial" });
    await assert.rejects(bots.service.authenticate(sessao), { code: "sessao-encerrada" });
    const newItem = await bots.service.rotateToken(bot.id);
    assert.equal((await bots.service.botByToken(newItem.token)).id, bot.id);
    await bots.close();
  });

  it("disabling refuses the token; enabling requires a new token", async () => {
    const bots = await setup();
    const { bot, token } = await createMusic(bots);
    const desativado = await bots.service.disable(bot.id, true);
    assert.ok(desativado.desativadoEm);
    await assert.rejects(bots.service.botByToken(token), { code: "credencial" });
    const ativado = await bots.service.disable(bot.id, false);
    assert.equal(ativado.desativadoEm, null);
    await assert.rejects(bots.service.botByToken(token), { code: "credencial" });
    const newItem = await bots.service.rotateToken(bot.id);
    assert.ok(await bots.service.botByToken(newItem.token));
    await bots.close();
  });

  it("deleting removes the bot and the token", async () => {
    const bots = await setup();
    const { bot, token } = await createMusic(bots);
    await bots.service.remove(bot.id);
    assert.deepEqual(await bots.service.list(), []);
    await assert.rejects(bots.service.botByToken(token), { code: "credencial" });
    await assert.rejects(bots.service.update(bot.id, { nome: "x" }), {
      code: "nao-encontrado",
    });
    await bots.close();
  });
});

describe("discovery", () => {
  it("resolves room names and delivers gateway, intents and limits", async () => {
    const bots = await setup();
    const { bot, token } = await createMusic(bots);
    const descoberta = bots.service.discover(await bots.service.botByToken(token), {
      origem: "wss://vertice.exemplo",
      iceServers: [{ urls: ["stun:x"] }],
    });
    assert.equal(descoberta.contrato, "2026-11");
    assert.equal(descoberta.bot.id, bot.id);
    assert.equal(descoberta.gateway.url, "wss://vertice.exemplo/bots/gateway");
    assert.deepEqual(descoberta.canais.texto, [
      { code: "MURAL", nome: "Mural", escutar: true, falar: true, prefix: "!", prefixo: "!" },
    ]);
    assert.deepEqual(descoberta.canais.voz, [{ code: "MUSICA", nome: "Música" }]);
    assert.deepEqual(descoberta.intents, ["MESSAGES", "ROOMS"]);
    assert.equal(descoberta.iceServers[0].urls[0], "stun:x");
    assert.equal(descoberta.limites.sessaoSegundos, 900);
    assert.equal(descoberta.limites.identifyPorMinuto, 1);
    await bots.close();
  });

  it("wildcard: discovery lists today's channels and keeps `*`", async () => {
    const bots = await setup();
    const { token } = await createMusic(bots, {
      canaisTexto: [{ code: "*", prefixo: "!" }],
      canaisVoz: ["*"],
    });
    const descoberta = bots.service.discover(await bots.service.botByToken(token), {
      origem: "ws://localhost:8080",
      salas: [
        { code: "MURAL", name: "Mural", tipo: "texto" },
        { code: "MUSICA", name: "Música", tipo: "voz" },
      ],
    });
    assert.deepEqual(
      descoberta.canais.texto.map((channel) => channel.code),
      ["MURAL", "*"],
      "as salas de hoje entram na frente e o curinga fica no fim",
    );
    assert.equal(descoberta.canais.texto[0].prefix, "!");
    assert.equal(descoberta.canais.texto[0].prefixo, "!");
    assert.deepEqual(
      descoberta.canais.voz.map((channel) => channel.code),
      ["MUSICA", "*"],
    );
    await bots.close();
  });

  it("a channel that does not exist yet appears with the code instead of the name", async () => {
    const bots = await setup();
    const { token } = await createMusic(bots, { canaisVoz: ["NOVA"] });
    const descoberta = bots.service.discover(await bots.service.botByToken(token), {
      origem: "ws://localhost:8080",
    });
    assert.deepEqual(descoberta.canais.voz, [{ code: "NOVA", nome: "NOVA" }]);
    assert.deepEqual(descoberta.iceServers, []);
    await bots.close();
  });

  it("legacy `prefixo` inside the channel JSON becomes `prefix` on read", async () => {
    const bots = await setup();
    await bots.repository.insertBot({
      id: "legacy",
      nome: "Legacy",
      exibicao: null,
      usuario: "legacy",
      intents: ["MESSAGES"],
      // Shape written before the English schema: the prefix is `prefixo`.
      canaisTexto: [{ code: "*", escutar: true, falar: true, prefixo: "!" }],
      canaisVoz: ["MUSICA"],
      prefix: null,
      webhookUrl: null,
      webhookSegredoHash: null,
      tv: 0,
      criadoEm: 1,
      atualizadoEm: null,
    });
    const legacy = await bots.repository.byId("legacy");
    assert.deepEqual(legacy.canaisTexto, [
      { code: "*", escutar: true, falar: true, prefix: "!" },
    ]);
    const descoberta = bots.service.discover(legacy, {
      origem: "ws://localhost:8080",
    });
    assert.equal(descoberta.canais.texto[0].prefix, "!");
    assert.equal(descoberta.canais.texto[0].prefixo, "!");
    await bots.close();
  });
});
