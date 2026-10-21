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
import { createScreenShake } from "@/features/screenShake";
import { tocarAviso } from "./audio/avisos";
import {
  aplicarVolume,
  conectarAudioRemoto,
  dadosDoContexto,
  definirSaida,
  definirVolumeGeral,
  liberarReproducao,
  removerParticipante as removerAudioDoParticipante,
  temCanalDeTransmissao,
  obterContexto,
} from "./audio/grafo";
import * as microfone from "./audio/microfone";
import {
  cancelamentoAtivo,
  encerrarProtecao,
  iniciarCancelamento,
  iniciarPortao,
  relatorioDoCancelador,
} from "./audio/protecao";
import { obterPonte, noWindows } from "./desktop/ponte";
import {
  esquecerNome,
  lembrarNome,
  nomeLembrado,
} from "./identidade/nomeLembrado";
import { ClienteDeSinalizacao } from "./signaling/cliente";
import { GerenciadorDePares } from "./webrtc/pares";
import { quemMostrarNoPalco } from "./webrtc/palco";
import { restricoesDeVideo } from "./webrtc/qualidade";

type Aviso = (mensagem: string) => void;

const sinalizacao = new ClienteDeSinalizacao();
let iceServers: RTCIceServer[] = [
  { urls: ["stun:stun.l.google.com:19302"] },
  { urls: ["stun:stun.cloudflare.com:3478"] },
];

let microfoneBruto: MediaStream | null = null;
let microfoneProcessado: MediaStream | null = null;
let telaStream: MediaStream | null = null;
let somDaTransmissao: MediaStream | null = null;
let somDaTransmissaoBruto: MediaStream | null = null;
let pararCapturaProcessLoopback: (() => void) | null = null;
/** A captura já exclui o som do próprio app? No Linux sim (source virtual com
 *  tee seletivo); no Windows o loopback inclui o app e usa mix-minus. */
let capturaExcluiProprio = false;
let avisar: Aviso = () => {};

