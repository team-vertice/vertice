import { useEffect, useRef, useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useFloatingPanel } from "@/hooks/useFloatingPanel";
import { safeStyles } from "@/lib/button-styles";
import { triggerBotButton } from "@/lib/runtime";
import { sanitizeSvg } from "@/lib/svg";
import { textParts } from "@/lib/text-with-buttons";
import {
  isTextButton,
  type ButtonAction,
  type BotButton,
  type TextButton,
} from "@/types/domain";

interface Props {
  /**
 * Bot ID without the `bot:` prefix (this is what the server expects).
 */
  botId: string;
  name: string;
  buttons: BotButton[];
}

/**
 * How long the button is "sending" after clicking (the server responds first).
 */
const CLICK_DELAY_MS = 1200;

/**
 * Icon of an action (sanitized), when it has one.
 */
function ActionIcon({ action }: { action: ButtonAction }) {
  const svg = sanitizeSvg(action.Icone);
  if (!svg) return null;
  return (
    <span
      className="participant-button-icon"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

/**
 * The buttons that the bot places on the card itself.
 *
 * The **icon** item triggers the action directly. The **text** item shows the text
 * on the card and opens a popup where the same text appears with each `[chave]`
 * replaced by the button on that key — that's where the action is triggered.
 */
export function BotButtons({ botId, name, buttons }: Props) {
  const { t } = useTranslation();
  const [sending, setSending] = useState<string | null>(null);
  const [open, setOpen] = useState<{ text: TextButton; anchor: DOMRect } | null>(
    null,
  );
  const row = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: false, end: false });

  // The row is a carousel: when the card gets narrow, the item at the edge fades
  // instead of being cut by the card. The classes only appear while there is
  // something hidden on that side.
  useEffect(() => {
    const element = row.current;
    if (!element) return;
    const update = () => {
      const hidden = element.scrollWidth - element.clientWidth;
      const start = element.scrollLeft > 2;
      const end = hidden > 2 && element.scrollLeft < hidden - 2;
      setEdges((current) =>
        current.start === start && current.end === end
          ? current
          : { start, end },
      );
    };
    update();
    const onWheel = (event: WheelEvent) => {
      if (element.scrollWidth <= element.clientWidth) return;
      const delta =
        Math.abs(event.deltaY) >= Math.abs(event.deltaX)
          ? event.deltaY
          : event.deltaX;
      if (!delta) return;
      event.preventDefault();
      element.scrollLeft += delta;
    };
    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    observer?.observe(element);
    element.addEventListener("scroll", update, { passive: true });
    element.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("resize", update);
    return () => {
      observer?.disconnect();
      element.removeEventListener("scroll", update);
      element.removeEventListener("wheel", onWheel);
      window.removeEventListener("resize", update);
    };
  }, [buttons]);

  const trigger = (action: string) => {
    setSending(action);
    triggerBotButton(botId, action);
    window.setTimeout(
      () => setSending((current) => (current === action ? null : current)),
      CLICK_DELAY_MS,
    );
  };

  if (!buttons.length) return null;

  /**
   * Pulls exactly one item, whatever its width. Using the previous item's width
   * would skip or stop halfway when text and icon buttons are mixed.
   */
  const scrollByOne = (direction: -1 | 1) => {
    const element = row.current;
    if (!element) return;
    const items = [...element.children] as HTMLElement[];
    const current = element.scrollLeft;
    const max = element.scrollWidth - element.clientWidth;
    const target =
      direction > 0
        ? (items.find((item) => item.offsetLeft > current + 2)?.offsetLeft ??
          max)
        : ([...items]
            .reverse()
            .find((item) => item.offsetLeft < current - 2)?.offsetLeft ?? 0);
    element.scrollTo({
      left: Math.max(0, Math.min(target, max)),
      behavior: "smooth",
    });
  };

  return (
    <>
      <button
        type="button"
        className="participant-buttons-arrow anterior"
        aria-label={t("call.bot.previousButtons")}
        title={t("call.bot.previousButtons")}
        disabled={!edges.start}
        onClick={() => scrollByOne(-1)}
      >
        ‹
      </button>
      <div
        ref={row}
        className={`participant-buttons${edges.start ? " tem-anterior" : ""}${edges.end ? " tem-proximo" : ""}`}
        data-testid={`botoes-${botId}`}
      >
      {buttons.map((button, index) => {
        if (isTextButton(button)) {
          const keys = Object.values(button.actions);
          const cardLabel = button.label;
          const cardSvg = sanitizeSvg(button.Icone);
          const openPopup = (event: MouseEvent<HTMLButtonElement>) => {
            const anchor = event.currentTarget.getBoundingClientRect();
            setOpen((current) => (current ? null : { text: button, anchor }));
          };
          const title = keys.map((action) => action.actionText ?? action.action).join(" · ");
          // Icon and/or label change the display of the text on the card; without both,
          // the line of text (with the braces as a clue) is what appears.
          if (cardSvg || cardLabel)
            return (
              <button
                key={`text-${index}`}
                type="button"
                className={
                  cardSvg && !cardLabel
                    ? "participant-button"
                    : "participant-button-label"
                }
                title={title}
                aria-label={
                  cardLabel ?? t("call.bot.openActions", { nome: name })
                }
                aria-haspopup="dialog"
                data-testid={`botao-texto-${index}`}
                onClick={openPopup}
              >
                {cardSvg ? (
                  <span
                    className="participant-button-icon"
                    dangerouslySetInnerHTML={{ __html: cardSvg }}
                  />
                ) : null}
                {cardLabel ? <em>{cardLabel}</em> : null}
              </button>
            );
          return (
            <button
              key={`text-${index}`}
              type="button"
              className="participant-button-text"
              title={title}
              aria-label={t("call.bot.openActions", { nome: name })}
              aria-haspopup="dialog"
              data-testid={`botao-texto-${index}`}
              onClick={openPopup}
            >
              {textParts(button.texto, button.actions).map((part, index) =>
                part.type === "text" ? (
                  <span key={index}>{part.value}</span>
                ) : (
                  // On the card, the badge is just a clue as to what the popup contains.
                  <span key={index} className="participant-button-key">
                    {part.action.actionText ?? part.key}
                  </span>
                ),
              )}
            </button>
          );
        }

        const label = button.actionText ?? button.action;
        return (
          <button
            key={button.action}
            type="button"
            className="participant-button"
            title={`${label} — ${name}`}
            aria-label={`${label} — ${name}`}
            data-testid={`botao-${button.action}`}
            disabled={sending === button.action}
            style={safeStyles(button.styles)}
            onClick={() => trigger(button.action)}
          >
            <ActionIcon action={button} />
          </button>
        );
      })}

        {open ? (
          <TextButtonPopover
            text={open.text}
            anchor={open.anchor}
            name={name}
            sending={sending}
            onTrigger={trigger}
            onClose={() => setOpen(null)}
          />
        ) : null}
      </div>
      <button
        type="button"
        className="participant-buttons-arrow proximo"
        aria-label={t("call.bot.nextButtons")}
        title={t("call.bot.nextButtons")}
        disabled={!edges.end}
        onClick={() => scrollByOne(1)}
      >
        ›
      </button>
    </>
  );
}

