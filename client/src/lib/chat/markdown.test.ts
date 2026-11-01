import { describe, expect, it } from "vitest";
import { openCodeBlock, parse, linksOutsideCode } from "./markdown";

describe("code blocks", () => {
  it("```js … ``` becomes a block with language", () => {
    expect(parse("olha:\n```js\nfunction a() {\n  return 1;\n}\n```\nfim")).toEqual([
      { tipo: "paragrafo", conteudo: [{ tipo: "texto", valor: "olha:" }] },
      { tipo: "codigo", linguagem: "js", codigo: "function a() {\n  return 1;\n}" },
      { tipo: "paragrafo", conteudo: [{ tipo: "texto", valor: "fim" }] },
    ]);
  });

  it("sem linguagem, e na mesma linha", () => {
    expect(parse("```x = 1```")).toEqual([{ tipo: "codigo", linguagem: null, codigo: "x = 1" }]);
  });

  it("nothing is interpreted within the code — neither link nor bold", () => {
    const [bloco] = parse("```\n**não** https://x.org\n```");
    expect(bloco).toEqual({ tipo: "codigo", linguagem: null, codigo: "**não** https://x.org" });
  });

  it("unclosed block remains as text", () => {
    expect(parse("```js\nsem fim")[0]?.tipo).toBe("paragrafo");
  });
});

describe("in the middle of the text", () => {
  it("code, bold, italics and strikethrough", () => {
    expect(parse("use `npm i` **já** e *agora*, ~~não~~ _depois_")).toEqual([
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
    const [p] = parse("**veja https://x.org**");
    expect(p).toEqual({
      tipo: "paragrafo",
      conteudo: [{ tipo: "negrito", filhos: [{ tipo: "texto", valor: "veja " }, { tipo: "link", url: "https://x.org" }] }],
    });
  });

  it("underlining in the middle of the word is not italicized (variable_name)", () => {
    expect(parse("um nome_de_variavel aqui")).toEqual([
      { tipo: "paragrafo", conteudo: [{ tipo: "texto", valor: "um nome_de_variavel aqui" }] },
    ]);
  });

  it("> becomes a quote", () => {
    expect(parse("> disse ela\nresposta")).toEqual([
      { tipo: "citacao", conteudo: [{ tipo: "texto", valor: "disse ela" }] },
      { tipo: "paragrafo", conteudo: [{ tipo: "texto", valor: "resposta" }] },
    ]);
  });
});

describe("composer and preview support", () => {
  it("does it know if there is an open ```", () => {
    expect(openCodeBlock("```js\nfunction")).toBe(true);
    expect(openCodeBlock("```js\nx\n```")).toBe(false);
  });

  it("links from within the code do not count towards embed", () => {
    expect(linksOutsideCode(parse("https://a.org\n```\nhttps://b.org\n```"))).toEqual(["https://a.org"]);
  });
});
