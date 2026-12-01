// Pure bot rules: room code, login, channels with own permission,
// synthetic profile and token. Nothing here touches the database — it's the module contract.
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  WILDCARD,
  publicBot,
  botChannel,
  hasTextWildcard,
  hasVoiceWildcard,
  mentionsName,
  mentionsBot,
  channelToSpeak,
  channelToListen,
  textChannels,
  voiceChannels,
  tokenHash,
  cleanButtons,
  cleanCode,
  cleanButtonStyles,
  cleanDisplayName,
  cleanIntents,
  cleanPrefix,
  passesPrefix,
  botProfile,
  canJoinVoice,
  newToken,
  usernameOf,
} from "./contract.js";
import { normalizeAction, toEnglish } from "./contract-english.js";

describe("room code and login", () => {
  it("normalizes to uppercase, without spaces", () => {
    assert.equal(cleanCode(" mural "), "MURAL");
    assert.equal(cleanCode("sala-1"), "SALA-1");
  });

  it("rejects what is not a code", () => {
    assert.equal(cleanCode(""), null);
    assert.equal(cleanCode("MU"), null);
    assert.equal(cleanCode("MURAL DE VOZ"), null);
    assert.equal(cleanCode(null), null);
  });

  it("strips accents and spaces from the login", () => {
    assert.equal(usernameOf("Música"), "musica");
    assert.equal(usernameOf("Rádio Cidade"), "radiocidade");
    assert.equal(usernameOf("Dj.2"), "dj.2");
  });

  it("rejects a login that is too short or has no letter/number", () => {
    assert.equal(usernameOf("ab"), null);
    assert.equal(usernameOf("!!!"), null);
  });

  it("display name loses control characters and extra spaces", () => {
    assert.equal(cleanDisplayName("  Música\u0000  "), "Música");
  });
});

describe("bot channels", () => {
  it("applies the defaults and merges duplicates", () => {
    const channels = textChannels([{ code: "mural" }, { code: "MURAL" }]);
    assert.deepEqual(channels, [
      { code: "MURAL", escutar: true, falar: true, prefix: null },
    ]);
  });

  it("accepts only strings and respects listen/speak", () => {
    const channels = textChannels([
      { code: "mural", escutar: false },
      { code: "estudio", falar: false, prefix: "! " },
    ]);
    assert.deepEqual(channels[0], {
      code: "MURAL",
      escutar: false,
      falar: true,
      prefix: null,
    });
    assert.deepEqual(channels[1], {
      code: "ESTUDIO",
      escutar: true,
      falar: false,
      prefix: "!",
    });
  });

  it("discards invalid codes", () => {
    assert.deepEqual(textChannels([{ code: "x" }, "MURAL"]), [
      { code: "MURAL", escutar: true, falar: true, prefix: null },
    ]);
    assert.deepEqual(voiceChannels(["musica", "MÚSICA", "MU"]), ["MUSICA"]);
  });

  it("unknown intents are dropped; an empty list becomes the default", () => {
    assert.deepEqual(cleanIntents(["MESSAGES"]), ["MESSAGES"]);
    assert.deepEqual(cleanIntents(["MESSAGES", "TUDO"]), ["MESSAGES"]);
    assert.deepEqual(cleanIntents([]), ["MESSAGES", "ROOMS"]);
  });

  it("prefix loses spaces and is cut to the length limit", () => {
    assert.equal(cleanPrefix(" ! "), "!");
    assert.equal(cleanPrefix(""), null);
    assert.equal(cleanPrefix("123456"), "1234");
  });

  it("listen and speak are checked separately", () => {
    const bot = {
      canaisTexto: [
        { code: "MURAL", escutar: true, falar: false, prefix: null },
        { code: "ESTUDIO", escutar: false, falar: true, prefix: null },
      ],
      canaisVoz: ["MUSICA"],
    };
    assert.ok(channelToListen(bot, "mural"));
    assert.equal(channelToListen(bot, "ESTUDIO"), null);
    assert.ok(channelToSpeak(bot, "ESTUDIO"));
    assert.equal(channelToSpeak(bot, "MURAL"), null);
    assert.equal(channelToListen(bot, "OUTRA"), null);
    assert.ok(canJoinVoice(bot, "musica"));
    assert.equal(canJoinVoice(bot, "ESTUDIO"), false);
  });

  it("the channel prefix filters what the bot receives", () => {
    assert.equal(passesPrefix({ prefix: null }, "oi"), true);
    assert.equal(passesPrefix({ prefix: "!" }, "!toca x"), true);
    assert.equal(passesPrefix({ prefix: "!" }, "  !toca x"), true);
    assert.equal(passesPrefix({ prefix: "!" }, "toca x"), false);
  });
});

