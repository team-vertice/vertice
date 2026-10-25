import "./Aviso.css";
import { useEffect } from "react";

interface Props {
  mensagem: string | null;
  aoExpirar: () => void;
  duracao?: number;
}

export function Aviso({ mensagem, aoExpirar, duracao = 6000 }: Props) {
  useEffect(() => {
    if (!mensagem) return;
    const id = setTimeout(aoExpirar, duracao);
    return () => clearTimeout(id);
  }, [mensagem, duracao, aoExpirar]);

  if (!mensagem) return null;
  // A classe é `toast` porque é dela que vem o estilo desta caixa na folha
  // principal: com outro nome o aviso saía como texto solto no fim da página.
  return (
    <div
      className="toast visible"
      role="status"
      aria-live="polite"
      data-testid="aviso"
    >
      {mensagem}
    </div>
  );
}
