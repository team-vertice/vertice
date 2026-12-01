import { describe, expect, it } from "vitest";
import { mentionsAny, mentionsYou, shouldNotify } from "./rules";

const base = {
  myName: "ana",
  author: "bia",
  text: "hi everyone",
  participants: ["ana", "bia"],
  readingThisChat: false,
};

describe("mention", () => {
  it("finds @name, without capitalization, and does not find a similar name", () => {
    expect(mentionsYou("hi @Ana how are you?", "ana")).toBe(true);
    expect(mentionsYou("@ana", "ana")).toBe(true);
    expect(mentionsYou("hi @anabela", "ana")).toBe(false);
    expect(mentionsYou("hi ana", "ana")).toBe(false);
    expect(mentionsYou("email@ana.com", "ana")).toBe(false);
  });
});

describe("when to notify", () => {
  it("message from a participant, with the chat closed: notifies", () => {
    expect(shouldNotify(base)).toBe(true);
  });

  it("my own message never notifies", () => {
    expect(shouldNotify({ ...base, author: "ana" })).toBe(false);
  });

  it("anyone who is not in the room (only reads or writes from outside) does not notify, not even with a mention", () => {
    expect(shouldNotify({ ...base, author: "caio", participants: ["ana", "bia"] })).toBe(false);
    expect(shouldNotify({ ...base, author: "caio", text: "@ana hi" })).toBe(false);
  });

  it("with the chat open and reading, a common message does not notify", () => {
    expect(shouldNotify({ ...base, readingThisChat: true })).toBe(false);
  });

  it("participant mention notifies even with the chat open", () => {
    expect(shouldNotify({ ...base, readingThisChat: true, text: "@ana look at this" })).toBe(true);
  });

  // Autocomplete inserts `@login`; whoever types the nickname by hand also calls the
  // same person. Both ways warn.
  it("accepts the @login and the display name", () => {
    expect(mentionsAny("@ana-clara look", ["Ana Clara", "ana-clara"])).toBe(true);
    expect(mentionsAny("@ana clara look", ["Ana Clara", "ana-clara"])).toBe(true);
    expect(mentionsAny("@anabela look", ["Ana Clara", "ana-clara"])).toBe(false);
    expect(mentionsAny("@ana", [null, undefined])).toBe(false);

    const withHandle = { ...base, myName: "Ana Clara", myNames: ["ana-clara"] };
    expect(shouldNotify({ ...withHandle, readingThisChat: true, text: "@ana-clara hi" })).toBe(true);
    expect(shouldNotify({ ...withHandle, readingThisChat: true, text: "@Ana Clara hi" })).toBe(true);
  });
});
