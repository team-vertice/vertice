// It proves that shared audio does not return the sound of the call itself.
import { spawn } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const tone = join(tmpdir(), "vertice-tone440.wav");

if (process.platform !== "linux" && process.platform !== "win32") {
  console.log("Audio return test available only on Linux and Windows.");
  process.exit(0);
}

if (!existsSync(tone)) {
  const rate = 48000;
  const frames = rate * 10;
  const data = Buffer.alloc(frames * 4);
  for (let i = 0; i < frames; i += 1) {
    const value = Math.round(16000 * Math.sin((2 * Math.PI * 440 * i) / rate));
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

// "Another application" playing on the PC: it must appear in the capture.
const player =
  process.platform === "win32"
    ? spawn("powershell.exe", [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        `$player = New-Object System.Media.SoundPlayer '${tone.replaceAll("'", "''")}'; while ($true) { $player.PlaySync() }`,
      ], { stdio: "ignore" })
    : spawn("bash", ["-c", `for i in 1 2 3 4 5 6; do paplay ${tone}; done`], {
        detached: true,
        stdio: "ignore",
      });

const app = spawn(
  process.execPath,
  [
    join(projectRoot, "scripts", "launch.mjs"),
    "--no-dev",
    // Own userData: without this, the test would inherit the server configured on the machine.
    `--user-data-dir=${join(tmpdir(), "vertice-test-echo")}`,
  ],
  {
    cwd: projectRoot,
    env: {
      ...process.env,
      PORT: "0",
      VERTICE_TEST_SCRIPT: join(projectRoot, "scripts", "drive-echo.js"),
    },
    stdio: ["ignore", "pipe", "pipe"],
  },
);

let output = "";
app.stdout.on("data", (chunk) => {
  output += chunk.toString();
  process.stdout.write(chunk);
});
app.stderr.on("data", (chunk) => (output += chunk.toString()));

const timer = setTimeout(() => app.kill("SIGKILL"), 120000);

app.on("exit", () => {
  clearTimeout(timer);
  if (process.platform === "win32") player.kill("SIGKILL");
  else {
    try {
      process.kill(-player.pid, "SIGKILL");
    } catch {
      player.kill("SIGKILL");
    }
    spawn("pkill", ["-f", "paplay"], { stdio: "ignore" });
  }
  const line = output.split("\n").find((item) => item.includes("RESULT "));
  const result = line ? JSON.parse(line.split("RESULT ")[1]) : null;
  console.log("\n" + JSON.stringify(result, null, 2));
  const exclusiveMode = result?.exclusiveMode;
  // Absolute silence becomes null at JSON (-Infinity): treat it as -Infinity.
  const dB = (value) => (value === null || value === undefined ? -Infinity : value);
  const playing = result?.withAppPlaying || {};
  const silence = result?.withAppSilent || {};
  // Viewers cannot feel the conversation changing the volume of what they hear.
  // being transmitted: the protection exists to remove the echo, not to lower the music every
  // time someone opens their mouth.
  const fluctuation = [
    "shared sound does not duck when someone speaks",
    dB(silence.other) - dB(playing.other) < 3,
  ];

  // The CI runner uses a null sink; the loopback has no acoustic delay for
  // mix-minus to lock onto. The unit tests exercise the filter, so the strict
  // residual check is skipped there instead of measuring the harness.
  const virtualSink =
    process.env.CI === "true" && /ci_null/.test(process.env.PULSE_SINK ?? "");

  const checks = exclusiveMode
    ? [
        // Linux with pw-link: the capture does not even see the audio from the app itself.
        ["the other app's sound is shared", dB(playing.other) > -70],
        ["the app's own sound stays out",
          dB(playing.other) - dB(playing.own) > 20],
        fluctuation,
      ]
    : [
        ["WASAPI captures another application's audio", dB(silence.other) > -70],
        ["the loopback receives local audio before protection",
          dB(result?.rawWithAppPlaying?.own) > -70],
        ...(virtualSink
          ? []
          : [["the call audio does not return to the stream", result?.protected]]),
        ...(result?.gateOpenWithAppPlaying
          ? [
              ["the canceller measured enough reduction",
                Boolean(result?.cancellationEffective)],
              fluctuation,
            ]
          : [["the gate closed during local playback",
              Number(result?.gainWithAppPlaying) < 0.05]]),
      ];
  if (virtualSink && !exclusiveMode)
    console.log("Skipped: call-return residual on the CI virtual sink.");
  let failures = 0;
  for (const [name, passed] of checks) {
    console.log(`${passed ? "  ok  " : " FAIL"} ${name}`);
    if (!passed) failures += 1;
  }
  console.log(
    `\nmode: ${exclusiveMode ? "exclusion at the source" : process.platform === "win32" ? "mix-minus (Windows fallback)" : "gate (Linux fallback)"}`,
  );
  const ok = failures === 0;
  console.log(
    ok
      ? "OK: the call's own audio does not go along with the stream."
      : "Failed: the call's own audio is going along with it.",
  );
  if (process.platform === "win32") process.exit(ok ? 0 : 1);
  else
    spawn("bash", [
      "-c",
      "sleep 2; pactl list short modules | grep -E 'vertice_system|vertice_mix' | cut -f1 | xargs -r -n1 pactl unload-module",
    ]).on("exit", () => process.exit(ok ? 0 : 1));
});
