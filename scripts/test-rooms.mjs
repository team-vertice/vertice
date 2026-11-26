// Rooms with password, through the real interface: a client creates the protected room and
// another tries to enter. Code alone cannot open the door.
import { spawn } from "node:child_process";
import { rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const port = process.env.PORT || "8290";
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const client = (name, extra, roteiro) => {
  // Clean state: the owner keeps the session password, and the remainder would mask the
  // Visitor password request.
  rmSync(`/tmp/vertice-salas-${name}`, { recursive: true, force: true });
  return spawn(
    process.execPath,
    [
      join(projectRoot, "scripts", "launch.mjs"),
      "--no-dev",
      `--user-data-dir=/tmp/vertice-salas-${name}`,
    ],
    {
      cwd: projectRoot,
      env: {
        ...env,
        ...extra,
        VERTICE_TEST_KEEPALIVE: "1",
        VERTICE_TEST_SCRIPT: join(projectRoot, "scripts", roteiro),
      },
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
};

const kill = (processo) => {
  if (!processo) return;
  try {
    process.kill(-processo.pid, "SIGKILL");
  } catch {
    processo.kill("SIGKILL");
  }
};

const owner = client("dono", { PORT: port }, "drive-room-with-password.js");
let visita = null;
const matarTudo = () => {
  kill(owner);
  kill(visita);
};
let saidaDono = "";
owner.stdout.on("data", (c) => (saidaDono += c));
owner.stderr.on("data", (c) => (saidaDono += c));

const achar = (text) =>
  text.split("\n").find((line) => line.includes("RESULTADO "));

// The requested port may be busy — the app then chooses another one and announces which one.
// Pointing the visitor to the supposed port resulted in a connection being refused.
const prazoDoDono = Date.now() + 90000;
let address = null;
while (Date.now() < prazoDoDono && !address) {
  address = saidaDono.match(/server at (http:\/\/\S+)/)?.[1] ?? null;
  await new Promise((r) => setTimeout(r, 300));
}
if (!address) {
  console.error("Failed: the owner did not announce the server address.");
  console.error(saidaDono.slice(-1500));
  matarTudo();
  process.exit(1);
}
// Wait for him to create the room and enter it before releasing the visitor.
const prazoDaSala = Date.now() + 60000;
while (Date.now() < prazoDaSala && !saidaDono.includes("OWNER "))
  await new Promise((r) => setTimeout(r, 300));

visita = client("visita", { VERTICE_SERVER: address }, "drive-join-with-password.js");
let saidaVisita = "";
visita.stdout.on("data", (c) => (saidaVisita += c));
visita.stderr.on("data", (c) => (saidaVisita += c));

const deadline = Date.now() + 150000;
while (Date.now() < deadline && !achar(saidaVisita))
  await new Promise((r) => setTimeout(r, 400));

matarTudo();

const linhaDoDono = saidaDono.split("\n").find((l) => l.includes("OWNER "));
const d = linhaDoDono ? JSON.parse(linhaDoDono.split("OWNER ")[1]) : null;
const v = achar(saidaVisita)
  ? JSON.parse(achar(saidaVisita).split("RESULTADO ")[1])
  : null;
console.log("\n" + JSON.stringify({ dono: d, visita: v }, null, 2));

if (!v) {
  console.error("\nFailed: the guest did not report anything.");
  console.error("\n--- guest output ---\n" + saidaVisita.slice(-2000));
  process.exit(1);
}

const checks = [
  ["room creation opens a form", d?.modalDeCriacao === true],
  ["whoever creates the password-protected room joins it", d?.entrouNaSalaCriada === true],
  ["the room appears with a lock for its creator", d?.cadeadoNaLista === true],
  ["and with a lock for others too", v?.viuCadeado === true],
  ["clicking a password-protected room asks for the password", v?.pediuSenha === true],
  ["the code alone does not join", v?.entrouSemSenha === false],
  ["a wrong password is rejected with a warning", v?.avisouSenhaErrada === true],
  ["and whoever got it wrong stays out of the room", v?.continuaDeFora === true],
  ["the right password joins", v?.entrouComSenhaCerta === true],
  ["and the password prompt goes away", v?.modalFechou === true],
];

let failures = 0;
for (const [name, ok] of checks) {
  console.log(`${ok ? "  ok  " : " FAIL"} ${name}`);
  if (!ok) failures += 1;
}
console.log(`\n${checks.length - failures}/${checks.length} checks passed.`);
process.exit(failures ? 1 : 0);
