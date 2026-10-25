// Ponto único das especificações: o servidor serve estes objetos em
// `/api/bots/openapi.json` e `/api/bots/asyncapi.json`, e
// `scripts/exportar-contrato-bots.mjs` grava os `.json` versionados a partir
// deles. Assim não existe cópia para sair de sincronia.
export { openapi } from "./openapi.js";
export { asyncapi } from "./asyncapi.js";
export { PAGINA_DE_DOCS } from "./pagina.js";
