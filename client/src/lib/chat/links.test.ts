import { describe, expect, it } from "vitest";
import { youtubeId, textLinks, textParts } from "./links";

describe("links in the text", () => {
  it("separates text and links, without swallowing the punctuation at the end", () => {
    expect(textParts("veja https://exemplo.com/a?b=1, e http://x.org.")).toEqual([
      { tipo: "texto", valor: "veja " },
      { tipo: "link", url: "https://exemplo.com/a?b=1" },
      { tipo: "texto", valor: ", e " },
      { tipo: "link", url: "http://x.org" },
      { tipo: "texto", valor: "." },
    ]);
  });

  it("only http and https become a link", () => {
    expect(textParts("javascript:alert(1) ftp://x.org")).toEqual([
      { tipo: "texto", valor: "javascript:alert(1) ftp://x.org" },
    ]);
  });

  it("parentheses around the link are left out of it", () => {
    expect(textLinks("(https://exemplo.com/wiki)")).toEqual(["https://exemplo.com/wiki"]);
  });
});

describe("YouTube", () => {
  it.each([
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://youtu.be/dQw4w9WgXcQ?t=42", "dQw4w9WgXcQ"],
    ["https://youtube.com/shorts/dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://m.youtube.com/watch?feature=share&v=dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://www.youtube.com/embed/dQw4w9WgXcQ", "dQw4w9WgXcQ"],
  ])("%s", (url, id) => expect(youtubeId(url)).toBe(id));

  it("don't confuse it with another website or accept strange IDs", () => {
    expect(youtubeId("https://notyoutube.com/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(youtubeId("https://youtube.com/watch?v=<script>")).toBeNull();
    expect(youtubeId("https://youtube.com/")).toBeNull();
  });
});
