// Writes bot contracts to JSON, from the modules `server/bots/specification/`. This is what is
// versioned to open in any tool (Swagger Editor, Redoc, AsyncAPI Studio) and for SDK to
// compare.
//
//   node scripts/export-bot-contract.mjs
//
// A test (`server/bots/contract-api.test.js`) ensures that files and modules remain the same —
// if someone edits one without running it, the suite complains.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { asyncapi, openapi } from "../server/bots/specification/index.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const destination = join(root, "server/bots");

for (const [file, document] of [
  ["openapi.json", openapi],
  ["asyncapi.json", asyncapi],
]) {
  const path = join(destination, file);
  writeFileSync(path, `${JSON.stringify(document, null, 2)}\n`);
  console.log(`${file}: ${Object.keys(document).length} root keys`);
}
