import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { BanError, createBans, normalizeIp, normalizeTag } from "./bans.js";
import { openPersistence } from "./persistence.js";

const folders = [];
after(() => folders.forEach((folder) => rmSync(folder, { recursive: true, force: true })));

describe("IP and tag bans", () => {
  it("normalizes valid IPv4/IPv6 and rejects garbage", () => {
    assert.equal(normalizeIp(" 203.0.113.7 "), "203.0.113.7");
    assert.equal(normalizeIp("2001:db8::1"), "2001:db8::1");
    assert.equal(normalizeIp("[2001:db8::1]"), "2001:db8::1");
    assert.equal(normalizeIp("2001:db8::1%eth0"), "2001:db8::1");
    assert.equal(normalizeIp("::ffff:203.0.113.7"), "203.0.113.7");
    assert.equal(normalizeIp("não é ip"), null);
    assert.equal(normalizeIp("999.1.1.1"), null);
  });

  it("normalizes tags (login or @handle)", () => {
    assert.equal(normalizeTag(" Marina "), "marina");
    assert.equal(normalizeTag("@Marina"), "marina");
    assert.equal(normalizeTag("Nome de Exibição"), "nome de exibição");
    assert.equal(normalizeTag("a"), null);
    assert.equal(normalizeTag(""), null);
  });

  it("applies permanent bans and expires timeouts", async () => {
    let now = 1_000;
    const bans = createBans({ now: () => now });
    await bans.set({ ip: "203.0.113.7", motivo: "abuso" });
    await bans.set({
      ip: "203.0.113.8",
      motivo: "flood",
      tipo: "timeout",
      expiraEm: now + 60_000,
    });

    assert.equal((await bans.active("203.0.113.7"))?.motivo, "abuso");
    assert.equal((await bans.active("203.0.113.8"))?.tipo, "timeout");
    now += 60_001;
    assert.equal(await bans.active("203.0.113.8"), null);
    assert.equal(await bans.active("203.0.113.7") !== null, true);
    assert.equal(await bans.remove("203.0.113.7"), true);
    assert.equal(await bans.active("203.0.113.7"), null);
  });

  it("bans and expires tags independently from IPs", async () => {
    let now = 5_000;
    const bans = createBans({ now: () => now });
    await bans.set({ tag: "@Marina", motivo: "abuso" });
    await bans.set({
      tag: "convidado",
      motivo: "flood",
      tipo: "timeout",
      expiraEm: now + 1_000,
    });

    assert.equal((await bans.activeTag("marina"))?.tag, "marina");
    assert.equal((await bans.activeTag("convidado"))?.tipo, "timeout");
    assert.equal(await bans.activeIp("203.0.113.7"), null);
    now += 1_001;
    assert.equal(await bans.activeTag("convidado"), null);
    assert.equal((await bans.list()).length, 1);
    assert.equal(await bans.removeTag("marina"), true);
    assert.equal(await bans.activeTag("marina"), null);
  });

  it("rejects invalid IPs and timeouts without a future duration", async () => {
    const bans = createBans();
    await assert.rejects(
      () => bans.set({ ip: "lixo" }),
      (error) => error instanceof BanError,
    );
    await assert.rejects(
      () => bans.set({ ip: "203.0.113.9", tipo: "timeout" }),
      (error) => error instanceof BanError,
    );
  });

  it("rejects a tag and an IP at the same time", async () => {
    const bans = createBans();
    await assert.rejects(
      () => bans.set({ ip: "203.0.113.9", tag: "marina" }),
      (error) => error instanceof BanError,
    );
  });

  it("survives reopening the panel database", async () => {
    const folder = mkdtempSync(join(tmpdir(), "bans-"));
    folders.push(folder);
    const persistence = await openPersistence({ file: join(folder, "admin.sqlite") });
    const first = createBans({ database: persistence.db, now: () => 1234 });
    await first.set({ ip: "198.51.100.4", motivo: "teste" });
    await first.set({ tag: "marina", motivo: "teste tag" });
    await persistence.close();

    const again = await openPersistence({ file: join(folder, "admin.sqlite") });
    const second = createBans({ database: again.db, now: () => 1234 });
    await second.load();
    const lista = await second.list();
    assert.equal(lista.find((entry) => entry.ip)?.ip, "198.51.100.4");
    assert.equal(lista.find((entry) => entry.tag)?.tag, "marina");
    await again.close();
  });
});
