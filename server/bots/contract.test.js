// Pure bot rules: room code, login, channels with own permission,
// synthetic profile and token. Nothing here touches the database — it's the module contract.
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  CURINGA,
  botPublico,
  canalDoBot,
  temCuringaDeTexto,
  temCuringaDeVoz,
  mencionaNome,
  mencionaOBot,
  canalParaFalar,
  canalParaOuvir,
  canaisDeTexto,
  canaisDeVoz,
  hashDeToken,
  limparBotoes,
  limparCodigo,
  limparEstilosDeBotao,
  cleanDisplayName,
  limparIntents,
  limparPrefixo,
  passaPeloPrefixo,
  perfilDoBot,
  podeEntrarNaVoz,
  tokenNovo,
  usuarioDe,
} from "./contract.js";

describe("room code and login", () => {
  it("normalizes to uppercase, without spaces", () => {
    assert.equal(limparCodigo(" mural "), "MURAL");
    assert.equal(limparCodigo("sala-1"), "SALA-1");
  });

  it("rejects what is not a code", () => {
    assert.equal(limparCodigo(""), null);
    assert.equal(limparCodigo("MU"), null);
    assert.equal(limparCodigo("MURAL DE VOZ"), null);
    assert.equal(limparCodigo(null), null);
  });

  it("strips accents and spaces from the login", () => {
    assert.equal(usuarioDe("Música"), "musica");
    assert.equal(usuarioDe("Rádio Cidade"), "radiocidade");
    assert.equal(usuarioDe("Dj.2"), "dj.2");
  });

  it("rejects a login that is too short or has no letter/number", () => {
    assert.equal(usuarioDe("ab"), null);
    assert.equal(usuarioDe("!!!"), null);
  });

  it("display name loses control characters and extra spaces", () => {
    assert.equal(cleanDisplayName("  Música\u0000  "), "Música");
  });
});

describe("bot channels", () => {
  it("applies the defaults and merges duplicates", () => {
    const canais = canaisDeTexto([{ code: "mural" }, { code: "MURAL" }]);
    assert.deepEqual(canais, [
      { code: "MURAL", escutar: true, falar: true, prefixo: null },
    ]);
  });

  it("accepts only strings and respects listen/speak", () => {
    const canais = canaisDeTexto([
      { code: "mural", escutar: false },
      { code: "estudio", falar: false, prefixo: "! " },
    ]);
    assert.deepEqual(canais[0], {
      code: "MURAL",
      escutar: false,
      falar: true,
      prefixo: null,
    });
    assert.deepEqual(canais[1], {
      code: "ESTUDIO",
      escutar: true,
      falar: false,
      prefixo: "!",
    });
  });

  it("discards invalid codes", () => {
    assert.deepEqual(canaisDeTexto([{ code: "x" }, "MURAL"]), [
      { code: "MURAL", escutar: true, falar: true, prefixo: null },
    ]);
    assert.deepEqual(canaisDeVoz(["musica", "MÚSICA", "MU"]), ["MUSICA"]);
  });

  it("unknown intents are dropped; an empty list becomes the default", () => {
    assert.deepEqual(limparIntents(["MESSAGES"]), ["MESSAGES"]);
    assert.deepEqual(limparIntents(["MESSAGES", "TUDO"]), ["MESSAGES"]);
    assert.deepEqual(limparIntents([]), ["MESSAGES", "ROOMS"]);
  });

  it("prefix loses spaces and is cut to the length limit", () => {
    assert.equal(limparPrefixo(" ! "), "!");
    assert.equal(limparPrefixo(""), null);
    assert.equal(limparPrefixo("123456"), "1234");
  });

  it("listen and speak are checked separately", () => {
    const bot = {
      canaisTexto: [
        { code: "MURAL", escutar: true, falar: false, prefixo: null },
        { code: "ESTUDIO", escutar: false, falar: true, prefixo: null },
      ],
      canaisVoz: ["MUSICA"],
    };
    assert.ok(canalParaOuvir(bot, "mural"));
    assert.equal(canalParaOuvir(bot, "ESTUDIO"), null);
    assert.ok(canalParaFalar(bot, "ESTUDIO"));
    assert.equal(canalParaFalar(bot, "MURAL"), null);
    assert.equal(canalParaOuvir(bot, "OUTRA"), null);
    assert.ok(podeEntrarNaVoz(bot, "musica"));
    assert.equal(podeEntrarNaVoz(bot, "ESTUDIO"), false);
  });

  it("the channel prefix filters what the bot receives", () => {
    assert.equal(passaPeloPrefixo({ prefixo: null }, "oi"), true);
    assert.equal(passaPeloPrefixo({ prefixo: "!" }, "!toca x"), true);
    assert.equal(passaPeloPrefixo({ prefixo: "!" }, "  !toca x"), true);
    assert.equal(passaPeloPrefixo({ prefixo: "!" }, "toca x"), false);
  });
});

