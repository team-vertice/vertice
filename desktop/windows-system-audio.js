import { app } from "electron";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { release } from "node:os";
import { translate } from "./i18n.js";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const currentDir = dirname(fileURLToPath(import.meta.url));
const requiredBuild = 20348;

export function createWindowsSystemAudio({ onFrame, onSpawn = () => {} }) {
  let child = null;
  let buffer = Buffer.alloc(0);

  function executablePath() {
    return app.isPackaged
      ? join(process.resourcesPath, "app.asar.unpacked", "desktop", "Vertice Audio.exe")
      : join(currentDir, "Vertice Audio.exe");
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
        error: translate("audio.processLoopbackUnavailable", {
          build: requiredBuild,
        }),
      };

    const childProcess = spawn(executablePath(), [String(process.pid)], {
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    child = childProcess;
    // Join the Windows Job Object: the app killing itself (or the installer
    // closing it) must not leave this capture helper behind.
    try {
      onSpawn(childProcess.pid);
    } catch {
      /* the job object is best effort */
    }
    buffer = Buffer.alloc(0);

    return new Promise((resolve) => {
      let settled = false;
      const timer = setTimeout(
        () => finish(false, translate("audio.timeout")),
        5000,
      );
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
          console.error("[vertice] did not forward the WASAPI PCM:", error);
          finish(false, translate("audio.pcm"));
        }
      });
      childProcess.stderr.on("data", (chunk) => {
        console.error(`[vertice] WASAPI: ${chunk.toString().trim()}`);
      });
      childProcess.once("error", (error) => {
        console.error("[vertice] did not start WASAPI capture:", error.message);
        finish(false, error.message);
      });
      childProcess.once("exit", (code) => {
        if (code && !settled)
          console.error(`[vertice] WASAPI capture ended with code ${code}.`);
        finish(false, translate("audio.stopped"));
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