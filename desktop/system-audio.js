// System audio for screen sharing.
//
// Windows: WASAPI process-loopback capture is started by electron-main.js, excluding
// Vértice's process tree. If Windows does not offer that API, the renderer uses regular
// loopback with mix-minus; this module only reports the fallback.
//
// Linux: Chromium does NOT expose PulseAudio/PipeWire *monitor sources* in
// `enumerateDevices()`, and on X11 there is no capture portal with audio. So the
// app builds its own capture path on demand, following the same principle
// Discord and OBS use, and tears it down on stop.
//
// Mirroring the monitor of the entire output would also capture the voices of the
// call itself, which would return to the speaker as echo. That is why the preferred
// path is a virtual sink that receives a copy (`pw-link`) only from OTHER
// applications' streams: Vértice's own audio never enters the capture. Without
// `pw-link` (pure PulseAudio), the monitor mirror remains, and then the automatic
// attenuation in the renderer prevents the echo.
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { basename } from "node:path";

const sourceName = "vertice_system";
const mixSinkName = "vertice_mix";
// No spaces and no accents: this text is matched literally against the
// device `label` in the renderer.
export const systemAudioLabel = "Vertice-audio-do-sistema";

let sourceModuleId = null;
let mixModuleId = null;
let teeTimer = null;
// Accumulated during sharing: a single scan only shows what
// was playing at that moment and hides what has already passed.
let ultimoDiagnostico = null;
const espelhadosNaSessao = new Set();
const ignoradosNaSessao = new Set();
const linkedNodes = new Set();

// `pactl` and `pw-link` sometimes get stuck talking to the audio server and
// ignore the SIGTERM from execFile's `timeout`. Without a safety net that
// actually kills them, a stuck call held up the start of sharing
// for dozens of seconds.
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
        /* already dead */
      }
      reject(new Error(`${command} ${args[0]} não respondeu em ${timeout}ms`));
    }, timeout + 500);
  });
}

const pactl = (args, timeout) => run("pactl", args, timeout);

// pactl sometimes prints warnings before the JSON.
function parseJson(raw) {
  const start = raw.search(/[[{]/);
  return JSON.parse(start > 0 ? raw.slice(start) : raw);
}

function parentPid(pid) {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
    // The process name can contain spaces and parentheses; only after the last
    // ")" are the fields stable: state, then the parent.
    const fields = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
    return Number(fields[1]) || 0;
  } catch {
    return 0;
  }
}

// The app's audio stream comes from the Chromium audio process, which is a
// descendant of this process — that is how we recognize "our own sound".
//
// When the stream does not report a PID (happens with some clients), we are left
// comparing the executable: better to reject someone else's stream than to send
// the voice of whoever is watching back to them.
const nossoBinario = basename(process.execPath);

function isOwnProcess(propriedades) {
  // Same executable = same application, and its audio is the call. This holds
  // even for another Vértice window on the same machine, whose sound is
  // exactly what must not go back to whoever is watching. The PID alone
  // is not enough: under sandbox it may come from another namespace and not match
  // anything in /proc.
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
  // Escape hatch (and test path): forces attenuation mode, which is
  // the same one used on Windows.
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

// Copies to the virtual sink the sound of every other application playing on
// the chosen output. Runs periodically because programs open new streams at
// any moment (a video starting, a notification sound).
async function teeOtherApps(sinkIndex) {
  const inputs = parseJson(await pactl(["-f", "json", "list", "sink-inputs"]));
  const tarefas = [];
  const apps = [];
  const ignorados = [];
  for (const input of inputs) {
    const properties = input.properties || {};
    const node = properties["object.id"];
    // A paused stream has no sound to copy and is exactly where pw-link gets stuck.
    if (input.corked) continue;
    // PipeWire reuses the node id: a program that reopens the sound gets the
    // previous id. The serial is monotonic, so it is what identifies the
    // stream — using the id here made the audio disappear when the track changed.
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
          // Already linked is the common case; a timeout usually means that
          // the link was created anyway.
          if (!/File exists|não respondeu/i.test(error.message))
            console.error(
              `[vertice] não espelhei o nó ${node}: ${error.message}`,
            );
        }),
    );
  }
  await Promise.allSettled(tarefas);
  apps.forEach((name) => espelhadosNaSessao.add(String(name)));
  ignorados.forEach((name) => ignoradosNaSessao.add(String(name)));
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
  // Long sessions must not accumulate keys indefinitely.
  if (linkedNodes.size > 400) linkedNodes.clear();
}

export function systemAudioMode() {
  if (process.platform === "linux") return "virtual-source";
  return "unsupported";
}

export async function canExcludeSelf() {
  if (systemAudioMode() !== "virtual-source") return false;
  return canTeeStreams();
}

export async function isAvailable() {
  if (systemAudioMode() !== "virtual-source") return false;
  try {
    await pactl(["info"], 3000);
    return true;
  } catch {
    return false;
  }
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
        // The virtual sink itself is not an output that makes sense to capture.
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

// Leftovers from a previous run that ended in a crash.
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
    // Without waiting: sharing starts immediately and the links come right
    // after, with the periodic scan handling whatever appears later.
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
  // Pure PulseAudio: with no graph to choose streams, the whole monitor remains.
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
  // The source depends on the virtual sink: unload in reverse order.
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
      modo: "desconhecido",
      espelhados: [],
      ignorados: [],
    }
  );
}

export function isRunning() {
  return Boolean(sourceModuleId || mixModuleId);
}
