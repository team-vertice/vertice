// VS Code extension installer (.vsix) for the local themes repository.
// The extension version comes from its own manifest; release assets are named
// dist/vertice-themes-<version>.vsix.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const extensionDir = join(projectRoot, "extensions", "vertice-themes");
const manifest = JSON.parse(
  readFileSync(join(extensionDir, "package.json"), "utf8"),
);
const destination = join(projectRoot, "dist");
mkdirSync(destination, { recursive: true });

const output = join(destination, `${manifest.name}-${manifest.version}.vsix`);
rmSync(output, { force: true });
const npx = process.platform === "win32" ? "npx.cmd" : "npx";
execFileSync(
  npx,
  [
    "--yes",
    "@vscode/vsce@4.1.1",
    "package",
    "--allow-missing-repository",
    "--out",
    output,
  ],
  { cwd: extensionDir, stdio: "inherit" },
);
if (!existsSync(output))
  throw new Error(`VSIX was not created at ${output}`);
console.log(`Extension packaged at ${output}`);
