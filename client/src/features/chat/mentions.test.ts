// Mentions: the section around the cursor, who matches it, the text that comes out
// after the choice and the green highlighting of what has already been written. Everything pure.
import { describe, expect, it } from "vitest";
import type { ChannelPerson } from "@/types/signaling-internal";
import {
  applyMention,
  filterMentions,
  highlightMentions,
  mentionInProgress,
} from "./mentions";

const PEOPLE: ChannelPerson[] = [
  { userName: "marina", displayName: "Marina Costa", online: true },
  { userName: "joao", displayName: "João", online: false },
  { userName: "zeca", online: true },
];

describe("ongoing mention", () => {
  it("finds the part typed after @", () => {
    expect(mentionInProgress("oi @ma", 6)).toEqual({ start: 3, term: "ma" });
    expect(mentionInProgress("@", 1)).toEqual({ start: 0, term: "" });
  });

  it("do not confuse email or words with a mention", () => {
    expect(mentionInProgress("email@ana.com", 13)).toBeNull();
    expect(mentionInProgress("oi @marina costa", 15)).toBeNull();
  });

  it("look at the cursor, not the end of the text", () => {
    expect(mentionInProgress("oi @marina", 4)).toEqual({ start: 3, term: "" });
    expect(mentionInProgress("sem arroba", 10)).toBeNull();
  });
});

describe("who can be mentioned", () => {
  it("whoever is online comes first", () => {
    expect(filterMentions(PEOPLE, "").map((item) => item.name)).toEqual([
      "Marina Costa",
      "zeca",
      "João",
    ]);
  });

  it("search for nickname and login, without accent and without case", () => {
    expect(filterMentions(PEOPLE, "joao").map((item) => item.handle)).toEqual([
      "joao",
    ]);
    expect(filterMentions(PEOPLE, "zec").map((item) => item.handle)).toEqual([
      "zeca",
    ]);
    expect(filterMentions(PEOPLE, "marina").map((item) => item.name)).toEqual([
      "Marina Costa",
    ]);
  });

  it("nothing matches, nothing appears", () => {
    expect(filterMentions(PEOPLE, "xyz")).toEqual([]);
  });
});

describe("apply the mention", () => {
  it("uses @login, even when the display name is different", () => {
    const mention = mentionInProgress("oi @ma", 6);
    expect(mention).not.toBeNull();
    const result = applyMention("oi @ma", mention!, 6, "marina");
    expect(result).toEqual({ text: "oi @marina ", caret: 11 });
  });

  it("does not duplicate the space that already existed", () => {
    const result = applyMention("oi @ma tudo", mentionInProgress("oi @ma tudo", 6)!, 6, "ana");
    expect(result.text).toBe("oi @ana tudo");
  });

  it("the end of the passage is the next space, not the cursor", () => {
    const result = applyMention("@jo da silva", mentionInProgress("@jo da silva", 3)!, 3, "joao");
    expect(result.text).toBe("@joao da silva");
  });
});

describe("highlighting mentions", () => {
  it("separates common text from existing mentions", () => {
    expect(highlightMentions("oi @marina, tudo bem?", ["marina"])).toEqual([
      { text: "oi ", mention: null },
      { text: "@marina", mention: "other" },
      { text: ", tudo bem?", mention: null },
    ]);
  });

  it("a mention of me is marked as mine", () => {
    expect(highlightMentions("@zeca olha isso", ["marina", "zeca"], "zeca")).toEqual([
      { text: "@zeca", mention: "mine" },
      { text: " olha isso", mention: null },
    ]);
  });

  it("email is not mentioned", () => {
    expect(highlightMentions("email@marina.com", ["marina"])).toEqual([
      { text: "email@marina.com", mention: null },
    ]);
  });

  it("doesn't cut a name in half or miss the case", () => {
    // "@marinas" is not "@marina" followed by "s".
    expect(highlightMentions("@marinas", ["marina"])).toEqual([
      { text: "@marinas", mention: null },
    ]);
    expect(highlightMentions("@Marina!", ["marina"])).toEqual([
      { text: "@Marina", mention: "other" },
      { text: "!", mention: null },
    ]);
  });

  it("without a list of names, the text goes through in full", () => {
    expect(highlightMentions("oi @marina", [])).toEqual([
      { text: "oi @marina", mention: null },
    ]);
  });
});
