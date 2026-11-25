import "./ShortcutSettings.css";
import "@/styles/actions.css";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  shortcutFromEvent,
  formatShortcut,
  shortcutProblem,
  type ShortcutAction,
} from "@/lib/shortcuts/shortcuts";
import { getDesktopBridge } from "@/lib/desktop/bridge";
import { DEFAULT_SHORTCUTS, useShortcuts } from "@/stores/shortcuts";

const ACTIONS: {
  action: ShortcutAction;
  labelKey: "shortcuts.mute" | "shortcuts.deafen" | "shortcuts.both";
  detailKey:
    | "shortcuts.muteDetail"
    | "shortcuts.deafenDetail"
    | "shortcuts.bothDetail";
}[] = [
  {
    action: "microfone",
    labelKey: "shortcuts.mute",
    detailKey: "shortcuts.muteDetail",
  },
  {
    action: "som",
    labelKey: "shortcuts.deafen",
    detailKey: "shortcuts.deafenDetail",
  },
  {
    action: "audio",
    labelKey: "shortcuts.both",
    detailKey: "shortcuts.bothDetail",
  },
];

export function ShortcutSettings() {
  const { t } = useTranslation();
  const shortcuts = useShortcuts((state) => state.shortcuts);
  const rejected = useShortcuts((state) => state.rejected);
  const { setShortcut: set, setCapturing } = useShortcuts.getState();
  const [recording, setRecording] = useState<ShortcutAction | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const isGlobal = Boolean(getDesktopBridge()?.definirAtalhos);
  // The main process returns the reason in text (old contract); known reasons
  // gain interface translation.
  const translatedReason = (reason: string) => {
    const key =
      reason === "invalid combination" || reason === "invalid"
        ? "shortcuts.invalidCombination"
        : reason === "in use by another program" || reason === "inUse"
          ? "shortcuts.inUse"
          : null;
    return key ? t(key) : reason;
  };

  // Recording: the next complete combination becomes the shortcut. Esc gives up.
  useEffect(() => {
    if (!recording) return;
    setCapturing(true);
    const onKeyDown = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.code === "Escape") {
        setRecording(null);
        setProblem(null);
        return;
      }
      const shortcut = shortcutFromEvent(event);
      if (!shortcut) return; // only modifiers so far
      const reason = shortcutProblem(shortcut);
      if (reason) return setProblem(reason);
      set(recording, shortcut);
      setProblem(null);
      setRecording(null);
    };
    // On capture: arrives before any other listener (including the modal's Esc).
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      setCapturing(false);
    };
  }, [recording, set, setCapturing]);

  return (
    <div className="hotkeys" data-testid="shortcut-settings">
      <h3 className="config-titulo">{t("shortcuts.title")}</h3>
      <p className="modal-hint">
        {isGlobal ? t("shortcuts.globalHint") : t("shortcuts.browserHint")}
      </p>
      {ACTIONS.map(({ action, labelKey, detailKey }) => (
        <div className="hotkey-row" key={action}>
          <span className="hotkey-label">
            {t(labelKey)} <small>{t(detailKey)}</small>
          </span>
          <kbd
            className={`hotkey-keys${recording === action ? " is-recording" : ""}`}
            data-testid={`shortcut-${action}`}
          >
            {recording === action
              ? t("shortcuts.recording")
              : formatShortcut(shortcuts[action])}
          </kbd>
          <div className="hotkey-actions">
            <button
              type="button"
              className="secondary-button"
              data-testid={`change-shortcut-${action}`}
              onClick={() => {
                setProblem(null);
                setRecording(recording === action ? null : action);
              }}
            >
              {recording === action
                ? t("shortcuts.cancel")
                : t("shortcuts.change")}
            </button>
            <button
              type="button"
              className="secondary-button"
              disabled={!shortcuts[action]}
              data-testid={`remove-shortcut-${action}`}
              onClick={() => set(action, null)}
            >
              {t("shortcuts.remove")}
            </button>
          </div>
          {rejected[action] && (
            <small className="hotkey-error" role="alert">
              {t("shortcuts.failed", {
                motivo: translatedReason(rejected[action]),
              })}
            </small>
          )}
        </div>
      ))}
      {problem && (
        <p className="hotkey-error" role="alert" data-testid="shortcut-problem">
          {problem}
        </p>
      )}
      <button
        type="button"
        className="link-button"
        onClick={() => {
          for (const { action } of ACTIONS) set(action, DEFAULT_SHORTCUTS[action]);
        }}
      >
        {t("shortcuts.restoreDefaults")}
      </button>
    </div>
  );
}
