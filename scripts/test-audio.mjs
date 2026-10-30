// End-to-end system audio test on Linux: Play a tone on the sink default, runs the app for
// real and checks that the level captured is not silence.
import { execFile, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const tone = process.env.SMOKE_TONE || "/tmp/vertice-tone.wav";

if (process.platform !== "linux") {
  console.log("Linux-specific test; on Windows the audio comes through loopback.");
  process.exit(0);
}

if (!existsSync(tone)) {
  const { writeFileSync } = await import("node:fs");
  const rate = 48000;
  const seconds = 8;
  const frames = rate * seconds;
  const data = Buffer.alloc(frames * 4);
  for (let i = 0; i < frames; i += 1) {
    const value = Math.round(18000 * Math.sin((2 * Math.PI * 440 * i) / rate));
    data.writeInt16LE(value, i * 4);
    data.writeInt16LE(value, i * 4 + 2);
  }
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(2, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 4, 28);
  header.writeUInt16LE(4, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  writeFileSync(tone, Buffer.concat([header, data]));
}

const player = spawn("bash", ["-c", `for i in 1 2 3 4 5; do paplay ${tone}; done`], {
  stdio: "ignore",
});

const app = spawn(
  process.execPath,
  [
    join(projectRoot, "scripts", "launch.mjs"),
    "--no-dev",
    // Own userData: without this, the test would inherit the server configured on the machine.
    "--user-data-dir=/tmp/vertice-teste-audio",
  ],
  {
    cwd: projectRoot,
    env: {
      ...process.env,
      PORT: "0",
      VERTICE_TEST_SCRIPT: join(projectRoot, "scripts", "drive-audio.js"),
    },
    stdio: ["ignore", "pipe", "pipe"],
  },
);

let output = "";
const collect = (chunk) => {
  output += chunk.toString();
  process.stdout.write(chunk);
};
app.stdout.on("data", collect);
app.stderr.on("data", collect);

const timer = setTimeout(() => {
  console.error("\nFailed: the app did not respond in time.");
  app.kill("SIGKILL");
}, 90000);

app.on("exit", () => {
  clearTimeout(timer);
  player.kill("SIGKILL");
  spawn("pkill", ["-f", "paplay"], { stdio: "ignore" });
  const line = output.split("\n").find((item) => item.includes("RESULTADO "));
  const result = line ? JSON.parse(line.split("RESULTADO ")[1]) : null;
  if (!result) {
    console.error("\nFailed: no result from the app.");
    process.exit(1);
  }
  console.log("\n" + JSON.stringify(result, null, 2));
  const ok =
    result.compartilhando && result.temAudioDoSistema && result.ouviuOSistema;
  console.log(
    ok
      ? "\nOK: system audio reached the app with signal."
      : "\nFailed: system audio did not arrive with signal.",
  );
  process.exit(ok ? 0 : 1);
});
