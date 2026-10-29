// Desktop app launcher under development.
//
// Existe por dois motivos:
// 1. terminais embutidos (VS Code, Cursor) exportam ELECTRON_RUN_AS_NODE=1 e
// this makes `electron.` run as pure Node, breaking with
//    "does not provide an export named 'BrowserWindow'";
// 2. when the Electron binary didn't download, the raw error doesn't tell you what to do.
import { execFileSync, spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { electronArgs } from "./electron-args.mjs";

const require = createRequire(import.meta.url);
const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));

function resolveElectron() {
  try {
    const binary = require("electron");
    if (typeof binary === "string" && existsSync(binary)) return binary;
  } catch (error) {
    if (error.code !== "MODULE_NOT_FOUND") console.error(error.message);
  }
  console.error(
    [
      "Binário do Electron ausente.",
      "",
      "Com pnpm, a instalação do Electron precisa estar aprovada:",
      "  pnpm approve-builds electron   # ou allowBuilds.electron: true em pnpm-workspace.yaml",
      "  pnpm rebuild electron",
      "",
      "Com npm ou yarn, basta reinstalar as dependências:",
      `  rm -rf ${join(projectRoot, "node_modules", "electron")} && npm install`,
    ].join("\n"),
  );
  process.exit(1);
}

const env = { ...process.env };
if (process.platform === "win32" && !existsSync(join(projectRoot, "desktop", "process-loopback.exe"))) {
  try {
    execFileSync(process.execPath, [join(projectRoot, "scripts", "build-process-loopback.mjs")], {
      cwd: projectRoot,
      stdio: "inherit",
    });
  } catch (error) {
    console.warn(`[vertice] captura WASAPI por processo indisponível: ${error.message}`);
  }
}
// Without this, Electron starts as Node and no windows open.
delete env.ELECTRON_RUN_AS_NODE;

const forwarded = process.argv.slice(2);
const dev = !forwarded.includes("--no-dev");
if (dev) env.NODE_ENV = env.NODE_ENV || "development";

const args = electronArgs([
  projectRoot,
  ...forwarded.filter((arg) => arg !== "--no-dev"),
]);
if (dev && !args.includes("--dev")) args.push("--dev");

const child = spawn(resolveElectron(), args, { stdio: "inherit", env });
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => child.kill(signal));
child.on("error", (error) => {
  console.error(`Não foi possível iniciar o Electron: ${error.message}`);
  process.exit(1);
});
child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 0);
});
