import { useEffect } from "react";
import { SHORTCUT_ACTIONS, shortcutFromEvent, type ShortcutAction } from "@/lib/shortcuts/shortcuts";
import { getDesktopBridge } from "@/lib/desktop/bridge";
import { useShortcuts } from "@/stores/shortcuts";

/**
 * Links the chosen keys to actions. On the desktop, shortcuts are global —
 * are valid with the app in the background, registered by the main process. No
 * browser, with only the page in focus. In both cases, the key is not taken: it
 * continues with normal function and the action happens together. Who says what each action does is who
 * flame: this hook knows neither microphone nor audio.
 */
export function useKeyboardShortcuts(
  executar: (acao: ShortcutAction) => void,
  ativo: boolean,
): void {
  const shortcuts = useShortcuts((state) => state.shortcuts);
  const capturing = useShortcuts((state) => state.capturing);
  const enabled = ativo && !capturing;

  useEffect(() => {
    const ponte = getDesktopBridge();
    if (ponte?.definirAtalhos && ponte.aoAtalho) {
      const request = enabled
        ? shortcuts
        : Object.fromEntries(SHORTCUT_ACTIONS.map((acao) => [acao, null]));
      void ponte.definirAtalhos(request).then((resposta) =>
        useShortcuts.getState().setRejected(resposta?.recusados ?? {}),
      );
      const stop = ponte.aoAtalho((acao) => {
        if ((SHORTCUT_ACTIONS as readonly string[]).includes(acao)) executar(acao as ShortcutAction);
      });
      return stop;
    }
    if (!enabled) return;
    const aoTeclar = (event: KeyboardEvent) => {
      const apertado = shortcutFromEvent(event);
      if (!apertado) return;
      const acao = (Object.keys(shortcuts) as ShortcutAction[]).find((a) => shortcuts[a] === apertado);
      if (!acao) return;
      // Without preventDefault: the key continues doing what it does (the M spells M
      // in chat) and the action happens together, just like on the desktop.
      executar(acao);
    };
    document.addEventListener("keydown", aoTeclar);
    return () => document.removeEventListener("keydown", aoTeclar);
  }, [shortcuts, enabled, executar]);
}