describe("all channels (wildcard)", () => {
  it("accepts `*` in text and voice channels", () => {
    assert.deepEqual(textChannels([{ code: "*", prefix: "!" }]), [
      { code: WILDCARD, escutar: true, falar: true, prefix: "!" },
    ]);
    assert.deepEqual(voiceChannels(["*"]), [WILDCARD]);
    assert.equal(hasTextWildcard({ canaisTexto: textChannels(["*"]) }), true);
    assert.equal(hasVoiceWildcard({ canaisVoz: voiceChannels(["*"]) }), true);
    assert.equal(hasTextWildcard({ canaisTexto: textChannels(["MURAL"]) }), false);
  });

  it("applies to any room, including ones that do not exist yet", () => {
    const bot = {
      canaisTexto: textChannels([{ code: "*" }]),
      canaisVoz: voiceChannels(["*"]),
    };
    assert.ok(botChannel(bot, "MURAL"));
    assert.ok(botChannel(bot, "SALANOVA"));
    assert.ok(channelToListen(bot, "SALANOVA"));
    assert.ok(channelToSpeak(bot, "SALANOVA"));
    assert.equal(canJoinVoice(bot, "QUALQUER"), true);
  });

  it("the explicit channel beats the wildcard", () => {
    const bot = {
      canaisTexto: textChannels([
        { code: "MURAL", falar: false, prefix: "?" },
        { code: "*", prefix: "!" },
      ]),
    };
    assert.equal(channelToSpeak(bot, "MURAL"), null, "MURAL is read-only");
    assert.equal(channelToListen(bot, "MURAL").prefix, "?");
    // Outside of MURAL, the wildcard is valid with its prefix.
    assert.equal(channelToSpeak(bot, "OUTRA").prefix, "!");
  });

  it("a wildcard with `falar: false` does not speak in any channel", () => {
    const bot = { canaisTexto: textChannels([{ code: "*", falar: false }]) };
    assert.ok(channelToListen(bot, "MURAL"));
    assert.equal(channelToSpeak(bot, "MURAL"), null);
  });

  it("without a wildcard, a room outside the list stays out", () => {
    const bot = {
      canaisTexto: textChannels(["MURAL"]),
      canaisVoz: voiceChannels(["PATIO"]),
    };
    assert.equal(botChannel(bot, "OUTRA"), null);
    assert.equal(canJoinVoice(bot, "VARANDA"), false);
  });
});

describe("bot mention", () => {
  const musica = { usuario: "musica", exibicao: "Música" };

  it("finds by login and display name, without case or accents", () => {
    assert.equal(mentionsBot(musica, "oi @musica"), true);
    assert.equal(mentionsBot(musica, "oi @Música!"), true);
    assert.equal(mentionsBot(musica, "@MUSICA toca isso"), true);
    assert.equal(mentionsBot(musica, "e aí, @musica, tudo bem?"), true);
  });

  it("does not confuse a word fragment or an email", () => {
    assert.equal(mentionsBot(musica, "@musicando"), false);
    assert.equal(mentionsBot(musica, "email@musica.com"), false);
    assert.equal(mentionsBot(musica, "@musica.segredo"), false);
    assert.equal(mentionsBot(musica, "nada a ver"), false);
  });

  it("handles a name with a regex character", () => {
    assert.equal(mentionsName("oi @a.b", "a.b"), true);
    assert.equal(mentionsName("oi @axb", "a.b"), false);
  });

  it("without text or without a bot it is not a mention", () => {
    assert.equal(mentionsBot(musica, ""), false);
    assert.equal(mentionsBot(null, "@musica"), false);
  });
});

