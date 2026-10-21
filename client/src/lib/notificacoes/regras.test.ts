import { describe, expect, it } from "vitest";
import { deveNotificar, mencionaVoce } from "./regras";

const base = {
  meuNome: "ana",
  autor: "bia",
  texto: "oi pessoal",
  participantes: ["ana", "bia"],
  lendoEsteChat: false,
};

describe("menção", () => {
  it("acha @nome, sem diferenciar maiúsculas, e não acha nome parecido", () => {
    expect(mencionaVoce("oi @Ana tudo bem?", "ana")).toBe(true);
    expect(mencionaVoce("@ana", "ana")).toBe(true);
    expect(mencionaVoce("oi @anabela", "ana")).toBe(false);
    expect(mencionaVoce("oi ana", "ana")).toBe(false);
    expect(mencionaVoce("email@ana.com", "ana")).toBe(false);
  });
});

describe("quando notificar", () => {
  it("mensagem de participante, com o chat fechado: notifica", () => {
    expect(deveNotificar(base)).toBe(true);
  });

  it("minha própria mensagem nunca notifica", () => {
    expect(deveNotificar({ ...base, autor: "ana" })).toBe(false);
  });

  it("quem não está na sala (só lê ou escreve de fora) não notifica, nem com menção", () => {
    expect(deveNotificar({ ...base, autor: "caio", participantes: ["ana", "bia"] })).toBe(false);
    expect(deveNotificar({ ...base, autor: "caio", texto: "@ana oi" })).toBe(false);
  });

  it("com o chat aberto e lendo, mensagem comum não notifica", () => {
    expect(deveNotificar({ ...base, lendoEsteChat: true })).toBe(false);
  });

  it("menção de participante notifica mesmo com o chat aberto", () => {
    expect(deveNotificar({ ...base, lendoEsteChat: true, texto: "@ana olha isso" })).toBe(true);
  });
});
