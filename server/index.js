import { startVerticeServer } from "./app/start-server.js";

const executedDirectly =
  process.argv[1] &&
  new URL(`file://${process.argv[1]}`).pathname ===
    new URL("./index.js", import.meta.url).pathname;

if (executedDirectly) {
  startVerticeServer({ fallbackToFreePort: false })
    .then(({ url }) => console.log(`Vértice em ${url}`))
    .catch((error) => {
      console.error(`Não foi possível iniciar o servidor: ${error.message}`);
      process.exitCode = 1;
    });
}

export { createVerticeServer } from "./app/create-server.js";
export { startVerticeServer } from "./app/start-server.js";
