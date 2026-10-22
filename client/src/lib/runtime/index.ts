// Orquestração: liga sinalização, WebRTC e áudio às stores da interface.
//
// É o único lugar que conhece todas as peças. As features chamam as ações daqui
// e leem as stores; nenhuma delas fala com lib/ diretamente.
import { PADROES } from "@/config";
import { useAudio } from "@/stores/audio";
import { useChamada } from "@/stores/chamada";
import { useTransmissao } from "@/stores/transmissao";
import type { AvisoSonoro, Participante, TipoDeCanal } from "@/types/domain";
import type { MensagemDoServidor, PeerRemoto } from "@/types/signaling";
import { criarAcoesDeAtencao } from "./atencao";
import {
  criarAcoesDeAudio,
  estadoDoMicrofone,
} from "./audio";
import {
  criarAcoesDeTransmissao,
  estadoDaTransmissao,
} from "./transmissao";
import { tocarAviso } from "../audio/avisos";
import {
  aplicarVolume,
  conectarAudioRemoto,
  dadosDoContexto,
  definirSaida,
  definirVolumeGeral,
  liberarReproducao,
  removerParticipante as removerAudioDoParticipante,
} from "../audio/grafo";
import {
  esquecerNome,
  lembrarNome,
  nomeLembrado,
} from "../identidade/nomeLembrado";
import { ClienteDeSinalizacao } from "../signaling/cliente";
import { GerenciadorDePares } from "../webrtc/pares";
import { quemMostrarNoPalco } from "../webrtc/palco";

export { deveIgnorarSomProprio } from "./transmissao";

type Aviso = (mensagem: string) => void;

const sinalizacao = new ClienteDeSinalizacao();
let iceServers: RTCIceServer[] = [
  { urls: ["stun:stun.l.google.com:19302"] },
  { urls: ["stun:stun.cloudflare.com:3478"] },
];

let avisar: Aviso = () => {};

const pares = new GerenciadorDePares({
  iceServers: () => iceServers,
  qualidade: () => useTransmissao.getState().qualidade,
  meuId: () => useChamada.getState().meuId,
  tracksLocais: () => ({
    microfone: estadoDoMicrofone.processado?.getAudioTracks()[0] ?? null,
    somDaTransmissao:
      estadoDaTransmissao.som?.getAudioTracks()[0] ?? null,
    tela: estadoDaTransmissao.telaStream?.getVideoTracks()[0] ?? null,
  }),
  enviarSinal: (para, sinal) =>
    sinalizacao.enviar({ type: "signal", to: para, signal: sinal }),
  aoReceberAudio: (peerId, track, tipo) => {
    conectarAudioRemoto(peerId, track, tipo, () =>
      avisar("Clique na tela para liberar o áudio recebido."),
    );
    aplicarVolumesDe(peerId);
    if (tipo === "transmissao") atualizarTransmissoes();
  },
  aoMudarVideo: (peerId) => atualizarTransmissoes(),
  aoMudarEstado: (peerId, estado) =>
    useChamada.getState().alterarParticipante(peerId, { conexao: estado }),
  aoFalhar: (peerId) => {
    const nome =
      useChamada.getState().participantes.find((p) => p.id === peerId)?.nome ??
      "um participante";
    avisar(
      temTurn()
        ? `Sem conexão com ${nome}. Tentando de novo...`
        : `Sem conexão com ${nome}. Em rede restrita é preciso um servidor TURN.`,
    );
  },
});

const acoesDeTransmissao = criarAcoesDeTransmissao({
  avisar: (mensagem) => avisar(mensagem),
  anunciarPresenca,
  som,
  atualizarTracks: () => pares.atualizarTracks(),
  obterPares: () => pares,
});

const acoesDeAudio = criarAcoesDeAudio({
  avisar: (mensagem) => avisar(mensagem),
  anunciarPresenca,
  som,
  aplicarVolumesDe,
  atualizarTracks: () => pares.atualizarTracks(),
});

