// Cores dos blocos de código. Só o núcleo do highlight.js e as linguagens
// listadas aqui entram no pacote — o completo traz quase 200.
import hljs from "highlight.js/lib/core";
import bash from "highlight.js/lib/languages/bash";
import c from "highlight.js/lib/languages/c";
import cpp from "highlight.js/lib/languages/cpp";
import css from "highlight.js/lib/languages/css";
import diff from "highlight.js/lib/languages/diff";
import go from "highlight.js/lib/languages/go";
import java from "highlight.js/lib/languages/java";
import javascript from "highlight.js/lib/languages/javascript";
import json from "highlight.js/lib/languages/json";
import markdown from "highlight.js/lib/languages/markdown";
import python from "highlight.js/lib/languages/python";
import rust from "highlight.js/lib/languages/rust";
import sql from "highlight.js/lib/languages/sql";
import typescript from "highlight.js/lib/languages/typescript";
import xml from "highlight.js/lib/languages/xml";
import yaml from "highlight.js/lib/languages/yaml";

const LINGUAGENS = { bash, c, cpp, css, diff, go, java, javascript, json, markdown, python, rust, sql, typescript, xml, yaml };
for (const [nome, definicao] of Object.entries(LINGUAGENS)) hljs.registerLanguage(nome, definicao);
// Apelidos que as pessoas digitam depois das crases.
hljs.registerAliases(["js", "jsx", "mjs", "cjs"], { languageName: "javascript" });
hljs.registerAliases(["ts", "tsx"], { languageName: "typescript" });
hljs.registerAliases(["py"], { languageName: "python" });
hljs.registerAliases(["sh", "shell", "zsh", "console"], { languageName: "bash" });
hljs.registerAliases(["html", "svg", "vue"], { languageName: "xml" });
hljs.registerAliases(["yml"], { languageName: "yaml" });
hljs.registerAliases(["rs"], { languageName: "rust" });
hljs.registerAliases(["md"], { languageName: "markdown" });
hljs.registerAliases(["c++", "h", "hpp"], { languageName: "cpp" });

export const linguagemConhecida = (linguagem: string | null): boolean =>
  Boolean(linguagem && hljs.getLanguage(linguagem));

/**
 * HTML com as cores. Seguro de pôr na página: o highlight.js escapa o código
 * antes de envolver os pedaços em <span class="hljs-…">. Linguagem
 * desconhecida devolve null — o bloco sai sem cor, como texto.
 */
export function colorir(codigo: string, linguagem: string | null): string | null {
  if (!linguagem || !hljs.getLanguage(linguagem)) return null;
  return hljs.highlight(codigo, { language: linguagem, ignoreIllegals: true }).value;
}
