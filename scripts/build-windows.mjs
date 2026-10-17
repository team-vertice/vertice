// Instalador do Windows. Em Linux/macOS o electron-builder precisa do Wine
// para rodar o compilador NSIS; sem ele a build falha no meio e deixa um .exe
// truncado, que parece pronto mas não instala nada.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));

if (process.platform !== "win32") {
  try {
    const versao = execFileSync("wine", ["--version"], {
      encoding: "utf8",
    }).trim();
    console.log(`Usando ${versao} para montar o instalador.`);
  } catch {
    console.error(
      [
        "Wine não encontrado — ele é necessário para gerar o .exe fora do Windows.",
        "",
        "  Debian/Ubuntu:  sudo apt install wine",
        "  Fedora:         sudo dnf install wine",
        "  Arch:           sudo pacman -S wine",
        "",
        "Como alternativa, rode `pnpm build:windows` em uma máquina Windows.",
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

// Um .exe truncado de uma tentativa anterior confunde mais do que ajuda.
const { version, build } = JSON.parse(
  readFileSync(join(projectRoot, "package.json"), "utf8"),
);
const alvo = join(
  projectRoot,
  "dist",
  `${build?.productName || "Vertice"}-Setup-${version}.exe`,
);
if (existsSync(alvo)) rmSync(alvo);

const comando =
  process.platform === "win32"
    ? process.execPath
    : join(projectRoot, "node_modules", ".bin", "electron-builder");
const argumentos =
  process.platform === "win32"
    ? [
        join(projectRoot, "node_modules", "electron-builder", "cli.js"),
        "--win",
        ...process.argv.slice(2),
      ]
    : ["--win", ...process.argv.slice(2)];
const resultado = spawnSync(comando, argumentos, {
  cwd: projectRoot,
  stdio: "inherit",
});
process.exit(resultado.status ?? 1);
