// Validation of accelerators coming over IPC. Lives outside the main process
// so it can be tested without loading Electron. Accepts any number of
// modifiers (Ctrl+Shift+S, Ctrl+Alt+Shift+Super+S…) and any key Electron
// knows in this version.
const MODIFICADORES = new Set(["Ctrl", "Alt", "Shift", "Super"]);

const TECLAS = new Set([
  ...Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i)),
  ...Array.from({ length: 10 }, (_, i) => String(i)),
  ...Array.from({ length: 24 }, (_, i) => `F${i + 1}`),
  ...Array.from({ length: 10 }, (_, i) => `num${i}`),
  "numadd", "numsub", "nummult", "numdiv", "numdec", "numenter",
  "Space", "Return", "Esc", "Tab", "Backspace", "Capslock", "Numlock", "Scrolllock", "Pause",
  "Up", "Down", "Left", "Right", "Home", "End", "PageUp", "PageDown", "Insert", "Delete",
  "-", "=", "[", "]", "\\", ";", "'", "`", ",", ".", "/",
  "MediaPlayPause", "MediaStop", "MediaNextTrack", "MediaPreviousTrack", "VolumeUp", "VolumeDown", "VolumeMute",
]);

export function atalhoGlobalValido(atalho) {
  if (typeof atalho !== "string" || !atalho) return false;
  const partes = atalho.split("+");
  const tecla = partes.pop();
  if (!TECLAS.has(tecla) || new Set(partes).size !== partes.length) return false;
  return partes.every((parte) => MODIFICADORES.has(parte));
}

// libuiohook key codes (same as UiohookKey), mapped to the name the renderer
// records. Keyboard keys only: modifiers come in as flags.
const NOME_DO_CODIGO = new Map([
  ...[30, 48, 46, 32, 18, 33, 34, 35, 23, 36, 37, 38, 50, 49, 24, 25, 16, 19, 31, 20, 22, 47, 17, 45, 21, 44].map(
    (codigo, i) => [codigo, String.fromCharCode(65 + i)],
  ),
  ...[11, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((codigo, i) => [codigo, String(i)]),
  ...[59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 87, 88, 91, 92, 93, 99, 100, 101, 102, 103, 104, 105, 106, 107].map(
    (codigo, i) => [codigo, `F${i + 1}`],
  ),
  ...[82, 79, 80, 81, 75, 76, 77, 71, 72, 73].map((codigo, i) => [codigo, `num${i}`]),
  [55, "nummult"], [78, "numadd"], [74, "numsub"], [83, "numdec"], [3637, "numdiv"], [0x0e1c, "numenter"],
  [57, "Space"], [28, "Return"], [1, "Esc"], [15, "Tab"], [14, "Backspace"],
  [58, "Capslock"], [69, "Numlock"], [70, "Scrolllock"], [0x0e45, "Pause"],
  [57416, "Up"], [57424, "Down"], [57419, "Left"], [57421, "Right"],
  [3655, "Home"], [3663, "End"], [3657, "PageUp"], [3665, "PageDown"], [3666, "Insert"], [3667, "Delete"],
  [12, "-"], [13, "="], [26, "["], [27, "]"], [43, "\\"], [0x0e46, "\\"],
  [39, ";"], [40, "'"], [41, "`"], [51, ","], [52, "."], [53, "/"],
  [0xe022, "MediaPlayPause"], [0xe024, "MediaStop"], [0xe019, "MediaNextTrack"], [0xe010, "MediaPreviousTrack"],
  [0xe030, "VolumeUp"], [0xe02e, "VolumeDown"], [0xe020, "VolumeMute"],
]);

/** The text of the pressed shortcut (same format as the renderer), or null. */
export function atalhoDoTeclado(evento) {
  const tecla = NOME_DO_CODIGO.get(evento.keycode);
  if (!tecla) return null;
  return [
    evento.ctrlKey && "Ctrl",
    evento.altKey && "Alt",
    evento.shiftKey && "Shift",
    evento.metaKey && "Super",
    tecla,
  ]
    .filter(Boolean)
    .join("+");
}

/**
 * Listen-only shortcuts: the key goes through to the focused program (M keeps
 * typing M) and the action happens alongside. `teclado` emits "keydown"/"keyup"
 * with libuiohook events — the real uIOhook in the app, an EventEmitter in tests.
 */
export function criarEscutaPassiva({ teclado, aoAcionar }) {
  let porAtalho = new Map();
  // Holding a key repeats keydown: trigger only on the first, until released.
  const apertadas = new Set();
  teclado.on("keydown", (evento) => {
    if (apertadas.has(evento.keycode)) return;
    apertadas.add(evento.keycode);
    const acao = porAtalho.get(atalhoDoTeclado(evento));
    if (acao) aoAcionar(acao);
  });
  teclado.on("keyup", (evento) => apertadas.delete(evento.keycode));

  return {
    definir(mapa) {
      const recusados = {};
      porAtalho = new Map();
      for (const [acao, atalho] of Object.entries(mapa ?? {})) {
        if (atalho === null) continue;
        if (!atalhoGlobalValido(atalho)) recusados[acao] = "combinação inválida";
        else porAtalho.set(atalho, acao);
      }
      return { recusados };
    },
  };
}
