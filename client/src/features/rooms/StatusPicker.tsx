import "./StatusPicker.css";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { changeStatus } from "@/lib/runtime";
import { useCall } from "@/stores/call";
import { PRESENCE_STATUSES } from "@/types/presence";

/**
 * Own status in the sidebar footer. The store keeps the choice and the runtime
 * sends it to the server; the menu closes on click outside/Esc.
 */
export function StatusPicker() {
  const { t } = useTranslation();
  const status = useCall((state) => state.status);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      toggle.current?.focus();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div className="status-picker" ref={box}>
      <button
        ref={toggle}
        type="button"
        className={`status-picker__toggle is-${status}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t("presence.label")}
        title={t("presence.label")}
        data-testid="status-picker"
        data-status={status}
        onClick={() => setOpen((current) => !current)}
      >
        <i className={`status-dot status-dot--${status}`} /> {t(`presence.${status}`)}
      </button>

      {open && (
        <ul
          className="status-picker__menu"
          role="menu"
          aria-label={t("presence.label")}
          data-testid="status-menu"
        >
          {PRESENCE_STATUSES.map((option) => (
            <li key={option}>
              <button
                type="button"
                role="menuitemradio"
                aria-checked={status === option}
                className={`status-picker__option${status === option ? " is-active" : ""}`}
                data-testid={`status-${option}`}
                onClick={() => {
                  changeStatus(option);
                  setOpen(false);
                  toggle.current?.focus();
                }}
              >
                <i className={`status-dot status-dot--${option}`} />
                <span>{t(`presence.${option}`)}</span>
                {status === option && (
                  <span className="status-picker__check" aria-hidden="true">
                    ✓
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
