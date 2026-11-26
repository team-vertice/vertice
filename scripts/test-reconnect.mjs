import { spawn } from "node:child_process";
import { join } from "node:path";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const port = "8270";
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const client = (name, extra, roteiro) =>
  spawn(process.execPath, [join(raiz, "scripts", "launch.mjs"), "--no-dev", `--user-data-dir=/tmp/vq-${name}`], {
    cwd: raiz, env: { ...env, ...extra, VERTICE_TEST_KEEPALIVE: "1", VERTICE_TEST_SCRIPT: join(raiz, "scripts", roteiro) },
    detached: true, stdio: ["ignore", "pipe", "pipe"] });
const a = client("a", { PORT: port }, "drive-observe.js");
let sa = ""; a.stdout.on("data", (c) => (sa += c)); a.stderr.on("data", (c) => (sa += c));
const deadline = Date.now() + 90000;
while (!sa.includes("window ready")) { if (Date.now() > deadline) { console.error("A did not open"); process.exit(1); } await new Promise((r) => setTimeout(r, 300)); }
await new Promise((r) => setTimeout(r, 5000));
const b = client("b", { VERTICE_SERVER: `http://localhost:${port}` }, "drive-disconnect.js");
let sb = ""; b.stdout.on("data", (c) => (sb += c)); b.stderr.on("data", (c) => (sb += c));
const waitFor = async (f, ms) => { const endTime = Date.now() + ms; while (Date.now() < endTime) { const v = f(); if (v) return v; await new Promise((r) => setTimeout(r, 300)); } return null; };
const lb = await waitFor(() => sb.split("\n").find((l) => l.includes("RESULTADO ")), 150000);
const la = await waitFor(() => sa.split("\n").find((l) => l.includes("RESULTADO ")), 60000);
const kill = (p) => { try { process.kill(-p.pid, "SIGKILL"); } catch {} };
kill(a); kill(b);
const drop = lb ? JSON.parse(lb.split("RESULTADO ")[1]) : null;
const observador = la ? JSON.parse(la.split("RESULTADO ")[1]) : null;
console.log("\n" + JSON.stringify({ queda: drop, observador }, null, 2));

const checks = [
  ["whoever dropped keeps the participant", drop?.duranteQueda?.peers === 1],
  ["the call continues during the drop", drop?.depois?.conexao === "connected"],
  // What matters is that the media remains the same, not a fixed number: how many trails exist
  // depends on what the other end published.
  ["tracks survive the drop",
    (drop?.antes?.tracks ?? 0) > 0 && drop?.depois?.tracks === drop?.antes?.tracks],
  ["returns to the same room", drop?.depois?.sala === "PATIO"],
  ["the other side does not see anyone leave", observador?.viuSair === false],
];
let failures = 0;
for (const [name, ok] of checks) {
  console.log(`${ok ? "  ok  " : " FAIL"} ${name}`);
  if (!ok) failures += 1;
}
console.log(`\n${checks.length - failures}/${checks.length} checks passed.`);
process.exit(failures ? 1 : 0);
