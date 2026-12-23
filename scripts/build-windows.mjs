// Windows installer. On Linux/macOS electron-builder needs Wine
// to run the NSIS compiler; without it the build fails midway and leaves a
// truncated .exe that looks ready but installs nothing.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));

// The installer embeds client/dist: the embedded server serves it for both the
// web client and the persistent shell (sidebar/rail). Packaging without it
// produces an app that opens on the server's "Not found" page.
for (const required of ["index.html", "shell.html"]) {
  if (!existsSync(join(projectRoot, "client", "dist", required))) {
    console.error(
      `[windows] client build missing client/dist/${required}. ` +
        "Run `npm run build:client` before packaging (pnpm build:windows does it).",
    );
    process.exit(1);
  }
}

if (process.platform !== "win32") {
  try {
    const versao = execFileSync("wine", ["--version"], {
      encoding: "utf8",
    }).trim();
    console.log(`Using ${versao} to build the installer.`);
  } catch {
    console.error(
      [
        "Wine not found — it is required to build the .exe outside Windows.",
        "",
        "  Debian/Ubuntu:  sudo apt install wine",
        "  Fedora:         sudo dnf install wine",
        "  Arch:           sudo pacman -S wine",
        "",
        "Alternatively, run `pnpm build:windows` on a Windows machine.",
      ].join("\n"),
    );
    process.exit(1);
  }
}

execFileSync(
  process.execPath,
  [join(projectRoot, "scripts", "build-process-loopback.mjs")],
  {
    cwd: projectRoot,
    stdio: "inherit",
  },
);

// A truncated .exe from a previous attempt is more confusing than helpful.
const { version, build } = JSON.parse(
  readFileSync(join(projectRoot, "package.json"), "utf8"),
);
const target = join(
  projectRoot,
  "dist",
  `${build?.productName || "Vertice"}-Setup-${version}.exe`,
);
if (existsSync(target)) rmSync(target);

const comando =
  process.platform === "win32"
    ? process.execPath
    : join(projectRoot, "node_modules", ".bin", "electron-builder");
const argumentos =
  process.platform === "win32"
    ? [
        join(projectRoot, "node_modules", "electron-builder", "cli.js"),
        "--win",
        "--publish",
        "never",
        ...process.argv.slice(2),
      ]
    : ["--win", "--publish", "never", ...process.argv.slice(2)];
const result = spawnSync(comando, argumentos, {
  cwd: projectRoot,
  stdio: "inherit",
});
process.exit(result.status ?? 1);
