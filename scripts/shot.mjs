// Captures the interface in both app window sizes, to check layout without having to open
// everything by hand.
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const outDir = process.env.SHOT_DIR || join(projectRoot, "dist", "capturas");
mkdirSync(outDir, { recursive: true });

const driver =
  process.argv[2] === "--share" ? "drive-share.js" : "drive-ui.js";

const child = spawn(
  process.execPath,
  [
    join(projectRoot, "scripts", "launch.mjs"),
    "--no-dev",
    // Own userData: without this, the test would inherit the server configured on the machine.
    "--user-data-dir=/tmp/vertice-teste-shot",
  ],
  {
    cwd: projectRoot,
    env: {
      ...process.env,
      PORT: process.env.PORT || "0",
      VERTICE_TEST_SCRIPT: join(projectRoot, "scripts", driver),
      VERTICE_SHOT: outDir,
      VERTICE_SHOT_SIZES: process.env.SHOT_SIZES || "1280x820,900x620",
    },
    stdio: "inherit",
  },
);
child.on("exit", (code) => {
  console.log(`\nCapturas em ${outDir}`);
  process.exit(code ?? 0);
});
