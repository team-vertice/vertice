// First run on Linux: the app asks the server before connecting, save the choice and start
// using it.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { createConnection } from "node:net";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));

// Any site that responds 200 and doesn't speak the Vértice protocol: it was as soon as someone
// pasted a streaming address and was left with no way out.
const portaDoImpostor = Number(process.env.VERTICE_PORTA_IMPOSTOR || 8412);
const impostor = createServer((_requisicao, resposta) => {
  resposta.writeHead(200, { "Content-Type": "text/html" });
  resposta.end("<html><body>não sou o Vértice</body></html>");
});
await new Promise((resolve) => impostor.listen(portaDoImpostor, resolve));
const porta = process.env.PORT || "8195";
const url = `http://localhost:${porta}`;
// Own userData: so the test sees a genuinely fresh installation.
const dadosDoUsuario = "/tmp/vertice-setup-teste";
rmSync(dadosDoUsuario, { recursive: true, force: true });

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
delete env.VERTICE_SERVER;

const servidor = spawn(process.execPath, [join(projectRoot, "server", "server.js")], {
  cwd: projectRoot,
  env: { ...env, PORT: porta },
  detached: true,
  stdio: "ignore",
});

const portaAberta = () =>
  new Promise((resolve) => {
    const socket = createConnection({ host: "127.0.0.1", port: Number(porta) });
    socket.once("connect", () => (socket.destroy(), resolve(true)));
    socket.once("error", () => (socket.destroy(), resolve(false)));
  });

const prazo = Date.now() + 15000;
while (!(await portaAberta())) {
  if (Date.now() > prazo) {
    console.error("Falhou: o servidor não subiu.");
    impostor.close();
  process.exit(1);
  }
  await new Promise((resolve) => setTimeout(resolve, 200));
}

const app = spawn(
  process.execPath,
  [
    join(projectRoot, "scripts", "launch.mjs"),
    "--no-dev",
    `--user-data-dir=${dadosDoUsuario}`,
  ],
  {
    cwd: projectRoot,
    env: {
      ...env,
      VERTICE_SETUP_SCRIPT: join(projectRoot, "scripts", "drive-setup.js"),
      VERTICE_SETUP_URL: url,
      VERTICE_IMPOSTOR: `http://localhost:${portaDoImpostor}`,
      VERTICE_TEST_SCRIPT: join(projectRoot, "scripts", "drive-hosted.js"),
    },
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  },
);

let saida = "";
app.stdout.on("data", (chunk) => {
  saida += chunk.toString();
  process.stdout.write(chunk);
});
app.stderr.on("data", (chunk) => (saida += chunk.toString()));

function matar(processo) {
  try {
    process.kill(-processo.pid, "SIGKILL");
  } catch {
    processo.kill("SIGKILL");
  }
}

const limite = setTimeout(() => {
  console.error("Falhou: o app não respondeu a tempo.");
  matar(app);
  matar(servidor);
  impostor.close();
  process.exit(1);
  // The screen does four network checks before accepting the address, and each one can wait
  // until the handshake is over; the deadline covers this with slack, otherwise the test fails
  // due to impatience and not due to a defect.
}, 240000);

app.on("exit", () => {
  clearTimeout(limite);
  matar(servidor);

  const linhaSetup = saida.split("\n").find((l) => l.includes("SETUP "));
  const setup = linhaSetup ? JSON.parse(linhaSetup.split("SETUP ")[1]) : null;
  const linhaApp = saida.split("\n").find((l) => l.includes("RESULTADO "));
  const resultado = linhaApp ? JSON.parse(linhaApp.split("RESULTADO ")[1]) : null;
  const file = join(dadosDoUsuario, "config.json");
  const gravado = existsSync(file)
    ? JSON.parse(readFileSync(file, "utf8"))
    : null;

  console.log("\n" + JSON.stringify({ setup, resultado, gravado }, null, 2));

  const checagens = [
    ["a tela de primeira execução apareceu", Boolean(setup)],
    ["endereço inválido é recusado", setup?.recusouInvalido === true],
    ["campo vazio é recusado", setup?.recusouVazio === true],
    ["site que não é Vértice é recusado, dizendo o motivo",
      /não é um servidor Vértice/.test(setup?.recusouImpostor ?? "")],
    ["endereço sem ninguém atendendo é recusado",
      /Nada está atendendo/.test(setup?.recusouEnderecoMorto ?? "")],
    ["e a tela continua aberta para corrigir", setup?.telaContinuaAberta === true],
    ["a escolha foi gravada na configuração", gravado?.server === url],
    ["o app conectou no servidor escolhido", resultado?.origem === url],
    ["entrou na sala pelo servidor escolhido", resultado?.sala === "PATIO"],
    ["a ponte de captura seguiu funcionando", resultado?.ponteFunciona === true],
  ];
  let failures = 0;
  for (const [nome, ok] of checagens) {
    console.log(`${ok ? "  ok  " : " FALHA"} ${nome}`);
    if (!ok) failures += 1;
  }
  console.log(`\n${checagens.length - failures}/${checagens.length} verificações passaram.`);
  impostor.close();
  process.exit(failures ? 1 : 0);
});
