// Prova que o áudio compartilhado não devolve o som da própria chamada.
import { spawn } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const tone = "/tmp/vertice-tone440.wav";

if (process.platform !== "linux") {
  console.log(
    "Teste específico de Linux; no Windows a defesa é a atenuação automática.",
  );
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

// "Outro aplicativo" tocando no PC: precisa aparecer na captura.
const player = spawn("bash", ["-c", `for i in 1 2 3 4 5 6; do paplay ${tone}; done`], {
  detached: true,
  stdio: "ignore",
});

const app = spawn(
  process.execPath,
  [
    join(projectRoot, "scripts", "launch.mjs"),
    "--no-dev",
    // userData próprio: sem isto o teste herdaria o servidor configurado na máquina.
    "--user-data-dir=/tmp/vertice-teste-echo",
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
  try {
    process.kill(-player.pid, "SIGKILL");
  } catch {
    player.kill("SIGKILL");
  }
  spawn("pkill", ["-f", "paplay"], { stdio: "ignore" });
  const line = output.split("\n").find((item) => item.includes("RESULTADO "));
  const result = line ? JSON.parse(line.split("RESULTADO ")[1]) : null;
  console.log("\n" + JSON.stringify(result, null, 2));
  const modoExclusivo = result?.modoExclusivo;
  // Silêncio absoluto vira null no JSON (-Infinity): trate como -Infinity.
  const dB = (valor) => (valor === null || valor === undefined ? -Infinity : valor);
  const tocando = result?.comOAppTocando || {};
  const silencio = result?.comOAppEmSilencio || {};
  // Quem assiste não pode sentir a conversa mexendo no volume do que está
  // sendo transmitido: a proteção existe para tirar o eco, não para abaixar a
  // música toda vez que alguém abre a boca.
  const oscilacao = ["o som compartilhado não abaixa quando alguém fala",
    dB(silencio.outro) - dB(tocando.outro) < 3];

  const checagens = modoExclusivo
    ? [
        // Linux com pw-link: a captura nem enxerga o áudio do próprio app.
        ["o som do outro app é compartilhado", dB(tocando.outro) > -70],
        ["o som do próprio app fica de fora",
          dB(tocando.outro) - dB(tocando.proprio) > 20],
        oscilacao,
      ]
    : [
        // Windows (e Linux sem pw-link): o mix-minus subtrai o próprio som e a
        // música compartilhada continua tocando.
        ["o som do outro app continua saindo", dB(tocando.outro) > -70],
        ["o som do próprio app é cancelado",
          dB(tocando.outro) - dB(tocando.proprio) > 15],
        ["o cancelador está subtraindo o próprio som",
          Number(result?.relatorio?.ganho ?? 0) > 0.02],
        oscilacao,
      ];
  let falhas = 0;
  for (const [nome, passou] of checagens) {
    console.log(`${passou ? "  ok  " : " FALHA"} ${nome}`);
    if (!passou) falhas += 1;
  }
  console.log(
    `\nmodo: ${modoExclusivo ? "exclusão na origem" : "portão (como no Windows)"}`,
  );
  const ok = falhas === 0;
  console.log(
    ok
      ? "OK: o áudio da própria chamada não vai junto com a transmissão."
      : "Falhou: o áudio da própria chamada está indo junto.",
  );
  spawn("bash", [
    "-c",
    "sleep 2; pactl list short modules | grep -E 'vertice_system|vertice_mix' | cut -f1 | xargs -r -n1 pactl unload-module",
  ]).on("exit", () => process.exit(ok ? 0 : 1));
});
