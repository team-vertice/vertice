// Chosen shortcut keys. In the desktop app the source of truth is the main
// process (one setting for every server); the browser keeps using localStorage.
import { create } from "zustand";
import { STORAGE } from "@/config";
import { getDesktopBridge } from "@/lib/desktop/bridge";
import type { ShortcutAction } from "@/lib/shortcuts/shortcuts";

export type ShortcutMap = Record<ShortcutAction, string | null>;

// The same as Discord: those who come from there already have their fingers trained.
// "Only the sound" starts without a key: an obvious pattern (Ctrl+Shift+S) would be taken from the
// entire system, and is the "save as" of almost every program.
export const DEFAULT_SHORTCUTS: ShortcutMap = {
  microfone: "Ctrl+Shift+M",
  som: null,
  audio: "Ctrl+Shift+D",
};

const ACTIONS = Object.keys(DEFAULT_SHORTCUTS) as ShortcutAction[];

const sameMap = (left: ShortcutMap, right: ShortcutMap): boolean =>
  ACTIONS.every((action) => left[action] === right[action]);

function mergeShortcuts(saved: unknown): ShortcutMap {
  const map = { ...DEFAULT_SHORTCUTS };
  if (!saved || typeof saved !== "object") return map;
  for (const action of ACTIONS) {
    const value = (saved as Record<string, unknown>)[action];
    if (typeof value === "string" || value === null) map[action] = value;
  }
  return map;
}

function readShortcuts(): ShortcutMap {
  try {
    return mergeShortcuts(
      JSON.parse(localStorage.getItem(STORAGE.shortcuts) ?? "null"),
    );
  } catch {
    /*
     * damaged or without access: the defaults remain
     */
    return { ...DEFAULT_SHORTCUTS };
  }
}

// Newer desktop builds expose the global store. Older ones only have
// definirAtalhos and keep working from localStorage.
const hasGlobalShortcuts = () =>
  typeof window !== "undefined" &&
  Boolean(getDesktopBridge()?.lerAtalhos);

interface ShortcutsState {
  shortcuts: ShortcutMap;
  /**
   * On desktop, false until the global map arrives from the main process.
   * The hook must not register the per-server localStorage in the meantime.
   */
  hydrated: boolean;
  /**
   * Shortcut that the system refused (in use by another program), by action.
   */
  rejected: Partial<Record<ShortcutAction, string>>;
  /**
   * Saving a new combination: shortcuts are suspended in the meantime.
   */
  capturing: boolean;
  setCapturing: (capturing: boolean) => void;
  setShortcut: (action: ShortcutAction, shortcut: string | null) => void;
  setRejected: (rejected: Partial<Record<ShortcutAction, string>>) => void;
  /**
   * Applies the desktop-wide map (or keeps the current one when there is no
   * saved file yet, which migrates the active server's localStorage).
   */
  hydrate: (saved: unknown) => void;
}

export const useShortcuts = create<ShortcutsState>((set, get) => ({
  shortcuts: readShortcuts(),
  hydrated: !hasGlobalShortcuts(),
  rejected: {},
  capturing: false,
  setCapturing: (capturing) => set({ capturing }),
  hydrate: (saved) => {
    const next = saved ? mergeShortcuts(saved) : get().shortcuts;
    if (sameMap(get().shortcuts, next)) {
      if (!get().hydrated) set({ hydrated: true });
      return;
    }
    set({ shortcuts: next, hydrated: true });
  },
  setShortcut: (action, shortcut) =>
    set((state) => {
      // The same combination in two actions would make one trigger both.
      const shortcuts = { ...state.shortcuts };
      for (const other of ACTIONS)
        if (other !== action && shortcut && shortcuts[other] === shortcut)
          shortcuts[other] = null;
      shortcuts[action] = shortcut;
      try {
        localStorage.setItem(STORAGE.shortcuts, JSON.stringify(shortcuts));
      } catch {
        /*
         * private mode: valid only in this session
         */
      }
      return { shortcuts };
    }),
  setRejected: (rejected) => set({ rejected }),
}));
