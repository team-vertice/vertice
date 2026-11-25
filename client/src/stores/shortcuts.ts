// Chosen shortcut keys. Stored on this machine; whoever executes them is the
// useShortcuts hook (global on desktop, on page in browser).
import { create } from "zustand";
import { STORAGE } from "@/config";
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

function readShortcuts(): ShortcutMap {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE.shortcuts) ?? "null");
    if (saved && typeof saved === "object") {
      const map = { ...DEFAULT_SHORTCUTS };
      for (const action of Object.keys(map) as ShortcutAction[])
        if (
          action in saved &&
          (typeof saved[action] === "string" || saved[action] === null)
        )
          map[action] = saved[action];
      return map;
    }
  } catch {
    /*
     * damaged or without access: the defaults remain
     */
  }
  return { ...DEFAULT_SHORTCUTS };
}

interface ShortcutsState {
  shortcuts: ShortcutMap;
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
}

export const useShortcuts = create<ShortcutsState>((set) => ({
  shortcuts: readShortcuts(),
  rejected: {},
  capturing: false,
  setCapturing: (capturing) => set({ capturing }),
  setShortcut: (action, shortcut) =>
    set((state) => {
      // The same combination in two actions would make one trigger both.
      const shortcuts = { ...state.shortcuts };
      for (const other of Object.keys(shortcuts) as ShortcutAction[])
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