export const temTurn = (): boolean =>
  iceServers.some((servidor) =>
    ([] as string[])
      .concat(servidor.urls ?? [])
      .some((url) => String(url).startsWith("turn")),
  );

// Participantes e áudio remoto.
function participanteDe(peer: PeerRemoto): Participante {
  return {
    id: peer.id,
    nome: peer.name || "participante",
    conta: peer.account,
    mudo: peer.muted,
    compartilhando: peer.screenSharing,
    surdo: Boolean(peer.deafened),
  };
}

function aplicarVolumesDe(peerId: string): void {
  const chamada = useChamada.getState();
  const audio = useAudio.getState();
  const nome = chamada.participantes.find((p) => p.id === peerId)?.nome ?? "";
  const ajustes = audio.volumesDe(nome);
  for (const tipo of ["voz", "transmissao"] as TipoDeCanal[])
    aplicarVolume(peerId, tipo, ajustes.silenciado ? 0 : ajustes[tipo]);
}

/** O painel de vídeo é governado pela presença; a track só diz se há imagem.
 *  A regra fica em webrtc/palco.ts, com o porquê e os testes. */
function atualizarTransmissoes(): void {
  const { participantes } = useChamada.getState();
  const noPalco = useTransmissao.getState().transmissoes;
  const candidatos = participantes.map((participante) => ({
    id: participante.id,
    compartilhando: participante.compartilhando,
    track: pares
      .obter(participante.id)
      ?.conexao.getReceivers()
      .find((item) => item.track?.kind === "video")?.track,
  }));
  useTransmissao
    .getState()
    .definirTransmissoes(quemMostrarNoPalco(candidatos, noPalco));
}

function anunciarPresenca(): void {
  const { mudo, surdo } = useAudio.getState();
  sinalizacao.enviar({
    type: "presence",
    muted: mudo,
    screenSharing: useTransmissao.getState().compartilhando,
    deafened: surdo,
  });
}

function som(evento: AvisoSonoro): void {
  const { avisosSonoros, surdo } = useAudio.getState();
  // Surdo, só o aviso da própria surdez toca: é a confirmação de que ficou
  // surdo. Os outros (alguém entrou, saiu) calam junto com as vozes.
  if (surdo && evento !== "surdez") return;
  void tocarAviso(evento, avisosSonoros);
}

const acoesDeAtencao = criarAcoesDeAtencao({
  temSala: () => Boolean(useChamada.getState().sala),
  enviarShake: (peerId) => sinalizacao.enviar({ type: "shake", to: peerId }),
});

export const chamarAtencao = acoesDeAtencao.chamarAtencao;

