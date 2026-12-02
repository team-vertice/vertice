import { describe, expect, it } from "vitest";
import { desktopHandoffLink } from "./handoff";

describe("desktop handoff link", () => {
  it("carries the server scheme, host and room", () => {
    expect(
      desktopHandoffLink(
        { protocol: "https:", host: "vertice.example.com" },
        "patio",
      ),
    ).toBe("vertice://https::vertice.example.com/PATIO");
    expect(
      desktopHandoffLink(
        { protocol: "http:", host: "192.168.0.10:8080" },
        "SALA 1",
      ),
    ).toBe("vertice://http::192.168.0.10:8080/SALA%201");
  });
});
