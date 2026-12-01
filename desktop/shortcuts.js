// Validation of accelerators coming over IPC. Lives outside the main process
// so it can be tested without loading Electron. Accepts any number of
// modifiers (Ctrl+Shift+S, Ctrl+Alt+Shift+Super+S…) and any key Electron
// knows in this version.
const MODIFIERS = new Set(["Ctrl", "Alt", "Shift", "Super"]);

const KEYS = new Set([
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

export function isValidGlobalShortcut(shortcut) {
  if (typeof shortcut !== "string" || !shortcut) return false;
  const parts = shortcut.split("+");
  const key = parts.pop();
  if (!KEYS.has(key) || new Set(parts).size !== parts.length) return false;
  return parts.every((part) => MODIFIERS.has(part));
}

// libuiohook key codes (same as UiohookKey), mapped to the name the renderer
// records. Keyboard keys only: modifiers come in as flags.
const CODE_TO_NAME = new Map([
  ...[30, 48, 46, 32, 18, 33, 34, 35, 23, 36, 37, 38, 50, 49, 24, 25, 16, 19, 31, 20, 22, 47, 17, 45, 21, 44].map(
    (code, i) => [code, String.fromCharCode(65 + i)],
  ),
  ...[11, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((code, i) => [code, String(i)]),
  ...[59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 87, 88, 91, 92, 93, 99, 100, 101, 102, 103, 104, 105, 106, 107].map(
    (code, i) => [code, `F${i + 1}`],
  ),
  ...[82, 79, 80, 81, 75, 76, 77, 71, 72, 73].map((code, i) => [code, `num${i}`]),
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
export function shortcutFromKeyboardEvent(event) {
  const key = CODE_TO_NAME.get(event.keycode);
  if (!key) return null;
  return [
    event.ctrlKey && "Ctrl",
    event.altKey && "Alt",
    event.shiftKey && "Shift",
    event.metaKey && "Super",
    key,
  ]
    .filter(Boolean)
    .join("+");
}

/**
 * Listen-only shortcuts: the key goes through to the focused program (M keeps
 * typing M) and the action happens alongside. `teclado` emits "keydown"/"keyup"
 * with libuiohook events — the real uIOhook in the app, an EventEmitter in tests.
 */
export function createPassiveListener({ keyboard, onTrigger }) {
  let byShortcut = new Map();
  // Holding a key repeats keydown: trigger only on the first, until released.
  const pressed = new Set();
  keyboard.on("keydown", (event) => {
    if (pressed.has(event.keycode)) return;
    pressed.add(event.keycode);
    const action = byShortcut.get(shortcutFromKeyboardEvent(event));
    if (action) onTrigger(action);
  });
  keyboard.on("keyup", (event) => pressed.delete(event.keycode));

  return {
    apply(bindings) {
      const rejected = {};
      byShortcut = new Map();
      for (const [action, shortcut] of Object.entries(bindings ?? {})) {
        if (shortcut === null) continue;
        if (!isValidGlobalShortcut(shortcut)) rejected[action] = "invalid combination";
        else byShortcut.set(shortcut, action);
      }
      return { recusados: rejected };
    },
  };
}
