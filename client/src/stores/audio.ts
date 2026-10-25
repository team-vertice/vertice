// Ajustes de áudio. Todos locais, exceto o ganho do microfone — que muda o que
// os outros ouvem e por isso fica numa seção separada da interface.
import { create } from "zustand";
import { ARMAZENAMENTO, PADROES } from "@/config";
import type {
  PreferenciasDoMicrofone,
  VolumesDoParticipante,
} from "@/types/domain";

function lerJson<T>(chave: string, padrao: T): T {
  try {
    const bruto = localStorage.getItem(chave);
    return bruto ? ({ ...padrao, ...JSON.parse(bruto) } as T) : padrao;
  } catch {
    return padrao;
  }
}

function lerNumero(chave: string, padrao: number): number {
  const bruto = Number(localStorage.getItem(chave));
  return Number.isFinite(bruto) && localStorage.getItem(chave) !== null
    ? bruto
    : padrao;
}

function lerTexto(chave: string): string {
  try {
    return localStorage.getItem(chave) ?? "";
  } catch {
    return "";
  }
}

/** Texto vazio é "padrão do sistema": nada a guardar. */
function guardarOuApagar(chave: string, valor: string): void {
  try {
    if (valor) localStorage.setItem(chave, valor);
    else localStorage.removeItem(chave);
  } catch {
    /* modo privado: vale só para esta sessão */
  }
}

function guardar(chave: string, valor: unknown): void {
  try {
    localStorage.setItem(
      chave,
      typeof valor === "string" ? valor : JSON.stringify(valor),
    );
  } catch {
    /* modo privado: vale só para esta sessão */
  }
}

/**
 * Limiar do portão do microfone, em amplitude de 0 a 1 — não a posição do
 * controle. Uma versão anterior gravou aqui o valor cru do controle (0 a 30),
 * que como amplitude manteria o microfone sempre fechado; acima de 1 é
 * impossível, então é leitura antiga e volta para a escala certa.
 */
function lerSensibilidade(): number {
  const guardado = lerNumero(ARMAZENAMENTO.sensibilidade, 0);
  return Math.min(1, Math.max(0, guardado > 1 ? guardado / 100 : guardado));
}

interface EstadoDoAudio {
  mudo: boolean;
  surdo: boolean;
  microfoneAntesDaSurdez: boolean;
  volumeGeral: number;
  ganhoDoMicrofone: number;
  sensibilidade: number;
  preferenciasDoMicrofone: PreferenciasDoMicrofone;
  /** Volumes guardados por NOME: o id muda a cada conexão. */
  volumes: Record<string, VolumesDoParticipante>;
  avisosSonoros: boolean;
  /** Aceitar o "chamar atenção" (tela treme e toca som) vindo de outros. */
  receberShake: boolean;
  /** Avisar de mensagens e menções do chat (cartão ou notificação do sistema). */
  notificacoes: boolean;
  /** Tocar o som quando uma notificação chega. */
  somDasNotificacoes: boolean;
  /** Volume local dos efeitos do painel (o que eu ouço, meu e dos outros). */
  volumeDosEfeitos: number;
  protecaoExtra: boolean;
  /** deviceId escolhido; vazio é o padrão do sistema. */
  microfoneId: string;
  saidaId: string;

  definirMudo: (mudo: boolean) => void;
  definirSurdo: (surdo: boolean, microfoneAntes?: boolean) => void;
  definirVolumeGeral: (valor: number) => void;
  definirGanhoDoMicrofone: (valor: number) => void;
  definirSensibilidade: (valor: number) => void;
  definirPreferencias: (mudanca: Partial<PreferenciasDoMicrofone>) => void;
  volumesDe: (nome: string) => VolumesDoParticipante;
  ajustarVolume: (nome: string, mudanca: Partial<VolumesDoParticipante>) => void;
  definirAvisosSonoros: (ativo: boolean) => void;
  definirReceberShake: (ativo: boolean) => void;
  definirNotificacoes: (ativo: boolean) => void;
  definirSomDasNotificacoes: (ativo: boolean) => void;
  definirVolumeDosEfeitos: (valor: number) => void;
  definirProtecaoExtra: (ativo: boolean) => void;
  definirMicrofoneId: (id: string) => void;
  definirSaidaId: (id: string) => void;
}

