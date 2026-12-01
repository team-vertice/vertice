import { useEffect } from "react";
import { SHORTCUT_ACTIONS, shortcutFromEvent, type ShortcutAction } from "@/lib/shortcuts/shortcuts";
import { getDesktopBridge } from "@/lib/desktop/bridge";
import { useShortcuts } from "@/stores/shortcuts";

/**
 * Links the chosen keys to actions. On the desktop, shortcuts are global —
 * they are valid with the app in the background, registered by the main process. In the
 * browser, only with the page in focus. In both cases, the key is not taken: it
 * continues with its normal function and the action happens together. Who says what each action does is who
 * calls: this hook knows neither microphone nor audio.
 */
export function useKeyboardShortcuts(
  run: (action: ShortcutAction) => void,
  active: boolean,
): void {
  const shortcuts = useShortcuts((state) => state.shortcuts);
  const capturing = useShortcuts((state) => state.capturing);
  const enabled = active && !capturing;

  useEffect(() => {
    const bridge = getDesktopBridge();
    if (bridge?.definirAtalhos && bridge.aoAtalho) {
      const request = enabled
        ? shortcuts
        : Object.fromEntries(SHORTCUT_ACTIONS.map((action) => [action, null]));
      void bridge.definirAtalhos(request).then((response) =>
        useShortcuts.getState().setRejected(response?.recusados ?? {}),
      );
      const stop = bridge.aoAtalho((action) => {
        if ((SHORTCUT_ACTIONS as readonly string[]).includes(action)) run(action as ShortcutAction);
      });
      return stop;
    }
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const pressed = shortcutFromEvent(event);
      if (!pressed) return;
      const action = (Object.keys(shortcuts) as ShortcutAction[]).find((a) => shortcuts[a] === pressed);
      if (!action) return;
      // Without preventDefault: the key continues doing what it does (the M spells M
      // in chat) and the action happens together, just like on the desktop.
      run(action);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [shortcuts, enabled, run]);
}
