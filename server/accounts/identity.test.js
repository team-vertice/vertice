// Display name and username switching via the module's public interface of accounts. SQLite
// database in memory, controlled clock and fake connections: nothing here depends on the
// server HTTP/WebSocket.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import { createAccounts } from "./index.js";
import {
  displayNameKey,
  daysUntil,
  cleanDisplayName,
  nextUsernameChange,
} from "./identity.js";

const SECRET = "teste-de-segredo-com-mais-de-32-caracteres";
const DAY = 86_400_000;

let folder;
let accountsModule;
// Test clock: the deadline for changing the login is counted in days, and wait truth is not an
// option.
let clock = Date.UTC(2026, 0, 10, 12);
const sockets = [];

function socket(name, ip = "127.0.0.1") {
  const s = { id: name, ip, name: null, caixa: [], readyState: 1 };
  sockets.push(s);
  return s;
}

const last = (s, kind) =>
  [...s.caixa].reverse().find((message) => message.type === kind);
const errors = (s) => s.caixa.filter((message) => message.type === "account:error");

async function send(s, message) {
  const handled = await accountsModule.onMessage(s, message);
  assert.equal(handled, true, `unhandled message: ${message.type}`);
  return s.caixa.at(-1);
}

async function registerAccount(name, ip) {
  const s = socket(name, ip);
  await send(s, {
    type: "register",
    username: name,
    password: "senha-boa-123",
  });
  return s;
}

before(async () => {
  folder = await mkdtemp(join(tmpdir(), "vertice-identidade-"));
  accountsModule = await createAccounts({
    connections: {
      send: (s, message) => s.caixa.push(message),
      all: () => sockets.filter((s) => s.name),
      onLogout: () => {},
      // Notice that the name has changed: the server corrects room and lists.
      onNameChange: (s) => {
        s.trocado = (s.trocado ?? 0) + 1;
      },
    },
    dataDir: folder,
    databaseFile: ":memory:",
    secret: SECRET,
    minPassword: 8,
    now: () => clock,
  });
});

after(async () => {
  await accountsModule.close();
  await rm(folder, { recursive: true, force: true });
});

describe("display name rules", () => {
  it("cleans spaces and control characters, and rejects what is not a name", () => {
    assert.equal(cleanDisplayName("  Marina    Costa "), "Marina Costa");
    assert.equal(cleanDisplayName("João_Dev.2"), "João_Dev.2");
    assert.equal(cleanDisplayName("m"), null, "curto demais");
    assert.equal(cleanDisplayName("Ana 🎧"), null, "emoji does not fit @");
    assert.equal(cleanDisplayName("<script>"), null);
    assert.equal(cleanDisplayName(null), null);
  });

  it("compares without distinguishing uppercase from lowercase", () => {
    assert.equal(displayNameKey("Marina Costa"), "marina costa");
  });

  it("the login change deadline comes from the last change", () => {
    const now = Date.UTC(2026, 0, 10);
    // Those who have never switched can choose again the first time.
    assert.equal(
      nextUsernameChange(
        { criada_em: now - 10 * DAY, usuario_trocado_em: null },
        { days: 30, now },
      ),
      null,
    );
    assert.equal(
      nextUsernameChange(
        { usuario_trocado_em: now - 10 * DAY },
        { days: 30, now },
      ),
      now + 20 * DAY,
    );
    assert.equal(
      nextUsernameChange({ usuario_trocado_em: now }, { days: 0, now }),
      null,
    );
    assert.equal(
      nextUsernameChange(
        { usuario_trocado_em: now - 31 * DAY },
        { days: 30, now },
      ),
      null,
      "the deadline has passed",
    );
    assert.equal(daysUntil(now + 20 * DAY, now), 20);
    assert.equal(daysUntil(null, now), 0);
  });
});


describe("display name", () => {
  it("becomes the name others see, without touching the login", async () => {
    const marina = await registerAccount("marina", "10.0.0.1");
    const initialProfile = last(marina, "auth").profile;
    assert.equal(initialProfile.displayName, "marina", "sem nick, vale o login");

    await send(marina, { type: "account:display", displayName: "Marina Costa" });

    const profile = last(marina, "account:profile").profile;
    assert.equal(profile.displayName, "Marina Costa");
    assert.equal(profile.userName, "marina", "o login continua o mesmo");
    assert.equal(marina.name, "Marina Costa", "o socket assina com o nick");
    assert.equal(marina.trocado, 1, "o servidor foi avisado para corrigir as listas");
  });

  it("an invalid name is rejected with the reason", async () => {
    const bia = await registerAccount("bia", "10.0.0.2");
    await send(bia, { type: "account:display", displayName: "b" });
    const error = errors(bia).at(-1);
    assert.equal(error.origin, "account:display");
    assert.match(error.message, /2 a 20 caracteres/);
    assert.equal(bia.name, "bia", "nada mudou");
  });

  it("does not repeat another account's nick or login", async () => {
    const caio = await registerAccount("caio", "10.0.0.3");
    // "Marina Costa" is already Marina's nickname; "bia" is bia's login.
    await send(caio, { type: "account:display", displayName: "marina costa" });
    assert.match(errors(caio).at(-1).message, /alguém com esse nome/i);

    await send(caio, { type: "account:display", displayName: "Bia" });
    assert.match(errors(caio).at(-1).message, /login de outra conta/i);
  });

  it("an account's nick reserves the name for a guest", async () => {
    const visit = socket("visita", "10.0.0.4");
    await send(visit, { type: "guest", guestName: "marina costa" });
    const error = last(visit, "auth-error");
    assert.ok(error, "o convidado foi recusado");
    assert.match(error.message, /exibição de uma conta/i);
  });
});


