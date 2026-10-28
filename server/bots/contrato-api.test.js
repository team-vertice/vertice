// The published contract (OpenAPI + AsyncAPI) against the code. This test is what
// prevents SDK from getting out of sync: if a route, event, action or code
// closure changes without going through the specification, it breaks.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { ROTAS_HTTP, politicaHttp } from "../contas/politicas.js";
import { CONTRATO, GATEWAY_VERSAO } from "./contrato.js";
import { asyncapi, openapi } from "./especificacao/index.js";
import { FECHAMENTOS } from "./gateway.js";

const pasta = dirname(fileURLToPath(import.meta.url));
const fonte = readFileSync(join(pasta, "gateway.js"), "utf8");
const lerJson = (arquivo) => JSON.parse(readFileSync(join(pasta, arquivo), "utf8"));

/**
 * Concrete way to hit the route matrix without inventing anything.
 */
const concretizar = (caminho) =>
  caminho
    .replace("{code}", "MURAL")
    .replace("{id}", "00000000-0000-4000-8000-000000000000")
    .replace("{segredo}", `vtw_${"a".repeat(43)}`);

const metodosDe = (documento) =>
  Object.entries(documento.paths).flatMap(([caminho, metodos]) =>
    Object.keys(metodos)
      .filter((metodo) => metodo !== "parameters")
      .map((metodo) => ({ caminho, metodo: metodo.toUpperCase() })),
  );

/** Every internal `$ref` must exist — a broken pointer fools the SDK. */
function referencias(schema, achadas = new Set()) {
  if (!schema || typeof schema !== "object") return achadas;
  if (typeof schema.$ref === "string" && schema.$ref.startsWith("#/"))
    achadas.add(schema.$ref);
  for (const valor of Object.values(schema)) referencias(valor, achadas);
  return achadas;
}

const resolver = (documento, referencia) =>
  referencia
    .slice(2)
    .split("/")
    .reduce((alvo, chave) => alvo?.[chave], documento);

describe("OpenAPI dos bots", () => {
  it("declara a mesma versão de contrato do código", () => {
    assert.equal(openapi.openapi, "3.1.0");
    assert.equal(openapi.info.version, CONTRATO);
    assert.equal(openapi.info["x-contrato"], CONTRATO);
    assert.equal(asyncapi.info["x-contrato"], CONTRATO);
    assert.equal(asyncapi.info.version, String(GATEWAY_VERSAO));
  });

  it("todo `$ref` interno resolve nos dois documentos", () => {
    for (const documento of [openapi, asyncapi]) {
      for (const referencia of referencias(documento)) {
        assert.ok(
          resolver(documento, referencia) !== undefined,
          `referência quebrada: ${referencia}`,
        );
      }
    }
  });

  it("as rotas publicadas são conhecidas pela matriz de políticas", () => {
    for (const { caminho, metodo } of metodosDe(openapi)) {
      const politica = politicaHttp(metodo, concretizar(caminho));
      assert.notEqual(
        politica.acesso,
        "inexistente",
        `${metodo} ${caminho} não está em politicas.js`,
      );
    }
  });

  it("toda rota de bot da matriz está publicada", () => {
    const documentadas = metodosDe(openapi).map(
      ({ caminho, metodo }) => `${metodo} ${concretizar(caminho)}`,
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

  it("o JSON versionado é o mesmo que o módulo (rode `npm run spec:bots`)", () => {
    assert.deepEqual(lerJson("openapi.json"), JSON.parse(JSON.stringify(openapi)));
    assert.deepEqual(lerJson("asyncapi.json"), JSON.parse(JSON.stringify(asyncapi)));
  });
});

describe("AsyncAPI do gateway", () => {
  const eventosDoCodigo = new Set(
    [...fonte.matchAll(/enviar\(estado, 0, "([\w.]+)"/g)].map((achado) => achado[1]),
  );
  const acoesDoCodigo = new Set(
    [...fonte.matchAll(/tipo === "([\w.]+)"/g)].map((achado) => achado[1]),
  );

  it("todo evento despachado pelo gateway está documentado", () => {
    assert.ok(eventosDoCodigo.size >= 5, "o regex precisa achar os eventos");
    const documentados = new Set(
      Object.values(asyncapi.components.messages)
        .filter((mensagem) => mensagem["x-evento"])
        .map((mensagem) => mensagem["x-evento"]),
    );
    for (const evento of eventosDoCodigo)
      assert.ok(documentados.has(evento), `evento sem documento: ${evento}`);
    for (const evento of documentados)
      assert.ok(eventosDoCodigo.has(evento), `documento sem evento no código: ${evento}`);
  });

  it("toda ação do op 4 está documentada (e vice-versa)", () => {
    const documentadas = new Set(
      Object.values(asyncapi.components.messages)
        .filter((mensagem) => mensagem["x-tipo"])
        .map((mensagem) => mensagem["x-tipo"]),
    );
    for (const tipo of [
      "mensagem",
      "comandos",
      "botoes",
      "voz.entrar",
      "voz.sair",
      "voz.presenca",
      "voice.signal",
    ]) {
      assert.ok(acoesDoCodigo.has(tipo), `o código precisa tratar a ação ${tipo}`);
      assert.ok(documentadas.has(tipo), `ação sem documento: ${tipo}`);
    }
    for (const tipo of documentadas)
      assert.ok(acoesDoCodigo.has(tipo), `ação documentada que o código não tem: ${tipo}`);
  });

  it("os códigos de fechamento são os mesmos do código", () => {
    assert.deepEqual(asyncapi.info["x-fechamentos"], FECHAMENTOS);
    assert.equal(asyncapi.info["x-heartbeat"].intervaloMs, 30_000);
    assert.equal(asyncapi.info["x-heartbeat"].semSinalFechaMs, 90_000);
  });

  it("o envelope é o mesmo em toda mensagem", () => {
    for (const mensagem of Object.values(asyncapi.components.messages)) {
      assert.ok(mensagem.payload, `${mensagem.name}: sem payload`);
      assert.deepEqual(
        mensagem.payload.required,
        ["op"],
        `${mensagem.name}: o envelope precisa exigir op`,
      );
      assert.ok(
        mensagem.payload.properties.d !== undefined,
        `${mensagem.name}: sem campo d`,
      );
    }
  });

  it("toda mensagem está numa das duas operações", () => {
    const nasOperacoes = new Set(
      Object.values(asyncapi.operations).flatMap((operacao) =>
        (operacao.messages ?? []).map((ref) => ref.$ref.split("/").pop()),
      ),
    );
    for (const chave of Object.keys(asyncapi.components.messages))
      assert.ok(nasOperacoes.has(chave), `mensagem fora das operações: ${chave}`);
  });
});