describe("all channels (wildcard)", () => {
  it("accepts `*` in text and voice channels", () => {
    assert.deepEqual(canaisDeTexto([{ code: "*", prefixo: "!" }]), [
      { code: CURINGA, escutar: true, falar: true, prefixo: "!" },
    ]);
    assert.deepEqual(canaisDeVoz(["*"]), [CURINGA]);
    assert.equal(temCuringaDeTexto({ canaisTexto: canaisDeTexto(["*"]) }), true);
    assert.equal(temCuringaDeVoz({ canaisVoz: canaisDeVoz(["*"]) }), true);
    assert.equal(temCuringaDeTexto({ canaisTexto: canaisDeTexto(["MURAL"]) }), false);
  });

  it("applies to any room, including ones that do not exist yet", () => {
    const bot = {
      canaisTexto: canaisDeTexto([{ code: "*" }]),
      canaisVoz: canaisDeVoz(["*"]),
    };
    assert.ok(canalDoBot(bot, "MURAL"));
    assert.ok(canalDoBot(bot, "SALANOVA"));
    assert.ok(canalParaOuvir(bot, "SALANOVA"));
    assert.ok(canalParaFalar(bot, "SALANOVA"));
    assert.equal(podeEntrarNaVoz(bot, "QUALQUER"), true);
  });

  it("the explicit channel beats the wildcard", () => {
    const bot = {
      canaisTexto: canaisDeTexto([
        { code: "MURAL", falar: false, prefixo: "?" },
        { code: "*", prefixo: "!" },
      ]),
    };
    assert.equal(canalParaFalar(bot, "MURAL"), null, "MURAL é só de leitura");
    assert.equal(canalParaOuvir(bot, "MURAL").prefixo, "?");
    // Outside of MURAL, the wildcard is valid with its prefix.
    assert.equal(canalParaFalar(bot, "OUTRA").prefixo, "!");
  });

  it("a wildcard with `falar: false` does not speak in any channel", () => {
    const bot = { canaisTexto: canaisDeTexto([{ code: "*", falar: false }]) };
    assert.ok(canalParaOuvir(bot, "MURAL"));
    assert.equal(canalParaFalar(bot, "MURAL"), null);
  });

  it("without a wildcard, a room outside the list stays out", () => {
    const bot = {
      canaisTexto: canaisDeTexto(["MURAL"]),
      canaisVoz: canaisDeVoz(["PATIO"]),
    };
    assert.equal(canalDoBot(bot, "OUTRA"), null);
    assert.equal(podeEntrarNaVoz(bot, "VARANDA"), false);
  });
});

describe("bot mention", () => {
  const musica = { usuario: "musica", exibicao: "Música" };

  it("finds by login and display name, without case or accents", () => {
    assert.equal(mencionaOBot(musica, "oi @musica"), true);
    assert.equal(mencionaOBot(musica, "oi @Música!"), true);
    assert.equal(mencionaOBot(musica, "@MUSICA toca isso"), true);
    assert.equal(mencionaOBot(musica, "e aí, @musica, tudo bem?"), true);
  });

  it("does not confuse a word fragment or an email", () => {
    assert.equal(mencionaOBot(musica, "@musicando"), false);
    assert.equal(mencionaOBot(musica, "email@musica.com"), false);
    assert.equal(mencionaOBot(musica, "@musica.segredo"), false);
    assert.equal(mencionaOBot(musica, "nada a ver"), false);
  });

  it("handles a name with a regex character", () => {
    assert.equal(mencionaNome("oi @a.b", "a.b"), true);
    assert.equal(mencionaNome("oi @axb", "a.b"), false);
  });

  it("without text or without a bot it is not a mention", () => {
    assert.equal(mencionaOBot(musica, ""), false);
    assert.equal(mencionaOBot(null, "@musica"), false);
  });
});

