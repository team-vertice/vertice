import { describe, expect, it } from "vitest";
import { deveNotificar, mencionaAlgum, mencionaVoce } from "./rules";

const base = {
  meuNome: "ana",
  autor: "bia",
  texto: "oi pessoal",
  participantes: ["ana", "bia"],
  lendoEsteChat: false,
};

describe("mention", () => {
  it("finds @name, without capitalization, and does not find a similar name", () => {
    expect(mencionaVoce("oi @Ana tudo bem?", "ana")).toBe(true);
    expect(mencionaVoce("@ana", "ana")).toBe(true);
    expect(mencionaVoce("oi @anabela", "ana")).toBe(false);
    expect(mencionaVoce("oi ana", "ana")).toBe(false);
    expect(mencionaVoce("email@ana.com", "ana")).toBe(false);
  });
});

describe("when to notify", () => {
  it("message from participant, with the chat closed: notifies", () => {
    expect(deveNotificar(base)).toBe(true);
  });

  it("my own message never notifies", () => {
    expect(deveNotificar({ ...base, autor: "ana" })).toBe(false);
  });

  it("anyone who is not in the room (only reads or writes from outside) does not notify, not even with a mention", () => {
    expect(deveNotificar({ ...base, autor: "caio", participantes: ["ana", "bia"] })).toBe(false);
    expect(deveNotificar({ ...base, autor: "caio", texto: "@ana oi" })).toBe(false);
  });

  it("with the chat open and reading, a common message does not notify", () => {
    expect(deveNotificar({ ...base, lendoEsteChat: true })).toBe(false);
  });

  it("participant mention notifies even with the chat open", () => {
    expect(deveNotificar({ ...base, lendoEsteChat: true, texto: "@ana olha isso" })).toBe(true);
  });

  // Autocomplete inserts `@login`; whoever types the nickname by hand also calls the
  // same person. Both ways warn.
  it("worth the @login and the display name", () => {
    expect(mencionaAlgum("@ana-clara olha", ["Ana Clara", "ana-clara"])).toBe(true);
    expect(mencionaAlgum("@ana clara olha", ["Ana Clara", "ana-clara"])).toBe(true);
    expect(mencionaAlgum("@anabela olha", ["Ana Clara", "ana-clara"])).toBe(false);
    expect(mencionaAlgum("@ana", [null, undefined])).toBe(false);

    const comHandle = { ...base, meuNome: "Ana Clara", meusNomes: ["ana-clara"] };
    expect(deveNotificar({ ...comHandle, lendoEsteChat: true, texto: "@ana-clara oi" })).toBe(true);
    expect(deveNotificar({ ...comHandle, lendoEsteChat: true, texto: "@Ana Clara oi" })).toBe(true);
  });
});
