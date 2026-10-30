// Screen-to-screen scanning: Opens everything the app has and crashes if any screen does not
// open or a JavaScript error appears along the way.
//
// The other tests check behavior; This ensures that nothing breaks open, close and reopen each
// part of the interface.
import { spawn } from "node:child_process";
import { rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const porta = process.env.PORT || "8430";
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

rmSync("/tmp/vertice-varredura", { recursive: true, force: true });
const app = spawn(
  process.execPath,
  [
    join(projectRoot, "scripts", "launch.mjs"),
    "--no-dev",
    "--user-data-dir=/tmp/vertice-varredura",
  ],
  {
    cwd: projectRoot,
    env: {
      ...env,
      PORT: porta,
      VERTICE_TEST_SCRIPT: join(projectRoot, "scripts", "drive-sweep.js"),
    },
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  },
);

let saida = "";
app.stdout.on("data", (c) => (saida += c));
app.stderr.on("data", (c) => (saida += c));

const prazo = Date.now() + 300000;
let linha = null;
while (Date.now() < prazo && !linha) {
  linha = saida.split("\n").find((l) => l.includes("RESULTADO "));
  await new Promise((r) => setTimeout(r, 400));
}
try {
  process.kill(-app.pid, "SIGKILL");
} catch {
  app.kill("SIGKILL");
}

if (!linha) {
  console.error("Failed: the sweep did not finish.");
  console.error(saida.slice(-2000));
  process.exit(1);
}

const r = JSON.parse(linha.split("RESULTADO ")[1]);
const puladas = r.telas.filter((screen) => screen.pulado);
const naoAbriram = r.telas.filter((screen) => !screen.abriu && !screen.pulado);
const morreu = r.telas.filter((screen) => !screen.appVivo);

console.log(`\n${r.telas.length} telas percorridas.`);
for (const screen of r.telas)
  console.log(
    `${screen.pulado ? " pulei" : screen.abriu && screen.appVivo ? "  ok  " : " FAIL"} ${screen.tela}`,
  );
if (puladas.length)
  console.log(
    `\nSkipped: ${puladas.map((screen) => screen.tela).join(", ")} — this machine has no microphone.`,
  );
if (r.erros.length) {
  console.log("\nErros registrados:");
  for (const error of r.erros) console.log(`  ${error}`);
}

const checagens = [
  ["all screens opened", naoAbriram.length === 0],
  ["the app stayed up the whole time", morreu.length === 0 && r.appVivo],
  ["no JavaScript error appeared", r.erros.length === 0],
];

let falhas = 0;
for (const [name, ok] of checagens) {
  console.log(`${ok ? "  ok  " : " FAIL"} ${name}`);
  if (!ok) falhas += 1;
}
console.log(`\n${checagens.length - falhas}/${checagens.length} checks passed.`);
process.exit(falhas ? 1 : 0);
