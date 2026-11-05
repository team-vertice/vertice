// Builds the web client for the Capacitor shell. VITE_SERVIDOR is baked into
// the bundle because the WebView origin is https://localhost, not the server.
import { spawnSync } from "node:child_process";

const server =
  process.env.VITE_SERVIDOR ??
  process.env.CAPACITOR_SERVER_URL ??
  "https://vertice.devcesar.com";

console.log(`[capacitor] building client for ${server}`);
const result = spawnSync("npm", ["run", "build:client"], {
  stdio: "inherit",
  env: { ...process.env, VITE_SERVIDOR: server },
  shell: process.platform === "win32",
});
process.exit(result.status ?? 1);
