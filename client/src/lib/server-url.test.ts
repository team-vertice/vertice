import { afterEach, describe, expect, it } from "vitest";
import {
  esquecerServidor,
  normalizarUrlDoServidor,
  salvarServidor,
  servidorSalvo,
} from "./server-url";

describe("server URL", () => {
  afterEach(() => {
    localStorage.clear();
  });

  it("adds https when the scheme is missing and removes trailing paths", () => {
    expect(normalizarUrlDoServidor("vertice.devcesar.com")).toBe(
      "https://vertice.devcesar.com",
    );
    expect(normalizarUrlDoServidor("https://vertice.devcesar.com/")).toBe(
      "https://vertice.devcesar.com",
    );
    expect(normalizarUrlDoServidor("  http://192.168.0.10:8080/  ")).toBe(
      "http://192.168.0.10:8080",
    );
  });

  it("rejects empty or non-http addresses", () => {
    expect(normalizarUrlDoServidor("")).toBeNull();
    expect(normalizarUrlDoServidor("ftp://vertice.devcesar.com")).toBeNull();
    expect(normalizarUrlDoServidor("https://")).toBeNull();
  });

  it("remembers and forgets the server and its session", () => {
    localStorage.setItem("vertice-sessao", "token");
    salvarServidor("https://vertice.devcesar.com");
    expect(servidorSalvo()).toBe("https://vertice.devcesar.com");
    expect(localStorage.getItem("vertice-sessao")).toBeNull();

    esquecerServidor();
    expect(servidorSalvo()).toBeNull();
  });
});
