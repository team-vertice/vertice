import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
if (process.platform !== "win32") {
  console.log("The WASAPI helper is only compiled on Windows.");
  process.exit(0);
}

const windir = process.env.WINDIR || "C:\\Windows";
const compiladores = [
  join(windir, "Microsoft.NET", "Framework64", "v4.0.30319", "csc.exe"),
  join(windir, "Microsoft.NET", "Framework", "v4.0.30319", "csc.exe"),
];
const compilador = compiladores.find((candidato) => existsSync(candidato));
if (!compilador)
  throw new Error("Could not find csc.exe to compile the WASAPI capture.");

execFileSync(
  compilador,
  [
    "/nologo",
    "/optimize+",
    "/target:exe",
    "/platform:anycpu",
    `/out:${join(projectRoot, "desktop", "process-loopback.exe")}`,
    join(projectRoot, "desktop", "process-loopback.cs"),
  ],
  { cwd: projectRoot, stdio: "inherit" },
);
console.log("WASAPI helper compiled with exclusion for the Vértice process tree.");