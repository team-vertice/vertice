import { spawn } from "node:child_process";
import { join } from "node:path";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const port =
  process.env.PORT || String(8300 + Math.floor(Math.random() * 500));
const dataDir = mkdtempSync(join(tmpdir(), "vertice-e2e-reconnect-"));
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const client = (name, extra, script) => {
  const userData = `/tmp/vq-${name}`;
  rmSync(userData, { recursive: true, force: true });
  return spawn(
    process.execPath,
    [join(root, "scripts", "launch.mjs"), "--no-dev", `--user-data-dir=${userData}`],
    {
      cwd: root,
      env: {
        ...env,
        ...extra,
        VERTICE_TEST_KEEPALIVE: "1",
        VERTICE_TEST_SCRIPT: join(root, "scripts", script),
      },
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
};
const a = client(
  "a",
  { PORT: port, VERTICE_CHAT_DADOS: dataDir },
  "drive-observe.js",
);
let outputA = ""; a.stdout.on("data", (c) => (outputA += c)); a.stderr.on("data", (c) => (outputA += c));
const deadline = Date.now() + 90000;
let address = null;
while (Date.now() < deadline && !address) {
  address = outputA.match(/server at (http:\/\/\S+)/)?.[1] ?? null;
  if (!address) await new Promise((r) => setTimeout(r, 300));
}
if (!address) {
  console.error("A did not start a server.");
  console.error(outputA.slice(-2000));
  try { process.kill(-a.pid, "SIGKILL"); } catch {}
  process.exit(1);
}
await new Promise((r) => setTimeout(r, 5000));
const b = client("b", { VERTICE_SERVER: address }, "drive-disconnect.js");
let outputB = ""; b.stdout.on("data", (c) => (outputB += c)); b.stderr.on("data", (c) => (outputB += c));
const waitFor = async (f, ms) => { const endTime = Date.now() + ms; while (Date.now() < endTime) { const v = f(); if (v) return v; await new Promise((r) => setTimeout(r, 300)); } return null; };
const lb = await waitFor(() => outputB.split("\n").find((l) => l.includes("RESULT ")), 150000);
const la = await waitFor(() => outputA.split("\n").find((l) => l.includes("RESULT ")), 60000);
const kill = (p) => { try { process.kill(-p.pid, "SIGKILL"); } catch {} };
kill(a); kill(b);
const drop = lb ? JSON.parse(lb.split("RESULT ")[1]) : null;
const observer = la ? JSON.parse(la.split("RESULT ")[1]) : null;
console.log("\n" + JSON.stringify({ drop: drop, observer }, null, 2));

const checks = [
  ["whoever dropped keeps the participant", drop?.duringDrop?.peers === 1],
  ["the call continues during the drop", drop?.after?.connection === "connected"],
  // What matters is that the media remains the same, not a fixed number: how many trails exist
  // depends on what the other end published.
  ["tracks survive the drop",
    (drop?.before?.tracks ?? 0) > 0 && drop?.after?.tracks === drop?.before?.tracks],
  ["returns to the same room", drop?.after?.room === "PATIO"],
  ["the other side does not see anyone leave", observer?.sawLeave === false],
];
let failures = 0;
for (const [name, ok] of checks) {
  console.log(`${ok ? "  ok  " : " FAIL"} ${name}`);
  if (!ok) failures += 1;
}
console.log(`\n${checks.length - failures}/${checks.length} checks passed.`);
rmSync(dataDir, { recursive: true, force: true });
process.exit(failures ? 1 : 0);