const pares = new GerenciadorDePares({
  iceServers: () => iceServers,
  qualidade: () => useTransmissao.getState().qualidade,
  meuId: () => useChamada.getState().meuId,
  tracksLocais: () => ({
    microfone: microfoneProcessado?.getAudioTracks()[0] ?? null,
    somDaTransmissao: somDaTransmissao?.getAudioTracks()[0] ?? null,
    tela: telaStream?.getVideoTracks()[0] ?? null,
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

export const temTurn = (): boolean =>
  iceServers.some((servidor) =>
    ([] as string[])
      .concat(servidor.urls ?? [])
      .some((url) => String(url).startsWith("turn")),
  );

export function deveIgnorarSomProprio({
  capturaExcluiProprio,
}: {
  capturaExcluiProprio: boolean;
}): boolean {
  return !capturaExcluiProprio;
}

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
  WASAPI;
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

// O som é o shaking.mp3, tocado por `som`; o efeito traz só o movimento.
const tremor = createScreenShake({ sound: false });
const ESPERA_DO_SHAKE_MS = 3000;
let ultimoShake = 0;

function tremerATela(): void {
  if (!useAudio.getState().receberShake) return;
  const alvo = document.getElementById("raiz");
  if (alvo) tremor.shake(alvo, { duration: 900, intensity: 14 });
  // Toca mesmo surdo ou mudo: o objetivo é justamente chamar a atenção de
  // quem não está ouvindo a chamada. Só a opção das configurações o impede.
  void tocarAviso("shake", true);
}

/** Quem chamou vê o card de quem foi chamado tremer — ou todos, no "chamar todos". */
function tremerCartoes(peerId?: string): void {
  const cartoes = peerId
    ? document.querySelectorAll<HTMLElement>(
        `[data-participante="${CSS.escape(peerId)}"]`,
      )
    : document.querySelectorAll<HTMLElement>("[data-participante]");
  cartoes.forEach((cartao) =>
    tremor.shake(cartao, { duration: 800, intensity: 7, rotation: 1.2 }),
  );
}

/** Chama a atenção de um participante (ou de todos, sem `peerId`). */
export function chamarAtencao(peerId?: string): boolean {
  if (!useChamada.getState().sala) return false;
  const agora = Date.now();
  if (agora - ultimoShake < ESPERA_DO_SHAKE_MS) return false;
  if (!sinalizacao.enviar({ type: "shake", to: peerId })) return false;
  ultimoShake = agora;
  tremerCartoes(peerId);
  return true;
}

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
      tremerATela();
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

function desmontarPares(): void {
  for (const par of pares.listar()) removerAudioDoParticipante(par.id);
  pares.removerTodos();
  useChamada.getState().sincronizarParticipantes([]);
  atualizarTransmissoes();
}

// ---- ações usadas pelas features ----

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

/**
 * De onde vem o microfone. É uma costura: os testes de ponta a ponta trocam a
 * captura por um tom conhecido e assim percorrem o caminho inteiro — ganho,
 * portão, transceiver e codec — em vez de fingir que falaram.
 */
let capturarMicrofone = (restricoes: MediaTrackConstraints) =>
  navigator.mediaDevices.getUserMedia({ audio: restricoes });

export function definirCapturaDeMicrofone(
  captura: typeof capturarMicrofone | null,
): void {
  capturarMicrofone =
    captura ??
    ((restricoes) =>
      navigator.mediaDevices.getUserMedia({ audio: restricoes }));
}

export async function alternarMicrofone(): Promise<void> {
  const audio = useAudio.getState();
  if (!audio.mudo) {
    pararMicrofone();
    audio.definirMudo(true);
  } else {
    try {
      microfoneBruto = (
        await microfone.capturarDispositivo(
          capturarMicrofone,
          audio.preferenciasDoMicrofone,
          audio.microfoneId,
        )
      ).fluxo;
      microfoneProcessado = microfone.processar(
        microfoneBruto,
        audio.ganhoDoMicrofone,
        audio.sensibilidade,
      );
      audio.definirMudo(false);
    } catch {
      avisar("Permita o acesso ao microfone para falar.");
      return;
    }
  }
  await pares.atualizarTracks();
  anunciarPresenca();
  som("microfone");
}

function pararMicrofone(): void {
  microfoneProcessado?.getTracks().forEach((track) => track.stop());
  microfoneBruto?.getTracks().forEach((track) => track.stop());
  microfone.encerrar();
  microfoneProcessado = null;
  microfoneBruto = null;
}

export async function alternarSurdez(): Promise<void> {
  const audio = useAudio.getState();
  const surdo = !audio.surdo;
  if (surdo) {
    audio.definirSurdo(true, audio.mudo);
    // Igual ao Discord: ficar surdo também fecha o microfone. O aviso do
    // microfone não toca (surdo já vale); toca só o da surdez, abaixo.
    if (!audio.mudo) await alternarMicrofone();
    som("surdez");
  } else {
    audio.definirSurdo(false);
    som("surdez");
    if (audio.microfoneAntesDaSurdez === false && useAudio.getState().mudo)
      await alternarMicrofone();
  }
  definirVolumeGeral(
    useAudio.getState().volumeGeral,
    useAudio.getState().surdo,
  );
  anunciarPresenca();
}

/**
 * Só o som: para (ou volta a) ouvir sem tocar no microfone — quem está surdo
 * assim continua falando. A surdez de `alternarSurdez` é a do Discord, que
 * fecha o microfone junto.
 */
export function alternarSoSom(): void {
  const audio = useAudio.getState();
  const surdo = !audio.surdo;
  // `true` em "microfone antes": nada a reabrir depois — este modo não fechou nada.
  audio.definirSurdo(surdo, true);
  som("surdez");
  definirVolumeGeral(audio.volumeGeral, surdo);
  anunciarPresenca();
}

export function ajustarVolumeGeral(valor: number): void {
  useAudio.getState().definirVolumeGeral(valor);
  definirVolumeGeral(valor, useAudio.getState().surdo);
}

export function ajustarVolumeDoParticipante(
  peerId: string,
  nome: string,
  mudanca: Partial<{ voz: number; transmissao: number; silenciado: boolean }>,
): void {
  useAudio.getState().ajustarVolume(nome, mudanca);
  aplicarVolumesDe(peerId);
}

export function ajustarGanhoDoMicrofone(valor: number): void {
  useAudio.getState().definirGanhoDoMicrofone(valor);
  microfone.definirGanho(valor);
}

export function ajustarSensibilidade(valor: number): void {
  useAudio.getState().definirSensibilidade(valor);
  microfone.definirSensibilidade(valor);
}

export async function trocarPreferenciasDoMicrofone(
  mudanca: Partial<{
    noiseSuppression: boolean;
    echoCancellation: boolean;
    autoGainControl: boolean;
  }>,
): Promise<void> {
  const audio = useAudio.getState();
  audio.definirPreferencias(mudanca);
  const novas = useAudio.getState().preferenciasDoMicrofone;
  const novo = await microfone.aplicarPreferencias(
    microfoneBruto,
    novas,
    useAudio.getState().microfoneId,
  );
  if (!novo || novo === microfoneBruto) return;
  microfoneBruto = novo;
  microfoneProcessado = microfone.processar(
    novo,
    useAudio.getState().ganhoDoMicrofone,
    useAudio.getState().sensibilidade,
  );
  await pares.atualizarTracks();
}

/**
 * Troca o microfone. Aberto, troca na hora — a captura antiga fecha antes,
 * porque uma nova com a antiga viva herda a fonte já aberta; fechado, a
 * escolha vale na próxima vez que abrir.
 */
export async function trocarMicrofone(id: string): Promise<void> {
  const audio = useAudio.getState();
  audio.definirMicrofoneId(id);
  if (audio.mudo) return;
  pararMicrofone();
  try {
    microfoneBruto = (
      await microfone.capturarDispositivo(
        capturarMicrofone,
        audio.preferenciasDoMicrofone,
        id,
      )
    ).fluxo;
    microfoneProcessado = microfone.processar(
      microfoneBruto,
      audio.ganhoDoMicrofone,
      audio.sensibilidade,
    );
  } catch {
    // Sem captura, o microfone fica fechado de verdade — e a interface diz isso.
    audio.definirMudo(true);
    avisar("Não consegui abrir esse microfone.");
  }
  await pares.atualizarTracks();
  anunciarPresenca();
}

/** Troca a saída de todo o som do app. */
export async function trocarSaida(id: string): Promise<void> {
  useAudio.getState().definirSaidaId(id);
  if (!(await definirSaida(id)))
    avisar(
      "Essa saída de som não está disponível; usando a padrão do sistema.",
    );
}

export const nivelDoMicrofone = microfone.nivelDoMicrofone;

export async function abrirSeletorDeTela(): Promise<boolean> {
  const ponte = obterPonte();
  if (!ponte) return true; // navegador: o seletor é o nativo
  const [fontes, saidas] = await Promise.all([
    ponte.listSources(),
    ponte.listAudioOutputs(),
  ]);
  if (!fontes.sources?.length) {
    avisar("Não consegui listar as telas disponíveis.");
    return false;
  }
  useTransmissao.getState().abrirSeletor({
    fontes: fontes.sources,
    saidas: saidas.outputs ?? [],
    audioDisponivel: Boolean(saidas.available),
    audioExcluiProprio: Boolean(saidas.excludesSelf),
    modoDeAudio: saidas.mode ?? "desconhecido",
  });
  return false;
}

export async function iniciarTransmissao(): Promise<void> {
  const transmissao = useTransmissao.getState();
  const ponte = obterPonte();
  let rotuloDoAudio: string | null = null;
  let fluxoProcessLoopback: MediaStream | null = null;
  let modoProcessLoopback = false;
  let modoLoopbackComCancelamento = false;
  let erroDoAudioSistema: string | null = null;
  capturaExcluiProprio = false;

  if (ponte) {
    if (noWindows() && transmissao.comAudio)
      fluxoProcessLoopback = await criarFluxoProcessLoopback(ponte);
    const preparo = await ponte.prepareCapture({
      sourceId: transmissao.fonteEscolhida ?? "",
      withSystemAudio: transmissao.comAudio,
      outputId: transmissao.comAudio ? transmissao.saidaEscolhida : null,
    });
    erroDoAudioSistema = preparo.error ?? null;
    rotuloDoAudio = preparo.audioLabel ?? null;
    capturaExcluiProprio = Boolean(preparo.excludesSelf);
    modoProcessLoopback =
      preparo.mode === "process-loopback" && Boolean(fluxoProcessLoopback);
    modoLoopbackComCancelamento = preparo.mode === "loopback-cancel";
    if (preparo.mode === "process-loopback" && !fluxoProcessLoopback) {
      erroDoAudioSistema =
        "O WASAPI não conseguiu entregar áudio. O canal do sistema não será enviado.";
      await ponte.releaseCapture();
    }
    if (!modoProcessLoopback) {
      pararCapturaProcessLoopback?.();
      pararCapturaProcessLoopback = null;
      fluxoProcessLoopback = null;
    }
    if (
      noWindows() &&
      transmissao.comAudio &&
      !modoProcessLoopback &&
      !modoLoopbackComCancelamento
    )
      erroDoAudioSistema ??=
        "A exclusão nativa do áudio do Vértice não está disponível. O sistema será compartilhado sem áudio.";
  }

  try {
    const limite = new Promise<never>((_, rejeitar) =>
      setTimeout(
        () => rejeitar(new Error("a captura de tela não respondeu")),
        20_000,
      ),
    );
    telaStream = await Promise.race([
      limite,
      navigator.mediaDevices.getDisplayMedia({
        video: ponte
          ? restricoesDeVideo(transmissao.qualidade)
          : {
              ...restricoesDeVideo(transmissao.qualidade),
              displaySurface: "monitor",
            },
        // No Windows o áudio vem junto do vídeo (loopback); no Linux é capturado
        // à parte, da source virtual criada pelo app.
        audio: ponte
          ? noWindows() && transmissao.comAudio && modoLoopbackComCancelamento
          : ({ systemAudio: "include" } as MediaTrackConstraints),
      } as DisplayMediaStreamOptions),
    ]);
  } catch (erro) {
    pararCapturaProcessLoopback?.();
    pararCapturaProcessLoopback = null;
    if (ponte) await ponte.releaseCapture();
    const falha = erro as Error & { name?: string };
    console.error("Falha ao iniciar o compartilhamento:", falha);
    avisar(
      falha.name === "NotAllowedError"
        ? "Compartilhamento de tela cancelado."
        : `Não consegui capturar a tela: ${falha.message ?? falha.name}`,
    );
    return;
  }

  telaStream.getVideoTracks()[0]?.addEventListener("ended", () => {
    void pararTransmissao();
  });

  const embutido = telaStream.getAudioTracks();
  if (modoProcessLoopback) somDaTransmissao = fluxoProcessLoopback;
  else if (embutido.length) somDaTransmissao = new MediaStream(embutido);
  else if (rotuloDoAudio)
    somDaTransmissao = await capturarSomDoSistema(rotuloDoAudio);
  else somDaTransmissao = null;

  if (
    noWindows() &&
    somDaTransmissao &&
    !capturaExcluiProprio &&
    !modoLoopbackComCancelamento
  ) {
    somDaTransmissao.getTracks().forEach((track) => track.stop());
    somDaTransmissao = null;
    erroDoAudioSistema ??=
      "A captura não confirmou exclusão WASAPI; o áudio do sistema foi omitido para evitar retorno.";
  }

  if (
    somDaTransmissao &&
    deveIgnorarSomProprio({
      capturaExcluiProprio,
    })
  ) {
    somDaTransmissaoBruto = somDaTransmissao;
    // No Windows o loopback pega a saída inteira do sistema; a correção é
    // remover só o som do próprio app, sem abaixar a música dos outros apps.
    const cancelado = await iniciarCancelamento(somDaTransmissao);
    // O portão corta tudo o que está saindo, então ele fica reservado para o
    // Linux sem exclusão do próprio áudio; no Windows o sinal fica com o mix-minus.
    somDaTransmissao =
      noWindows() || capturaExcluiProprio
        ? (cancelado ?? somDaTransmissao)
        : iniciarPortao(cancelado ?? somDaTransmissao);
  }

  useTransmissao.getState().definirCompartilhando(true);
  som("tela");
  await pares.atualizarTracks();
  anunciarPresenca();

  if (!transmissao.comAudio)
    avisar("Tela compartilhada, sem áudio do sistema.");
  else if (somDaTransmissao?.getAudioTracks().length)
    avisar(
      modoLoopbackComCancelamento
        ? "WASAPI indisponível; compartilhando com cancelamento de retorno."
        : noWindows() || capturaExcluiProprio
          ? "Tela e áudio do sistema compartilhados, sem o som da chamada."
          : "Tela e áudio compartilhados; o som do app é cortado para não dar eco.",
    );
  else
    avisar(
      erroDoAudioSistema ??
        "Tela compartilhada, mas não achei o áudio do sistema.",
    );
}

export async function pararTransmissao(): Promise<void> {
  pararCapturaProcessLoopback?.();
  pararCapturaProcessLoopback = null;
  telaStream?.getTracks().forEach((track) => track.stop());
  somDaTransmissao?.getTracks().forEach((track) => track.stop());
  somDaTransmissaoBruto?.getTracks().forEach((track) => track.stop());
  encerrarProtecao();
  telaStream = null;
  somDaTransmissao = null;
  somDaTransmissaoBruto = null;
  capturaExcluiProprio = false;
  await obterPonte()?.releaseCapture();
  useTransmissao.getState().definirCompartilhando(false);
  await pares.atualizarTracks();
  anunciarPresenca();
}

async function criarFluxoProcessLoopback(
  ponte: NonNullable<ReturnType<typeof obterPonte>>,
): Promise<MediaStream | null> {
  const contexto = obterContexto();
  if (!contexto?.audioWorklet || !ponte.onProcessLoopbackFrame) return null;

  try {
    await contexto.audioWorklet.addModule("process-loopback.js");
    const no = new AudioWorkletNode(contexto, "process-loopback", {
      numberOfInputs: 0,
      numberOfOutputs: 1,
      outputChannelCount: [2],
    });
    const destino = contexto.createMediaStreamDestination();
    const removerOuvinte = ponte.onProcessLoopbackFrame((pcm) => {
      const copia = new Uint8Array(pcm);
      no.port.postMessage(copia, [copia.buffer]);
    });
    if (!removerOuvinte) {
      no.disconnect();
      return null;
    }
    no.connect(destino);
    pararCapturaProcessLoopback = () => {
      removerOuvinte();
      no.disconnect();
    };
    return destino.stream;
  } catch (erro) {
    console.warn("Captura WASAPI por processo indisponível:", erro);
    return null;
  }
}

/** Os rótulos só existem com permissão concedida, e a source virtual leva
 *  alguns ciclos para o Chromium enxergar. */
async function capturarSomDoSistema(
  rotulo: string,
): Promise<MediaStream | null> {
  for (let tentativa = 0; tentativa < 16; tentativa += 1) {
    const dispositivos = await navigator.mediaDevices.enumerateDevices();
    const entradas = dispositivos.filter((d) => d.kind === "audioinput");
    const achado = entradas.find((d) => d.label === rotulo);
    if (achado)
      return navigator.mediaDevices
        .getUserMedia({
          audio: {
            deviceId: { exact: achado.deviceId },
            channelCount: 2,
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
        })
        .catch((erro) => {
          console.warn("Falha ao capturar o áudio do sistema:", erro);
          return null;
        });
    if (entradas.some((d) => !d.label)) await desbloquearRotulos();
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  return null;
}

let rotulosLiberados = false;
async function desbloquearRotulos(): Promise<void> {
  if (rotulosLiberados) return;
  rotulosLiberados = true;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((track) => track.stop());
  } catch {
    /* sem permissão: seguimos sem rótulos */
  }
}

export const estadoDaProtecao = () => ({
  cancelador: relatorioDoCancelador(),
  cancelamentoAtivo: cancelamentoAtivo(),
});

export const fluxoDaTransmissaoDe = (peerId: string): MediaStream | undefined =>
  pares.obter(peerId)?.fluxoRemoto;

export const temSomDaTransmissao = temCanalDeTransmissao;

/**
 * Deixa o volume guardado antes de haver som. O contexto não é criado aqui: ele
 * nasce no primeiro áudio, já com o dispositivo que a pessoa está usando.
 */
/**
 * Números do áudio como ele está de fato: é o que responde "por que está
 * soando metálico?". Taxa diferente entre o contexto e a captura significa
 * reamostragem; um canal só no som compartilhado significa mono.
 */
export function diagnosticoDeAudio() {
  const doContexto = dadosDoContexto();
  const mic = microfoneBruto?.getAudioTracks()[0]?.getSettings();
  const sistema = somDaTransmissaoBruto ?? somDaTransmissao;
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

export function prepararAudio(): void {
  definirVolumeGeral(
    useAudio.getState().volumeGeral,
    useAudio.getState().surdo,
  );
}

export { PADROES };

/** Superfície de inspeção para os roteiros de ponta a ponta. Fica fora do
 *  caminho normal: quem chama é apenas src/testing/exposicao.ts. */
/** O canal com o servidor, para módulos que conversam por ele sozinhos (o chat). */
export const canalDeSinalizacao = (): ClienteDeSinalizacao => sinalizacao;

export const internos = () => ({
  pares,
  sinalizacao,
  microfoneBruto,
  microfoneProcessado,
  telaStream,
  somDaTransmissao,
  somDaTransmissaoBruto,
  capturaExcluiProprio,
});

/** O que estou transmitindo neste momento, para a prévia local. */
export const fluxoDaMinhaTela = (): MediaStream | null => telaStream;
