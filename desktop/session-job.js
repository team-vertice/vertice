// Windows Job Object shared by the app and its helpers.
//
// `Vertice Session.exe` is a tiny native helper that owns a job created with
// KILL_ON_JOB_CLOSE. Every PID written to its stdin joins the job, so when the
// app exits — normally, by `taskkill`, or by the installer — the job is closed
// and Windows terminates the VPN agent and the system-audio helper with it.
// Without this, both used to survive the app and block updates.
//
// On other platforms this module does nothing: Linux already kills the process
// group on exit, and macOS has no equivalent job object.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const BINARY = "Vertice Session.exe";

export function createSessionJob({ app, log = () => {} }) {
  let child = null;
  let started = false;

  if (process.platform !== "win32")
    return { start: () => false, track: () => false, stop: () => {} };

  const executablePath = () =>
    [
      process.env.VERTICE_SESSION_PATH,
      app.isPackaged ? join(process.resourcesPath, "vpn", BINARY) : null,
      join(here, "vpn", "bin", "win32", BINARY),
    ]
      .filter(Boolean)
      .find((path) => existsSync(path)) ?? null;

  const start = () => {
    if (started) return true;
    const path = executablePath();
    if (!path) {
      log(`Job Object unavailable: ${BINARY} is missing`);
      return false;
    }
    const proc = spawn(path, [`--parent=${process.pid}`], {
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    child = proc;
    started = true;
    // The app going away is the normal exit path; a broken pipe only means
    // the helper is already gone.
    proc.stdin.on("error", () => {});
    proc.stdout.on("data", (chunk) => {
      for (const line of chunk.toString().split("\n")) {
        const text = line.trim();
        if (text) log(`job: ${text}`);
      }
    });
    proc.stderr.on("data", (chunk) => {
      const text = chunk.toString().trim();
      if (text) log(`job: ${text}`);
    });
    proc.once("error", (error) => {
      log(`Job Object failed to start: ${error.message}`);
      child = null;
      started = false;
    });
    proc.once("exit", (code) => {
      child = null;
      started = false;
      if (code) log(`Job Object exited with code ${code}; helpers are not grouped`);
    });
    return true;
  };

  // Returns false when the PID could not be handed to the job (the helper may
  // still be starting, or the session was not created), so callers never have
  // to care about it.
  const track = (pid) => {
    if (!Number.isInteger(pid) || pid <= 0) return false;
    if (!start()) return false;
    try {
      child.stdin.write(`${pid}\n`);
      return true;
    } catch {
      return false;
    }
  };

  const stop = () => {
    const running = child;
    child = null;
    started = false;
    if (!running) return;
    try {
      running.stdin.end();
    } catch {
      /* already closed */
    }
  };

  return { start, track, stop };
}
