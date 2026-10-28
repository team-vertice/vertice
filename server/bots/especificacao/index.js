// Single point of the specifications: the server serves these objects at
// `/api/bots/openapi.json` and `/api/bots/asyncapi.json`, and
// `scripts/exportar-contrato-bots.mjs` writes the versioned `.json` files from
// them. So there is no copy to get out of sync.
export { openapi } from "./openapi.js";
export { asyncapi } from "./asyncapi.js";
export { PAGINA_DE_DOCS } from "./pagina.js";
