import { describe, expect, it } from "vitest";
import { desktopHandoffLink } from "./handoff";

describe("desktop handoff link", () => {
  it("carries the server scheme, host and room", () => {
    expect(
      desktopHandoffLink(
        { protocol: "https:", host: "vertice.example.com" },
        "patio",
      ),
    ).toBe("vertice://join?server=https%3A%2F%2Fvertice.example.com&sala=PATIO");
    expect(
      desktopHandoffLink(
        { protocol: "http:", host: "192.168.0.10:8080" },
        "SALA 1",
      ),
    ).toBe(
      "vertice://join?server=http%3A%2F%2F192.168.0.10%3A8080&sala=SALA%201",
    );
  });
});
