/** Emoji/texto ou imagem (data URL): o ícone de um efeito pode ser qualquer um. */
export function IconeDoEfeito({ icone, className = "" }: { icone: string; className?: string }) {
  if (icone.startsWith("data:image/"))
    return <img className={`icone-imagem ${className}`.trim()} src={icone} alt="" draggable={false} />;
  return <span className={className || undefined}>{icone}</span>;
}