// Mensagens recebidas do servidor.
function tratar(mensagem: MensagemDoServidor): void {
  const chamada = useChamada.getState();

  switch (mensagem.type) {
    case "session":
      sinalizacao.token = mensagem.token ?? null;
      useChamada.setState({ meuId: mensagem.id });
      return;
    case "ice-config":
      iceServers = mensagem.servers;
      // Publicada para o roteiro que prova o TURN; em uso normal ninguém lê.
      if ("__iceConfig" in window)
        (window as unknown as Record<string, unknown>).__iceConfig =
          mensagem.servers;
      return;
    case "rooms":
      chamada.definirSalas(mensagem.rooms);
      return;
    case "authenticated":
      sinalizacao.token ??= null;
      chamada.definirSessao(
        chamada.meuId ?? "",
        mensagem.name,
        mensagem.account,
      );
      return;
    case "auth-error":
      sinalizacao.credenciais = null;
      chamada.definirErroDeAutenticacao(mensagem.message);
      return;
    case "room-created":
      avisar(
        mensagem.protegida
          ? `Sala ${mensagem.code} criada, com senha.`
          : `Sala ${mensagem.code} criada.`,
      );
      return;
    case "senha-necessaria":
      // Uma senha guardada que não serve mais não pode ficar atrapalhando as
      // próximas tentativas.
      if (mensagem.tentativaErrada) senhasDasSalas.delete(mensagem.code);
      chamada.pedirSenhaDaSala(mensagem.code, mensagem.tentativaErrada);
      return;
    case "room-joined": {
      // Trocar de sala desmonta a anterior: peers antigos ficavam no grid e as
      // conexões vazavam.
      desmontarPares();
      chamada.definirSala(mensagem.room);
      chamada.fecharPedidoDeSenha();
      sinalizacao.salaParaRetomar = mensagem.room.code;
      chamada.sincronizarParticipantes(mensagem.peers.map(participanteDe));
      for (const peer of mensagem.peers) {
        pares.garantir(peer.id, true);
        aplicarVolumesDe(peer.id);
      }
      anunciarPresenca();
      atualizarTransmissoes();
      som("entrou");
      return;
    }
    case "retomado": {
      // Voltamos à mesma vaga: as conexões de mídia continuaram de pé.
      sinalizacao.token = mensagem.token ?? null;
      useChamada.setState({ meuId: mensagem.id });
      chamada.definirSessao(mensagem.id, mensagem.name, mensagem.account);
      chamada.definirSala(mensagem.room);
      sinalizacao.salaParaRetomar = mensagem.room.code;
      chamada.sincronizarParticipantes(mensagem.peers.map(participanteDe));
      avisar("Conexão restabelecida.");
      return;
    }
    case "retomada-falhou":
      sinalizacao.token = null;
      desmontarPares();
      if (sinalizacao.credenciais) sinalizacao.enviar(sinalizacao.credenciais);
      if (sinalizacao.salaParaRetomar)
        sinalizacao.enviar({
          type: "join-room",
          code: sinalizacao.salaParaRetomar,
          // Sala com senha: sem ela o servidor recusaria a volta.
          password: senhasDasSalas.get(sinalizacao.salaParaRetomar),
        });
      return;
    case "peer-joined":
      chamada.sincronizarParticipantes([
        ...chamada.participantes.filter((p) => p.id !== mensagem.peer.id),
        participanteDe(mensagem.peer),
      ]);
      aplicarVolumesDe(mensagem.peer.id);
      som("entrou");
      return;
    case "peer-updated": {
      const anterior = chamada.participantes.find(
        (p) => p.id === mensagem.peer.id,
      );
      chamada.alterarParticipante(
        mensagem.peer.id,
        participanteDe(mensagem.peer),
      );
      if (mensagem.peer.screenSharing && anterior && !anterior.compartilhando)
        som("tela");
      atualizarTransmissoes();
      return;
    }
    case "peer-left":
      pares.remover(mensagem.id);
      removerAudioDoParticipante(mensagem.id);
      chamada.removerParticipante(mensagem.id);
      atualizarTransmissoes();
      som("saiu");
      return;
    case "shake":
      acoesDeAtencao.tremerATela();
      return;
    case "signal":
      void pares.tratarSinal(mensagem.from, mensagem.signal);
      return;
    case "error":
      avisar(mensagem.message);
      return;
    case "ping":
      return;
  }
}

// Limpeza de conexões.
function desmontarPares(): void {
  for (const par of pares.listar()) removerAudioDoParticipante(par.id);
  pares.removerTodos();
  useChamada.getState().sincronizarParticipantes([]);
  atualizarTransmissoes();
}

