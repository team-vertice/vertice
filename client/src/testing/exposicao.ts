// Superfície de teste. Só é montada quando a página é aberta com ?teste=1 —
// é o harness de ponta a ponta que pede, e nunca acontece em uso normal.
//
// Os nomes são os que os roteiros já usavam antes da migração: o que mudou foi
// o motor por baixo, não o que precisa ser observado.
import { cacheDeSons, tocarAviso } from "@/lib/audio/avisos";
import { saidasDeReproducao, obterContexto, obterMaster, obterVozes } from "@/lib/audio/grafo";
import { cadeiaAplicada } from "@/lib/audio/microfone";
import { ganhoDoPortao, relatorioDoCancelador } from "@/lib/audio/protecao";
import {
  alternarMicrofone,
  alternarSurdez,
  definirCapturaDeMicrofone,
  internos,
  publicarSomDaTransmissaoParaTeste,
} from "@/lib/runtime";
import { useAudio } from "@/stores/audio";
import { useChamada } from "@/stores/chamada";
import { useTransmissao } from "@/stores/transmissao";
import type { AvisoSonoro } from "@/types/domain";

/** Ganho do tom de teste, para ligá-lo e desligá-lo durante a medição. */
let ganhoDoTom: GainNode | null = null;
/** Oscilador publicado como som do sistema; vivo enquanto o roteiro precisar. */
let osciladorDoSistema: OscillatorNode | null = null;

export function testeSolicitado(): boolean {
  return new URLSearchParams(location.search).has("teste");
}

export function expor(): void {
  const alvo = window as unknown as Record<string, unknown>;

  alvo.state = {
    get authenticated() {
      return useChamada.getState().autenticado;
    },
    get room() {
      return useChamada.getState().sala;
    },
    get muted() {
      return useAudio.getState().mudo;
    },
    get deafened() {
      return useAudio.getState().surdo;
    },
    get avisosSonoros() {
      return useAudio.getState().avisosSonoros;
    },
    get micPrefs() {
      return useAudio.getState().preferenciasDoMicrofone;
    },
    get qualidade() {
      return useTransmissao.getState().qualidade;
    },
    get screenSharing() {
      return useTransmissao.getState().compartilhando;
    },
    get modo() {
      return useTransmissao.getState().modo;
    },
    get transmissoes() {
      return useTransmissao.getState().transmissoes;
    },
    get microfone() {
      return cadeiaAplicada();
    },
    get reconectando() {
      return useChamada.getState().situacao === "reconectando";
    },
    get socket() {
      return internos().sinalizacao.socket;
    },
    get micStream() {
      return internos().microfoneProcessado;
    },
    get micSource() {
      return internos().microfoneBruto;
    },
    get screenStream() {
      return internos().telaStream;
    },
    get systemAudioStream() {
      return internos().somDaTransmissao;
    },
    /** O som do sistema como foi capturado, antes do mix-minus e do portão. */
    get systemAudioRaw() {
      return internos().somDaTransmissaoBruto;
    },
    /** Mapa com os nomes antigos (connection/remoteStream) que os roteiros leem. */
    get peers() {
      const nomes = useChamada.getState().participantes;
      return new Map(
        internos()
          .pares.listar()
          .map((par) => [
            par.id,
            {
              id: par.id,
              name: nomes.find((pessoa) => pessoa.id === par.id)?.nome ?? null,
              connection: par.conexao,
              remoteStream: par.fluxoRemoto,
              // Canais negociados com esta pessoa: é o que diz se o canal de
              // voz ou o som da transmissão existem deste lado.
              trilhas: internos().pares.trilhasRecebidas(par.id),
            },
          ]),
      );
    },
  };

  alvo.playback = {
    get context() {
      return obterContexto();
    },
    get master() {
      return obterMaster();
    },
    /** Barramento das vozes dos outros: é o que a surdez cala. */
    get vozes() {
      return obterVozes();
    },
    get saidas() {
      return saidasDeReproducao();
    },
  };

  alvo.duck = {
    get gain() {
      const valor = ganhoDoPortao();
      return valor === null ? null : { gain: { value: valor } };
    },
  };

  alvo.mixMinus = {
    get relatorio() {
      return relatorioDoCancelador();
    },
  };

  // Ações que o roteiro precisa disparar sem passar por um clique — tocar um
  // aviso isolado, por exemplo, que na vida real vem de um evento da sala.
  alvo.avisos = {
    tocar: (evento: AvisoSonoro) =>
      tocarAviso(evento, useAudio.getState().avisosSonoros),
    decodificados: () => cacheDeSons(),
    definirAtivos: (ativo: boolean) =>
      useAudio.getState().definirAvisosSonoros(ativo),
  };

  alvo.share = {
    get audioExcludesSelf() {
      return internos().capturaExcluiProprio;
    },
  };

  alvo.acoes = {
    alternarSurdez,
    /**
     * Fala um tom puro pelo caminho real do microfone: a captura é trocada por
     * um oscilador e o resto segue igual — ganho, portão, transceiver, codec.
     * É o que permite medir a qualidade do que chega do outro lado.
     */
    /** Liga e desliga o tom sem recapturar nada: é assim que o roteiro fala
     *  em rajadas e o outro lado vê a marca acender e apagar. */
    definirVolumeDoTom(volume: number) {
      if (ganhoDoTom) ganhoDoTom.gain.value = volume;
    },
    async falarTom(hz = 660, volume = 0.35) {
      const contexto = obterContexto();
      if (!contexto) throw new Error("sem contexto de áudio");
      await contexto.resume();
      const oscilador = contexto.createOscillator();
      const ganho = contexto.createGain();
      const destino = contexto.createMediaStreamDestination();
      oscilador.frequency.value = hz;
      ganho.gain.value = volume;
      oscilador.connect(ganho).connect(destino);
      ganhoDoTom = ganho;
      oscilador.start();
      definirCapturaDeMicrofone(async () => destino.stream);
      if (!useAudio.getState().mudo) await alternarMicrofone();
      await alternarMicrofone();
      return { tocando: !useAudio.getState().mudo };
    },
    /**
     * Publica um tom como som do sistema. No caminho do navegador não existe
     * captura de tela, então é assim que o outro lado ganha um canal de
     * transmissão de verdade para os controles agirem sobre.
     */
    async transmitirTomComoSistema(hz = 520, volume = 0.25) {
      const contexto = obterContexto();
      if (!contexto) throw new Error("sem contexto de áudio");
      await contexto.resume();
      const oscilador = contexto.createOscillator();
      const ganho = contexto.createGain();
      const destino = contexto.createMediaStreamDestination();
      oscilador.frequency.value = hz;
      ganho.gain.value = volume;
      oscilador.connect(ganho).connect(destino);
      // Publicar duas vezes empilharia tons; o roteiro pode chamar de novo.
      osciladorDoSistema?.stop();
      oscilador.start();
      osciladorDoSistema = oscilador;
      await publicarSomDaTransmissaoParaTeste(destino.stream);
      return { transmitindo: true };
    },
  };

  // O que está saindo de verdade, com o limite de banda de cada trilha: é como
  // os roteiros conferem qualidade e taxa de envio.
  alvo.trilhasEnviadas = () => internos().pares.trilhasEnviadas();

  // A lista de ICE vinda do servidor, para o roteiro que prova o TURN.
  alvo.__iceConfig = undefined;
  alvo.ui = ui;
}

