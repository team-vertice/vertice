// Four people in two rooms: in each one, someone shares the screen with sound and someone
// talks.
//
// It proves two things that the mesh didn't need to prove: that the SFU delivers to whoever
// must (each person only receives it from their classmate) and that it DOES NOT leak between
// rooms — all pass through the same media server, and a routing error would send the screen
// from one group to the other.
import { spawn } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const porta = process.env.PORT || "8620";
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

/** Gera o roteiro de cada participante: compartilhar ou conversar. */
function roteiro({ nome, sala, papel }) {
  const caminho = `/tmp/vertice-grupo-${nome}.js`;
  writeFileSync(
    caminho,
    `(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const esperar = async (c, n = 120) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  try {
    ui.definir("entrada-nome", ${JSON.stringify(nome)});
    ui.clicar("botao-visitante");
    if (!(await esperar(() => state.authenticated))) return { nome: ${JSON.stringify(nome)}, erro: "não autenticou" };
    await esperar(() => ui.elemento("sala-${sala}"));
    ui.clicar("sala-${sala}");
    if (!(await esperar(() => state.room?.code === "${sala}"))) return { nome: ${JSON.stringify(nome)}, erro: "não entrou na sala" };

    ${
      papel === "compartilha"
        ? `ui.clicar("botao-tela");
    if (!(await esperar(() => document.querySelector(".share-source"), 120)))
      return { nome: ${JSON.stringify(nome)}, erro: "seletor não listou fontes" };
    document.querySelector(".share-source").click();
    await wait(300);
    ui.marcar("com-audio", true);
    ui.clicar("confirmar-compartilhamento");
    if (!(await esperar(() => state.screenSharing, 120)))
      return { nome: ${JSON.stringify(nome)}, erro: "não começou a compartilhar" };`
        : `await acoes.falarTom(660, 0.3);`
    }

    // Tempo para todo mundo se encontrar e as trilhas circularem.
    await wait(22000);

    const colegas = [...state.peers.values()];
    return {
      nome: ${JSON.stringify(nome)},
      sala: state.room?.code ?? null,
      papel: ${JSON.stringify(papel)},
      compartilhando: state.screenSharing,
      enviando: trilhasEnviadas().map((t) => t.tipo).sort(),
      colegas: colegas.map((c) => c.name).sort(),
      recebendo: colegas.flatMap((c) => (c.trilhas ?? []).map((t) => c.name + ":" + t)).sort(),
      participantesNaTela: document.querySelectorAll(".participant").length,
      painelDeVideo: document.querySelectorAll(".remote-media-card").length,
    };
  } catch (erro) {
    return { nome: ${JSON.stringify(nome)}, erro: String(erro?.message || erro) };
  }
})();`,
  );
  return caminho;
}

const pessoas = [
  { nome: "ana", sala: "PATIO", papel: "compartilha", anfitriao: true },
  { nome: "bia", sala: "PATIO", papel: "conversa" },
  { nome: "caio", sala: "ESTUDIO", papel: "compartilha" },
  { nome: "dani", sala: "ESTUDIO", papel: "conversa" },
];

const processos = [];
const saidas = new Map();

function subir(person) {
  rmSync(`/tmp/vertice-grupo-${person.nome}`, { recursive: true, force: true });
  const filho = spawn(
    process.execPath,
    [
      join(projectRoot, "scripts", "launch.mjs"),
      "--no-dev",
      `--user-data-dir=/tmp/vertice-grupo-${person.nome}`,
    ],
    {
      cwd: projectRoot,
      env: {
        ...env,
        ...(person.anfitriao
          ? { PORT: porta }
          : { VERTICE_SERVER: `http://localhost:${porta}` }),
        VERTICE_TEST_KEEPALIVE: "1",
        VERTICE_TEST_SCRIPT: roteiro(person),
      },
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  saidas.set(person.nome, "");
  filho.stdout.on("data", (c) => saidas.set(person.nome, saidas.get(person.nome) + c));
  filho.stderr.on("data", (c) => saidas.set(person.nome, saidas.get(person.nome) + c));
  processos.push(filho);
}

// The host goes up first: he is the one who serves the server for the other three.
subir(pessoas[0]);
await new Promise((r) => setTimeout(r, 10000));
for (const person of pessoas.slice(1)) {
  subir(person);
  await new Promise((r) => setTimeout(r, 3000));
}

const achar = (text) => text.split("\n").find((l) => l.includes("RESULTADO "));
const prazo = Date.now() + 240000;
while (
  Date.now() < prazo &&
  [...saidas.values()].filter((s) => achar(s)).length < pessoas.length
)
  await new Promise((r) => setTimeout(r, 500));

for (const filho of processos) {
  try {
    process.kill(-filho.pid, "SIGKILL");
  } catch {
    filho.kill("SIGKILL");
  }
}

const resultados = {};
for (const person of pessoas) {
  const linha = achar(saidas.get(person.nome) ?? "");
  resultados[person.nome] = linha
    ? JSON.parse(linha.split("RESULTADO ")[1])
    : { nome: person.nome, erro: "não relatou" };
}
console.log("\n" + JSON.stringify(resultados, null, 2));

const { ana, bia, caio, dani } = resultados;
const soDoColega = (person, colega) =>
  (person?.recebendo ?? []).length > 0 &&
  (person?.recebendo ?? []).every((t) => t.startsWith(colega + ":"));

const checagens = [
  ["os quatro entraram na sala certa",
    ana?.sala === "PATIO" && bia?.sala === "PATIO" &&
    caio?.sala === "ESTUDIO" && dani?.sala === "ESTUDIO"],
  ["cada um enxerga só o colega de sala",
    JSON.stringify(ana?.colegas) === JSON.stringify(["bia"]) &&
    JSON.stringify(bia?.colegas) === JSON.stringify(["ana"]) &&
    JSON.stringify(caio?.colegas) === JSON.stringify(["dani"]) &&
    JSON.stringify(dani?.colegas) === JSON.stringify(["caio"])],
  ["quem compartilha envia tela e som do sistema",
    JSON.stringify(ana?.enviando) === JSON.stringify(["somDaTela", "tela"]) &&
    JSON.stringify(caio?.enviando) === JSON.stringify(["somDaTela", "tela"])],
  ["quem conversa envia voz", bia?.enviando?.includes("voz") && dani?.enviando?.includes("voz")],
  ["quem conversa recebe a tela e o som do colega",
    (bia?.recebendo ?? []).includes("ana:tela") &&
    (bia?.recebendo ?? []).includes("ana:somDaTela") &&
    (dani?.recebendo ?? []).includes("caio:tela") &&
    (dani?.recebendo ?? []).includes("caio:somDaTela")],
  ["quem compartilha ouve quem conversa",
    (ana?.recebendo ?? []).includes("bia:voz") &&
    (caio?.recebendo ?? []).includes("dani:voz")],
  // The point of the test: all rooms go through the same media server.
  ["nada vaza de uma sala para a outra",
    soDoColega(ana, "bia") && soDoColega(bia, "ana") &&
    soDoColega(caio, "dani") && soDoColega(dani, "caio")],
  ["o vídeo aparece na tela de quem assiste",
    bia?.painelDeVideo === 1 && dani?.painelDeVideo === 1],
];

let falhas = 0;
for (const [nome, ok] of checagens) {
  console.log(`${ok ? "  ok  " : " FALHA"} ${nome}`);
  if (!ok) falhas += 1;
}
console.log(`\n${checagens.length - falhas}/${checagens.length} verificações passaram.`);
process.exit(falhas ? 1 : 0);
