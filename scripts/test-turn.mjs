// Proves the configured TURN really relays.
//
// Climbing your combat boots without error is not enough: wrong credential, closed door or
// Wrong external address leaves the server standing and useless. Here the very WebRTC is
// required to use only relay — if candidate "relay" appears, the path really works.
//
// Requires a handy TURN. Without TURN_URL the test does not run and explains why.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { electronArgs } from "./electron-args.mjs";

const require = createRequire(new URL("../package.json", import.meta.url));
const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const port = process.env.PORT || "8511";

if (!process.env.TURN_URL && !process.env.ICE_SERVERS_JSON) {
  console.log(
    "Skipped: set TURN_URL/TURN_USER/TURN_PASSWORD (or ICE_SERVERS_JSON)\n" +
      "to prove TURN. E.g.: VERTICE_HOST=... TURN_PASSWORD=... docker compose up -d",
  );
  process.exit(0);
}

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const server = spawn(process.execPath, [join(projectRoot, "server", "server.js")], {
  cwd: projectRoot,
  env: { ...env, PORT: port },
  detached: true,
  stdio: "ignore",
});
await new Promise((r) => setTimeout(r, 1500));

const window = spawn(require("electron"), electronArgs([join(projectRoot, "scripts", "listener")]), {
  env: {
    ...env,
    VERTICE_URL: `http://localhost:${port}`,
    VERTICE_MEASURE: "measure-turn.js",
  },
  stdio: ["ignore", "pipe", "pipe"],
});
let output = "";
window.stdout.on("data", (c) => (output += c));
window.stderr.on("data", (c) => (output += c));
await new Promise((r) => window.on("exit", r));

try {
  process.kill(-server.pid, "SIGKILL");
} catch {
  server.kill("SIGKILL");
}

const line = output.split("\n").find((l) => l.includes("LISTENER "));
const r = line ? JSON.parse(line.split("LISTENER ")[1]) : null;
console.log("\n" + JSON.stringify(r, null, 2));

if (!r || r.erro) {
  console.error(`\nFailed: ${r?.erro ?? "the measurement did not happen"}`);
  console.error(output.slice(-1500));
  process.exit(1);
}

const checks = [
  ["the server delivers TURN to the client", r.temTurnNaConfiguracao === true],
  ["WebRTC can allocate a relay", r.relays > 0],
  ["and no ICE error was left hanging", r.erros.length === 0],
];

let failures = 0;
for (const [name, ok] of checks) {
  console.log(`${ok ? "  ok  " : " FAIL"} ${name}`);
  if (!ok) failures += 1;
}
console.log(`\n${checks.length - failures}/${checks.length} checks passed.`);
process.exit(failures ? 1 : 0);