/**
 * The text item popup: the text with the `[chave]` replaced by the buttons.
 * Each button triggers the action of its key and closes the popup.
 */
function TextButtonPopover({
  text,
  anchor,
  name,
  sending,
  onTrigger,
  onClose,
}: {
  text: TextButton;
  anchor: DOMRect;
  name: string;
  sending: string | null;
  onTrigger: (action: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const first = useRef<HTMLButtonElement>(null);
  const { panel, style } = useFloatingPanel<HTMLDivElement>(anchor, onClose);

  useEffect(() => {
    first.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  let firstButton = true;

  return createPortal(
    <div
      className="floating-panel participant-buttons-popover"
      role="dialog"
      aria-label={t("call.bot.actions", { nome: name })}
      ref={panel}
      style={style}
      data-testid="botoes-do-bot"
    >
      <p className="participant-buttons-text">
        {textParts(text.texto, text.actions).map((part, index) => {
          if (part.type === "text") return <span key={index}>{part.value}</span>;
          const label = part.action.actionText ?? part.action.action;
          const ref = firstButton ? first : undefined;
          firstButton = false;
          return (
            <button
              key={index}
              ref={ref}
              type="button"
              className="participant-button-action"
              title={label}
              aria-label={label}
              data-testid={`botao-${part.action.action}`}
              disabled={sending === part.action.action}
              style={safeStyles(part.action.styles)}
              onClick={() => {
                onTrigger(part.action.action);
                onClose();
              }}
            >
              <ActionIcon action={part.action} />
              {part.action.actionText ? <em>{part.action.actionText}</em> : null}
            </button>
          );
        })}
      </p>
    </div>,
    document.body,
  );
}
