// It proves that shared audio does not return the sound of the call itself.
import { spawn } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const tone = join(tmpdir(), "vertice-tone440.wav");

if (process.platform !== "linux" && process.platform !== "win32") {
  console.log("Teste de retorno de áudio disponível apenas no Linux e Windows.");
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
    `--user-data-dir=${join(tmpdir(), "vertice-teste-echo")}`,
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
  const line = output.split("\n").find((item) => item.includes("RESULTADO "));
  const result = line ? JSON.parse(line.split("RESULTADO ")[1]) : null;
  console.log("\n" + JSON.stringify(result, null, 2));
  const modoExclusivo = result?.modoExclusivo;
  // Absolute silence becomes null at JSON (-Infinity): treat it as -Infinity.
  const dB = (value) => (value === null || value === undefined ? -Infinity : value);
  const tocando = result?.comOAppTocando || {};
  const silencio = result?.comOAppEmSilencio || {};
  // Viewers cannot feel the conversation changing the volume of what they hear.
  // being transmitted: the protection exists to remove the echo, not to lower the music every
  // time someone opens their mouth.
  const oscilacao = [
    "o som compartilhado não abaixa quando alguém fala",
    dB(silencio.outro) - dB(tocando.outro) < 3,
  ];

  const checagens = modoExclusivo
    ? [
        // Linux with pw-link: the capture does not even see the audio from the app itself.
        ["o som do outro app é compartilhado", dB(tocando.outro) > -70],
        ["o som do próprio app fica de fora",
          dB(tocando.outro) - dB(tocando.proprio) > 20],
        oscilacao,
      ]
    : [
        ["o WASAPI captura o áudio de outro aplicativo", dB(silencio.outro) > -70],
        ["o loopback recebe o áudio local antes da proteção",
          dB(result?.brutoComOAppTocando?.proprio) > -70],
        ["o áudio da chamada não volta para a transmissão", result?.protegido],
        ...(result?.portaoAbertoComOAppTocando
          ? [
              ["o cancelador mediu redução suficiente",
                Boolean(result?.cancelamentoEficaz)],
              oscilacao,
            ]
          : [["o portão fechou durante a reprodução local",
              Number(result?.ganhoComOAppTocando) < 0.05]]),
      ];
  let failures = 0;
  for (const [nome, passou] of checagens) {
    console.log(`${passou ? "  ok  " : " FALHA"} ${nome}`);
    if (!passou) failures += 1;
  }
  console.log(
    `\nmodo: ${modoExclusivo ? "exclusão na origem" : process.platform === "win32" ? "mix-minus (fallback do Windows)" : "portão (fallback Linux)"}`,
  );
  const ok = failures === 0;
  console.log(
    ok
      ? "OK: o áudio da própria chamada não vai junto com a transmissão."
      : "Falhou: o áudio da própria chamada está indo junto.",
  );
  if (process.platform === "win32") process.exit(ok ? 0 : 1);
  else
    spawn("bash", [
      "-c",
      "sleep 2; pactl list short modules | grep -E 'vertice_system|vertice_mix' | cut -f1 | xargs -r -n1 pactl unload-module",
    ]).on("exit", () => process.exit(ok ? 0 : 1));
});
