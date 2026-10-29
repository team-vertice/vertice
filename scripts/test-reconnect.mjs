import { spawn } from "node:child_process";
import { join } from "node:path";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const porta = "8270";
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const cliente = (name, extra, roteiro) =>
  spawn(process.execPath, [join(raiz, "scripts", "launch.mjs"), "--no-dev", `--user-data-dir=/tmp/vq-${name}`], {
    cwd: raiz, env: { ...env, ...extra, VERTICE_TEST_KEEPALIVE: "1", VERTICE_TEST_SCRIPT: join(raiz, "scripts", roteiro) },
    detached: true, stdio: ["ignore", "pipe", "pipe"] });
const a = cliente("a", { PORT: porta }, "drive-observe.js");
let sa = ""; a.stdout.on("data", (c) => (sa += c)); a.stderr.on("data", (c) => (sa += c));
const prazo = Date.now() + 90000;
while (!sa.includes("janela pronta")) { if (Date.now() > prazo) { console.error("A não abriu"); process.exit(1); } await new Promise((r) => setTimeout(r, 300)); }
await new Promise((r) => setTimeout(r, 5000));
const b = cliente("b", { VERTICE_SERVER: `http://localhost:${porta}` }, "drive-disconnect.js");
let sb = ""; b.stdout.on("data", (c) => (sb += c)); b.stderr.on("data", (c) => (sb += c));
const esperar = async (f, ms) => { const fim = Date.now() + ms; while (Date.now() < fim) { const v = f(); if (v) return v; await new Promise((r) => setTimeout(r, 300)); } return null; };
const lb = await esperar(() => sb.split("\n").find((l) => l.includes("RESULTADO ")), 150000);
const la = await esperar(() => sa.split("\n").find((l) => l.includes("RESULTADO ")), 60000);
const matar = (p) => { try { process.kill(-p.pid, "SIGKILL"); } catch {} };
matar(a); matar(b);
const queda = lb ? JSON.parse(lb.split("RESULTADO ")[1]) : null;
const observador = la ? JSON.parse(la.split("RESULTADO ")[1]) : null;
console.log("\n" + JSON.stringify({ queda, observador }, null, 2));

const checagens = [
  ["quem caiu mantém o participante", queda?.duranteQueda?.peers === 1],
  ["a chamada continua durante a queda", queda?.depois?.conexao === "connected"],
  // What matters is that the media remains the same, not a fixed number: how many trails exist
  // depends on what the other end published.
  ["as trilhas sobrevivem à queda",
    (queda?.antes?.tracks ?? 0) > 0 && queda?.depois?.tracks === queda?.antes?.tracks],
  ["volta para a mesma sala", queda?.depois?.sala === "PATIO"],
  ["o outro lado não vê ninguém sair", observador?.viuSair === false],
];
let falhas = 0;
for (const [nome, ok] of checagens) {
  console.log(`${ok ? "  ok  " : " FALHA"} ${nome}`);
  if (!ok) falhas += 1;
}
console.log(`\n${checagens.length - falhas}/${checagens.length} verificações passaram.`);
process.exit(falhas ? 1 : 0);
