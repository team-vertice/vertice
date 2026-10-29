// Writes bot contracts to JSON, from the modules `server/bots/specification/`. This is what is
// versioned to open in any tool (Swagger Editor, Redoc, AsyncAPI Studio) and for SDK to
// compare.
//
//   node scripts/exportar-contrato-bots.mjs
//
// A test (`server/bots/contrato-api.test.js`) ensures that files and modules remain the same —
// if someone edits one without running it, the suite complains.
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
