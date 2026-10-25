// Regras puras dos bots: código de sala, login, canais com permissão própria,
// perfil sintético e token. Nada aqui toca banco — é o contrato do módulo.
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
  limparCodigo,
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
    // Fora do MURAL, o curinga vale com o prefixo dele.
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
