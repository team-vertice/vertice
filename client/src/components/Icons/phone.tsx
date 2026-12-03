interface PhoneIconProps {
  isMuted: boolean;
}

export function PhoneIcon({ isMuted }: PhoneIconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path className="glyph" d="M4 14v-2a8 8 0 0 1 16 0v2" />
      <path className="glyph" d="M4 14h3v6H5a1 1 0 0 1-1-1v-5Z" />
      <path className="glyph" d="M20 14h-3v6h2a1 1 0 0 0 1-1v-5Z" />
      {isMuted && <path className="slash" d="M4 4l16 16" />}
    </svg>
  );
}