describe("profile and token", () => {
  it("the profile has the same shape as an account, with bot: true", () => {
    const perfil = botProfile({
      id: "b1",
      usuario: "musica",
      exibicao: "Música",
      tv: 3,
    });
    assert.deepEqual(perfil, {
      id: "b1",
      usuario: "musica",
      exibicao: "Música",
      avatar: null,
      avatarMime: null,
      email: null,
      dono: false,
      convidado: false,
      bot: true,
      cargos: [],
      permissoes: [],
      tv: 3,
    });
    assert.equal(botProfile(null), null);
  });

  it("the token is opaque, unique, and only its hash comes out", () => {
    const a = newToken();
    const b = newToken();
    assert.match(a, /^vtb_[A-Za-z0-9_-]{40,}$/);
    assert.notEqual(a, b);
    assert.equal(tokenHash(a), tokenHash(a));
    assert.notEqual(tokenHash(a), a);
    assert.match(tokenHash(a), /^[0-9a-f]{64}$/);
  });

  it("the public version hides the token hash and webhook secret", () => {
    const publico = publicBot({
      id: "b1",
      nome: "Música",
      exibicao: "Música",
      usuario: "musica",
      intents: ["MESSAGES"],
      canaisTexto: [{ code: "MURAL", escutar: true, falar: true, prefix: null }],
      canaisVoz: ["MUSICA"],
      prefix: null,
      webhookUrl: null,
      webhookSegredoHash: "segredo",
      tv: 2,
      criadoEm: 10,
    });
    assert.equal("webhookSegredoHash" in publico, false);
    assert.equal("tv" in publico, false);
    assert.deepEqual(publico.canaisVoz, ["MUSICA"]);
  });
});


// Card buttons: icon, and text item with `[chaves]` + table `actions`.
const SVG = '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>';
const arredondado = "background:#111;border-radius:999px";

