import { useEffect, useState } from "react";
import { AUDIO } from "@/config";
import { EU, esquecerQuemFalava, quemEstaFalando } from "@/lib/audio/fala";
import { useAudio } from "@/stores/audio";
import { useChamada } from "@/stores/chamada";

const iguais = (a: ReadonlySet<string>, b: ReadonlySet<string>) =>
  a.size === b.size && [...a].every((item) => b.has(item));

/**
 * Conjunto de quem está falando, com "eu" para a própria pessoa.
 *
 * A leitura é contínua, mas o estado só muda quando alguém começa ou para de
 * falar: sem isso a sala inteira renderizaria dez vezes por segundo à toa.
 */
export function useQuemFala(): ReadonlySet<string> {
  const participantes = useChamada((estado) => estado.participantes);
  const mudo = useAudio((estado) => estado.mudo);
  const [falando, setFalando] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    const ids = participantes.map((pessoa) => pessoa.id);
    const ler = () => {
      const agora = quemEstaFalando(ids, !mudo);
      setFalando((anterior) => (iguais(anterior, agora) ? anterior : agora));
    };
    const relogio = window.setInterval(ler, AUDIO.intervaloDaFala);
    return () => clearInterval(relogio);
  }, [participantes, mudo]);

  useEffect(() => esquecerQuemFalava, []);

  return falando;
}

export { EU };
