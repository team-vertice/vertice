// Audible warnings: each event needs to be decoded, output through the same output
// conversation and silence when the user asks for silence.
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const app = spawn(
  process.execPath,
  [
    join(projectRoot, "scripts", "launch.mjs"),
    "--no-dev",
    "--user-data-dir=/tmp/vertice-teste-sons",
  ],
  {
    cwd: projectRoot,
    env: {
      ...env,
      PORT: "0",
      VERTICE_TEST_SCRIPT: join(projectRoot, "scripts", "drive-sounds.js"),
    },
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  },
);
let saida = "";
app.stdout.on("data", (c) => (saida += c));
app.stderr.on("data", (c) => (saida += c));

const limite = setTimeout(() => {
  console.error("Failed: the app did not respond.");
  try {
    process.kill(-app.pid, "SIGKILL");
  } catch {
    app.kill("SIGKILL");
  }
  process.exit(1);
}, 180000);

app.on("exit", () => {
  clearTimeout(limite);
  const linha = saida.split("\n").find((l) => l.includes("RESULTADO "));
  const r = linha ? JSON.parse(linha.split("RESULTADO ")[1]) : null;
  console.log("\n" + JSON.stringify(r, null, 2));

  const avisos = r?.avisos || {};
  const events = ["entrou", "saiu", "microfone", "surdez", "tela"];
  const checagens = [
    // Alternative names are tried on purpose; what matters is that the existing files decode —
    // one per event.
    ["os arquivos presentes decodificam",
      (r?.decodificados || []).filter((d) => !d.includes("falhou")).length >= 5],
    ...events.map((e) => [`"${e}" notice plays through the app output`, avisos[e] > 0.05]),
    ["becoming deaf plays the confirmation", (r?.confirmacaoDaSurdez ?? 0) > 0.01],
    ["when deaf, voices go silent but the app does not", r?.vozesComSurdez === 0 && (r?.masterComSurdez ?? 0) > 0],
    ["nothing plays with alerts off", (r?.desligado ?? 1) < 0.01],
  ];
  let failures = 0;
  for (const [name, ok] of checagens) {
    console.log(`${ok ? "  ok  " : " FAIL"} ${name}`);
    if (!ok) failures += 1;
  }
  console.log(`\n${checagens.length - failures}/${checagens.length} checks passed.`);
  process.exit(failures ? 1 : 0);
});
