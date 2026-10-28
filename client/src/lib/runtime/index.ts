// Orchestration: connects signaling, WebRTC and audio to the interface stores.
//
// It's the only place that knows all the pieces. Features call actions from here
// and read the stores; none of them talk to lib/ directly.
import { ARMAZENAMENTO, PADROES } from "@/config";
import { i18n } from "@/i18n";
import { normalizarIdioma } from "@/i18n/idiomas";
import { traduzirMensagemDoServidor } from "@/lib/mensagensDoServidor";
import { useAudio } from "@/stores/audio";
import { useChamada } from "@/stores/chamada";
import { useComandos } from "@/stores/comandos";
import { useGrupos } from "@/stores/grupos";
import { usePessoas } from "@/stores/pessoas";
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
import {
  agendarRenovacao,
  esquecerRefresh,
  guardarRefresh,
  lerRefresh,
} from "../contas/sessao";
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

// JWT renewal in server mode. Access lasts 15 minutes; we renewed 80% of the
// Deadline for fall never appears in the middle of an action.
let cancelarRenovacao: (() => void) | null = null;
let renovando = false;
let lembrarSessao = true;
/**
 * Room that needs to be re-entered after re-authenticating in server mode.
 */
let salaParaReentrar: string | null = null;

function pararRenovacao(): void {
  cancelarRenovacao?.();
  cancelarRenovacao = null;
}

function renovarAgora(): void {
  const refresh = sinalizacao.refreshToken;
  if (!refresh || renovando) return;
  renovando = true;
  sinalizacao.enviar({ type: "renovar", refresh });
}

/**
 * Apply the language that came in the profile. The choice of account beats the choice of
 * device; the localStorage is updated for the next load already
 * open in the right language, even before the server responds.
 */
function aplicarIdiomaDoPerfil(
  perfil: { idioma?: string | null } | null | undefined,
): void {
  const idioma = normalizarIdioma(perfil?.idioma);
  if (!idioma) return;
  localStorage.setItem(ARMAZENAMENTO.idioma, idioma);
  if (normalizarIdioma(i18n.resolvedLanguage) !== idioma)
    void i18n.changeLanguage(idioma);
}

function terminarSessao(motivo: string | null): void {
  pararRenovacao();
  renovando = false;
  sinalizacao.token = null;
  sinalizacao.seatToken = null;
  sinalizacao.refreshToken = null;
  sinalizacao.credenciais = null;
  sinalizacao.salaParaRetomar = null;
  salaParaReentrar = null;
  esquecerRefresh();
  // Without a session there is no room: loosen the media connections and the microphone.
  desmontarPares();
  pararMicrofone();
  if (useTransmissao.getState().compartilhando) void pararTransmissao();
  const chamada = useChamada.getState();
  chamada.limparSessao();
  // Who sees a channel (and its bot commands) and who organizes the
  // groups change with the account.
  usePessoas.getState().limpar();
  useComandos.getState().limpar();
  useGrupos.getState().esquecer();
  if (motivo) chamada.definirSessaoExpirada(motivo);
}

function reentrarNaSalaSePreciso(): void {
  if (!salaParaReentrar) return;
  const codigo = salaParaReentrar;
  salaParaReentrar = null;
  sinalizacao.enviar({
    type: "join-room",
    code: codigo,
    password: senhasDasSalas.get(codigo),
  });
}