describe("profile and token", () => {
  it("the profile has the same shape as an account, with bot: true", () => {
    const perfil = perfilDoBot({
      id: "b1",
      usuario: "musica",
      exibicao: "Música",
      tv: 3,
    });
    assert.deepEqual(perfil, {
      id: "b1",
      usuario: "musica",
      exibicao: "Música",
      email: null,
      dono: false,
      convidado: false,
      bot: true,
      cargos: [],
      permissoes: [],
      tv: 3,
    });
    assert.equal(perfilDoBot(null), null);
  });

  it("the token is opaque, unique, and only its hash comes out", () => {
    const a = tokenNovo();
    const b = tokenNovo();
    assert.match(a, /^vtb_[A-Za-z0-9_-]{40,}$/);
    assert.notEqual(a, b);
    assert.equal(hashDeToken(a), hashDeToken(a));
    assert.notEqual(hashDeToken(a), a);
    assert.match(hashDeToken(a), /^[0-9a-f]{64}$/);
  });

  it("the public version hides the token hash and webhook secret", () => {
    const publico = botPublico({
      id: "b1",
      nome: "Música",
      exibicao: "Música",
      usuario: "musica",
      intents: ["MESSAGES"],
      canaisTexto: [{ code: "MURAL", escutar: true, falar: true, prefixo: null }],
      canaisVoz: ["MUSICA"],
      prefixo: null,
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
    const botoes = limparBotoes([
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
    const botoes = limparBotoes([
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
    const [comOsDois, soIcone, soRotulo, semNada] = limparBotoes([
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
    const [botao] = limparBotoes([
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
    const [cortado] = limparBotoes([{ texto: longo, actions: acoes }]);
    assert.equal(cortado.texto.length, 5000);

    const [inteiro] = limparBotoes([{ texto: "[a1] curto", actions: acoes }]);
    assert.equal(inteiro.texto, "[a1] curto");

    // Line breaks: CRLF becomes LF, excess blank lines shrink, and
    // control characters that are not tab/break are removed.
    const [quebras] = limparBotoes([
      { texto: "[a1] linha 1\r\nlinha 2\n\n\n\nlinha 5\u0000", actions: acoes },
    ]);
    assert.equal(quebras.texto, "[a1] linha 1\nlinha 2\n\nlinha 5");
  });

  it("a text item without any valid key is discarded", () => {
    assert.deepEqual(limparBotoes([{ texto: "texto [nada]", actions: {} }]), []);
    assert.deepEqual(limparBotoes([{ texto: "texto sem marca" }]), []);
    assert.deepEqual(
      limparBotoes([{ texto: "texto [a]", actions: { a: { action: "x" } } }]),
      [],
      "ação sem ícone e sem rótulo não desenha nada",
    );
  });

  it("a repeated action is valid within the text; a repeated icon item is not", () => {
    const botoes = limparBotoes([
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
    assert.equal(botoes.length, 2, "o segundo item de ícone igual sai");
    assert.deepEqual(
      Object.keys(botoes[1].actions),
      ["a", "b"],
      "duas chaves com a mesma ação continuam dois botões",
    );
  });

  it("matches the text key without case, accents or extra spaces", () => {
    const [botao] = limparBotoes([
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
    assert.equal(limparBotoes([{ texto: "[a] [b] [c]", actions }]).length, 1);
    assert.deepEqual(
      limparBotoes([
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
      assert.deepEqual(limparBotoes([{ action: "x", Icone }]), []);
    assert.deepEqual(
      limparBotoes([{ texto: "[a]", actions: { a: { action: "x", Icone: maus[1] } } }]),
      [],
    );
  });

  it("styles: a string becomes an object through the allowlist, the rest is discarded", () => {
    assert.deepEqual(limparEstilosDeBotao("background:#111;color:#fff"), {
      background: "#111",
      color: "#fff",
    });
    assert.deepEqual(limparEstilosDeBotao("border-radius:999px;font-size:11px"), {
      borderRadius: "999px",
      fontSize: "11px",
    });
    assert.deepEqual(limparEstilosDeBotao("background-image:url(x);color:#fff"), {
      color: "#fff",
    });
    assert.equal(limparEstilosDeBotao("z-index:9"), null);
    assert.deepEqual(limparEstilosDeBotao({ color: "#fff", position: "fixed" }), {
      color: "#fff",
    });
    assert.equal(limparEstilosDeBotao({ color: "expression(alert(1))" }), null);
  });

  it("at most 6 buttons", () => {
    const muitos = Array.from({ length: 9 }, (_, indice) => ({
      action: `a${indice}`,
      Icone: SVG,
    }));
    assert.equal(limparBotoes(muitos).length, 6);
  });

  it("garbage input becomes an empty list", () => {
    assert.deepEqual(limparBotoes(null), []);
    assert.deepEqual(limparBotoes("oi"), []);
    assert.deepEqual(limparBotoes([null, 3, []]), []);
  });
});
