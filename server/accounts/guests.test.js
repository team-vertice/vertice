// Guests disconnected: server asks for account and capacity notifies client to hide the
// temporary name tab.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import { createAccounts } from "./index.js";

let folder;
let accountsModule;

before(async () => {
  folder = await mkdtemp(join(tmpdir(), "vertice-sem-convidados-"));
  accountsModule = await createAccounts({
    connections: {
      send: (socket, message) => socket.caixa.push(message),
      all: () => [],
      aoDeslogar() {},
    },
    dataDir: folder,
    databaseFile: ":memory:",
    secret: "segredo-de-teste-com-mais-de-32-caracteres",
    guests: false,
  });
});

after(async () => {
  await accountsModule.close();
  await rm(folder, { recursive: true, force: true });
});

describe("convidados desligados", () => {
  it("the capability says there are no guests", () => {
    assert.equal(accountsModule.capabilities.guests, false);
  });

  it("guest receives auth-error instead of a session", async () => {
    const outbox = [];
    const socket = {
      id: "s1",
      ip: "127.0.0.1",
      name: null,
      caixa: outbox,
      readyState: 1,
    };
    assert.equal(
      await accountsModule.onMessage(socket, { type: "guest", guestName: "visita" }),
      true,
    );
    assert.match(outbox.at(-1).message, /pede uma conta/i);
    assert.equal(socket.name, null);
  });
});
