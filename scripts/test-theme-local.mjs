// Device themes survive account/server changes and embedded-server port
// changes. The library lives in userData, not in localStorage/IndexedDB, and
// its assets are served by the vertice-tema:// protocol.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const userData = mkdtempSync(join(tmpdir(), "vertice-theme-local-user-"));
const dataDir = mkdtempSync(join(tmpdir(), "vertice-theme-local-data-"));
const portA = 8300 + Math.floor(Math.random() * 300);
const portB = portA + 300;

function drive(port, script) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [
        join(projectRoot, "scripts", "launch.mjs"),
        "--no-dev",
        `--user-data-dir=${userData}`,
      ],
      {
        cwd: projectRoot,
        env: {
          ...process.env,
          PORT: String(port),
          VERTICE_CHAT_DADOS: dataDir,
          VERTICE_TEST_SCRIPT: join(projectRoot, "scripts", script),
        },
        detached: true,
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    const deadline = setTimeout(() => {
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {
        child.kill("SIGKILL");
      }
      reject(new Error(`timeout\n${output.slice(-3000)}`));
    }, 120000);
    child.on("exit", () => {
      clearTimeout(deadline);
      const line = output.split("\n").find((item) => item.includes("RESULT "));
      if (!line) {
        reject(new Error(`no result\n${output.slice(-3000)}`));
        return;
      }
      const serverUrl =
        /\[vertice\] server at (http:\/\/\S+)/.exec(output)?.[1] ?? null;
      resolve({ ...JSON.parse(line.split("RESULT ")[1]), serverUrl });
    });
  });
}

let failures = 0;
const checks = [];
const check = (name, passed) => {
  checks.push([name, Boolean(passed)]);
  if (!passed) failures += 1;
};

try {
  const first = await drive(portA, "drive-theme-create.js");
  console.log("first", JSON.stringify(first));
  check("the theme was created", first?.created === true);
  check("the image was served by the device protocol", first?.assetOk === true);

  const libraryFile = join(userData, "themes", "library.json");
  const library = existsSync(libraryFile)
    ? JSON.parse(readFileSync(libraryFile, "utf8"))
    : null;
  const saved = library?.themes?.find((theme) => theme.name === "Shared Theme");
  const assetId = saved?.background?.assetId;
  check("the theme lives in userData", Boolean(saved));
  check(
    "the image lives in the library asset folder",
    Boolean(assetId && existsSync(join(userData, "themes", "assets", assetId))),
  );

  const second = await drive(portB, "drive-theme-check.js");
  console.log("second", JSON.stringify(second));
  check("the server origin really changed", Boolean(first?.serverUrl && second?.serverUrl && first.serverUrl !== second.serverUrl));
  check("the theme is still there after changing the origin", second?.found === true);
  check(
    "the image is still served after changing the origin",
    second?.assetOk === true,
  );
} catch (error) {
  check(`the flow did not break (${error.message.split("\n")[0]})`, false);
} finally {
  for (const [name, passed] of checks)
    console.log(`${passed ? "  ok  " : " FAIL"} ${name}`);
  console.log(`\n${checks.length - failures}/${checks.length} checks passed.`);
  rmSync(userData, { recursive: true, force: true });
  rmSync(dataDir, { recursive: true, force: true });
  process.exit(failures ? 1 : 0);
}
