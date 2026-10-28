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
  limparExibicao,
  limparIntents,
  limparPrefixo,
  passaPeloPrefixo,
  perfilDoBot,
  podeEntrarNaVoz,
  tokenNovo,
  usuarioDe,
} from "./contrato.js";

describe("código de sala e login", () => {
  it("normaliza para maiúsculas, sem espaços", () => {
    assert.equal(limparCodigo(" mural "), "MURAL");
    assert.equal(limparCodigo("sala-1"), "SALA-1");
  });

  it("recusa o que não é código", () => {
    assert.equal(limparCodigo(""), null);
    assert.equal(limparCodigo("MU"), null);
    assert.equal(limparCodigo("MURAL DE VOZ"), null);
    assert.equal(limparCodigo(null), null);
  });

  it("tira acento e espaço do login", () => {
    assert.equal(usuarioDe("Música"), "musica");
    assert.equal(usuarioDe("Rádio Cidade"), "radiocidade");
    assert.equal(usuarioDe("Dj.2"), "dj.2");
  });

  it("recusa login curto demais ou sem letra/número", () => {
    assert.equal(usuarioDe("ab"), null);
    assert.equal(usuarioDe("!!!"), null);
  });

  it("exibição perde controle e espaço sobrando", () => {
    assert.equal(limparExibicao("  Música\u0000  "), "Música");
  });
});

