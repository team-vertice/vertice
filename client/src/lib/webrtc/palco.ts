/**
 * Quem aparece no palco de transmissão.
 *
 * A regra existe separada porque o motivo dela não é óbvio: uma track de vídeo
 * remota fica MUDA quando o codificador pausa, e ele pausa sempre que a tela
 * compartilhada está parada. Tirar o painel nesse momento faz a transmissão
 * sumir e voltar sozinha — o "piscar". O último quadro deve continuar ali.
 *
 * Então "muda" só impede o painel de NASCER; nunca o derruba.
 */
export interface CandidatoAoPalco {
  id: string;
  /** O que a pessoa anunciou: é a presença que manda, não a track. */
  compartilhando: boolean;
  track: { readyState: string; muted: boolean } | null | undefined;
}

export function quemMostrarNoPalco(
  candidatos: readonly CandidatoAoPalco[],
  jaNoPalco: readonly string[],
): string[] {
  const presentes = new Set(jaNoPalco);
  return candidatos
    .filter(({ id, compartilhando, track }) => {
      if (!compartilhando) return false;
      if (!track || track.readyState === "ended") return false;
      if (track.muted && !presentes.has(id)) return false;
      return true;
    })
    .map(({ id }) => id);
}
