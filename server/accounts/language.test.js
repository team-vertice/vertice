// Preferred account language via the accounts module public interface: is born null (inherits
// the instance's default), saves the choice and returns to the profile.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import { createAccounts } from "./index.js";

const SECRET = "teste-de-segredo-com-mais-de-32-caracteres";
let folder;
let accountsModule;
const sockets = [];

function socket(name = "socket") {
  const s = {
    id: name,
    ip: "127.0.0.1",
    name: null,
    caixa: [],
    readyState: 1,
  };
  sockets.push(s);
  return s;
}

const last = (s, kind) =>
  [...s.caixa].reverse().find((message) => message.type === kind);

async function send(s, message) {
  const handled = await accountsModule.onMessage(s, message);
  assert.equal(handled, true, `unhandled message: ${message.type}`);
  return s.caixa.at(-1);
}

async function registerAccount(name) {
  const s = socket(name);
  await send(s, {
    type: "register",
    username: name,
    password: "senha-boa-123",
  });
  return { s, auth: last(s, "auth") };
}

before(async () => {
  folder = await mkdtemp(join(tmpdir(), "vertice-idioma-"));
  accountsModule = await createAccounts({
    connections: {
      send: (s, message) => s.caixa.push(message),
      all: () => sockets.filter((s) => s.name),
      onLogout: () => {},
    },
    dataDir: folder,
    databaseFile: ":memory:",
    secret: SECRET,
    minPassword: 8,
  });
});

after(async () => {
  await accountsModule.close();
  await rm(folder, { recursive: true, force: true });
});

describe("account language", () => {
  it("starts null: the account inherits the instance default", async () => {
    const { auth } = await registerAccount("ana");
    assert.equal(auth.profile.language, null);
  });

  it("stores the choice and returns the updated profile", async () => {
    const { s, auth } = await registerAccount("bruno");

    await send(s, { type: "account:language", language: "en" });

    const profile = last(s, "account:profile");
    assert.equal(profile.profile.language, "en");

    // Another socket from the same account (another device) sees the choice when entering.
    const other = socket("bruno-outro");
    await send(other, { type: "authenticate", token: auth.access });
    assert.equal(last(other, "authenticated").profile.language, "en");
  });

  it("rejects a language outside the list", async () => {
    const { s } = await registerAccount("carla");

    await send(s, { type: "account:language", language: "fr" });

    const error = last(s, "account:error");
    assert.match(error.message, /Idioma inválido/);
    assert.equal(error.origin, "account:language");
  });
});
