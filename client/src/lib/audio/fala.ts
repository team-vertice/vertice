// Quem está falando agora.
//
// A detecção é local: o nível de cada voz é medido no próprio grafo de
// reprodução, e o da pessoa no medidor do microfone. Nada disso viaja pela
// rede — anunciar "estou falando" a cada sílaba custaria tráfego e chegaria
// atrasado, enquanto o áudio que decide já está aqui.
import { AUDIO } from "@/config";
import { nivelDaVozDe } from "./grafo";
import { cadeiaAplicada, nivelDoMicrofone } from "./microfone";

/** Último instante em que cada um passou do limiar. */
const ultimoSom = new Map<string, number>();

/** Identificador da própria pessoa nesta medição. */
export const EU = "eu";

/**
 * Quem passou do limiar agora, ou passou há pouco. A espera evita a marca
 * piscando entre as sílabas de uma mesma frase.
 */
export function quemEstaFalando(
  idsRemotos: readonly string[],
  microfoneAberto: boolean,
): Set<string> {
  const agora = performance.now();
  const falando = new Set<string>();

  const avaliar = (id: string, nivel: number) => {
    if (nivel >= AUDIO.limiarDeFala) ultimoSom.set(id, agora);
    const desde = ultimoSom.get(id);
    if (desde !== undefined && agora - desde < AUDIO.esperaDaFala)
      falando.add(id);
  };

  // Com o microfone fechado não há o que anunciar, nem restos de antes. E o
  // portão da sensibilidade entra na conta: se ele está fechado, ninguém está
  // ouvindo, por mais que o medidor acuse som.
  if (microfoneAberto) {
    const portao = cadeiaAplicada().portao ?? 1;
    avaliar(EU, nivelDoMicrofone() * portao);
  } else ultimoSom.delete(EU);

  for (const id of idsRemotos) avaliar(id, nivelDaVozDe(id));

  // Quem saiu da sala não precisa continuar ocupando memória.
  for (const id of ultimoSom.keys())
    if (id !== EU && !idsRemotos.includes(id)) ultimoSom.delete(id);

  return falando;
}

export function esquecerQuemFalava(): void {
  ultimoSom.clear();
}
