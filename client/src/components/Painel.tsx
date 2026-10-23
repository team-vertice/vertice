import "./Painel.css";
import type { ReactNode } from "react";

interface Props {
  titulo?: string;
  descricao?: string;
  children: ReactNode;
  className?: string;
}

export function Painel({ titulo, descricao, children, className = "" }: Props) {
  return (
    <section className={`painel ${className}`.trim()}>
      {titulo && <h3 className="painel__titulo">{titulo}</h3>}
      {descricao && <p className="painel__descricao">{descricao}</p>}
      {children}
    </section>
  );
}