describe("username change", () => {
  it("asks for the current password and changes the login within the deadline", async () => {
    const ana = await registerAccount("ana", "10.0.1.1");
    const access = last(ana, "auth").access;

    await send(ana, { type: "account:username", username: "ana-nova" });
    assert.match(errors(ana).at(-1).message, /informe sua senha/i);

    await send(ana, {
      type: "account:username",
      username: "ana-nova",
      password: "senha-errada",
    });
    assert.match(errors(ana).at(-1).message, /senha incorreta/i);

    await send(ana, {
      type: "account:username",
      username: "ana-nova",
      password: "senha-boa-123",
    });
    const profile = last(ana, "account:profile").profile;
    assert.equal(profile.userName, "ana-nova");
    assert.equal(profile.displayName, "ana-nova", "sem nick, o nome segue o login");
    assert.equal(ana.name, "ana-nova");

    // Renaming does not drop the session: the session owner remains the same.
    assert.equal(await accountsModule.socketByAccess(access), ana);
  });

  it("a centrally linked account changes the login without the local password", async () => {
    const gabi = await registerAccount("gabi", "10.0.1.4");
    const profile = last(gabi, "auth").profile;
    await accountsModule.linkIdentity(profile.id, {
      provider: "vertice:srv_TEST",
      subject: "central-gabi",
    });

    await send(gabi, { type: "account:username", username: "gabi-nova" });
    const updated = last(gabi, "account:profile").profile;
    assert.equal(updated.userName, "gabi-nova");
    assert.equal(updated.central.subject, "central-gabi");
    assert.equal(updated.hasPassword, true, "a senha local continua existindo");
  });

  it("respects the configured interval and records the change date", async () => {
    const dora = await registerAccount("dora", "10.0.1.2");
    await send(dora, {
      type: "account:username",
      username: "dora-2",
      password: "senha-boa-123",
    });
    assert.equal(last(dora, "account:profile").profile.userName, "dora-2");

    await send(dora, {
      type: "account:username",
      username: "dora-3",
      password: "senha-boa-123",
    });
    const error = errors(dora).at(-1);
    assert.equal(error.errorCode, "espera");
    assert.match(error.message, /30 dias/);

    // The deadline appears in the profile: the screen shows when the exchange returns.
    const profile = last(dora, "account:profile").profile;
    assert.equal(profile.usernameChange.days, 30);
    assert.ok(profile.usernameChange.nextChangeAt > clock);
    assert.equal(profile.usernameChange.daysLeft, 30);

    clock += 31 * DAY;
    await send(dora, {
      type: "account:username",
      username: "dora-3",
      password: "senha-boa-123",
    });
    assert.equal(last(dora, "account:profile").profile.userName, "dora-3");
  });

  it("rejects a repeated login and another account's display name", async () => {
    // A nick without space fits in a login: that's exactly where the ambiguity would appear.
    const caio = sockets.find((s) => s.id === "caio");
    await send(caio, { type: "account:display", displayName: "CaioSilva" });

    const edu = await registerAccount("edu", "10.0.1.3");
    await send(edu, {
      type: "account:username",
      username: "marina",
      password: "senha-boa-123",
    });
    assert.match(errors(edu).at(-1).message, /já existe nesta instância/i);

    await send(edu, {
      type: "account:username",
      username: "caiosilva",
      password: "senha-boa-123",
    });
    assert.match(errors(edu).at(-1).message, /como exibição/i);
  });

  it("with no interval configured (0 days), changes whenever desired", async () => {
    const otherFolder = await mkdtemp(join(tmpdir(), "vertice-identidade-livre-"));
    const freeModule = await createAccounts({
      connections: {
        send: (s, message) => s.caixa.push(message),
        all: () => [],
        onLogout: () => {},
      },
      dataDir: otherFolder,
      databaseFile: ":memory:",
      secret: SECRET,
      minPassword: 8,
      usernameChangeDays: 0,
      now: () => clock,
    });
    try {
      const fio = socket("fio", "10.0.1.9");
      await freeModule.onMessage(fio, {
        type: "register",
        username: "fio",
        password: "senha-boa-123",
      });
      assert.equal(last(fio, "auth").profile.usernameChange.nextChangeAt, null);
      await freeModule.onMessage(fio, {
        type: "account:username",
        username: "fio-2",
        password: "senha-boa-123",
      });
      await freeModule.onMessage(fio, {
        type: "account:username",
        username: "fio-3",
        password: "senha-boa-123",
      });
      assert.equal(last(fio, "account:profile").profile.userName, "fio-3");
    } finally {
      await freeModule.close();
      await rm(otherFolder, { recursive: true, force: true });
    }
  });
});
