import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { deepLinkFromArgv, parseVerticeLink } from "./deep-link.js";

describe("vertice links", () => {
  it("parses the preferred query form", () => {
    assert.deepEqual(
      parseVerticeLink(
        "vertice://join?server=https%3A%2F%2Fvertice.example.com&sala=patio",
      ),
      { server: "https://vertice.example.com", room: "PATIO" },
    );
    assert.deepEqual(
      parseVerticeLink(
        "vertice://join?url=http%3A%2F%2Flocalhost%3A8080&room=ABC123",
      ),
      { server: "http://localhost:8080", room: "ABC123" },
    );
  });

  it("parses the short host/path form with https by default", () => {
    assert.deepEqual(parseVerticeLink("vertice://vertice.example.com/PATIO"), {
      server: "https://vertice.example.com",
      room: "PATIO",
    });
  });

  it("supports plain HTTP with the http flag", () => {
    assert.deepEqual(
      parseVerticeLink("vertice://192.168.0.10:8080/PATIO?http=1"),
      { server: "http://192.168.0.10:8080", room: "PATIO" },
    );
  });

  it("tolerates http://host and http::host variants", () => {
    assert.deepEqual(parseVerticeLink("vertice://http/vertice.example.com/PATIO"), {
      server: "http://vertice.example.com",
      room: "PATIO",
    });
    assert.deepEqual(parseVerticeLink("vertice://http://vertice.example.com/PATIO"), {
      server: "http://vertice.example.com",
      room: "PATIO",
    });
    assert.deepEqual(parseVerticeLink("vertice://https::vertice.example.com/PATIO"), {
      server: "https://vertice.example.com",
      room: "PATIO",
    });
  });

  it("opens only the server when there is no room", () => {
    assert.deepEqual(parseVerticeLink("vertice://vertice.example.com"), {
      server: "https://vertice.example.com",
      room: null,
    });
  });

  it("ignores an invalid room instead of inventing one", () => {
    assert.deepEqual(parseVerticeLink("vertice://vertice.example.com/not a room"), {
      server: "https://vertice.example.com",
      room: null,
    });
  });

  it("accepts short .nuuvia.vpn server links and optional room", () => {
    assert.deepEqual(
      parseVerticeLink("vertice://479193c729f0f2f8.nuuvia.vpn"),
      { server: "https://479193c729f0f2f8.nuuvia.vpn", room: null },
    );
    assert.deepEqual(
      parseVerticeLink("vertice://479193c729f0f2f8.nuuvia.vpn/SALA"),
      { server: "https://479193c729f0f2f8.nuuvia.vpn", room: "SALA" },
    );
    assert.deepEqual(
      parseVerticeLink(
        "vertice://479193c729f0f2f8.nuuvia.vpn/SALA?senha=segredo",
      ),
      {
        server: "https://479193c729f0f2f8.nuuvia.vpn",
        room: "SALA",
        vpnPassword: "segredo",
      },
    );
  });

  it("rejects links that are not http(s) vertice links", () => {
    assert.equal(parseVerticeLink("https://vertice.example.com/PATIO"), null);
    assert.equal(parseVerticeLink("vertice://join?server=ftp%3A%2F%2Fexample.com"), null);
    assert.equal(parseVerticeLink("vertice://user:pass@example.com/PATIO"), null);
  });

  it("extracts the link from a process argv", () => {
    assert.deepEqual(
      deepLinkFromArgv([
        "/usr/bin/vertice",
        "--no-sandbox",
        "vertice://join?server=https%3A%2F%2Fexample.com&sala=PATIO",
      ]),
      { server: "https://example.com", room: "PATIO" },
    );
    assert.equal(deepLinkFromArgv(["/usr/bin/vertice"]), null);
  });
});
