/**
 * Emoji/text or image (data URL): an effect icon can be anything.
 */
export function EffectIcon({ icon, className = "" }: { icon: string; className?: string }) {
  if (icon.startsWith("data:image/"))
    return <img className={`icone-imagem ${className}`.trim()} src={icon} alt="" draggable={false} />;
  return <span className={className || undefined}>{icon}</span>;
}
