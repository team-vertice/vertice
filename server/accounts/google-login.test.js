// End-to-end Google login inside the module, with injected verifier: Single-use nonce, account
// creation the first time and reuse the second time.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import { createAccounts } from "./index.js";

const SECRET = "teste-de-segredo-com-mais-de-32-caracteres";
let folder;
let accountsModule;

function socket(name) {
  return { id: name, ip: "127.0.0.1", name: null, caixa: [], readyState: 1 };
}

const last = (s, kind) =>
  [...s.caixa].reverse().find((message) => message.type === kind);

async function send(s, message) {
  assert.equal(await accountsModule.onMessage(s, message), true);
  return s.caixa.at(-1);
}

before(async () => {
  folder = await mkdtemp(join(tmpdir(), "vertice-google-"));
  accountsModule = await createAccounts({
    connections: {
      send: (s, message) => s.caixa.push(message),
      all: () => [],
      onLogout: () => {},
    },
    dataDir: folder,
    databaseFile: ":memory:",
    secret: SECRET,
    googleClientId: "cliente-de-teste.apps.googleusercontent.com",
    googleVerifier: async (credential, { expectedNonce }) => {
      if (credential !== "credencial-valida") throw new Error("invalid");
      if (!String(expectedNonce).startsWith("nonce-de-teste-"))
        throw new Error("nonce");
      return {
        subject: "google-123",
        email: "gabi@exemplo.com",
        name: "Gabi",
      };
    },
  });
});

after(async () => {
  await accountsModule.close();
  await rm(folder, { recursive: true, force: true });
});

describe("login Google", () => {
  let accountId;

  it("records the nonce and creates the account on first entry", async () => {
    const s = socket("google-1");
    await send(s, {
      type: "google:challenge",
      nonce: "nonce-de-teste-123456",
    });
    assert.equal(
      last(s, "google:challenge").challenge,
      "nonce-de-teste-123456",
    );

    await send(s, {
      type: "login:google",
      credential: "credencial-valida",
      challenge: "nonce-de-teste-123456",
    });
    const auth = last(s, "auth");
    assert.equal(auth.profile.email, "gabi@exemplo.com");
    assert.equal(auth.profile.userName, "gabi");
    assert.ok(auth.profile.id);
    assert.equal(s.name, "gabi");
    accountId = auth.profile.id;
  });

  it("the second entry reuses the same account", async () => {
    const s = socket("google-2");
    await send(s, {
      type: "google:challenge",
      nonce: "nonce-de-teste-654321",
    });
    await send(s, {
      type: "login:google",
      credential: "credencial-valida",
      challenge: "nonce-de-teste-654321",
    });
    const auth = last(s, "auth");
    assert.equal(auth.profile.id, accountId);
  });

  it("does not accept reusing the same nonce", async () => {
    const s = socket("google-3");
    await send(s, {
      type: "google:challenge",
      nonce: "nonce-de-teste-999999",
    });
    await send(s, {
      type: "login:google",
      credential: "credencial-valida",
      challenge: "nonce-de-teste-999999",
    });
    await send(s, {
      type: "login:google",
      credential: "credencial-valida",
      challenge: "nonce-de-teste-999999",
    });
    assert.equal(
      last(s, "auth-error").message.includes("Google"),
      true,
    );
  });
});
