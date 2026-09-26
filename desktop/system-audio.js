// Áudio do sistema para o compartilhamento de tela.
//
// Windows: o Electron entrega o áudio junto do vídeo via `audio: "loopback"`,
// então aqui não há trabalho nenhum.
//
// Linux: o Chromium NÃO expõe as *monitor sources* do PulseAudio/PipeWire em
// `enumerateDevices()`, e em X11 não há portal de captura com áudio. Então o
// app monta sob demanda o próprio caminho de captura, no mesmo princípio que
// Discord e OBS usam, e o desmonta ao parar.
//
// Espelhar o monitor da saída inteira captaria também as vozes da própria
// chamada, que voltariam para quem falou como eco. Por isso o caminho preferido
// é um sink virtual que recebe cópia (`pw-link`) apenas dos fluxos de OUTROS
// aplicativos: o áudio do próprio Vértice nunca entra na captura. Sem `pw-link`
// (PulseAudio puro) sobra o espelho do monitor, e aí quem evita o eco é a
// atenuação automática no renderer.
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { basename } from "node:path";

const sourceName = "vertice_system";
const mixSinkName = "vertice_mix";
// Sem espaços e sem acentos: este texto é casado literalmente com o
// `label` do dispositivo no renderer.
export const systemAudioLabel = "Vertice-audio-do-sistema";

let sourceModuleId = null;
let mixModuleId = null;
let teeTimer = null;
// Acumulado durante o compartilhamento: uma varredura isolada só mostra o que
// estava tocando naquele instante e esconde o que já passou.
let ultimoDiagnostico = null;
const espelhadosNaSessao = new Set();
const ignoradosNaSessao = new Set();
const linkedNodes = new Set();

// `pactl` e `pw-link` às vezes ficam presos falando com o servidor de áudio e
// ignoram o SIGTERM do `timeout` do execFile. Sem uma rede de segurança que
// mate de verdade, uma chamada travada segurava o início do compartilhamento
// por dezenas de segundos.
function run(command, args, timeout = 4000) {
  return new Promise((resolve, reject) => {
    let encerrado = false;
    const filho = execFile(
      command,
      args,
      { timeout, killSignal: "SIGKILL" },
      (error, stdout, stderr) => {
        if (encerrado) return;
        encerrado = true;
        clearTimeout(guarda);
        if (error) {
          error.message = `${command} ${args[0]} falhou: ${stderr.trim() || error.message}`;
          return reject(error);
        }
        resolve(stdout.trim());
      },
    );
    const guarda = setTimeout(() => {
      if (encerrado) return;
      encerrado = true;
      try {
        filho.kill("SIGKILL");
      } catch {
        /* já morreu */
      }
      reject(new Error(`${command} ${args[0]} não respondeu em ${timeout}ms`));
    }, timeout + 500);
  });
}

const pactl = (args, timeout) => run("pactl", args, timeout);

