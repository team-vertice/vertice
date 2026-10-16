import { describe, expect, it } from "vitest";
import { blocoDeCodigoAberto, interpretar, linksForaDoCodigo } from "./markdown";

describe("blocos de código", () => {
  it("```js … ``` vira bloco com a linguagem", () => {
    expect(interpretar("olha:\n```js\nfunction a() {\n  return 1;\n}\n```\nfim")).toEqual([
      { tipo: "paragrafo", conteudo: [{ tipo: "texto", valor: "olha:" }] },
      { tipo: "codigo", linguagem: "js", codigo: "function a() {\n  return 1;\n}" },
      { tipo: "paragrafo", conteudo: [{ tipo: "texto", valor: "fim" }] },
    ]);
  });

  it("sem linguagem, e na mesma linha", () => {
    expect(interpretar("```x = 1```")).toEqual([{ tipo: "codigo", linguagem: null, codigo: "x = 1" }]);
  });

  it("dentro do código nada é interpretado — nem link, nem negrito", () => {
    const [bloco] = interpretar("```\n**não** https://x.org\n```");
    expect(bloco).toEqual({ tipo: "codigo", linguagem: null, codigo: "**não** https://x.org" });
  });

  it("bloco não fechado fica como texto", () => {
    expect(interpretar("```js\nsem fim")[0]?.tipo).toBe("paragrafo");
  });
});

describe("no meio do texto", () => {
  it("código, negrito, itálico e riscado", () => {
    expect(interpretar("use `npm i` **já** e *agora*, ~~não~~ _depois_")).toEqual([
      {
        tipo: "paragrafo",
        conteudo: [
          { tipo: "texto", valor: "use " },
          { tipo: "codigo", valor: "npm i" },
          { tipo: "texto", valor: " " },
          { tipo: "negrito", filhos: [{ tipo: "texto", valor: "já" }] },
          { tipo: "texto", valor: " e " },
          { tipo: "italico", filhos: [{ tipo: "texto", valor: "agora" }] },
          { tipo: "texto", valor: ", " },
          { tipo: "riscado", filhos: [{ tipo: "texto", valor: "não" }] },
          { tipo: "texto", valor: " " },
          { tipo: "italico", filhos: [{ tipo: "texto", valor: "depois" }] },
        ],
      },
    ]);
  });

  it("aninha e acha links dentro", () => {
    const [p] = interpretar("**veja https://x.org**");
    expect(p).toEqual({
      tipo: "paragrafo",
      conteudo: [{ tipo: "negrito", filhos: [{ tipo: "texto", valor: "veja " }, { tipo: "link", url: "https://x.org" }] }],
    });
  });

  it("sublinhado no meio da palavra não é itálico (nome_de_variavel)", () => {
    expect(interpretar("um nome_de_variavel aqui")).toEqual([
      { tipo: "paragrafo", conteudo: [{ tipo: "texto", valor: "um nome_de_variavel aqui" }] },
    ]);
  });

  it("> vira citação", () => {
    expect(interpretar("> disse ela\nresposta")).toEqual([
      { tipo: "citacao", conteudo: [{ tipo: "texto", valor: "disse ela" }] },
      { tipo: "paragrafo", conteudo: [{ tipo: "texto", valor: "resposta" }] },
    ]);
  });
});

describe("apoio ao compositor e às prévias", () => {
  it("sabe se há um ``` aberto", () => {
    expect(blocoDeCodigoAberto("```js\nfunction")).toBe(true);
    expect(blocoDeCodigoAberto("```js\nx\n```")).toBe(false);
  });

  it("links de dentro do código não contam para embed", () => {
    expect(linksForaDoCodigo(interpretar("https://a.org\n```\nhttps://b.org\n```"))).toEqual(["https://a.org"]);
  });
});
