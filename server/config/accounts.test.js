// Published mode is decided by the presence of Postgres, with override
// explicit and with the desktop always local.
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { configuracaoDeContas, modoDeContas } from "./accounts.js";

describe("modo de contas", () => {
  it("sem DATABASE_URL é local", () => {
    assert.equal(modoDeContas({}), "local");
  });

  it("com DATABASE_URL é servidor", () => {
    assert.equal(modoDeContas({ DATABASE_URL: "postgres://x/y" }), "servidor");
  });

  it("VERTICE_AUTH=local desliga mesmo com Postgres", () => {
    assert.equal(
      modoDeContas({ DATABASE_URL: "postgres://x/y", VERTICE_AUTH: "local" }),
      "local",
    );
  });

  it("VERTICE_AUTH=servidor liga mesmo em SQLite", () => {
    assert.equal(modoDeContas({ VERTICE_AUTH: "servidor" }), "servidor");
  });

  it("a opção explícita vence o ambiente (desktop)", () => {
    assert.equal(
      modoDeContas(
        { DATABASE_URL: "postgres://x/y", VERTICE_AUTH: "servidor" },
        "local",
      ),
      "local",
    );
  });

  it("resolve os limites com padrões seguros", () => {
    const config = configuracaoDeContas({});
    assert.equal(config.modo, "local");
    assert.equal(config.senhaMinima, 8);
    assert.equal(config.minutosDeAcesso, 15);
    assert.equal(config.diasDeRefresh, 30);
    assert.equal(config.convidados, true);
    assert.equal(config.donoInicial, null);

    const desligado = configuracaoDeContas({ VERTICE_CONVIDADOS: "0" });
    assert.equal(desligado.convidados, false);
  });
});
