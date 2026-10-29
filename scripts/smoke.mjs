// Smoke test: launch the desktop app for real, check if the server internal responded and if
// the window loaded, it closes by itself. Needs a display (use `xvfb-run -a pnpm smoke` in
// CI).
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const timeoutMs = Number(process.env.SMOKE_TIMEOUT || 60000);

const child = spawn(
  process.execPath,
  [
    join(projectRoot, "scripts", "launch.mjs"),
    "--no-dev",
    // Own userData: without this, the test would inherit the server configured on the machine.
    "--user-data-dir=/tmp/vertice-teste-smoke",
  ],
  {
    cwd: projectRoot,
    env: { ...process.env, VERTICE_SMOKE: "1", PORT: process.env.PORT || "0" },
    stdio: ["ignore", "pipe", "pipe"],
  },
);

let output = "";
const collect = (chunk) => {
  const text = chunk.toString();
  output += text;
  process.stdout.write(text);
};
child.stdout.on("data", collect);
child.stderr.on("data", collect);

const timer = setTimeout(() => {
  console.error(`\nFalhou: o app não ficou pronto em ${timeoutMs}ms.`);
  child.kill("SIGKILL");
  process.exitCode = 1;
}, timeoutMs);

child.on("exit", (code) => {
  clearTimeout(timer);
  const started = /\[vertice\] servidor em /.test(output);
  const loaded = output.includes("[vertice] janela pronta");
  if (code === 0 && started && loaded) {
    console.log("\nOK: servidor interno subiu e a janela carregou.");
    process.exitCode = 0;
    return;
  }
  console.error(
    `\nFalhou: saída ${code}, servidor ${started ? "ok" : "não subiu"}, janela ${loaded ? "ok" : "não carregou"}.`,
  );
  process.exitCode = 1;
});
