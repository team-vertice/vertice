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
  console.error("Falhou: o app não respondeu.");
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
    ...events.map((e) => [`aviso de "${e}" sai pela saída do app`, avisos[e] > 0.05]),
    ["ficar surdo toca a confirmação", (r?.confirmacaoDaSurdez ?? 0) > 0.01],
    ["surdo, as vozes calam e o app não", r?.vozesComSurdez === 0 && (r?.masterComSurdez ?? 0) > 0],
    ["nada toca com o aviso desligado", (r?.desligado ?? 1) < 0.01],
  ];
  let failures = 0;
  for (const [nome, ok] of checagens) {
    console.log(`${ok ? "  ok  " : " FALHA"} ${nome}`);
    if (!ok) failures += 1;
  }
  console.log(`\n${checagens.length - failures}/${checagens.length} verificações passaram.`);
  process.exit(failures ? 1 : 0);
});
