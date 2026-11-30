// First run on Linux: the app asks the server before connecting, save the choice and start
// using it.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { createConnection } from "node:net";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));

// Any site that responds 200 and doesn't speak the Vértice protocol: it was as soon as someone
// pasted a streaming address and was left with no way out.
const impostorPort = Number(process.env.VERTICE_PORTA_IMPOSTOR || 8412);
const impostor = createServer((_requisicao, response) => {
  response.writeHead(200, { "Content-Type": "text/html" });
  response.end("<html><body>I am not Vértice</body></html>");
});
await new Promise((resolve) => impostor.listen(impostorPort, resolve));
const port = process.env.PORT || "8195";
const url = `http://localhost:${port}`;
// Own userData: so the test sees a genuinely fresh installation.
const userDataDir = "/tmp/vertice-setup-test";
rmSync(userDataDir, { recursive: true, force: true });

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
delete env.VERTICE_SERVER;

const server = spawn(process.execPath, [join(projectRoot, "server", "server.js")], {
  cwd: projectRoot,
  env: { ...env, PORT: port },
  detached: true,
  stdio: "ignore",
});

const portOpen = () =>
  new Promise((resolve) => {
    const socket = createConnection({ host: "127.0.0.1", port: Number(port) });
    socket.once("connect", () => (socket.destroy(), resolve(true)));
    socket.once("error", () => (socket.destroy(), resolve(false)));
  });

const deadline = Date.now() + 15000;
while (!(await portOpen())) {
  if (Date.now() > deadline) {
    console.error("Failed: the server did not start.");
    impostor.close();
  process.exit(1);
  }
  await new Promise((resolve) => setTimeout(resolve, 200));
}

const app = spawn(
  process.execPath,
  [
    join(projectRoot, "scripts", "launch.mjs"),
    "--no-dev",
    `--user-data-dir=${userDataDir}`,
  ],
  {
    cwd: projectRoot,
    env: {
      ...env,
      VERTICE_SETUP_SCRIPT: join(projectRoot, "scripts", "drive-setup.js"),
      VERTICE_SETUP_URL: url,
      VERTICE_IMPOSTOR: `http://localhost:${impostorPort}`,
      VERTICE_TEST_EMPTY_SCREENS: "1",
      VERTICE_TEST_SCRIPT: join(projectRoot, "scripts", "drive-hosted.js"),
    },
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  },
);

let output = "";
app.stdout.on("data", (chunk) => {
  output += chunk.toString();
  process.stdout.write(chunk);
});
app.stderr.on("data", (chunk) => (output += chunk.toString()));

function kill(process) {
  try {
    process.kill(-process.pid, "SIGKILL");
  } catch {
    process.kill("SIGKILL");
  }
}

const timeout = setTimeout(() => {
  console.error("Failed: the app did not respond in time.");
  kill(app);
  kill(server);
  impostor.close();
  process.exit(1);
  // The screen does four network checks before accepting the address, and each one can wait
  // until the handshake is over; the deadline covers this with slack, otherwise the test fails
  // due to impatience and not due to a defect.
}, 240000);

app.on("exit", () => {
  clearTimeout(timeout);
  kill(server);

  const setupLine = output.split("\n").find((l) => l.includes("SETUP "));
  const setup = setupLine ? JSON.parse(setupLine.split("SETUP ")[1]) : null;
  const appLine = output.split("\n").find((l) => l.includes("RESULT "));
  const result = appLine ? JSON.parse(appLine.split("RESULT ")[1]) : null;
  const file = join(userDataDir, "config.json");
  const savedConfig = existsSync(file)
    ? JSON.parse(readFileSync(file, "utf8"))
    : null;

  console.log("\n" + JSON.stringify({ setup, result, savedConfig }, null, 2));

  const checks = [
    ["the first-run screen appeared", Boolean(setup)],
    ["invalid address is rejected", setup?.rejectedInvalid === true],
    ["empty field is rejected", setup?.rejectedEmpty === true],
    ["a site that is not Vértice is rejected, stating the reason",
      /not a Vértice server/.test(setup?.rejectedImpostor ?? "")],
    ["an address with nobody listening is rejected",
      /Nothing is listening at/.test(setup?.rejectedDeadAddress ?? "")],
    ["and the screen stays open to fix it", setup?.screenStayedOpen === true],
    ["the choice was saved to the configuration", savedConfig?.server === url],
    ["the app connected to the chosen server", result?.origin === url],
    ["joined the room through the chosen server", result?.room === "PATIO"],
    ["the capture bridge kept working", result?.bridgeWorks === true],
  ];
  let failures = 0;
  for (const [name, ok] of checks) {
    console.log(`${ok ? "  ok  " : " FAIL"} ${name}`);
    if (!ok) failures += 1;
  }
  console.log(`\n${checks.length - failures}/${checks.length} checks passed.`);
  impostor.close();
  process.exit(failures ? 1 : 0);
});
