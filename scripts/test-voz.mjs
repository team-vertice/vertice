// Qualidade da voz de ponta a ponta, com dois clientes de verdade: um fala um
// tom puro pelo caminho real do microfone e o outro mede o que recebeu.
//
// "Robótico" não é opinião: distorção espalha energia pelos harmônicos e pelo
// resto do espectro, e picote deixa janelas sem som. É isso que se mede aqui.
import { spawn } from "node:child_process";
import { rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const porta = process.env.PORT || "8260";
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const cliente = (name, extra, roteiro) => {
  // Estado limpo: preferências deixadas por uma execução anterior fariam o
  // controle já estar no valor que o teste vai pedir, e aí o React ignoraria a
  // mudança — o teste passaria sem ter exercitado nada.
  rmSync(`/tmp/vertice-voz-${name}`, { recursive: true, force: true });
  return spawn(
    process.execPath,
    [
      join(projectRoot, "scripts", "launch.mjs"),
      "--no-dev",
      `--user-data-dir=/tmp/vertice-voz-${name}`,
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
};

const ouvinte = cliente("a", { PORT: porta }, "drive-escuta-voz.js");
let saidaA = "";
ouvinte.stdout.on("data", (c) => (saidaA += c));
ouvinte.stderr.on("data", (c) => (saidaA += c));

await new Promise((r) => setTimeout(r, 9000));
const falante = cliente(
  "b",
  { VERTICE_SERVER: `http://localhost:${porta}` },
  "drive-fala.js",
);
let saidaB = "";
falante.stdout.on("data", (c) => (saidaB += c));
falante.stderr.on("data", (c) => (saidaB += c));

// Espera as duas pontas: a medição de quem ouve e o relato de quem fala. Sem
// esperar as duas, o relato do falante chegaria tarde e as verificações que
// dependem dele falhariam sem defeito nenhum.
const prazo = Date.now() + 200000;
let linha = null;
let linhaDoFalante = null;
let linhaDoGanho = null;
while (Date.now() < prazo && !(linha && linhaDoFalante && linhaDoGanho)) {
  linha ??= saidaA.split("\n").find((l) => l.includes("RESULTADO "));
  linhaDoFalante ??= saidaB.split("\n").find((l) => l.includes("FALANTE "));
  linhaDoGanho ??= saidaB.split("\n").find((l) => l.includes("GANHO "));
  await new Promise((r) => setTimeout(r, 400));
}

const matar = (p) => {
  try {
    process.kill(-p.pid, "SIGKILL");
  } catch {
    p.kill("SIGKILL");
  }
};
matar(ouvinte);
matar(falante);

const r = linha ? JSON.parse(linha.split("RESULTADO ")[1]) : null;
const f = linhaDoFalante
  ? JSON.parse(linhaDoFalante.split("FALANTE ")[1])
  : null;
const g = linhaDoGanho ? JSON.parse(linhaDoGanho.split("GANHO ")[1]) : null;
console.log("\n" + JSON.stringify({ ouvinte: r, falante: f, ganho: g }, null, 2));

if (!r || r.erro || !f) {
  // Sem o relato de uma das pontas não dá para julgar nada: mostra o que saiu.
  console.error(`\nFalhou: ${r?.erro ?? "faltou o relato de uma das pontas"}`);
  console.error("\n--- saída de quem fala ---\n" + saidaB.slice(-3000));
  process.exit(1);
}

const checagens = [
  ["a voz chega com sinal", r.fundamental_dB > -50],
  ["chega limpa, sem distorção audível", r.pureza_dB > 30],
  ["o fundo fica bem abaixo da voz", r.relacaoSinalRuido_dB > 30],
  ["não pica: toda janela medida tem som", r.janelasComSom === r.janelasTotais],
  ["o volume não oscila", r.picoMinimo > r.picoMedio * 0.5],
  ["o controle de sensibilidade responde", f?.mudou === true],
  // O limiar é amplitude: o controle mostra 10%, por baixo tem que virar 0,1.
  // Com a unidade errada ele viraria 10, que nenhuma voz alcança, e o portão
  // fecharia para sempre.
  ["a sensibilidade vira amplitude, não a posição do controle",
    f?.limiar > 0 && f?.limiar <= 1],
  ["com sensibilidade ligada o portão continua aberto para a fala",
    (f?.portao ?? 0) > 0.5],
  ["e a voz segue chegando do outro lado", (r.picoMedio ?? 0) > 0.02],

  // Ganho do microfone: muda o que os OUTROS ouvem.
  ["o ganho do microfone é aplicado no grafo", g?.aplicado === 2],
  ["dobrar o ganho dobra o que chega do outro lado",
    (r.razaoDoGanho ?? 0) > 1.6 && (r.razaoDoGanho ?? 0) < 2.6],
];

let falhas = 0;
for (const [nome, ok] of checagens) {
  console.log(`${ok ? "  ok  " : " FALHA"} ${nome}`);
  if (!ok) falhas += 1;
}
console.log(`\n${checagens.length - falhas}/${checagens.length} verificações passaram.`);
process.exit(falhas ? 1 : 0);
