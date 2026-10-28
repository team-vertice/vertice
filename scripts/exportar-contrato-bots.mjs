// Grava os contratos dos bots em JSON, a partir dos módulos de
// `server/bots/specification/`. É o que fica versionado para abrir em qualquer
// ferramenta (Swagger Editor, Redoc, AsyncAPI Studio) e para o SDK comparar.
//
//   node scripts/exportar-contrato-bots.mjs
//
// Um teste (`server/bots/contrato-api.test.js`) garante que os arquivos e os
// módulos continuam iguais — se alguém editar um sem rodar isto, a suíte acusa.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { asyncapi, openapi } from "../server/bots/specification/index.js";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const destino = join(raiz, "server/bots");

for (const [arquivo, documento] of [
  ["openapi.json", openapi],
  ["asyncapi.json", asyncapi],
]) {
  const caminho = join(destino, arquivo);
  writeFileSync(caminho, `${JSON.stringify(documento, null, 2)}\n`);
  console.log(`${arquivo}: ${Object.keys(documento).length} chaves na raiz`);
}
