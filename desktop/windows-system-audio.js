import { app } from "electron";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { release } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const currentDir = dirname(fileURLToPath(import.meta.url));
const requiredBuild = 20348;

export function createWindowsSystemAudio({ onFrame }) {
  let child = null;
  let buffer = Buffer.alloc(0);

  function executablePath() {
    return app.isPackaged
      ? join(process.resourcesPath, "app.asar.unpacked", "desktop", "process-loopback.exe")
      : join(currentDir, "process-loopback.exe");
  }

  function available() {
    if (!app.isPackaged && process.env.VERTICE_TEST_DISABLE_WASAPI === "1")
      return false;
    const build = Number(release().split(".")[2]);
    return build >= requiredBuild && existsSync(executablePath());
  }

  function stop() {
    const running = child;
    child = null;
    buffer = Buffer.alloc(0);
    if (running && !running.killed) running.kill();
  }

  function relay(chunk) {
    buffer = Buffer.concat([buffer, chunk]);
    let receivedFrame = false;
    while (buffer.length >= 4) {
      const frames = buffer.readUInt32LE(0);
      if (!frames || frames > 48000) {
        buffer = Buffer.alloc(0);
        return receivedFrame;
      }
      const bytes = frames * 4;
      if (buffer.length < bytes + 4) break;
      const pcm = buffer.subarray(4, bytes + 4);
      onFrame(new Uint8Array(pcm));
      buffer = buffer.subarray(bytes + 4);
      receivedFrame = true;
    }
    return receivedFrame;
  }

  async function start() {
    stop();
    if (!available())
      return {
        mode: "loopback-cancel",
        label: null,
        excludesSelf: false,
        error: `WASAPI process-loopback indisponível; usando loopback com mix-minus (Windows build ${requiredBuild}+ e helper necessários para exclusão na origem).`,
      };

    const childProcess = spawn(executablePath(), [String(process.pid)], {
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    child = childProcess;
    buffer = Buffer.alloc(0);

    return new Promise((resolve) => {
      let settled = false;
      const timer = setTimeout(() => finish(false, "WASAPI não entregou áudio a tempo."), 5000);
      const finish = (ok, error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (!ok) stop();
        resolve({
          mode: ok ? "process-loopback" : "loopback-cancel",
          label: null,
          excludesSelf: ok,
          ...(error ? { error } : {}),
        });
      };

      childProcess.stdout.on("data", (chunk) => {
        try {
          if (relay(chunk)) finish(true);
        } catch (error) {
          console.error("[vertice] não repassei o PCM do WASAPI:", error);
          finish(false, "Falha ao encaminhar o PCM do WASAPI.");
        }
      });
      childProcess.stderr.on("data", (chunk) => {
        console.error(`[vertice] WASAPI: ${chunk.toString().trim()}`);
      });
      childProcess.once("error", (error) => {
        console.error("[vertice] não iniciei a captura WASAPI:", error.message);
        finish(false, error.message);
      });
      childProcess.once("exit", (code) => {
        if (code && !settled)
          console.error(`[vertice] captura WASAPI terminou com código ${code}.`);
        finish(false, "A captura WASAPI foi encerrada antes de iniciar.");
      });
    });
  }

  return {
    systemAudioMode: () => (available() ? "process-loopback" : "loopback-cancel"),
    isAvailable: async () => true,
    canExcludeSelf: async () => available(),
    listOutputs: async () => [],
    diagnostico: () => ({
      modo: available() ? "exclusao" : "cancelamento",
      espelhados: [],
      ignorados: available() ? ["Vértice"] : [],
    }),
    start,
    stop,
    isRunning: () => Boolean(child && !child.killed),
  };
}