describe("canais do bot", () => {
  it("aplica os padrões e junta duplicados", () => {
    const canais = canaisDeTexto([{ code: "mural" }, { code: "MURAL" }]);
    assert.deepEqual(canais, [
      { code: "MURAL", escutar: true, falar: true, prefixo: null },
    ]);
  });

  it("aceita só string e respeita escutar/falar", () => {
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

  it("descarta código inválido", () => {
    assert.deepEqual(canaisDeTexto([{ code: "x" }, "MURAL"]), [
      { code: "MURAL", escutar: true, falar: true, prefixo: null },
    ]);
    assert.deepEqual(canaisDeVoz(["musica", "MÚSICA", "MU"]), ["MUSICA"]);
  });

  it("intents desconhecidos caem fora; lista vazia vira o padrão", () => {
    assert.deepEqual(limparIntents(["MESSAGES"]), ["MESSAGES"]);
    assert.deepEqual(limparIntents(["MESSAGES", "TUDO"]), ["MESSAGES"]);
    assert.deepEqual(limparIntents([]), ["MESSAGES", "ROOMS"]);
  });

  it("prefixo perde espaço e é cortado no tamanho", () => {
    assert.equal(limparPrefixo(" ! "), "!");
    assert.equal(limparPrefixo(""), null);
    assert.equal(limparPrefixo("123456"), "1234");
  });

  it("escutar e falar são checados separadamente", () => {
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

  it("o prefixo do canal filtra o que o bot recebe", () => {
    assert.equal(passaPeloPrefixo({ prefixo: null }, "oi"), true);
    assert.equal(passaPeloPrefixo({ prefixo: "!" }, "!toca x"), true);
    assert.equal(passaPeloPrefixo({ prefixo: "!" }, "  !toca x"), true);
    assert.equal(passaPeloPrefixo({ prefixo: "!" }, "toca x"), false);
  });
});

describe("todos os canais (curinga)", () => {
  it("aceita `*` nos canais de texto e de voz", () => {
    assert.deepEqual(canaisDeTexto([{ code: "*", prefixo: "!" }]), [
      { code: CURINGA, escutar: true, falar: true, prefixo: "!" },
    ]);
    assert.deepEqual(canaisDeVoz(["*"]), [CURINGA]);
    assert.equal(temCuringaDeTexto({ canaisTexto: canaisDeTexto(["*"]) }), true);
    assert.equal(temCuringaDeVoz({ canaisVoz: canaisDeVoz(["*"]) }), true);
    assert.equal(temCuringaDeTexto({ canaisTexto: canaisDeTexto(["MURAL"]) }), false);
  });

  it("vale para qualquer sala, inclusive as que ainda não existem", () => {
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

  it("o canal explícito vence o curinga", () => {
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

  it("curinga com `falar: false` não fala em canal nenhum", () => {
    const bot = { canaisTexto: canaisDeTexto([{ code: "*", falar: false }]) };
    assert.ok(canalParaOuvir(bot, "MURAL"));
    assert.equal(canalParaFalar(bot, "MURAL"), null);
  });

  it("sem curinga, sala fora da lista continua fora", () => {
    const bot = {
      canaisTexto: canaisDeTexto(["MURAL"]),
      canaisVoz: canaisDeVoz(["PATIO"]),
    };
    assert.equal(canalDoBot(bot, "OUTRA"), null);
    assert.equal(podeEntrarNaVoz(bot, "VARANDA"), false);
  });
});

describe("menção ao bot", () => {
  const musica = { usuario: "musica", exibicao: "Música" };

  it("acha pelo login e pelo nome de exibição, sem caixa e sem acento", () => {
    assert.equal(mencionaOBot(musica, "oi @musica"), true);
    assert.equal(mencionaOBot(musica, "oi @Música!"), true);
    assert.equal(mencionaOBot(musica, "@MUSICA toca isso"), true);
    assert.equal(mencionaOBot(musica, "e aí, @musica, tudo bem?"), true);
  });

  it("não confunde pedaço de palavra nem e-mail", () => {
    assert.equal(mencionaOBot(musica, "@musicando"), false);
    assert.equal(mencionaOBot(musica, "email@musica.com"), false);
    assert.equal(mencionaOBot(musica, "@musica.segredo"), false);
    assert.equal(mencionaOBot(musica, "nada a ver"), false);
  });

  it("aguenta nome com caractere de regex", () => {
    assert.equal(mencionaNome("oi @a.b", "a.b"), true);
    assert.equal(mencionaNome("oi @axb", "a.b"), false);
  });

  it("sem texto ou sem bot não é menção", () => {
    assert.equal(mencionaOBot(musica, ""), false);
    assert.equal(mencionaOBot(null, "@musica"), false);
  });
});

describe("perfil e token", () => {
  it("o perfil tem o mesmo formato de uma conta, com bot: true", () => {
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

  it("o token é opaco, único, e só o hash sai dele", () => {
    const a = tokenNovo();
    const b = tokenNovo();
    assert.match(a, /^vtb_[A-Za-z0-9_-]{40,}$/);
    assert.notEqual(a, b);
    assert.equal(hashDeToken(a), hashDeToken(a));
    assert.notEqual(hashDeToken(a), a);
    assert.match(hashDeToken(a), /^[0-9a-f]{64}$/);
  });

  it("a versão pública esconde hash de token e segredo de webhook", () => {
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

describe("botões do card", () => {
  it("aceita o botão de ícone e normaliza a ação", () => {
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

  it("o item de texto guarda só as chaves que têm ação válida", () => {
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

  it("o item de texto aceita ícone e/ou label para o card", () => {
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

  it("ícone de card inválido some, mas o item continua (o texto é o popup)", () => {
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

  it("o texto do popup vai até 5000 caracteres, com as quebras de linha", () => {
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

  it("item de texto sem nenhuma chave válida é descartado", () => {
    assert.deepEqual(limparBotoes([{ texto: "texto [nada]", actions: {} }]), []);
    assert.deepEqual(limparBotoes([{ texto: "texto sem marca" }]), []);
    assert.deepEqual(
      limparBotoes([{ texto: "texto [a]", actions: { a: { action: "x" } } }]),
      [],
      "ação sem ícone e sem rótulo não desenha nada",
    );
  });

  it("ação repetida vale dentro do texto; item de ícone repetido não", () => {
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

  it("casa a chave do texto sem caixa, acento ou espaço sobrando", () => {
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

  it("mais de 3 chaves válidas no texto recusa o item inteiro", () => {
    const actions = { a: { action: "a1", actionText: "A" }, b: { action: "b1", actionText: "B" }, c: { action: "c1", actionText: "C" } };
    assert.equal(limparBotoes([{ texto: "[a] [b] [c]", actions }]).length, 1);
    assert.deepEqual(
      limparBotoes([
        { texto: "[a] [b] [c] [d]", actions: { ...actions, d: { action: "d1", actionText: "D" } } },
      ]),
      [],
    );
  });

  it("recusa SVG com script, evento ou href externo", () => {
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

  it("estilos: string vira objeto pela allowlist, resto é descartado", () => {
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

  it("no máximo 6 botões", () => {
    const muitos = Array.from({ length: 9 }, (_, indice) => ({
      action: `a${indice}`,
      Icone: SVG,
    }));
    assert.equal(limparBotoes(muitos).length, 6);
  });

  it("lixo na entrada vira lista vazia", () => {
    assert.deepEqual(limparBotoes(null), []);
    assert.deepEqual(limparBotoes("oi"), []);
    assert.deepEqual(limparBotoes([null, 3, []]), []);
  });
});
