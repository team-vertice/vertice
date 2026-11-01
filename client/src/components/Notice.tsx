import "./Notice.css";
import { useEffect } from "react";

interface Props {
  mensagem: string | null;
  aoExpirar: () => void;
  duracao?: number;
}

export function Aviso({ mensagem: message, aoExpirar, duracao = 6000 }: Props) {
  useEffect(() => {
    if (!message) return;
    const id = setTimeout(aoExpirar, duracao);
    return () => clearTimeout(id);
  }, [message, duracao, aoExpirar]);

  if (!message) return null;
  // The class is `toast` because that is where the style of this box on the sheet comes from
  // main: with another name, the warning appeared as loose text at the end of the page.
  return (
    <div
      className="toast visible"
      role="status"
      aria-live="polite"
      data-testid="aviso"
    >
      {message}
    </div>
  );
}