/** Atalhos para os roteiros mexerem na interface como uma pessoa mexeria:
 *  pelo data-testid, e disparando os eventos que o React escuta. */
function elemento(testId: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
}

function disparar(alvo: HTMLInputElement | HTMLSelectElement, valor: string): void {
  // O React guarda o valor anterior no nó; mexer na propriedade direto não o
  // avisa. Escrever pelo setter do protótipo é o caminho que ele reconhece.
  const prototipo = Object.getPrototypeOf(alvo);
  const descritor = Object.getOwnPropertyDescriptor(prototipo, "value");
  descritor?.set?.call(alvo, valor);
  alvo.dispatchEvent(new Event("input", { bubbles: true }));
  alvo.dispatchEvent(new Event("change", { bubbles: true }));
}

export const ui = {
  existe: (testId: string) => Boolean(elemento(testId)),
  elemento,
  texto: (testId: string) => elemento(testId)?.textContent?.trim() ?? null,
  clicar(testId: string) {
    const alvo = elemento(testId);
    alvo?.click();
    return Boolean(alvo);
  },
  definir(testId: string, valor: string | number) {
    const alvo = elemento(testId) as HTMLInputElement | HTMLSelectElement | null;
    if (!alvo) return false;
    disparar(alvo, String(valor));
    return true;
  },
  marcar(testId: string, ligado: boolean) {
    const alvo = elemento(testId) as HTMLInputElement | null;
    if (!alvo || alvo.checked === ligado) return Boolean(alvo);
    alvo.click(); // caixas de seleção no React respondem ao clique, não ao valor
    return true;
  },
};
