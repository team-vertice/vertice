import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createCentralLinks } from "./central-links.js";

function folder() {
  return mkdtempSync(join(tmpdir(), "vertice-links-"));
}

test("records, updates and removes a link per account and server", () => {
  const dir = folder();
  try {
    let clock = 1_700_000_000_000;
    const links = createCentralLinks({ folder: dir, now: () => clock });
    const first = links.add("account-1", {
      serverId: "srv_ABCDEFGHIJ",
      serverUrl: "https://chat.example.com",
      handle: "ana#1234",
    });
    assert.equal(first.server_id, "srv_ABCDEFGHIJ");
    assert.equal(first.handle, "ana#1234");
    assert.equal(links.list("account-1").length, 1);

    clock += 1000;
    const updated = links.add("account-1", {
      serverId: "srv_ABCDEFGHIJ",
      serverUrl: "https://new.example.com",
      handle: "ana#1234",
    });
    assert.equal(updated.id, first.id);
    assert.equal(updated.server_url, "https://new.example.com");
    assert.equal(links.list("account-1").length, 1);

    assert.equal(links.remove("account-1", first.id), true);
    assert.equal(links.list("account-1").length, 0);
    assert.equal(links.remove("account-1", first.id), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("rejects invalid server URLs", () => {
  const dir = folder();
  try {
    const links = createCentralLinks({ folder: dir });
    assert.throws(() =>
      links.add("account-1", {
        serverId: "srv_ABCDEFGHIJ",
        serverUrl: "file:///etc/passwd",
        handle: "ana",
      }),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
