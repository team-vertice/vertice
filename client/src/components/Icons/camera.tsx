/**
 * Camera icon of the call button. Shared with the status icons so the room list
 * shows exactly the same drawing as the control.
 */
export function CameraIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect className="glyph" x="3" y="6" width="12.5" height="12" rx="2" />
      <path className="glyph" d="M15.5 10.2 21 7.5v9l-5.5-2.7" />
    </svg>
  );
}
