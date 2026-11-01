// Single point of the specifications: the server serves these objects at
// `/api/bots/openapi.json` and `/api/bots/asyncapi.json`, and
// `scripts/export-bot-contract.mjs` writes the versioned `.json` files from
// them. So there is no copy to get out of sync.
import { openapi as rawOpenapi } from "./openapi.js";
import { asyncapi as rawAsyncapi } from "./asyncapi.js";
import { toEnglishContract } from "./english.js";

export const openapi = toEnglishContract(rawOpenapi);
export const asyncapi = toEnglishContract(rawAsyncapi);
export { DOCS_PAGE } from "./page.js";
