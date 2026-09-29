import { useEffect, useState } from "react";
import { nivelDoMicrofone } from "@/lib/runtime";

/** Lê o nível por quadro de animação: é medição contínua, não estado de store. */
export function useNivelDoMicrofone(ativo: boolean): number {
  const [nivel, setNivel] = useState(0);

  useEffect(() => {
    if (!ativo) return;
    let pedido = 0;
    const medir = () => {
      setNivel(nivelDoMicrofone());
      pedido = requestAnimationFrame(medir);
    };
    pedido = requestAnimationFrame(medir);
    return () => cancelAnimationFrame(pedido);
  }, [ativo]);

  return nivel;
}