describe("card buttons", () => {
  it("accepts the icon button and normalizes the action", () => {
    const botoes = cleanButtons([
      { action: " Tocar ", Icone: SVG, actionText: "Tocar", styles: arredondado },
    ]);
    assert.equal(botoes.length, 1);
    assert.equal(botoes[0].action, "tocar");
    assert.equal(botoes[0].Icone, SVG);
    assert.equal(botoes[0].actionText, "Tocar");
    assert.deepEqual(botoes[0].styles, {
      background: "#111",
      borderRadius: "999px",
    });
  });

  it("the text item keeps only the keys that have a valid action", () => {
    const botoes = cleanButtons([
      {
        texto: "[a1] texto exemplo que vai dentro [a2] de um pop [sumiu]",
        actions: {
          a1: { action: "pedir", Icone: SVG, actionText: "Pedir" },
          a2: { action: "fechar", actionText: "Fechar" },
        },
      },
    ]);
    assert.equal(botoes.length, 1);
    assert.equal(botoes[0].texto, "[a1] texto exemplo que vai dentro [a2] de um pop [sumiu]");
    assert.deepEqual(Object.keys(botoes[0].actions), ["a1", "a2"]);
    assert.equal(botoes[0].actions.a1.action, "pedir");
    assert.equal(botoes[0].actions.a2.actionText, "Fechar");
  });

  it("the text item accepts an icon and/or label for the card", () => {
    const acoes = { a1: { action: "pedir", actionText: "Pedir" } };
    const [comOsDois, soIcone, soRotulo, semNada] = cleanButtons([
      { texto: "[a1] oi", actions: acoes, Icone: SVG, label: "Pedir música" },
      { texto: "[a1] oi", actions: { a1: { action: "b1", actionText: "B" } }, icon: SVG },
      { texto: "[a1] oi", actions: { a1: { action: "c1", actionText: "C" } }, label: "Só rótulo" },
      { texto: "[a1] oi", actions: { a1: { action: "d1", actionText: "D" } } },
    ]);
    assert.equal(comOsDois.Icone, SVG);
    assert.equal(comOsDois.label, "Pedir música");
    assert.equal(soIcone.Icone, SVG);
    assert.equal(soIcone.label, undefined);
    assert.equal(soRotulo.label, "Só rótulo");
    assert.equal(soRotulo.Icone, undefined);
    assert.equal(semNada.Icone, undefined);
    assert.equal(semNada.label, undefined);
  });

  it("an invalid card icon is dropped, but the item remains (the text is the popup)", () => {
    const [botao] = cleanButtons([
      {
        texto: "[a1] oi",
        actions: { a1: { action: "pedir", actionText: "Pedir" } },
        icon: '<svg onload="alert(1)">',
      },
    ]);
    assert.equal(botao.Icone, undefined);
    assert.equal(botao.texto, "[a1] oi");
  });

  it("the popup text goes up to 5000 characters, with line breaks", () => {
    const acoes = { a1: { action: "pedir", actionText: "Pedir" } };
    const longo = `[a1] ${"x".repeat(6000)}`;
    const [cortado] = cleanButtons([{ texto: longo, actions: acoes }]);
    assert.equal(cortado.texto.length, 5000);

    const [inteiro] = cleanButtons([{ texto: "[a1] curto", actions: acoes }]);
    assert.equal(inteiro.texto, "[a1] curto");

    // Line breaks: CRLF becomes LF, excess blank lines shrink, and
    // control characters that are not tab/break are removed.
    const [quebras] = cleanButtons([
      { texto: "[a1] linha 1\r\nlinha 2\n\n\n\nlinha 5\u0000", actions: acoes },
    ]);
    assert.equal(quebras.texto, "[a1] linha 1\nlinha 2\n\nlinha 5");
  });

  it("a text item without any valid key is discarded", () => {
    assert.deepEqual(cleanButtons([{ texto: "texto [nada]", actions: {} }]), []);
    assert.deepEqual(cleanButtons([{ texto: "texto sem marca" }]), []);
    assert.deepEqual(
      cleanButtons([{ texto: "texto [a]", actions: { a: { action: "x" } } }]),
      [],
      "ação sem ícone e sem rótulo não desenha nada",
    );
  });

  it("a repeated action is valid within the text; a repeated icon item is not", () => {
    const botoes = cleanButtons([
      { action: "tocar", Icone: SVG },
      { action: "tocar", Icone: SVG },
      {
        texto: "[a] e [b]",
        actions: {
          a: { action: "tocar", Icone: SVG },
          b: { action: "tocar", Icone: SVG },
        },
      },
    ]);
    assert.equal(botoes.length, 2, "the second identical icon item is dropped");
    assert.deepEqual(
      Object.keys(botoes[1].actions),
      ["a", "b"],
      "two keys with the same action remain two buttons",
    );
  });

  it("matches the text key without case, accents or extra spaces", () => {
    const [botao] = cleanButtons([
      {
        texto: "[Abrir  Música] e [FECHAR]",
        actions: {
          "Abrir Musica": { action: "abrir", actionText: "Abrir" },
          fechar: { action: "fechar", actionText: "Fechar" },
        },
      },
    ]);
    assert.deepEqual(Object.keys(botao.actions), ["abrir musica", "fechar"]);
  });

  it("more than 3 valid keys in the text rejects the whole item", () => {
    const actions = { a: { action: "a1", actionText: "A" }, b: { action: "b1", actionText: "B" }, c: { action: "c1", actionText: "C" } };
    assert.equal(cleanButtons([{ texto: "[a] [b] [c]", actions }]).length, 1);
    assert.deepEqual(
      cleanButtons([
        { texto: "[a] [b] [c] [d]", actions: { ...actions, d: { action: "d1", actionText: "D" } } },
      ]),
      [],
    );
  });

  it("rejects SVG with a script, event or external href", () => {
    const maus = [
      '<svg><script>alert(1)</script></svg>',
      '<svg onload="alert(1)"/>',
      '<svg><a href="javascript:alert(1)">x</a></svg>',
      '<svg><foreignObject/></svg>',
      "<div>não é svg</div>",
    ];
    for (const Icone of maus)
      assert.deepEqual(cleanButtons([{ action: "x", Icone }]), []);
    assert.deepEqual(
      cleanButtons([{ texto: "[a]", actions: { a: { action: "x", Icone: maus[1] } } }]),
      [],
    );
  });

  it("styles: a string becomes an object through the allowlist, the rest is discarded", () => {
    assert.deepEqual(cleanButtonStyles("background:#111;color:#fff"), {
      background: "#111",
      color: "#fff",
    });
    assert.deepEqual(cleanButtonStyles("border-radius:999px;font-size:11px"), {
      borderRadius: "999px",
      fontSize: "11px",
    });
    assert.deepEqual(cleanButtonStyles("background-image:url(x);color:#fff"), {
      color: "#fff",
    });
    assert.equal(cleanButtonStyles("z-index:9"), null);
    assert.deepEqual(cleanButtonStyles({ color: "#fff", position: "fixed" }), {
      color: "#fff",
    });
    assert.equal(cleanButtonStyles({ color: "expression(alert(1))" }), null);
  });

  it("at most 24 buttons", () => {
    const muitos = Array.from({ length: 30 }, (_, indice) => ({
      action: `a${indice}`,
      Icone: SVG,
    }));
    assert.equal(cleanButtons(muitos).length, 24);
  });

  it("garbage input becomes an empty list", () => {
    assert.deepEqual(cleanButtons(null), []);
    assert.deepEqual(cleanButtons("oi"), []);
    assert.deepEqual(cleanButtons([null, 3, []]), []);
  });
});