// Ações de conexão e identidade.
export function iniciar(mostrarAviso: Aviso): void {
  avisar = mostrarAviso;
  // A saída guardada vale desde o primeiro som; o contexto ainda nem existe.
  void definirSaida(useAudio.getState().saidaId);
  sinalizacao.aoReceber(tratar);
  sinalizacao.aoMudarEstado(
    ({ conectado, reconectando, desistiu, incompativel }) => {
      const chamada = useChamada.getState();
      // Sem servidor, a entrada sozinha não vai acontecer: o modal precisa
      // aparecer — é nele que se troca o endereço.
      if (incompativel || desistiu)
        useChamada.setState({ entrandoSozinho: false });
      if (incompativel) {
        desmontarPares();
        chamada.definirIncompatibilidade(incompativel);
        chamada.definirSituacao("sem-conexao");
        return;
      }
      if (desistiu) {
        desmontarPares();
        chamada.definirSituacao("sem-conexao");
        return;
      }
      chamada.definirSituacao(
        conectado ? "conectado" : reconectando ? "reconectando" : "conectando",
      );
    },
  );
  sinalizacao.aoMedirLatencia((ms) =>
    useChamada.getState().definirLatencia(ms),
  );
  prepararAudio();
  // Quem já entrou com um nome temporário entra sozinho: as credenciais vão
  // no primeiro contato, e o modal de entrada espera em vez de piscar.
  const lembrado = nomeLembrado();
  if (lembrado) {
    sinalizacao.credenciais = { type: "guest", name: lembrado };
    useChamada.setState({ entrandoSozinho: true });
  }
  sinalizacao.conectar();
  document.addEventListener("pointerdown", liberarReproducao, {
    passive: true,
  });
  document.addEventListener("keydown", liberarReproducao, { passive: true });
}

export function entrarComoVisitante(nome: string): void {
  lembrarNome(nome);
  sinalizacao.credenciais = { type: "guest", name: nome };
  sinalizacao.enviar(sinalizacao.credenciais);
}

export function entrarComConta(
  tipo: "login" | "register",
  username: string,
  password: string,
): void {
  // Com conta, o nome temporário não vale mais: senão a próxima abertura
  // entraria sozinha como visitante.
  esquecerNome();
  sinalizacao.credenciais = { type: "login", username, password };
  sinalizacao.enviar({ type: tipo, username, password });
}

// Ações de sala.
/**
 * Senhas de sala usadas nesta sessão, para reentrar sem perguntar de novo —
 * ao voltar de uma queda, por exemplo. Ficam só na memória: uma senha não
 * sobrevive ao fechar o aplicativo.
 */
const senhasDasSalas = new Map<string, string>();

export function entrarNaSala(codigo: string, senha?: string): void {
  if (useChamada.getState().sala?.code === codigo) return;
  const guardada = senha ?? senhasDasSalas.get(codigo);
  if (senha) senhasDasSalas.set(codigo, senha);
  sinalizacao.enviar({ type: "join-room", code: codigo, password: guardada });
}

export function criarSala(codigo?: string, senha?: string): void {
  if (senha && codigo) senhasDasSalas.set(codigo.toUpperCase(), senha);
  sinalizacao.enviar({ type: "create-room", code: codigo, password: senha });
}

/** Esquece a senha guardada quando ela se mostra errada. */
export function esquecerSenhaDaSala(codigo: string): void {
  senhasDasSalas.delete(codigo);
}

export function sairDaSala(): void {
  som("saiu");
  sinalizacao.enviar({ type: "leave-room" });
  desmontarPares();
  useChamada.getState().definirSala(null);
  sinalizacao.salaParaRetomar = null;
  if (useTransmissao.getState().compartilhando) void pararTransmissao();
  pararMicrofone();
  anunciarPresenca();
}

// Ações de áudio e microfone.
export const definirCapturaDeMicrofone =
  acoesDeAudio.definirCapturaDeMicrofone;
export const alternarMicrofone = acoesDeAudio.alternarMicrofone;
const pararMicrofone = acoesDeAudio.pararMicrofone;
export const alternarSurdez = acoesDeAudio.alternarSurdez;
export const alternarSoSom = acoesDeAudio.alternarSoSom;
export const ajustarVolumeGeral = acoesDeAudio.ajustarVolumeGeral;
export const ajustarVolumeDoParticipante =
  acoesDeAudio.ajustarVolumeDoParticipante;
export const ajustarGanhoDoMicrofone =
  acoesDeAudio.ajustarGanhoDoMicrofone;
