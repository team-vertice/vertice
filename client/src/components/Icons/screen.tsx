interface ScreenIconProps {
  /** Screen being shared: the same square the active button shows. */
  sharing?: boolean;
}

/**
 * Screen icon of the call button. It is shared by the status icons so the card
 * and the room list never show a different drawing from the button.
 */
export function ScreenIcon({ sharing = false }: ScreenIconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect className="glyph" x="3" y="4" width="18" height="12.5" rx="2" />
      <path className="glyph" d="M8.5 20.5h7M12 16.5v4" />
      {sharing ? (
        <path className="glyph" d="M9.5 8.5h5v5h-5z" />
      ) : (
        <path className="glyph" d="M12 12.5V7.8m0 0-2 2m2-2 2 2" />
      )}
    </svg>
  );
}
