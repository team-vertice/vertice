// Runs one shard of the end-to-end suite. The CI matrix uses the five shards
// below to split the 22 Electron scripts into balanced jobs; `pnpm test:e2e`
// keeps running everything sequentially for local development.
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));

const shards = {
  1: [
    ["scripts/test-controls.mjs"],
    ["scripts/test-turn.mjs"],
  ],
  2: [
    ["scripts/test-voice.mjs"],
    ["scripts/test-speech.mjs"],
    ["scripts/test-sounds.mjs"],
  ],
  3: [
    ["scripts/test-mobile.mjs"],
    ["scripts/test-echo.mjs", { VERTICE_SEM_PWLINK: "1" }],
    ["scripts/test-effects.mjs"],
  ],
  4: [
    ["scripts/test-reconnect.mjs"],
    ["scripts/test-echo.mjs"],
    ["scripts/test-return.mjs"],
    ["scripts/test-return.mjs", { VERTICE_SEM_PWLINK: "1" }],
    ["scripts/test-hosted.mjs"],
  ],
  5: [
    ["scripts/test-signaling.mjs"],
    ["scripts/test-rooms.mjs"],
    ["scripts/test-call.mjs"],
    ["scripts/test-audio.mjs"],
    ["scripts/test-theme-local.mjs"],
    ["scripts/test-heartbeat.mjs"],
    ["scripts/test-deeplink.mjs"],
    ["scripts/test-setup.mjs"],
    // Last: screen sweep changes audio settings and is killed with SIGKILL, so it
    // must not leave PulseAudio modules for audio tests that come after it.
    ["scripts/test-sweep.mjs"],
  ],
};

const shard = process.argv[2];
const steps = shards[shard];
if (!steps) {
  console.error(`Unknown E2E shard: ${shard ?? "(missing)"}. Use 1 to ${Object.keys(shards).length}.`);
  process.exit(2);
}

const run = (args, extraEnv = {}) =>
  new Promise((resolve) => {
    const child = spawn(process.execPath, args, {
      cwd: projectRoot,
      env: { ...process.env, ...extraEnv },
      stdio: "inherit",
    });
    child.on("error", (error) => {
      console.error(`Failed to start ${args[0]}: ${error.message}`);
      resolve(1);
    });
    child.on("exit", (code, signal) => {
      if (signal) console.error(`${args[0]} ended with signal ${signal}`);
      resolve(code ?? 1);
    });
  });

console.log(`E2E shard ${shard}: ${steps.map(([script]) => script).join(", ")}`);
for (const [script, extraEnv] of steps) {
  let code = await run([join(projectRoot, script)], extraEnv);
  if (code !== 0) {
    console.log(
      `E2E retry: ${script} failed (code ${code}); trying once more...`,
    );
    code = await run([join(projectRoot, script)], extraEnv);
  }
  if (code !== 0) process.exit(code);
}
