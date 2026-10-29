// Rooms with password, through the real interface: a client creates the protected room and
// another tries to enter. Code alone cannot open the door.
import { spawn } from "node:child_process";
import { rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const porta = process.env.PORT || "8290";
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const cliente = (name, extra, roteiro) => {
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

const matar = (processo) => {
  if (!processo) return;
  try {
    process.kill(-processo.pid, "SIGKILL");
  } catch {
    processo.kill("SIGKILL");
  }
};

const dono = cliente("dono", { PORT: porta }, "drive-sala-com-password.js");
let visita = null;
const matarTudo = () => {
  matar(dono);
  matar(visita);
};
let saidaDono = "";
dono.stdout.on("data", (c) => (saidaDono += c));
dono.stderr.on("data", (c) => (saidaDono += c));

const achar = (text) =>
  text.split("\n").find((linha) => linha.includes("RESULTADO "));

// The requested port may be busy — the app then chooses another one and announces which one.
// Pointing the visitor to the supposed port resulted in a connection being refused.
const prazoDoDono = Date.now() + 90000;
let endereco = null;
while (Date.now() < prazoDoDono && !endereco) {
  endereco = saidaDono.match(/servidor em (http:\/\/\S+)/)?.[1] ?? null;
  await new Promise((r) => setTimeout(r, 300));
}
if (!endereco) {
  console.error("Falhou: o dono não anunciou o endereço do servidor.");
  console.error(saidaDono.slice(-1500));
  matarTudo();
  process.exit(1);
}
// Wait for him to create the room and enter it before releasing the visitor.
const prazoDaSala = Date.now() + 60000;
while (Date.now() < prazoDaSala && !saidaDono.includes("DONO "))
  await new Promise((r) => setTimeout(r, 300));

visita = cliente("visita", { VERTICE_SERVER: endereco }, "drive-entra-com-password.js");
let saidaVisita = "";
visita.stdout.on("data", (c) => (saidaVisita += c));
visita.stderr.on("data", (c) => (saidaVisita += c));

const prazo = Date.now() + 150000;
while (Date.now() < prazo && !achar(saidaVisita))
  await new Promise((r) => setTimeout(r, 400));

matarTudo();

const linhaDoDono = saidaDono.split("\n").find((l) => l.includes("DONO "));
const d = linhaDoDono ? JSON.parse(linhaDoDono.split("DONO ")[1]) : null;
const v = achar(saidaVisita)
  ? JSON.parse(achar(saidaVisita).split("RESULTADO ")[1])
  : null;
console.log("\n" + JSON.stringify({ dono: d, visita: v }, null, 2));

if (!v) {
  console.error("\nFalhou: o visitante não chegou a relatar nada.");
  console.error("\n--- saída do visitante ---\n" + saidaVisita.slice(-2000));
  process.exit(1);
}

const checagens = [
  ["a criação de sala abre um formulário", d?.modalDeCriacao === true],
  ["quem cria a sala com senha entra nela", d?.entrouNaSalaCriada === true],
  ["a sala aparece com cadeado para quem a criou", d?.cadeadoNaLista === true],
  ["e com cadeado para os outros também", v?.viuCadeado === true],
  ["clicar numa sala com senha pede a senha", v?.pediuSenha === true],
  ["o código sozinho não entra", v?.entrouSemSenha === false],
  ["senha errada é recusada com aviso", v?.avisouSenhaErrada === true],
  ["e quem errou continua fora da sala", v?.continuaDeFora === true],
  ["a senha certa entra", v?.entrouComSenhaCerta === true],
  ["e o pedido de senha sai da frente", v?.modalFechou === true],
];

let falhas = 0;
for (const [nome, ok] of checagens) {
  console.log(`${ok ? "  ok  " : " FALHA"} ${nome}`);
  if (!ok) falhas += 1;
}
console.log(`\n${checagens.length - falhas}/${checagens.length} verificações passaram.`);
process.exit(falhas ? 1 : 0);
