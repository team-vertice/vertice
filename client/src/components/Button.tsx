import "./Button.css";
import type { ButtonHTMLAttributes, ReactNode } from "react";

type Aparencia = "primario" | "neutro" | "perigo" | "icone";

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  aparencia?: Aparencia;
  ativo?: boolean;
  children: ReactNode;
}

export function Botao({
  aparencia = "neutro",
  ativo = false,
  className = "",
  children,
  ...resto
}: Props) {
  const classes = ["botao", `botao--${aparencia}`, ativo ? "is-ativo" : "", className]
    .filter(Boolean)
    .join(" ");
  return (
    <button type="button" className={classes} aria-pressed={ativo || undefined} {...resto}>
      {children}
    </button>
  );
}