const pares = new GerenciadorDePares({
  // Bot does not receive media: the list of participants (the `bot`
  // chega junto do par em `room-joined`/`peer-joined`).
  ehBot: (peerId) =>
    Boolean(useChamada.getState().participantes.find((p) => p.id === peerId)?.bot),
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
      avisar(i18n.t("runtime.clickToUnlockAudio")),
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
      i18n.t("runtime.aParticipant");
    avisar(
      i18n.t(temTurn() ? "runtime.connectionRetry" : "runtime.connectionNoTurn", {
        nome,
      }),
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

// Participants and remote audio.
function participanteDe(peer: PeerRemoto): Participante {
  return {
    id: peer.id,
    nome: peer.name || i18n.t("call.stage.participant"),
    conta: peer.account,
    mudo: peer.muted,
    compartilhando: peer.screenSharing,
    surdo: Boolean(peer.deafened),
    ...(peer.bot ? { bot: true } : {}),
    ...(peer.botoes?.length ? { botoes: peer.botoes } : {}),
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

/**
 * The video board is governed by presence; the track only says if there is an image.
 *  The rule is in webrtc/palco.ts, with the why and the tests.
 */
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
  // deafened, only the warning of your own deafness rings: it is confirmation that you have become
  // deafened. The others (someone entered, left) fall silent along with the voices.
  if (surdo && evento !== "surdez") return;
  void tocarAviso(evento, avisosSonoros);
}

const acoesDeAtencao = criarAcoesDeAtencao({
  temSala: () => Boolean(useChamada.getState().sala),
  enviarShake: (peerId) => sinalizacao.enviar({ type: "shake", to: peerId }),
});

export const chamarAtencao = acoesDeAtencao.chamarAtencao;

/**
 * Click on a button on a bot's card: the server checks the room and the button, and the
 * bot program receives `interaction.created`. The error returns
 * `bot:acao:resultado` (notified on screen).
 *
 * @param botId Bot ID (the same as the card, without the prefix `bot:`).
 * @param action Action announced on the button.
 */
export function acionarBotao(botId: string, action: string): void {
  const sala = useChamada.getState().sala?.code;
  if (!sala) return;
  sinalizacao.enviar({ type: "bot:acao", bot: botId, sala, action });
}

// Messages received from the server.
function tratar(mensagem: MensagemDoServidor): void {
  const chamada = useChamada.getState();

  switch (mensagem.type) {
    case "session":
      // In server mode, `token` is the access JWT; the opaque token of the seat does not
      // you can overwrite it on reconnection. It stays at `seatToken`.
      sinalizacao.seatToken = mensagem.token ?? null;
      if (useChamada.getState().modo !== "servidor")
        sinalizacao.token = mensagem.token ?? null;
      useChamada.setState({ meuId: mensagem.id });
      return;
    case "auth-config":
      chamada.definirConfiguracaoDeAuth({
        modo: mensagem.modo,
        google: mensagem.google,
        googleClientId: mensagem.googleClientId,
        convidados: mensagem.convidados,
        senhaMinima: mensagem.senhaMinima,
      });
      // A refresh saved in another way (server) is not valid locally: without
      // That way, the modal would be hidden waiting for a session that doesn't exist.
      if (mensagem.modo === "local" && sinalizacao.refreshToken) {
        sinalizacao.refreshToken = null;
        esquecerRefresh();
        const lembradoAgora = nomeLembrado();
        if (lembradoAgora) {
          sinalizacao.credenciais = { type: "guest", name: lembradoAgora };
          sinalizacao.enviar(sinalizacao.credenciais);
        } else {
          useChamada.setState({ entrandoSozinho: false });
        }
      }
      return;
    case "ice-config":
      iceServers = mensagem.servers;
      // Published for the script that proves the TURN; in normal use no one reads it.
      if ("__iceConfig" in window)
        (window as unknown as Record<string, unknown>).__iceConfig =
          mensagem.servers;
      return;
    case "rooms":
      chamada.definirSalas(mensagem.rooms);
      return;
    case "authenticated":
      aplicarIdiomaDoPerfil(mensagem.perfil);
      chamada.definirSessao(
        chamada.meuId ?? "",
        mensagem.name,
        mensagem.account,
        mensagem.perfil,
      );
      reentrarNaSalaSePreciso();
      return;
    case "auth":
      sinalizacao.token = mensagem.acesso;
      sinalizacao.refreshToken = mensagem.refresh ?? null;
      // The password is not saved for reconnection: refresh takes over the role.
      sinalizacao.credenciais = null;
      renovando = false;
      pararRenovacao();
      if (mensagem.refresh && lembrarSessao)
        guardarRefresh(mensagem.refresh, mensagem.refreshExpiraEm);
      else esquecerRefresh();
      if (mensagem.expiraEm)
        cancelarRenovacao = agendarRenovacao(
          mensagem.expiraEm,
          renovarAgora,
        );
      aplicarIdiomaDoPerfil(mensagem.perfil);
      chamada.definirSessao(
        chamada.meuId ?? "",
        mensagem.perfil.usuario,
        Boolean(mensagem.perfil.id),
        mensagem.perfil,
      );
      reentrarNaSalaSePreciso();
      return;
    case "sessao-expirada":
      terminarSessao(
        i18n.t(
          mensagem.motivo === "reuso"
            ? "runtime.sessionEndedSecurity"
            : "runtime.sessionExpired",
        ),
      );
      return;
    case "deslogado":
      terminarSessao(null);
      return;
    case "conta:perfil":
      aplicarIdiomaDoPerfil(mensagem.perfil);
      chamada.definirPerfil(mensagem.perfil);
      return;
    case "google:desafio":
      // The nonce is generated by the client and saved by the server; the echo alone
      // confirms that it has been accepted.
      return;
    case "auth-error":
      sinalizacao.credenciais = null;
      chamada.definirErroDeAutenticacao(
        traduzirMensagemDoServidor(mensagem.message),
      );
      return;
    case "room-created": {
      const nome = mensagem.name ?? mensagem.code;
      const detalhe = [
        mensagem.protegida ? i18n.t("runtime.roomDetailPassword") : "",
        mensagem.temporaria ? i18n.t("runtime.roomDetailTemporary") : "",
      ].join("");
      avisar(
        i18n.t(
          mensagem.tipo === "texto"
            ? "runtime.textRoomCreated"
            : "runtime.roomCreated",
          { nome, detalhe },
        ),
      );
      return;
    }
    case "room-joined": {
      // Changing rooms dismantles the previous one: old peers remained on the grid and the
      // connections leaked.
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
      // The capture was closed when leaving the previous call: it reopens if the person
      // is unmuted, instead of leaving it "unmuted" and without audio.
      void acoesDeAudio.aplicarMicrofoneNaSala();
      som("entrou");
      return;
    }
    case "retomado": {
      // We returned to the same wave: the media connections remained standing.
      sinalizacao.seatToken = mensagem.token ?? null;
      if (chamada.modo !== "servidor")
        sinalizacao.token = mensagem.token ?? null;
      useChamada.setState({ meuId: mensagem.id });
      chamada.definirSessao(
        mensagem.id,
        mensagem.name,
        mensagem.account,
        mensagem.perfil,
      );
      chamada.definirSala(mensagem.room);
      sinalizacao.salaParaRetomar = mensagem.room.code;
      chamada.sincronizarParticipantes(mensagem.peers.map(participanteDe));
      // The JWT may have won during the fall; the place is already guaranteed, so
      // renewing now only updates the token for routes HTTP.
      if (chamada.modo === "servidor") renovarAgora();
      avisar(i18n.t("runtime.connectionRestored"));
      return;
    }
    case "retomada-falhou":
      sinalizacao.seatToken = null;
      desmontarPares();
      if (chamada.modo === "servidor") {
        // The account is already authenticated on the channel; only the seat has expired. After the
        // auth (renew/authenticate), the room is re-entered by the handler of `auth`.
        salaParaReentrar = sinalizacao.salaParaRetomar;
        if (sinalizacao.refreshToken)
          sinalizacao.enviar({
            type: "renovar",
            refresh: sinalizacao.refreshToken,
          });
        else if (sinalizacao.token)
          sinalizacao.enviar({ type: "autenticar", token: sinalizacao.token });
        return;
      }
      sinalizacao.token = null;
      if (sinalizacao.credenciais) sinalizacao.enviar(sinalizacao.credenciais);
      if (sinalizacao.salaParaRetomar)
        sinalizacao.enviar({
          type: "join-room",
          code: sinalizacao.salaParaRetomar,
          // Room with password: without it, the server would refuse access.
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
    case "bot:acao:resultado":
      // The card already disables the button while waiting; here's just what went wrong
      // needs a voice (bot down, action it no longer has…).
      if (!mensagem.ok && mensagem.erro)
        avisar(traduzirMensagemDoServidor(mensagem.erro));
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
    case "sala-aberta":
      // The server checked the access/password and sent the history; here only if
      // opens the central panel (the voice room, if there is one, remains standing).
      chamada.definirSalaDeTexto({
        code: mensagem.code,
        name: mensagem.name,
        description: mensagem.description ?? "",
        icon: mensagem.icon ?? "✎",
        tipo: "texto",
        podeConversar: mensagem.podeConversar,
        gerenciar: mensagem.gerenciar,
      });
      return;
    case "senha-necessaria":
      // A saved password that is no longer useful cannot interfere with
      // next attempts.
      if (mensagem.tentativaErrada) senhasDasSalas.delete(mensagem.code);
      chamada.pedirSenhaDaSala(mensagem.code, mensagem.tentativaErrada, mensagem.texto);
      return;
    case "sala:erro":
      // Only the error of opening text room is shown here; the screen
      // Permissions are handled by her store.
      if (mensagem.texto)
        avisar(traduzirMensagemDoServidor(mensagem.message));
      return;
    case "acesso-negado":
      // The room exists, but the exception of @all/role/account does not allow entry.
      chamada.fecharPedidoDeSenha();
      avisar(traduzirMensagemDoServidor(mensagem.message));
      return;
    case "acesso-removido":
      // Permission was taken with the person inside: leave the call. The App
      // closes the chat alone when `sala` becomes null.
      desmontarPares();
      sinalizacao.salaParaRetomar = null;
      useChamada.getState().definirSala(null);
      avisar(traduzirMensagemDoServidor(mensagem.message));
      return;
    case "sala-apagada":
      // Same output as "access removed", with its own reason.
      desmontarPares();
      sinalizacao.salaParaRetomar = null;
      useChamada.getState().definirSala(null);
      avisar(traduzirMensagemDoServidor(mensagem.message));
      return;
    case "error":
      avisar(traduzirMensagemDoServidor(mensagem.message));
      return;
    case "ping":
      return;
  }
}

// Cleaning connections.
function desmontarPares(): void {
  for (const par of pares.listar()) removerAudioDoParticipante(par.id);
  pares.removerTodos();
  useChamada.getState().sincronizarParticipantes([]);
  atualizarTransmissoes();
}

// Connection and identity actions.
export function iniciar(mostrarAviso: Aviso): void {
  avisar = mostrarAviso;
  // The saved output is valid from the first sound; the context doesn't even exist yet.
  void definirSaida(useAudio.getState().saidaId);
  sinalizacao.aoReceber(tratar);
  sinalizacao.aoMudarEstado(
    ({ conectado, reconectando, desistiu, incompativel }) => {
      const chamada = useChamada.getState();
      // Without a server, entry alone will not happen: the modal needs
      // appears — this is where the address is changed.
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
  // Anyone who has already entered with a temporary name enters alone: ​​the credentials will
  // on first contact, and the input modal waits instead of blinking.
  // In server mode, the remembered session (refresh) has priority.
  const sessaoSalva = lerRefresh();
  const lembrado = nomeLembrado();
  if (sessaoSalva) {
    sinalizacao.refreshToken = sessaoSalva.refresh;
    useChamada.setState({ entrandoSozinho: true });
  } else if (lembrado) {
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
  // Entering as a guest means choosing not to use the remembered account.
  sinalizacao.refreshToken = null;
  esquecerRefresh();
  sinalizacao.credenciais = { type: "guest", name: nome };
  sinalizacao.enviar(sinalizacao.credenciais);
}

export function entrarComConta(
  tipo: "login" | "register",
  username: string,
  password: string,
  lembrar = true,
): void {
  // With account, the temporary name is no longer valid: otherwise the next opening
  // I would enter alone as a guest.
  esquecerNome();
  lembrarSessao = lembrar;
  if (!lembrar) {
    esquecerRefresh();
    sinalizacao.refreshToken = null;
  }
  // The password remains only until the response; then the person who reconnects is the refresher.
  sinalizacao.credenciais = { type: tipo, username, password };
  sinalizacao.enviar({ type: tipo, username, password });
}

/**
 * Google Login: the ID token came from GIS and the nonce has already been registered.
 */
export function entrarComGoogle(
  credencial: string,
  desafio: string,
  lembrar = true,
): void {
  esquecerNome();
  lembrarSessao = lembrar;
  if (!lembrar) {
    esquecerRefresh();
    sinalizacao.refreshToken = null;
  }
  sinalizacao.credenciais = null;
  sinalizacao.enviar({ type: "login:google", credencial, desafio });
}

/**
 * Registers the nonce before opening the Google picker (single use, 5 min).
 */
export function pedirDesafioGoogle(nonce: string): void {
  sinalizacao.enviar({ type: "google:desafio", nonce });
}

export function sairDaConta(): void {
  sinalizacao.enviar({ type: "logout" });
  esquecerNome();
  terminarSessao(null);
}

// Room actions.
/**
 * Room passwords used in this session, to re-enter without asking again —
 * when returning from a fall, for example. They remain only in memory: a password does not
 * survives when closing the application.
 */
const senhasDasSalas = new Map<string, string>();

export function entrarNaSala(codigo: string, senha?: string): void {
  if (useChamada.getState().salaDeTexto) useChamada.getState().definirSalaDeTexto(null);
  if (useChamada.getState().sala?.code === codigo) return;
  const guardada = senha ?? senhasDasSalas.get(codigo);
  if (senha) senhasDasSalas.set(codigo, senha);
  sinalizacao.enviar({ type: "join-room", code: codigo, password: guardada });
}

export interface OpcoesDeCriacaoDeSala {
  /**
 * Code for invitations; blank, leave the name.
 */
  codigo?: string;
  nome?: string;
  /**
 * "text" switches the call to chat in the center of the screen.
 */
  tipo?: "voz" | "texto";
  senha?: string;
  /**
 * Disappear when the last person leaves.
 */
  temporaria?: boolean;
}

export function criarSala({
  codigo,
  nome,
  tipo = "voz",
  senha,
  temporaria = false,
}: OpcoesDeCriacaoDeSala = {}): void {
  const codigoLimpo = codigo?.trim();
  if (senha && codigoLimpo) senhasDasSalas.set(codigoLimpo.toUpperCase(), senha);
  sinalizacao.enviar({
    type: "create-room",
    code: codigoLimpo || undefined,
    name: nome?.trim() || undefined,
    kind: tipo === "texto" ? "texto" : "voz",
    password: senha,
    temporary: Boolean(temporaria),
  });
}

/**
 * Forget the saved password when it turns out to be wrong.
 */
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

// Audio and microphone actions.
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

// Screen sharing and system audio.
export const abrirSeletorDeTela = acoesDeTransmissao.abrirSeletorDeTela;
export const iniciarTransmissao = acoesDeTransmissao.iniciarTransmissao;
export const pararTransmissao = acoesDeTransmissao.pararTransmissao;

export const estadoDaProtecao = acoesDeTransmissao.estadoDaProtecao;
export const fluxoDaTransmissaoDe =
  acoesDeTransmissao.fluxoDaTransmissaoDe;
export const temSomDaTransmissao =
  acoesDeTransmissao.temSomDaTransmissao;

/**
 * Audio numbers as it actually is: this is what answers "why is it
 * sounding metallic?" Different rate between context and capture means
 * resampling; one channel only in shared sound means mono.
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

/**
 * Sets the volume saved before creating the audio context.
 */
export function prepararAudio(): void {
  definirVolumeGeral(
    useAudio.getState().volumeGeral,
    useAudio.getState().surdo,
  );
}

/**
 * Publishes a synthetic sound as if it were the system sound.
 *
 * It exists for end-to-end routes: in the browser path there is no
 * screenshot, and without sound from the transmission the other side would have no channel
 * for the volume controls and the stage to exercise. It is never called by the app.
 */
export async function publicarSomDaTransmissaoParaTeste(
  stream: MediaStream | null,
): Promise<void> {
  estadoDaTransmissao.som = stream;
  estadoDaTransmissao.somBruto = stream;
  // The sound is generated inside: nothing from the app enters it, so there is no feedback
  // to remove and the capture can be treated as "deletion at source".
  estadoDaTransmissao.capturaExcluiProprio = true;
  useTransmissao.getState().definirCompartilhando(Boolean(stream));
  await pares.atualizarTracks();
  anunciarPresenca();
  atualizarTransmissoes();
}

export { PADROES };

/**
 * Inspection surface for end-to-end routes. Stay out of
 *  normal path: the caller is just src/testing/exposicao.ts.
 */
/**
 * The channel with the server, for modules that talk to it alone (the chat).
 */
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

/**
 * What I'm broadcasting right now, for the local preview.
 */
export const fluxoDaMinhaTela = acoesDeTransmissao.fluxoDaMinhaTela;
