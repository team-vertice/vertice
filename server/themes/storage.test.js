import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { withFallback } from "./storage.js";

const fake = (label) => {
  const calls = [];
  return {
    calls,
    async save() { calls.push("save"); return { id: label }; },
    async size() { calls.push("size"); return 10; },
    async open() { calls.push("open"); return { fluxo: label, tamanho: 10 }; },
    async delete() { calls.push("delete"); },
    async *list() { yield label; },
  };
};

describe("theme storage fallback", () => {
  it("writes to the primary and reads old files from the fallback", async () => {
    const primary = fake("s3");
    const fallback = fake("disk");
    primary.open = async () => { throw new Error("missing in bucket"); };
    const storage = withFallback(primary, fallback);
    assert.deepEqual(await storage.save(), { id: "s3" });
    assert.equal((await storage.open("old")).fluxo, "disk");
    assert.equal(await storage.size("old"), 10);
    await storage.delete("old");
    assert.ok(primary.calls.includes("delete"));
    assert.ok(fallback.calls.includes("delete"));
  });

  it("prefers the primary when it has the object", async () => {
    const primary = fake("s3");
    const fallback = fake("disk");
    const storage = withFallback(primary, fallback);
    assert.equal((await storage.open("new")).fluxo, "s3");
    assert.deepEqual(fallback.calls, []);
  });
});
