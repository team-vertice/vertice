// Pacote do servidor para hospedagem: leva server/ e a build do cliente, que é
// tudo o que ele precisa. O desktop fica de fora de propósito.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const versao = JSON.parse(
  readFileSync(join(projectRoot, "package.json"), "utf8"),
).version;
// O servidor entrega client/dist; empacotar sem construir deixaria o pacote sem
// front-end (ou com uma build velha).
execFileSync("npm", ["run", "build:client"], { cwd: projectRoot, stdio: "inherit" });

const destino = join(projectRoot, "dist");
mkdirSync(destino, { recursive: true });

const arquivo = join(destino, `vertice-server-${versao}.tar.gz`);
execFileSync(
  "tar",
  [
    "--exclude=node_modules",
    "-czf",
    arquivo,
    "-C",
    projectRoot,
    // Só o que o servidor em execução usa. A árvore modular em server/ é sobra
    // de um refactor revertido: não tem o aperto de mão nem as salas com senha,
    // e o cliente novo recusaria a conexão com ela. Levá-la junto seria
    // entregar uma armadilha com o README mandando usá-la. O Dockerfile também
    // fica de fora: ele constrói o cliente a partir do código-fonte, que não
    // existe neste pacote.
    "server/server.js",
    "server/package.json",
    "client/dist",
  ],
  { stdio: "inherit" },
);

console.log(`\nServidor empacotado em ${arquivo}`);
console.log("Para publicar:");
console.log(`  scp ${arquivo} usuario@host:/opt/`);
console.log("  ssh usuario@host");
console.log(`  cd /opt && tar xzf vertice-server-${versao}.tar.gz`);
console.log("  cd server && npm install --omit=dev && node server.js");
