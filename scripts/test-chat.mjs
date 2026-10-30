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
const porta = process.env.PORT || "8650";
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
// Test chat in a disposable folder: do not mix with the machine.
const dadosDoTeste = mkdtempSync(join(tmpdir(), "vertice-chat-e2e-"));

const matar = (p) => {
  try {
    process.kill(-p.pid, "SIGKILL");
  } catch {
    p.kill("SIGKILL");
  }
};

const anfitriao = spawn(
  process.execPath,
  [join(projectRoot, "scripts", "launch.mjs"), "--no-dev", "--user-data-dir=/tmp/vertice-teste-chat"],
  {
    cwd: projectRoot,
    env: {
      ...env,
      PORT: porta,
      VERTICE_CHAT_DADOS: dadosDoTeste,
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
let saidaA = "";
anfitriao.stdout.on("data", (c) => (saidaA += c));
anfitriao.stderr.on("data", (c) => (saidaA += c));

const prazo = Date.now() + 60000;
while (!saidaA.includes("window ready")) {
  if (Date.now() > prazo) {
    console.error("Failed: the host did not open.\n" + saidaA);
    matar(anfitriao);
    process.exit(1);
  }
  await new Promise((r) => setTimeout(r, 300));
}

const ouvinte = spawn(require("electron"), electronArgs([join(projectRoot, "scripts", "listener")]), {
  env: {
    ...env,
    VERTICE_URL: `http://localhost:${porta}`,
    VERTICE_MEASURE: "measure-chat.js",
    ...(process.env.VERTICE_SHOT ? { VERTICE_SHOT: process.env.VERTICE_SHOT } : {}),
  },
  detached: true,
  stdio: ["ignore", "pipe", "pipe"],
});
let saidaB = "";
ouvinte.stdout.on("data", (c) => (saidaB += c));
ouvinte.stderr.on("data", (c) => (saidaB += c));
const relogio = setTimeout(() => matar(ouvinte), 90000);

ouvinte.on("exit", () => {
  clearTimeout(relogio);
  const linhaA = saidaA.split("\n").find((l) => l.includes("RESULTADO "));
  const linhaB = saidaB.split("\n").find((l) => l.includes("LISTENER "));
  const a = linhaA ? JSON.parse(linhaA.split("RESULTADO ")[1]) : null;
  const b = linhaB ? JSON.parse(linhaB.split("LISTENER ")[1]) : null;
  matar(anfitriao);
  rmSync(dadosDoTeste, { recursive: true, force: true });
  console.log("host:", JSON.stringify(a));
  console.log("ouvinte:", JSON.stringify(b));
  const checagens = [
    ["the host sent text and an image", a?.itens >= 2],
    ["the listener saw unread messages with the drawer closed", b?.naoLidas >= 2],
    ["the text arrived", b?.texto === "olá do anfitrião"],
    ["the image loaded through the signed URL", b?.imagemCarregou === true],
    ["the pinned message appears to those in the room", b?.fixadoVisto === true],
    ["and is in the pinned tab", b?.abaDeFixados?.includes("olá do anfitrião")],
  ];
  let failures = 0;
  for (const [name, ok] of checagens) {
    console.log(`${ok ? "  ok  " : " FAIL"} ${name}`);
    if (!ok) failures += 1;
  }
  console.log(`${checagens.length - failures}/${checagens.length} checks passed.`);
  process.exit(failures ? 1 : 0);
});
