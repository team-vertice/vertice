import { describe, expect, it } from "vitest";
import { desktopHandoffLink, roomInviteLink } from "./handoff";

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

describe("room invite link", () => {
  it("keeps the normal URL when there is no VPN", () => {
    expect(
      roomInviteLink({ protocol: "https:", host: "vertice.example.com" }, "patio"),
    ).toBe("https://vertice.example.com/?sala=PATIO");
  });

  it("uses the vertice:// VPN link when the VPN is active", () => {
    expect(
      roomInviteLink(
        { protocol: "http:", host: "localhost:8081" },
        "patio",
        { vpnRoom: "479193c729f0f2f8.nuuvia.vpn" },
      ),
    ).toBe("vertice://479193c729f0f2f8.nuuvia.vpn/PATIO");
    expect(
      roomInviteLink(
        { protocol: "http:", host: "localhost:8081" },
        "PATIO",
        {
          vpnRoom: "vpn:479193c729f0f2f8-41237.nuuvia.vpn",
          vpnPassword: "senha 123",
        },
      ),
    ).toBe(
      "vertice://479193c729f0f2f8-41237.nuuvia.vpn/PATIO?senha=senha%20123",
    );
  });

  it("ignores an invalid VPN room", () => {
    expect(
      roomInviteLink(
        { protocol: "https:", host: "vertice.example.com" },
        "PATIO",
        { vpnRoom: "not-a-vpn.example" },
      ),
    ).toBe("https://vertice.example.com/?sala=PATIO");
  });
});
