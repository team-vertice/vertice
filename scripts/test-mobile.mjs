// Interface fit on the phone, standing and lying down.
//
// The desktop app has a minimum window of 900x620, so these measurements only exist via the
// browser path — which is the same client, without the capture bridge.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { electronArgs } from "./electron-args.mjs";

const require = createRequire(new URL("../package.json", import.meta.url));
const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const port = process.env.PORT || "8480";
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const server = spawn(process.execPath, [join(projectRoot, "server", "server.js")], {
  cwd: projectRoot,
  env: { ...env, PORT: port },
  detached: true,
  stdio: "ignore",
});
await new Promise((r) => setTimeout(r, 1500));

// Standing and lying down: both have their own rules and break them in different ways.
const sizes = ["390x780", "780x390"];
const measurements = {};
const stopServer = () => {
  try {
    process.kill(-server.pid, "SIGKILL");
  } catch {
    server.kill("SIGKILL");
  }
};
for (const size of sizes) {
  const appWindow = spawn(require("electron"), electronArgs([join(projectRoot, "scripts", "listener")]), {
    env: {
      ...env,
      VERTICE_URL: `http://localhost:${port}`,
      VERTICE_SIZE: size,
      VERTICE_UA:
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36",
      VERTICE_MEASURE: "measure-mobile.js",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  appWindow.stdout.on("data", (c) => (output += c));
  appWindow.stderr.on("data", (c) => (output += c));
  const exited = await new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => {
      try {
        appWindow.kill("SIGKILL");
      } catch {
        /* already gone */
      }
      finish(false);
    }, 60000);
    appWindow.once("exit", () => finish(true));
  });
  if (!exited) {
    console.error(`Failed: mobile measurement ${size} timed out.`);
    stopServer();
    process.exit(1);
  }
  const line = output.split("\n").find((l) => l.includes("LISTENER "));
  measurements[size] = line ? JSON.parse(line.split("LISTENER ")[1]) : null;
}

stopServer();

console.log("\n" + JSON.stringify(measurements, null, 2));

// These are the controls that need to be within reach at any size: Without them, the person
// doesn't speak, doesn't shut up and doesn't leave the room.
const essentials = [
  "menu",
  "microphone",
  "deafen",
  "audioSettings",
  "camera",
  "leave",
  "account",
  "createRoom",
  "participants",
  "roomTitle",
  "mobileAction",
  "sidebar",
];

const checks = [];
for (const size of sizes) {
  const m = measurements[size];
  if (!m || m.error) {
    checks.push([`${size}: the measurement happened`, false]);
    continue;
  }
  for (const target of essentials)
    checks.push([
      `${size}: ${target} visible and inside the screen`,
      Boolean(m.measurements?.[target]?.visible && m.measurements[target].inside),
    ]);
  checks.push([
    `${size}: the audio panel fits on screen`,
    Boolean(m.measurements?.audioPanel?.visible && m.measurements.audioPanel.inside),
  ]);
  checks.push([`${size}: the screen button stays hidden on mobile`, m.screenHidden === true]);
  checks.push([`${size}: nothing overflows sideways`, m.horizontalScroll === false]);
  checks.push([
    `${size}: the page is not taller than the screen`,
    m.documentHeight <= m.viewport[1] + 1,
  ]);
}

let failures = 0;
for (const [name, ok] of checks) {
  console.log(`${ok ? "  ok  " : " FAIL"} ${name}`);
  if (!ok) failures += 1;
}
console.log(`\n${checks.length - failures}/${checks.length} checks passed.`);
process.exit(failures ? 1 : 0);
