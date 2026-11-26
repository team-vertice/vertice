// Room chat, end-to-end: the host (desktop app) writes, attaches a image and fixed; the
// listener (browser path) receives everything across the room.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { electronArgs } from "./electron-args.mjs";

const require = createRequire(import.meta.url);
const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const port = process.env.PORT || "8650";
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
// Test chat in a disposable folder: do not mix with the machine.
const testDataDir = mkdtempSync(join(tmpdir(), "vertice-chat-e2e-"));

const kill = (p) => {
  try {
    process.kill(-p.pid, "SIGKILL");
  } catch {
    p.kill("SIGKILL");
  }
};

const host = spawn(
  process.execPath,
  [join(projectRoot, "scripts", "launch.mjs"), "--no-dev", "--user-data-dir=/tmp/vertice-teste-chat"],
  {
    cwd: projectRoot,
    env: {
      ...env,
      PORT: port,
      VERTICE_CHAT_DADOS: testDataDir,
      // With MinIO, a test-only prefix: the test bench is disposable, and the orphan cleanup
      // would delete the real files from the default prefix.
      VERTICE_CHAT_S3_PREFIXO: `teste-e2e-${Date.now()}/`,
      VERTICE_TEST_KEEPALIVE: "1",
      VERTICE_TEST_SCRIPT: join(projectRoot, "scripts", "drive-chat.js"),
    },
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  },
);
let hostOutput = "";
host.stdout.on("data", (c) => (hostOutput += c));
host.stderr.on("data", (c) => (hostOutput += c));

const deadline = Date.now() + 60000;
while (!hostOutput.includes("window ready")) {
  if (Date.now() > deadline) {
    console.error("Failed: the host did not open.\n" + hostOutput);
    kill(host);
    process.exit(1);
  }
  await new Promise((r) => setTimeout(r, 300));
}

const listener = spawn(require("electron"), electronArgs([join(projectRoot, "scripts", "listener")]), {
  env: {
    ...env,
    VERTICE_URL: `http://localhost:${port}`,
    VERTICE_MEASURE: "measure-chat.js",
    ...(process.env.VERTICE_SHOT ? { VERTICE_SHOT: process.env.VERTICE_SHOT } : {}),
  },
  detached: true,
  stdio: ["ignore", "pipe", "pipe"],
});
let listenerOutput = "";
listener.stdout.on("data", (c) => (listenerOutput += c));
listener.stderr.on("data", (c) => (listenerOutput += c));
const timer = setTimeout(() => kill(listener), 90000);

listener.on("exit", () => {
  clearTimeout(timer);
  const lineA = hostOutput.split("\n").find((l) => l.includes("RESULTADO "));
  const lineB = listenerOutput.split("\n").find((l) => l.includes("LISTENER "));
  const a = lineA ? JSON.parse(lineA.split("RESULTADO ")[1]) : null;
  const b = lineB ? JSON.parse(lineB.split("LISTENER ")[1]) : null;
  kill(host);
  rmSync(testDataDir, { recursive: true, force: true });
  console.log("host:", JSON.stringify(a));
  console.log("listener:", JSON.stringify(b));
  const checks = [
    ["the host sent text and an image", a?.items >= 2],
    ["the listener saw unread messages with the drawer closed", b?.unread >= 2],
    ["the text arrived", b?.text === "olá do anfitrião"],
    ["the image loaded through the signed URL", b?.imageLoaded === true],
    ["the pinned message appears to those in the room", b?.pinnedSeen === true],
    ["and is in the pinned tab", b?.pinnedTab?.includes("olá do anfitrião")],
  ];
  let failures = 0;
  for (const [name, ok] of checks) {
    console.log(`${ok ? "  ok  " : " FAIL"} ${name}`);
    if (!ok) failures += 1;
  }
  console.log(`${checks.length - failures}/${checks.length} checks passed.`);
  process.exit(failures ? 1 : 0);
});
