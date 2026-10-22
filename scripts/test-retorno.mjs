// Retorno de áudio, com dois clientes de verdade: um compartilha tela + som do
// PC e o outro fala. A voz de quem assiste não pode voltar dentro da
// transmissão — foi esse o defeito relatado ("quem assiste se ouve falando").
import { spawn } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const porta = process.env.PORT || "8240";
const tom = "/tmp/vertice-tone440.wav";

if (process.platform !== "linux") {
  console.log("Teste específico de Linux.");
  process.exit(0);
}
if (!existsSync(tom)) {
  const taxa = 48000;
  const quadros = taxa * 10;
  const dados = Buffer.alloc(quadros * 4);
  for (let i = 0; i < quadros; i += 1) {
    const v = Math.round(16000 * Math.sin((2 * Math.PI * 440 * i) / taxa));
    dados.writeInt16LE(v, i * 4);
    dados.writeInt16LE(v, i * 4 + 2);
  }
  const cabecalho = Buffer.alloc(44);
  cabecalho.write("RIFF", 0);
  cabecalho.writeUInt32LE(36 + dados.length, 4);
  cabecalho.write("WAVEfmt ", 8);
  cabecalho.writeUInt32LE(16, 16);
  cabecalho.writeUInt16LE(1, 20);
  cabecalho.writeUInt16LE(2, 22);
  cabecalho.writeUInt32LE(taxa, 24);
  cabecalho.writeUInt32LE(taxa * 4, 28);
  cabecalho.writeUInt16LE(4, 32);
  cabecalho.writeUInt16LE(16, 34);
  cabecalho.write("data", 36);
  cabecalho.writeUInt32LE(dados.length, 40);
  writeFileSync(tom, Buffer.concat([cabecalho, dados]));
}

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const tocador = spawn(
  "bash",
  ["-c", `for i in 1 2 3 4 5 6 7 8; do paplay ${tom}; done`],
  { detached: true, stdio: "ignore" },
);

const cliente = (nome, extra, roteiro) =>
  spawn(
    process.execPath,
    [
      join(projectRoot, "scripts", "launch.mjs"),
      "--no-dev",
      `--user-data-dir=/tmp/vertice-retorno-${nome}`,
    ],
    {
      cwd: projectRoot,
      env: {
        ...env,
        ...extra,
        VERTICE_TEST_KEEPALIVE: "1",
        VERTICE_TEST_SCRIPT: join(projectRoot, "scripts", roteiro),
      },
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );

const a = cliente("a", { PORT: porta }, "drive-escuta-retorno.js");
let saidaA = "";
a.stdout.on("data", (c) => (saidaA += c));
a.stderr.on("data", (c) => (saidaA += c));

const prazo = Date.now() + 150000;
while (!saidaA.includes("captura entregue")) {
  if (Date.now() > prazo) {
    console.error("Falhou: o primeiro cliente não começou a transmitir.");
    process.exit(1);
  }
  await new Promise((r) => setTimeout(r, 300));
}

const b = cliente("b", { VERTICE_SERVER: `http://localhost:${porta}` }, "drive-fala.js");

const esperar = async (f, ms) => {
  const fim = Date.now() + ms;
  while (Date.now() < fim) {
    const v = f();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 300));
  }
  return null;
};
const linha = await esperar(
  () => saidaA.split("\n").find((l) => l.includes("RESULTADO ")),
  200000,
);
const matar = (p) => {
  try {
    process.kill(-p.pid, "SIGKILL");
  } catch {
    p.kill("SIGKILL");
  }
};
matar(a);
matar(b);
matar(tocador);

const r = linha ? JSON.parse(linha.split("RESULTADO ")[1]) : null;
if (!r) {
  console.error("Falhou: o cliente não devolveu medições.");
  console.error(saidaA.slice(-4000));
  process.exit(1);
}
if (r.error || r.erro) {
  console.error(`Falhou: ${r.error || r.erro}`);
  process.exit(1);
}
console.log("\n" + JSON.stringify(r, null, 2));
const dB = (v) => v;

// Quem decide o critério é o modo que o APP usou, não a variável de ambiente:
// num CI sem pw-link a captura cai no portão mesmo sem VERTICE_SEM_PWLINK.
const modoExclusivo = r.modoExclusivo === true;
const relatorio = r.relatorio;
// O portão só fica aberto quando o cancelador prova a redução; `protegido` é a
// mesma ideia que o teste de eco usa para o caminho sem exclusão na origem.
const cancelouOBastante =
  Boolean(relatorio?.confiavel) && (relatorio?.reducao_dB ?? 0) >= 10;
const portaoFechou =
  typeof r.ganhoDoPortao === "number" && r.ganhoDoPortao < 0.05;

// Só os números que o critério do modo realmente usa precisam existir: sem
// exclusão na origem a voz pode nem chegar a tocar no dispositivo (é o caso do
// runner com sink virtual), e aí não há referência para medir.
const medidas = modoExclusivo
  ? [r.vozDoOutro_dB, r.vozNaSaida_dB, r.outroApp_dB]
  : [r.vozDoOutro_dB, r.outroApp_dB];
if (!medidas.every(Number.isFinite)) {
  console.error("Falhou: o cliente devolveu medições de áudio incompletas.");
  console.error(JSON.stringify(r));
  process.exit(1);
}

// Mede o retorno contra a própria voz reproduzida: o nível de outro app varia
// conforme o dispositivo de áudio e não é uma referência estável.
const checagens = modoExclusivo
  ? [
      // Linux com pw-link: a captura nem enxerga o som do app, então o retorno
      // tem de ser inaudível de verdade.
      ["a voz de quem assiste fica inaudível", dB(r.vozDoOutro_dB) < -40],
      ["a voz retornada fica bem abaixo da voz reproduzida",
        dB(r.vozNaSaida_dB) - dB(r.vozDoOutro_dB) > 15],
      ["o som compartilhado continua passando", dB(r.outroApp_dB) > -70],
    ]
  : [
      // Sem exclusão na origem (PulseAudio puro, Windows, navegador) o que se
      // pode afirmar é que a proteção agiu e que o som dos outros apps
      // continuou passando. O nível absoluto do retorno depende do
      // dispositivo — num sink virtual não existe caminho acústico para medir.
      ["o cancelador reduziu o retorno", cancelouOBastante || portaoFechou],
      ["o som compartilhado continua passando", dB(r.outroApp_dB) > -70],
    ];
let falhas = 0;
for (const [nome, ok] of checagens) {
  console.log(`${ok ? "  ok  " : " FALHA"} ${nome}`);
  if (!ok) falhas += 1;
}
console.log(
  `\nmodo: ${modoExclusivo ? "exclusão na origem" : "portão (fallback Linux)"}`,
);
console.log(`${checagens.length - falhas}/${checagens.length} verificações passaram.`);
spawn("bash", [
  "-c",
  "sleep 2; pkill -9 paplay; pactl list short modules | grep -E 'vertice_system|vertice_mix' | cut -f1 | xargs -r -n1 pactl unload-module",
]).on("exit", () => process.exit(falhas ? 1 : 0));
