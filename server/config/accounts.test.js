// Published mode is decided by the presence of Postgres, with override
// explicit and with the desktop always local.
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { accountsConfig, accountMode } from "./accounts.js";

describe("modo de contas", () => {
  it("without DATABASE_URL it is local", () => {
    assert.equal(accountMode({}), "local");
  });

  it("with DATABASE_URL it is server", () => {
    assert.equal(accountMode({ DATABASE_URL: "postgres://x/y" }), "servidor");
  });

  it("VERTICE_AUTH=local disables it even with Postgres", () => {
    assert.equal(
      accountMode({ DATABASE_URL: "postgres://x/y", VERTICE_AUTH: "local" }),
      "local",
    );
  });

  it("VERTICE_AUTH=servidor enables it even on SQLite", () => {
    assert.equal(accountMode({ VERTICE_AUTH: "servidor" }), "servidor");
  });

  it("the explicit option beats the environment (desktop)", () => {
    assert.equal(
      accountMode(
        { DATABASE_URL: "postgres://x/y", VERTICE_AUTH: "servidor" },
        "local",
      ),
      "local",
    );
  });

  it("resolves the limits with safe defaults", () => {
    const config = accountsConfig({});
    assert.equal(config.mode, "local");
    assert.equal(config.minPassword, 8);
    assert.equal(config.accessMinutes, 15);
    assert.equal(config.refreshDays, 30);
    assert.equal(config.guests, true);
    assert.equal(config.initialOwner, null);

    const desligado = accountsConfig({ VERTICE_CONVIDADOS: "0" });
    assert.equal(desligado.guests, false);
  });
});
