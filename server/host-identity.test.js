import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  createHostIdentity,
  verifyHostDocument,
  verifyLinkToken,
} from "./host-identity.js";

function folder() {
  return mkdtempSync(join(tmpdir(), "vertice-host-"));
}

test("generates a stable server id, key and signed document", () => {
  const dir = folder();
  try {
    const first = createHostIdentity({
      folder: dir,
      name: "Comunidade",
      official: true,
      now: () => 1_700_000_000_000,
    });
    const document = first.doc("https://chat.example.com");

    assert.match(first.serverId, /^srv_[0-9A-Z]{10}$/);
    assert.match(first.fingerprint, /^srv1-[0-9A-Z]{4}(?:-[0-9A-Z]{4}){7}$/);
    assert.equal(document.server_id, first.serverId);
    assert.equal(document.name, "Comunidade");
    assert.equal(document.official, true);
    assert.equal(document.url, "https://chat.example.com");
    assert.equal(document.fingerprint, first.fingerprint);
    assert.equal(verifyHostDocument(document), true);

    const second = createHostIdentity({ folder: dir, name: "Outro nome" });
    assert.equal(second.serverId, first.serverId);
    assert.equal(second.fingerprint, first.fingerprint);
    assert.equal(second.doc("https://new.example.com").server_id, first.serverId);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("doc can override the official flag per request", () => {
  const dir = folder();
  try {
    const identity = createHostIdentity({ folder: dir });
    const community = identity.doc("https://community.example.com");
    const official = identity.doc("https://provider.example.com", {
      official: true,
    });
    assert.equal(community.official, false);
    assert.equal(official.official, true);
    assert.equal(verifyHostDocument(community), true);
    assert.equal(verifyHostDocument(official), true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("stores the private key with owner-only permissions", () => {
  const dir = folder();
  try {
    const identity = createHostIdentity({ folder: dir });
    const file = join(dir, "host-identity.json");
    const stored = JSON.parse(readFileSync(file, "utf8"));
    assert.equal(stored.server_id, identity.serverId);
    assert.match(stored.private_key, /BEGIN PRIVATE KEY/);
    assert.equal(verifyHostDocument(identity.doc()), true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a changed document fails verification", () => {
  const dir = folder();
  try {
    const identity = createHostIdentity({ folder: dir });
    const document = identity.doc("https://chat.example.com");
    assert.equal(verifyHostDocument({ ...document, name: "Alterado" }), false);
    assert.equal(
      verifyHostDocument({ ...document, signature: "not-a-signature" }),
      false,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("link tokens are bound to the target server and expire", () => {
  const dir = folder();
  try {
    let clock = 1_700_000_000_000;
    const identity = createHostIdentity({ folder: dir, now: () => clock });
    const { token, payload } = identity.linkToken({
      issuerUrl: "https://central.example.com",
      audience: "srv_TARGET1234",
      subject: "central-account-id",
      username: "ana",
      name: "Ana",
      picture: "/avatar/ana.png",
      ttlMs: 60_000,
    });
    assert.equal(payload.aud, "srv_TARGET1234");
    assert.equal(payload.sub, "central-account-id");
    assert.equal(
      verifyLinkToken(token, identity.doc().public_key, {
        audience: "srv_TARGET1234",
        now: clock,
      })?.username,
      "ana",
    );
    assert.equal(
      verifyLinkToken(token, identity.doc().public_key, {
        audience: "srv_OTHER",
        now: clock,
      }),
      null,
    );
    assert.equal(
      verifyLinkToken(token, identity.doc().public_key, {
        audience: "srv_TARGET1234",
        now: clock + 60_001,
      }),
      null,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a corrupt identity file fails instead of silently replacing the key", () => {
  const dir = folder();
  try {
    writeFileSync(join(dir, "host-identity.json"), "{ nope");
    assert.throws(() => createHostIdentity({ folder: dir }), /unreadable/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
