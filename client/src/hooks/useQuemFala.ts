import { useEffect, useState } from "react";
import { AUDIO } from "@/config";
import { EU, esquecerQuemFalava, quemEstaFalando } from "@/lib/audio/fala";
import { useAudio } from "@/stores/audio";
import { useChamada } from "@/stores/chamada";

const iguais = (a: ReadonlySet<string>, b: ReadonlySet<string>) =>
  a.size === b.size && [...a].every((item) => b.has(item));

/**
 * Set of who is speaking, with "I" for the person themselves.
 *
 * Reading is continuous, but the state only changes when someone starts or stops reading.
 * talk: without this the entire room would render ten times per second for nothing.
 */
export function useQuemFala(): ReadonlySet<string> {
  const participantes = useChamada((state) => state.participantes);
  const muted = useAudio((state) => state.mudo);
  const [falando, setFalando] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    const ids = participantes.map((person) => person.id);
    const ler = () => {
      const now = quemEstaFalando(ids, !muted);
      setFalando((anterior) => (iguais(anterior, now) ? anterior : now));
    };
    const relogio = window.setInterval(ler, AUDIO.intervaloDaFala);
    return () => clearInterval(relogio);
  }, [participantes, muted]);

  useEffect(() => esquecerQuemFalava, []);

  return falando;
}

export { EU };
