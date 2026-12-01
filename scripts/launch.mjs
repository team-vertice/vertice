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
      "Electron binary missing.",
      "",
      "With pnpm, the Electron installation must be approved:",
      "  pnpm approve-builds electron   # or allowBuilds.electron: true in pnpm-workspace.yaml",
      "  pnpm rebuild electron",
      "",
      "With npm or yarn, just reinstall the dependencies:",
      `  rm -rf ${join(projectRoot, "node_modules", "electron")} && npm install`,
    ].join("\n"),
  );
  process.exit(1);
}

const env = { ...process.env };
if (process.platform === "win32" && !existsSync(join(projectRoot, "desktop", "Vertice Audio.exe"))) {
  try {
    execFileSync(process.execPath, [join(projectRoot, "scripts", "build-process-loopback.mjs")], {
      cwd: projectRoot,
      stdio: "inherit",
    });
  } catch (error) {
    console.warn(`[vertice] per-process WASAPI capture unavailable: ${error.message}`);
  }
}
// Without this, Electron starts as Node and no windows open.
delete env.ELECTRON_RUN_AS_NODE;

// E2E scripts run under Xvfb. Enumerating windows through the Linux portal can
// hang there; the tests only need a screen, and a slow portal deserves more
// than the production 8s timeout. Both can still be overridden by the caller.
if (env.VERTICE_TEST_SCRIPT) {
  env.VERTICE_TEST_SCREEN_ONLY ??= "1";
  env.VERTICE_TEST_SCREEN_TIMEOUT_MS ??= "20000";
}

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
  console.error(`Could not start Electron: ${error.message}`);
  process.exit(1);
});
child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 0);
});
