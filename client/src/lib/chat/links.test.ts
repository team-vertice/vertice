import { describe, expect, it } from "vitest";
import { idDoYoutube, linksDoTexto, partesDoTexto } from "./links";

describe("links no texto", () => {
  it("separa texto e links, sem engolir a pontuação do fim", () => {
    expect(partesDoTexto("veja https://exemplo.com/a?b=1, e http://x.org.")).toEqual([
      { tipo: "texto", valor: "veja " },
      { tipo: "link", url: "https://exemplo.com/a?b=1" },
      { tipo: "texto", valor: ", e " },
      { tipo: "link", url: "http://x.org" },
      { tipo: "texto", valor: "." },
    ]);
  });

  it("só http e https viram link", () => {
    expect(partesDoTexto("javascript:alert(1) ftp://x.org")).toEqual([
      { tipo: "texto", valor: "javascript:alert(1) ftp://x.org" },
    ]);
  });

  it("parênteses em volta do link ficam de fora dele", () => {
    expect(linksDoTexto("(https://exemplo.com/wiki)")).toEqual(["https://exemplo.com/wiki"]);
  });
});

describe("YouTube", () => {
  it.each([
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://youtu.be/dQw4w9WgXcQ?t=42", "dQw4w9WgXcQ"],
    ["https://youtube.com/shorts/dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://m.youtube.com/watch?feature=share&v=dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://www.youtube.com/embed/dQw4w9WgXcQ", "dQw4w9WgXcQ"],
  ])("%s", (url, id) => expect(idDoYoutube(url)).toBe(id));

  it("não confunde com outro site nem aceita id estranho", () => {
    expect(idDoYoutube("https://notyoutube.com/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(idDoYoutube("https://youtube.com/watch?v=<script>")).toBeNull();
    expect(idDoYoutube("https://youtube.com/")).toBeNull();
  });
});
