import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isVpnId,
  parseVpnAddress,
  vpnEntry,
  vpnId,
  vpnTunnelPort,
} from "./vpn-address.js";

describe("local VPN address", () => {
  it("parses the default and custom embedded server ports", () => {
    assert.deepEqual(parseVpnAddress("a1b2c3d4e5f60708.nuuvia.vpn"), {
      address: "a1b2c3d4e5f60708.nuuvia.vpn",
      tag: "a1b2c3d4e5f60708",
      port: 8081,
    });
    assert.deepEqual(parseVpnAddress("A1B2C3D4E5F60708-41237.nuuvia.vpn"), {
      address: "a1b2c3d4e5f60708-41237.nuuvia.vpn",
      tag: "a1b2c3d4e5f60708",
      port: 41237,
    });
  });

  it("accepts vpn:// links and rejects HTTP or malformed addresses", () => {
    assert.equal(
      parseVpnAddress("vpn://a1b2c3d4e5f60708.nuuvia.vpn")?.address,
      "a1b2c3d4e5f60708.nuuvia.vpn",
    );
    assert.equal(
      parseVpnAddress("https://a1b2c3d4e5f60708.nuuvia.vpn/convite")?.address,
      "a1b2c3d4e5f60708.nuuvia.vpn",
    );
    assert.equal(parseVpnAddress("https://example.com"), null);
    assert.equal(parseVpnAddress("a1b2.nuuvia.vpn"), null);
    assert.equal(parseVpnAddress("a1b2c3d4e5f60708-99999.nuuvia.vpn"), null);
  });

  it("builds and recognizes the shell entry id", () => {
    const id = vpnId("a1b2c3d4e5f60708.nuuvia.vpn");
    assert.equal(id, "vpn:a1b2c3d4e5f60708.nuuvia.vpn");
    assert.equal(isVpnId(id), true);
    assert.equal(isVpnId("https://example.com"), false);
  });

  it("builds the server-rail entry for a VPN address", () => {
    assert.deepEqual(
      vpnEntry(
        "vpn://A1B2C3D4E5F60708-41237.nuuvia.vpn",
        "  Casa  ",
        "segredo",
        () => 1234,
      ),
      {
        kind: "vpn",
        id: "vpn:a1b2c3d4e5f60708-41237.nuuvia.vpn",
        url: "a1b2c3d4e5f60708-41237.nuuvia.vpn",
        vpnAddress: "a1b2c3d4e5f60708-41237.nuuvia.vpn",
        name: "Casa",
        vpnPassword: "segredo",
        addedAt: 1234,
      },
    );
    const defaultName = vpnEntry(
      "479193c729f0f2f8.nuuvia.vpn",
      "",
      undefined,
      () => 99,
    );
    assert.equal(defaultName.id, "vpn:479193c729f0f2f8.nuuvia.vpn");
    assert.equal(defaultName.name, "479193c729f0f2f8.nuuvia.vpn");
    assert.equal(defaultName.vpnPassword, "");
    assert.equal(defaultName.addedAt, 99);
    assert.equal(vpnEntry("https://example.com"), null);
  });

  it("derives a stable non-ephemeral loopback port", () => {
    const first = vpnTunnelPort("a1b2c3d4e5f60708.nuuvia.vpn");
    assert.equal(first, vpnTunnelPort("A1B2C3D4E5F60708.nuuvia.vpn"));
    assert.ok(first >= 20000 && first < 30000);
    assert.notEqual(first, vpnTunnelPort("1111222233334444.nuuvia.vpn"));
    assert.ok(vpnTunnelPort("") >= 20000);
  });
});
