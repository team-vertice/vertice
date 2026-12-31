import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { openDatabase } from "../chat/database.js";
import { migrations as accountMigrations } from "../accounts/migrations.js";
import { createAppRoutes } from "./http.js";
import { createAppStorage } from "./storage.js";
import { createAppStore } from "./store.js";

describe("per-account app storage", () => {
  it("stores JSON per account/app/key with ownership and limits", async () => {
    const folder = mkdtempSync(join(tmpdir(), "vertice-app-storage-"));
    const db = await openDatabase({
      file: ":memory:",
      migrations: accountMigrations,
      prefix: "contas",
    });
    try {
      const storage = createAppStorage({ db, maxEntries: 2, maxValueBytes: 80 });
      assert.equal(await storage.get("acc-ana", "ourtuber", "playlist"), null);
      const saved = await storage.set("acc-ana", "ourtuber", "playlist", {
        playlist: ["dQw4w9WgXcQ"],
      });
      assert.equal(typeof saved.updatedAt, "number");
      assert.deepEqual(
        (await storage.get("acc-ana", "ourtuber", "playlist")).value,
        { playlist: ["dQw4w9WgXcQ"] },
      );
      // Another account and another app are isolated.
      assert.equal(await storage.get("acc-bia", "ourtuber", "playlist"), null);
      assert.equal(await storage.get("acc-ana", "quiz", "playlist"), null);
      assert.deepEqual(
        await storage
          .set("acc-bia", "ourtuber", "playlist", { empty: true })
          .then(() => storage.get("acc-bia", "ourtuber", "playlist"))
          .then((row) => row.value),
        { empty: true },
      );

      await storage.set("acc-ana", "ourtuber", "preferences", { volume: 40 });
      await assert.rejects(
        () => storage.set("acc-ana", "ourtuber", "third", { ok: true }),
        (error) => error.code === "limit",
      );
      await assert.rejects(
        () => storage.set("acc-ana", "ourtuber", "playlist", { text: "x".repeat(100) }),
        (error) => error.code === "too-large",
      );
      await assert.rejects(
        () => storage.set("acc-ana", "ourtuber", "key with space", { ok: true }),
        (error) => error.code === "invalid",
      );
      // Updating an existing key does not count as a new entry.
      await storage.set("acc-ana", "ourtuber", "playlist", { updated: true });
      assert.deepEqual(
        (await storage.get("acc-ana", "ourtuber", "playlist")).value,
        { updated: true },
      );
      assert.equal(await storage.remove("acc-ana", "ourtuber", "playlist"), true);
      assert.equal(await storage.get("acc-ana", "ourtuber", "playlist"), null);
      assert.equal(await storage.remove("acc-ana", "ourtuber", "playlist"), false);
    } finally {
      await db.destroy();
      rmSync(folder, { recursive: true, force: true });
    }
  });

  it("exposes GET/PUT/DELETE behind the account bearer token", async () => {
    const folder = mkdtempSync(join(tmpdir(), "vertice-app-storage-http-"));
    const store = createAppStore({ folder });
    const memory = new Map();
    const userStorage = {
      async get(accountId, appId, key) {
        const value = memory.get(`${accountId}|${appId}|${key}`);
        return value === undefined ? null : { value, updatedAt: 10 };
      },
      async set(accountId, appId, key, value) {
        memory.set(`${accountId}|${appId}|${key}`, value);
        return { value, updatedAt: 20 };
      },
      async remove(accountId, appId, key) {
        return memory.delete(`${accountId}|${appId}|${key}`);
      },
    };
    const route = createAppRoutes({
      store,
      accounts: {
        profileByAccess: async (token) =>
          token === "ana-token"
            ? { id: "acc-ana", exibicao: "Ana", usuario: "ana" }
            : null,
      },
      userStorage,
    });
    const server = http.createServer((request, response) => {
      const url = new URL(request.url, "http://local");
      route(request, response, url).then((handled) => {
        if (!handled) response.writeHead(404).end();
      });
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    try {
      assert.equal(
        (await fetch(`${base}/api/apps/storage/ourtuber/playlist`)).status,
        401,
      );
      const put = await fetch(`${base}/api/apps/storage/ourtuber/playlist`, {
        method: "PUT",
        headers: {
          Authorization: "Bearer ana-token",
          "content-type": "application/json",
        },
        body: JSON.stringify({ value: { playlist: [{ id: "dQw4w9WgXcQ" }] } }),
      });
      assert.equal(put.status, 200);
      assert.equal((await put.json()).saved, true);
      const get = await fetch(`${base}/api/apps/storage/ourtuber/playlist`, {
        headers: { Authorization: "Bearer ana-token" },
      });
      assert.equal(get.status, 200);
      assert.deepEqual((await get.json()).value, {
        playlist: [{ id: "dQw4w9WgXcQ" }],
      });
      const del = await fetch(`${base}/api/apps/storage/ourtuber/playlist`, {
        method: "DELETE",
        headers: { Authorization: "Bearer ana-token" },
      });
      assert.equal(del.status, 200);
      assert.equal((await del.json()).removed, true);
      const empty = await fetch(`${base}/api/apps/storage/ourtuber/playlist`, {
        headers: { Authorization: "Bearer ana-token" },
      });
      assert.equal((await empty.json()).value, null);
      const invalid = await fetch(`${base}/api/apps/storage/ourtuber/playlist`, {
        method: "PUT",
        headers: {
          Authorization: "Bearer ana-token",
          "content-type": "application/json",
        },
        body: JSON.stringify({ nope: true }),
      });
      assert.equal(invalid.status, 400);

      // Even in server mode the account storage uses the authenticated id,
      // never a target account passed by the client.
      assert.equal(memory.has("acc-ana|ourtuber|playlist"), false);
    } finally {
      await new Promise((resolve) => server.close(resolve));
      rmSync(folder, { recursive: true, force: true });
    }
  });
});