describe("English bot contract", () => {
  it("translates discovery channels to English", () => {
    const ready = {
      canais: {
        texto: [{ code: "*", nome: "todas", escutar: true, falar: true, prefixo: "!" }],
        voz: [{ code: "MUSICA", nome: "Música" }],
      },
    };
    const english = toEnglish(ready);
    assert.deepEqual(english.channels.voice, [{ code: "MUSICA", name: "Música" }]);
    assert.deepEqual(english.channels.text, [
      { code: "*", name: "todas", listen: true, speak: true, prefix: "!" },
    ]);
    assert.equal(english.canais, undefined);
    assert.equal(english.channels.voz, undefined);
  });

  it("does not keep the old Portuguese keys", () => {
    const english = toEnglish({ canais: { texto: [], voz: [{ code: "PATIO" }] } });
    assert.deepEqual(english.channels.voice, [{ code: "PATIO" }]);
    assert.equal(english.channels.voz, undefined);
    assert.equal(english.canais, undefined);
  });
});

describe("English actions", () => {
  it("voice.join with `channel` reaches the gateway as `code`", () => {
    const action = normalizeAction({ kind: "voice.join", channel: "patio" });
    assert.equal(action.tipo, "voz.entrar");
    assert.equal(action.code, "patio");
    assert.equal(action.channel, "patio");
  });

  it("an old bot that sends `code` keeps working", () => {
    const action = normalizeAction({ tipo: "voz.entrar", code: "PATIO" });
    assert.equal(action.tipo, "voz.entrar");
    assert.equal(action.code, "PATIO");
  });

  it("voice.presence translates `streaming` to `transmitindo`", () => {
    const action = normalizeAction({ kind: "voice.presence", streaming: true });
    assert.equal(action.tipo, "voz.presenca");
    assert.equal(action.transmitindo, true);
  });

  it("commands reach the gateway as `comandos`", () => {
    const action = normalizeAction({
      kind: "commands",
      commands: [{ nome: "play", descricao: "plays" }],
    });
    assert.equal(action.tipo, "comandos");
    assert.deepEqual(action.comandos, [{ nome: "play", descricao: "plays" }]);
  });

  it("buttons reach the gateway as `botoes`", () => {
    const action = normalizeAction({
      kind: "buttons",
      buttons: [{ action: "radio.next", Icone: "<svg/>" }],
    });
    assert.equal(action.tipo, "botoes");
    assert.deepEqual(action.botoes, [{ action: "radio.next", Icone: "<svg/>" }]);
  });

  it("identify with English command fields becomes `nome`/`descricao`", () => {
    const data = normalizeAction({
      sessao: "session",
      comandos: [{ name: "play", description: "plays" }],
    });
    assert.deepEqual(data.comandos[0].nome, "play");
    assert.deepEqual(data.comandos[0].descricao, "plays");
  });
});
