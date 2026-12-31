import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { createDeveloperStore } from "./store.js";

describe("developer moderation store", () => {
  it("expires a timeout automatically and restores the previous status on unban", async () => {
    const folder = mkdtempSync(join(tmpdir(), "vertice-developer-store-"));
    let current = 1_000_000;
    const events = [];
    const store = createDeveloperStore({
      folder,
      now: () => current,
      audit: { append: async (event) => events.push(event) },
    });
    try {
      const actor = { id: "acc-1", username: "dev", displayName: "Dev" };
      const admin = { id: "adm-1", name: "Admin" };
      const address = {
        country: "BR",
        postalCode: "01000-000",
        street: "Rua Teste",
        number: "1",
        complement: "",
        neighborhood: "Centro",
        city: "São Paulo",
        region: "SP",
      };
      await store.request(actor, {
        fullName: "Dev Completo",
        email: "dev@example.test",
        address,
      });
      await assert.rejects(
        () => store.timeout("acc-1", admin, { durationMs: 1000 }),
        (error) => error.code === "not-approved",
      );
      await store.approve("acc-1", admin);
      const timed = await store.timeout("acc-1", admin, {
        durationMs: 60_000,
        reason: "Revisar",
      });
      assert.equal(timed.status, "approved");
      assert.equal(timed.effectiveStatus, "timeout");
      assert.equal(timed.timeoutActive, true);
      assert.equal(timed.canSubmit, false);
      assert.equal(timed.timeoutUntil, current + 60_000);
      assert.equal(store.isApproved("acc-1"), false);

      current += 60_001;
      const expired = store.get("acc-1");
      assert.equal(expired.effectiveStatus, "approved");
      assert.equal(expired.timeoutActive, false);
      assert.equal(expired.canSubmit, true);
      assert.equal(store.isApproved("acc-1"), true);

      await store.timeout("acc-1", admin, { durationMs: 1000 });
      const banned = await store.ban("acc-1", admin, "Abuso");
      assert.equal(banned.status, "banned");
      assert.equal(banned.effectiveStatus, "banned");
      assert.equal(banned.timeoutUntil, null);
      assert.equal(banned.canSubmit, false);
      await assert.rejects(
        () =>
          store.request(actor, {
            fullName: "Dev",
            email: "dev@example.test",
            address,
          }),
        (error) => error.code === "banned",
      );
      await assert.rejects(
        () => store.unban("acc-1", admin).then(() => store.unban("acc-1", admin)),
        (error) => error.code === "not-found",
      );
      const restored = store.get("acc-1");
      assert.equal(restored.status, "approved");
      assert.equal(restored.effectiveStatus, "approved");
      assert.equal(restored.canSubmit, true);
      await assert.rejects(
        () => store.timeout("acc-1", actor, { durationMs: 1000 }),
        (error) => error.code === "forbidden",
      );
      const actions = events.map((event) => event.action);
      assert.ok(actions.includes("developer_timed_out"));
      assert.ok(actions.includes("developer_banned"));
      assert.ok(actions.includes("developer_unbanned"));
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
});