export const ajustarSensibilidade = acoesDeAudio.ajustarSensibilidade;
export const trocarPreferenciasDoMicrofone =
  acoesDeAudio.trocarPreferenciasDoMicrofone;
export const trocarMicrofone = acoesDeAudio.trocarMicrofone;
export const trocarSaida = acoesDeAudio.trocarSaida;
export const nivelDoMicrofone = acoesDeAudio.nivelDoMicrofone;

// Compartilhamento de tela e áudio do sistema.
export const abrirSeletorDeTela = acoesDeTransmissao.abrirSeletorDeTela;
export const iniciarTransmissao = acoesDeTransmissao.iniciarTransmissao;
export const pararTransmissao = acoesDeTransmissao.pararTransmissao;

export const estadoDaProtecao = acoesDeTransmissao.estadoDaProtecao;
export const fluxoDaTransmissaoDe =
  acoesDeTransmissao.fluxoDaTransmissaoDe;
export const temSomDaTransmissao =
  acoesDeTransmissao.temSomDaTransmissao;

/**
 * Números do áudio como ele está de fato: é o que responde "por que está
 * soando metálico?". Taxa diferente entre o contexto e a captura significa
 * reamostragem; um canal só no som compartilhado significa mono.
 */
export function diagnosticoDeAudio() {
  const doContexto = dadosDoContexto();
  const mic = estadoDoMicrofone.bruto?.getAudioTracks()[0]?.getSettings();
  const sistema =
    estadoDaTransmissao.somBruto ?? estadoDaTransmissao.som;
  const som = sistema?.getAudioTracks()[0]?.getSettings();
  return {
    contexto: doContexto,
    microfone: mic
      ? { taxa: mic.sampleRate ?? null, canais: mic.channelCount ?? null }
      : null,
    transmissao: som
      ? { taxa: som.sampleRate ?? null, canais: som.channelCount ?? null }
      : null,
  };
}

/** Define o volume salvo antes da criação do contexto de áudio. */
export function prepararAudio(): void {
  definirVolumeGeral(
    useAudio.getState().volumeGeral,
    useAudio.getState().surdo,
  );
}

/**
 * Publica um som sintético como se fosse o som do sistema.
 *
 * Existe para os roteiros de ponta a ponta: no caminho do navegador não há
 * captura de tela, e sem som da transmissão o outro lado ficaria sem canal
 * para os controles de volume e o palco exercitarem. Nunca é chamado pelo app.
 */
export async function publicarSomDaTransmissaoParaTeste(
  stream: MediaStream | null,
): Promise<void> {
  estadoDaTransmissao.som = stream;
  estadoDaTransmissao.somBruto = stream;
  // O som é gerado aqui dentro: nada do app entra nele, então não há retorno
  // a remover e a captura pode ser tratada como "exclusão na origem".
  estadoDaTransmissao.capturaExcluiProprio = true;
  useTransmissao.getState().definirCompartilhando(Boolean(stream));
  await pares.atualizarTracks();
  anunciarPresenca();
  atualizarTransmissoes();
}

export { PADROES };

/** Superfície de inspeção para os roteiros de ponta a ponta. Fica fora do
 *  caminho normal: quem chama é apenas src/testing/exposicao.ts. */
/** O canal com o servidor, para módulos que conversam por ele sozinhos (o chat). */
export const canalDeSinalizacao = (): ClienteDeSinalizacao => sinalizacao;

export const internos = () => ({
  pares,
  sinalizacao,
  microfoneBruto: estadoDoMicrofone.bruto,
  microfoneProcessado: estadoDoMicrofone.processado,
  telaStream: estadoDaTransmissao.telaStream,
  somDaTransmissao: estadoDaTransmissao.som,
  somDaTransmissaoBruto: estadoDaTransmissao.somBruto,
  capturaExcluiProprio: estadoDaTransmissao.capturaExcluiProprio,
});

/** O que estou transmitindo neste momento, para a prévia local. */
export const fluxoDaMinhaTela = acoesDeTransmissao.fluxoDaMinhaTela;