// O pactl às vezes imprime avisos antes do JSON.
function parseJson(raw) {
  const start = raw.search(/[[{]/);
  return JSON.parse(start > 0 ? raw.slice(start) : raw);
}

function parentPid(pid) {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
    // O nome do processo pode conter espaços e parênteses; só depois do último
    // ")" é que os campos são estáveis: estado, depois o pai.
    const fields = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
    return Number(fields[1]) || 0;
  } catch {
    return 0;
  }
}

// O fluxo de áudio do app sai do processo de áudio do Chromium, que é um
// descendente deste processo — é assim que reconhecemos "o nosso som".
//
// Quando o fluxo não informa o PID (acontece com alguns clientes), sobra
// comparar o executável: melhor recusar um fluxo alheio do que devolver a voz
// de quem está assistindo.
const nossoBinario = basename(process.execPath);

function isOwnProcess(propriedades) {
  // Mesmo executável = mesmo aplicativo, e o áudio dele é a chamada. Vale
  // inclusive para outra janela do Vértice na mesma máquina, cujo som é
  // exatamente o que não pode voltar para quem está assistindo. O PID sozinho
  // não basta: sob sandbox ele pode vir de outro espaço de nomes e não bater
  // com nada em /proc.
  if (propriedades["application.process.binary"] === nossoBinario) return true;

  let atual = Number(propriedades["application.process.id"]) || 0;
  for (
    let profundidade = 0;
    atual > 1 && profundidade < 16;
    profundidade += 1
  ) {
    if (atual === process.pid) return true;
    atual = parentPid(atual);
  }
  return false;
}

async function canTeeStreams() {
  // Saída de emergência (e caminho de teste): força o modo de atenuação, que é
  // o mesmo usado no Windows.
  if (process.env.VERTICE_SEM_PWLINK === "1") return false;
  try {
    await run("pw-link", ["-o"], 3000);
    return true;
  } catch {
    return false;
  }
}

async function sinkIndexOf(name) {
  const sinks = parseJson(await pactl(["-f", "json", "list", "sinks"]));
  return sinks.find((sink) => sink.name === name)?.index ?? null;
}

// Copia para o sink virtual o som de todos os outros aplicativos que tocam na
// saída escolhida. Roda periodicamente porque programas abrem fluxos novos a
// qualquer momento (um vídeo que começa, um som de notificação).
async function teeOtherApps(sinkIndex) {
  const inputs = parseJson(await pactl(["-f", "json", "list", "sink-inputs"]));
  const tarefas = [];
  const apps = [];
  const ignorados = [];
  for (const input of inputs) {
    const properties = input.properties || {};
    const node = properties["object.id"];
    // Fluxo pausado não tem som para copiar e é justamente onde o pw-link trava.
    if (input.corked) continue;
    // O PipeWire reaproveita o id do nó: um programa que reabre o som ganha o
    // id do anterior. O serial é monotônico, então é ele que identifica o
    // fluxo — usar o id aqui fazia o áudio sumir quando a faixa trocava.
    const key = String(properties["object.serial"] ?? `id:${node}`);
    if (!node || linkedNodes.has(key)) continue;
    if (isOwnProcess(properties)) {
      ignorados.push(properties["application.name"] || node);
      continue;
    }
    if (sinkIndex !== null && input.sink !== sinkIndex) continue;
    linkedNodes.add(key);
    apps.push(properties["application.name"] || node);
    tarefas.push(
      run("pw-link", [String(node), mixSinkName], 1200)
        .then(() =>
          console.log(
            `[vertice] espelhando o áudio de ${properties["application.name"] || node}`,
          ),
        )
        .catch((error) => {
          // Já ligado é o caso comum; prazo estourado normalmente significa que
          // o link foi criado assim mesmo.
          if (!/File exists|não respondeu/i.test(error.message))
            console.error(
              `[vertice] não espelhei o nó ${node}: ${error.message}`,
            );
        }),
    );
  }
  await Promise.allSettled(tarefas);
  apps.forEach((nome) => espelhadosNaSessao.add(String(nome)));
  ignorados.forEach((nome) => ignoradosNaSessao.add(String(nome)));
  ultimoDiagnostico = {
    modo: "exclusao",
    espelhados: [...espelhadosNaSessao],
    ignorados: [...ignoradosNaSessao],
    em: new Date().toISOString(),
  };
  if (apps.length || ignorados.length)
    console.log(
      `[vertice] espelhando: ${apps.join(", ") || "nada"} | ignorado (som do próprio app): ${ignorados.join(", ") || "nada"}`,
    );
  // Sessões longas não podem acumular chaves indefinidamente.
  if (linkedNodes.size > 400) linkedNodes.clear();
}

export function systemAudioMode() {
  if (process.platform === "win32") return "loopback";
  if (process.platform === "linux") return "virtual-source";
  return "unsupported";
}

export async function isAvailable() {
  if (systemAudioMode() === "loopback") return true;
  if (systemAudioMode() !== "virtual-source") return false;
  try {
    await pactl(["info"], 3000);
    return true;
  } catch {
    return false;
  }
}

// A interface precisa saber se a captura já exclui o som da própria chamada
// ou se vai depender da atenuação automática.
export async function canExcludeSelf() {
  if (systemAudioMode() !== "virtual-source") return false;
  return canTeeStreams();
}

export async function listOutputs() {
  if (systemAudioMode() !== "virtual-source") return [];
  try {
    const [raw, current] = await Promise.all([
      pactl(["-f", "json", "list", "sinks"]),
      pactl(["get-default-sink"]).catch(() => ""),
    ]);
    return (
      parseJson(raw)
        // O próprio sink virtual não é uma saída que faça sentido capturar.
        .filter(
          (sink) =>
            sink.name && sink.name !== sourceName && sink.name !== mixSinkName,
        )
        .map((sink) => ({
          id: sink.name,
          name: sink.description || sink.name,
          isDefault: sink.name === current,
        }))
    );
  } catch (error) {
    console.error("[vertice] não listei as saídas de áudio:", error.message);
    return [];
  }
}

// Sobras de uma execução anterior que terminou em crash.
async function unloadLeftovers() {
  const raw = await pactl(["list", "short", "modules"]).catch(() => "");
  for (const line of raw.split("\n")) {
    if (!line.includes(sourceName) && !line.includes(mixSinkName)) continue;
    const [id] = line.split(/\s+/);
    await pactl(["unload-module", id]).catch(() => undefined);
  }
}

export async function start(sinkId) {
  if (systemAudioMode() !== "virtual-source")
    return {
      mode: systemAudioMode(),
      label: null,
      // O loopback do Windows entrega a saída inteira, inclusive o som da
      // própria chamada: o renderer precisa atenuar para não gerar eco.
      excludesSelf: false,
    };
  await stop();
  await unloadLeftovers();
  espelhadosNaSessao.clear();
  ignoradosNaSessao.clear();
  const sink = sinkId || (await pactl(["get-default-sink"]));

  if (await canTeeStreams()) {
    mixModuleId = await pactl([
      "load-module",
      "module-null-sink",
      `sink_name=${mixSinkName}`,
      "sink_properties=device.description=Vertice-mix",
    ]);
    sourceModuleId = await pactl([
      "load-module",
      "module-remap-source",
      `master=${mixSinkName}.monitor`,
      `source_name=${sourceName}`,
      `source_properties=device.description=${systemAudioLabel}`,
    ]);
    const sinkIndex = await sinkIndexOf(sink).catch(() => null);
    // Sem esperar: o compartilhamento começa na hora e os links entram logo
    // atrás, com a varredura periódica cuidando do que aparecer depois.
    teeOtherApps(sinkIndex).catch((error) =>
      console.error("[vertice] não consegui espelhar os apps:", error.message),
    );
    teeTimer = setInterval(
      () => teeOtherApps(sinkIndex).catch(() => undefined),
      1200,
    );
    console.log(
      `[vertice] áudio do sistema: modo exclusão na origem (sink ${sink})`,
    );
    return {
      mode: "virtual-source",
      label: systemAudioLabel,
      sink,
      excludesSelf: true,
    };
  }

  console.log(
    "[vertice] áudio do sistema: modo portão (a captura inclui o som do app)",
  );
  // PulseAudio puro: sem grafo para escolher fluxos, sobra o monitor inteiro.
  sourceModuleId = await pactl([
    "load-module",
    "module-remap-source",
    `master=${sink}.monitor`,
    `source_name=${sourceName}`,
    `source_properties=device.description=${systemAudioLabel}`,
  ]);
  return {
    mode: "virtual-source",
    label: systemAudioLabel,
    sink,
    excludesSelf: false,
  };
}

export async function stop() {
  if (teeTimer) {
    clearInterval(teeTimer);
    teeTimer = null;
  }
  linkedNodes.clear();
  // A source depende do sink virtual: descarregar na ordem inversa.
  for (const id of [sourceModuleId, mixModuleId]) {
    if (!id) continue;
    await pactl(["unload-module", id]).catch((error) =>
      console.error(
        "[vertice] falha ao remover módulo de áudio:",
        error.message,
      ),
    );
  }
  sourceModuleId = null;
  mixModuleId = null;
}

export function diagnostico() {
  return (
    ultimoDiagnostico || {
      modo: systemAudioMode() === "loopback" ? "portao" : "desconhecido",
      espelhados: [],
      ignorados: [],
    }
  );
}

export function isRunning() {
  return Boolean(sourceModuleId || mixModuleId);
}
