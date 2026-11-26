// Rooms with password, through the real interface: a client creates the protected room and
// another tries to enter. Code alone cannot open the door.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const port =
  process.env.PORT || String(8300 + Math.floor(Math.random() * 500));
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
// Disposable server data: a previous run leaving COFRE behind would make this test meaningless.
const dataDir = mkdtempSync(join(tmpdir(), "vertice-e2e-rooms-"));

const client = (name, extra, roteiro) => {
  // Clean state: the owner keeps the session password, and the remainder would mask the
  // Visitor password request.
  rmSync(`/tmp/vertice-rooms-${name}`, { recursive: true, force: true });
  return spawn(
    process.execPath,
    [
      join(projectRoot, "scripts", "launch.mjs"),
      "--no-dev",
      `--user-data-dir=/tmp/vertice-rooms-${name}`,
    ],
    {
      cwd: projectRoot,
      env: {
        ...env,
        ...extra,
        VERTICE_TEST_KEEPALIVE: "1",
        VERTICE_TEST_SCRIPT: join(projectRoot, "scripts", roteiro),
      },
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
};

const kill = (processo) => {
  if (!processo) return;
  try {
    process.kill(-processo.pid, "SIGKILL");
  } catch {
    processo.kill("SIGKILL");
  }
};

const owner = client(
  "owner",
  { PORT: port, VERTICE_CHAT_DADOS: dataDir },
  "drive-room-with-password.js",
);
let visitor = null;
const matarTudo = () => {
  kill(owner);
  kill(visitor);
};
let ownerOutput = "";
owner.stdout.on("data", (c) => (ownerOutput += c));
owner.stderr.on("data", (c) => (ownerOutput += c));

const findResult = (text) =>
  text.split("\n").find((line) => line.includes("RESULT "));

// The requested port may be busy — the app then chooses another one and announces which one.
// Pointing the visitor to the supposed port resulted in a connection being refused.
const ownerDeadline = Date.now() + 90000;
let address = null;
while (Date.now() < ownerDeadline && !address) {
  address = ownerOutput.match(/server at (http:\/\/\S+)/)?.[1] ?? null;
  await new Promise((r) => setTimeout(r, 300));
}
if (!address) {
  console.error("Failed: the owner did not announce the server address.");
  console.error(ownerOutput.slice(-1500));
  matarTudo();
  process.exit(1);
}
// Wait for him to create the room and enter it before releasing the visitor.
const roomDeadline = Date.now() + 60000;
while (Date.now() < roomDeadline && !ownerOutput.includes("OWNER "))
  await new Promise((r) => setTimeout(r, 300));

visitor = client("visitor", { VERTICE_SERVER: address }, "drive-join-with-password.js");
let visitorOutput = "";
visitor.stdout.on("data", (c) => (visitorOutput += c));
visitor.stderr.on("data", (c) => (visitorOutput += c));

const deadline = Date.now() + 150000;
while (Date.now() < deadline && !findResult(visitorOutput))
  await new Promise((r) => setTimeout(r, 400));

matarTudo();

const ownerLine = ownerOutput.split("\n").find((l) => l.includes("OWNER "));
const d = ownerLine ? JSON.parse(ownerLine.split("OWNER ")[1]) : null;
const v = findResult(visitorOutput)
  ? JSON.parse(findResult(visitorOutput).split("RESULT ")[1])
  : null;
console.log("\n" + JSON.stringify({ owner: d, visitor: v }, null, 2));

if (!v) {
  console.error("\nFailed: the guest did not report anything.");
  console.error("\n--- guest output ---\n" + visitorOutput.slice(-2000));
  process.exit(1);
}

const checks = [
  ["room creation opens a form", d?.creationModal === true],
  ["whoever creates the password-protected room joins it", d?.joinedCreatedRoom === true],
  ["the room appears with a lock for its creator", d?.lockInList === true],
  ["and with a lock for others too", v?.sawLock === true],
  ["clicking a password-protected room asks for the password", v?.askedPassword === true],
  ["the code alone does not join", v?.joinedWithoutPassword === false],
  ["a wrong password is rejected with a warning", v?.warnedWrongPassword === true],
  ["and whoever got it wrong stays out of the room", v?.stillOutside === true],
  ["the right password joins", v?.joinedWithCorrectPassword === true],
  ["and the password prompt goes away", v?.modalClosed === true],
];

let failures = 0;
for (const [name, ok] of checks) {
  console.log(`${ok ? "  ok  " : " FAIL"} ${name}`);
  if (!ok) failures += 1;
}
console.log(`\n${checks.length - failures}/${checks.length} checks passed.`);
rmSync(dataDir, { recursive: true, force: true });
process.exit(failures ? 1 : 0);