export const useAudio = create<EstadoDoAudio>((set, get) => ({
  // O microfone nasce ligado: entrar numa chamada não muda o que a pessoa
  // escolheu. Quem quiser silêncio desliga — e a escolha vale até o app fechar.
  mudo: false,
  surdo: false,
  microfoneAntesDaSurdez: true,
  volumeGeral: lerNumero(ARMAZENAMENTO.volumeGeral, 1),
  ganhoDoMicrofone: lerNumero(ARMAZENAMENTO.ganhoDoMicrofone, 1),
  sensibilidade: lerSensibilidade(),
  preferenciasDoMicrofone: lerJson(ARMAZENAMENTO.microfone, {
    ...PADROES.microfone,
  }),
  volumes: lerJson<Record<string, VolumesDoParticipante>>(
    ARMAZENAMENTO.volumes,
    {},
  ),
  avisosSonoros: localStorage.getItem(ARMAZENAMENTO.avisosSonoros) !== "0",
  volumeDosEfeitos: lerNumero(ARMAZENAMENTO.volumeDosEfeitos, 1),
  receberShake: localStorage.getItem(ARMAZENAMENTO.receberShake) !== "0",
  notificacoes: localStorage.getItem(ARMAZENAMENTO.notificacoes) !== "0",
  somDasNotificacoes: localStorage.getItem(ARMAZENAMENTO.somDasNotificacoes) !== "0",
  protecaoExtra: localStorage.getItem(ARMAZENAMENTO.protecaoDeRetorno) === "1",
  microfoneId: lerTexto(ARMAZENAMENTO.microfoneId),
  saidaId: lerTexto(ARMAZENAMENTO.saidaId),

  definirMudo: (mudo) => set({ mudo }),
  definirSurdo: (surdo, microfoneAntes) =>
    set((estado) => ({
      surdo,
      microfoneAntesDaSurdez: microfoneAntes ?? estado.microfoneAntesDaSurdez,
    })),
  definirVolumeGeral: (volumeGeral) => {
    guardar(ARMAZENAMENTO.volumeGeral, String(volumeGeral));
    set({ volumeGeral });
  },
  definirGanhoDoMicrofone: (ganhoDoMicrofone) => {
    guardar(ARMAZENAMENTO.ganhoDoMicrofone, String(ganhoDoMicrofone));
    set({ ganhoDoMicrofone });
  },
  definirSensibilidade: (sensibilidade) => {
    guardar(ARMAZENAMENTO.sensibilidade, String(sensibilidade));
    set({ sensibilidade });
  },
  definirPreferencias: (mudanca) =>
    set((estado) => {
      const preferenciasDoMicrofone = {
        ...estado.preferenciasDoMicrofone,
        ...mudanca,
      };
      guardar(ARMAZENAMENTO.microfone, preferenciasDoMicrofone);
      return { preferenciasDoMicrofone };
    }),
  volumesDe: (nome) =>
    get().volumes[nome] ?? { ...PADROES.volumes },
  ajustarVolume: (nome, mudanca) =>
    set((estado) => {
      const atual = estado.volumes[nome] ?? { ...PADROES.volumes };
      const volumes = { ...estado.volumes, [nome]: { ...atual, ...mudanca } };
      guardar(ARMAZENAMENTO.volumes, volumes);
      return { volumes };
    }),
  definirAvisosSonoros: (avisosSonoros) => {
    guardar(ARMAZENAMENTO.avisosSonoros, avisosSonoros ? "1" : "0");
    set({ avisosSonoros });
  },
  definirVolumeDosEfeitos: (valor) => {
    const volumeDosEfeitos = Math.min(2, Math.max(0, valor));
    guardar(ARMAZENAMENTO.volumeDosEfeitos, String(volumeDosEfeitos));
    set({ volumeDosEfeitos });
  },
  definirReceberShake: (receberShake) => {
    guardar(ARMAZENAMENTO.receberShake, receberShake ? "1" : "0");
    set({ receberShake });
  },
  definirNotificacoes: (notificacoes) => {
    guardar(ARMAZENAMENTO.notificacoes, notificacoes ? "1" : "0");
    set({ notificacoes });
  },
  definirSomDasNotificacoes: (somDasNotificacoes) => {
    guardar(ARMAZENAMENTO.somDasNotificacoes, somDasNotificacoes ? "1" : "0");
    set({ somDasNotificacoes });
  },
  definirProtecaoExtra: (protecaoExtra) => {
    guardar(ARMAZENAMENTO.protecaoDeRetorno, protecaoExtra ? "1" : "0");
    set({ protecaoExtra });
  },
  definirMicrofoneId: (microfoneId) => {
    guardarOuApagar(ARMAZENAMENTO.microfoneId, microfoneId);
    set({ microfoneId });
  },
  definirSaidaId: (saidaId) => {
    guardarOuApagar(ARMAZENAMENTO.saidaId, saidaId);
    set({ saidaId });
  },
}));
