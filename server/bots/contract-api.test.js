// The published contract (OpenAPI + AsyncAPI) against the code. This test is what
// prevents SDK from getting out of sync: if a route, event, action or code
// closure changes without going through the specification, it breaks.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { ROTAS_HTTP, politicaHttp } from "../accounts/policies.js";
import { CONTRATO, GATEWAY_VERSAO } from "./contract.js";
import { asyncapi, openapi } from "./specification/index.js";
import { FECHAMENTOS } from "./gateway.js";

const pasta = dirname(fileURLToPath(import.meta.url));
const fonte = readFileSync(join(pasta, "gateway.js"), "utf8");
const lerJson = (file) => JSON.parse(readFileSync(join(pasta, file), "utf8"));

/**
 * Concrete way to hit the route matrix without inventing anything.
 */
const concretizar = (caminho) =>
caminho.
replace("{code}", "MURAL").
replace("{id}", "00000000-0000-4000-8000-000000000000").
replace("{segredo}", `vtw_${"a".repeat(43)}`);

const metodosDe = (doc) =>
Object.entries(doc.paths).flatMap(([caminho, metodos]) =>
Object.keys(metodos).
filter((metodo) => metodo !== "parameters").
map((metodo) => ({ caminho, metodo: metodo.toUpperCase() }))
);

/** Every internal `$ref` must exist — a broken pointer fools the SDK. */
function referencias(schema, achadas = new Set()) {
  if (!schema || typeof schema !== "object") return achadas;
  if (typeof schema.$ref === "string" && schema.$ref.startsWith("#/"))
  achadas.add(schema.$ref);
  for (const value of Object.values(schema)) referencias(value, achadas);
  return achadas;
}

const resolver = (doc, referencia) =>
referencia.
slice(2).
split("/").
reduce((alvo, key) => alvo?.[key], doc);

describe("bots OpenAPI", () => {
  it("declares the same contract version as the code", () => {
    assert.equal(openapi.openapi, "3.1.0");
    assert.equal(openapi.info.version, CONTRATO);
    assert.equal(openapi.info["x-contrato"], CONTRATO);
    assert.equal(asyncapi.info["x-contrato"], CONTRATO);
    assert.equal(asyncapi.info.version, String(GATEWAY_VERSAO));
  });

  it("every internal `$ref` resolves in both documents", () => {
    for (const doc of [openapi, asyncapi]) {
      for (const referencia of referencias(doc)) {
        assert.ok(
          resolver(doc, referencia) !== undefined,
          `referência quebrada: ${referencia}`
        );
      }
    }
  });

  it("the published routes are known to the policy matrix", () => {
    for (const { caminho, metodo } of metodosDe(openapi)) {
      const politica = politicaHttp(metodo, concretizar(caminho));
      assert.notEqual(
        politica.acesso,
        "inexistente",
        `${metodo} ${caminho} não está em policies.js`
      );
    }
  });

  it("every bot route in the matrix is published", () => {
    const documentadas = metodosDe(openapi).map(
      ({ caminho, metodo }) => `${metodo} ${concretizar(caminho)}`
    );
    const daMatriz = ROTAS_HTTP.filter((rota) => rota.padrao.source.includes("bots"));
    assert.ok(daMatriz.length > 0, "a matriz precisa listar as rotas dos bots");
    for (const rota of daMatriz) {
      const bate = documentadas.some((linha) => {
        const [metodo, caminho] = linha.split(" ");
        return metodo === rota.metodo && rota.padrao.test(caminho);
      });
      assert.ok(bate, `rota da matriz sem documento: ${rota.metodo} ${rota.padrao}`);
    }
  });

  it("the versioned JSON is the same as the module (run `npm run spec:bots`)", () => {
    assert.deepEqual(lerJson("openapi.json"), JSON.parse(JSON.stringify(openapi)));
    assert.deepEqual(lerJson("asyncapi.json"), JSON.parse(JSON.stringify(asyncapi)));
  });
});

describe("gateway AsyncAPI", () => {
  const eventosDoCodigo = new Set(
    [...fonte.matchAll(/(?:enviar|send)\((?:estado|state), 0, "([\w.]+)"/g)].map(
      (achado) => achado[1]
    )
  );
  const acoesDoCodigo = new Set(
    [...fonte.matchAll(/tipo === "([\w.]+)"/g)].map((achado) => achado[1])
  );

  it("every event dispatched by the gateway is documented", () => {
    assert.ok(eventosDoCodigo.size >= 5, "o regex precisa achar os eventos");
    const documentados = new Set(
      Object.values(asyncapi.components.messages).
      filter((message) => message["x-evento"]).
      map((message) => message["x-evento"])
    );
    for (const event of eventosDoCodigo)
    assert.ok(documentados.has(event), `evento sem documento: ${event}`);
    for (const event of documentados)
    assert.ok(eventosDoCodigo.has(event), `documento sem evento no código: ${event}`);
  });

  it("every action from op 4 is documented (and vice versa)", () => {
    const documentadas = new Set(
      Object.values(asyncapi.components.messages).
      filter((message) => message["x-tipo"]).
      map((message) => message["x-tipo"])
    );
    for (const tipo of [
    "mensagem",
    "comandos",
    "botoes",
    "voz.entrar",
    "voz.sair",
    "voz.presenca",
    "voice.signal"])
    {
      assert.ok(acoesDoCodigo.has(tipo), `o código precisa tratar a ação ${tipo}`);
      assert.ok(documentadas.has(tipo), `ação sem documento: ${tipo}`);
    }
    for (const tipo of documentadas)
    assert.ok(acoesDoCodigo.has(tipo), `ação documentada que o código não tem: ${tipo}`);
  });

  it("the closing codes are the same as in the code", () => {
    assert.deepEqual(asyncapi.info["x-fechamentos"], FECHAMENTOS);
    assert.equal(asyncapi.info["x-heartbeat"].intervaloMs, 30_000);
    assert.equal(asyncapi.info["x-heartbeat"].semSinalFechaMs, 90_000);
  });

  it("the envelope is the same in every message", () => {
    for (const message of Object.values(asyncapi.components.messages)) {
      assert.ok(message.payload, `${message.name}: sem payload`);
      assert.deepEqual(
        message.payload.required,
        ["op"],
        `${message.name}: o envelope precisa exigir op`
      );
      assert.ok(
        message.payload.properties.d !== undefined,
        `${message.name}: sem campo d`
      );
    }
  });

  it("every message is in one of the two operations", () => {
    const nasOperacoes = new Set(
      Object.values(asyncapi.operations).flatMap((operacao) =>
      (operacao.messages ?? []).map((ref) => ref.$ref.split("/").pop())
      )
    );
    for (const key of Object.keys(asyncapi.components.messages))
    assert.ok(nasOperacoes.has(key), `mensagem fora das operações: ${key}`);
  });
});
