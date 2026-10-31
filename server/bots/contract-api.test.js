// The published contract (OpenAPI + AsyncAPI) against the code. This test is what
// prevents SDK from getting out of sync: if a route, event, action or code
// closure changes without going through the specification, it breaks.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { HTTP_ROUTES, httpPolicy } from "../accounts/policies.js";
import { CONTRACT, GATEWAY_VERSION } from "./contract.js";
import { asyncapi, openapi } from "./specification/index.js";
import { CLOSE_CODES } from "./gateway.js";

const folder = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(join(folder, "gateway.js"), "utf8");
const readJson = (file) => JSON.parse(readFileSync(join(folder, file), "utf8"));

/**
 * Concrete way to hit the route matrix without inventing anything.
 */
const concretizar = (path) =>
path.
replace("{code}", "MURAL").
replace("{id}", "00000000-0000-4000-8000-000000000000").
replace("{segredo}", `vtw_${"a".repeat(43)}`);

const metodosDe = (doc) =>
Object.entries(doc.paths).flatMap(([path, metodos]) =>
Object.keys(metodos).
filter((metodo) => metodo !== "parameters").
map((metodo) => ({ caminho: path, metodo: metodo.toUpperCase() }))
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
reduce((target, key) => target?.[key], doc);

describe("bots OpenAPI", () => {
  it("declares the same contract version as the code", () => {
    assert.equal(openapi.openapi, "3.1.0");
    assert.equal(openapi.info.version, CONTRACT);
    assert.equal(openapi.info["x-contrato"], CONTRACT);
    assert.equal(asyncapi.info["x-contrato"], CONTRACT);
    assert.equal(asyncapi.info.version, String(GATEWAY_VERSION));
  });

  it("every internal `$ref` resolves in both documents", () => {
    for (const doc of [openapi, asyncapi]) {
      for (const referencia of referencias(doc)) {
        assert.ok(
          resolver(doc, referencia) !== undefined,
          `broken reference: ${referencia}`
        );
      }
    }
  });

  it("the published routes are known to the policy matrix", () => {
    for (const { caminho: path, metodo } of metodosDe(openapi)) {
      const politica = httpPolicy(metodo, concretizar(path));
      assert.notEqual(
        politica.acesso,
        "inexistente",
        `${metodo} ${path} is not in policies.js`
      );
    }
  });

  it("every bot route in the matrix is published", () => {
    const documented = metodosDe(openapi).map(
      ({ caminho: path, metodo }) => `${metodo} ${concretizar(path)}`
    );
    const daMatriz = HTTP_ROUTES.filter((rota) => rota.padrao.source.includes("bots"));
    assert.ok(daMatriz.length > 0, "a matriz precisa listar as rotas dos bots");
    for (const rota of daMatriz) {
      const bate = documented.some((linha) => {
        const [metodo, path] = linha.split(" ");
        return metodo === rota.metodo && rota.padrao.test(path);
      });
      assert.ok(bate, `rota da matriz sem documento: ${rota.metodo} ${rota.padrao}`);
    }
  });

  it("the versioned JSON is the same as the module (run `npm run spec:bots`)", () => {
    assert.deepEqual(readJson("openapi.json"), JSON.parse(JSON.stringify(openapi)));
    assert.deepEqual(readJson("asyncapi.json"), JSON.parse(JSON.stringify(asyncapi)));
  });
});

describe("gateway AsyncAPI", () => {
  const codeEvents = new Set(
    [...source.matchAll(/(?:enviar|send)\((?:estado|state), 0, "([\w.]+)"/g)].map(
      (found) => found[1]
    )
  );
  const actionNames = {
    mensagem: "message",
    botoes: "buttons",
    comandos: "commands",
    "voz.entrar": "voice.join",
    "voz.sair": "voice.leave",
    "voz.presenca": "voice.presence",
  };
  const codeActions = new Set(
    [...source.matchAll(/kind === "([\w.]+)"/g)].map(
      (found) => actionNames[found[1]] ?? found[1],
    ),
  );

  it("every event dispatched by the gateway is documented", () => {
    assert.ok(codeEvents.size >= 5, "the regex must find the events");
    const documentedEvents = new Set(
      Object.values(asyncapi.components.messages).
      filter((message) => message["x-evento"]).
      map((message) => message["x-evento"])
    );
    for (const event of codeEvents)
    assert.ok(documentedEvents.has(event), `evento sem documento: ${event}`);
    for (const event of documentedEvents)
    assert.ok(codeEvents.has(event), `document without an event in the code: ${event}`);
  });

  it("every action from op 4 is documented (and vice versa)", () => {
    const documented = new Set(
      Object.values(asyncapi.components.messages).
      filter((message) => message["x-tipo"]).
      map((message) => message["x-tipo"])
    );
    for (const kind of [
    "message",
    "commands",
    "buttons",
    "voice.join",
    "voice.leave",
    "voice.presence",
    "voice.signal"])
    {
      assert.ok(codeActions.has(kind), `the code must handle the action ${kind}`);
      assert.ok(documented.has(kind), `action without documentation: ${kind}`);
    }
    for (const kind of documented)
    assert.ok(codeActions.has(kind), `documented action that the code does not have: ${kind}`);
  });

  it("the closing codes are the same as in the code", () => {
    assert.deepEqual(asyncapi.info["x-fechamentos"], CLOSE_CODES);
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
    assert.ok(nasOperacoes.has(key), `message outside the operations: ${key}`);
  });
});
