// Orquestração: liga sinalização, WebRTC e áudio às stores da interface.
//
// É o único lugar que conhece todas as peças. As features chamam as ações daqui
// e leem as stores; nenhuma delas fala com lib/ diretamente.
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

// Renovação do JWT no modo servidor. O access dura 15 min; renovamos em 80% do
// prazo para a queda nunca aparecer no meio de uma ação.
let cancelarRenovacao: (() => void) | null = null;
let renovando = false;
let lembrarSessao = true;
/** Sala que precisa ser reentrada depois de reautenticar no modo servidor. */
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
 * Aplica o idioma que veio no perfil. A escolha da conta vence a do
 * dispositivo; o localStorage é atualizado para o próximo carregamento já
 * abrir no idioma certo, antes mesmo de o servidor responder.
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
  // Sem sessão não há sala: solta as conexões de mídia e o microfone.
  desmontarPares();
  pararMicrofone();
  if (useTransmissao.getState().compartilhando) void pararTransmissao();
  const chamada = useChamada.getState();
  chamada.limparSessao();
  // Quem enxerga um canal (e os comandos dos bots dele) e quem organiza os
  // grupos mudam com a conta.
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
  // Bot não recebe mídia: quem responde é a lista de participantes (o `bot`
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

// Participantes e áudio remoto.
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

/**
 * Clique num botão do card de um bot: o servidor confere a sala e o botão, e o
 * programa do bot recebe `interaction.created`. O erro volta por
 * `bot:acao:resultado` (avisado na tela).
 *
 * @param botId Id do bot (o mesmo do card, sem o prefixo `bot:`).
 * @param action Ação anunciada no botão.
 */
export function acionarBotao(botId: string, action: string): void {
  const sala = useChamada.getState().sala?.code;
  if (!sala) return;
  sinalizacao.enviar({ type: "bot:acao", bot: botId, sala, action });
}

// Mensagens recebidas do servidor.
function tratar(mensagem: MensagemDoServidor): void {
  const chamada = useChamada.getState();

  switch (mensagem.type) {
    case "session":
      // No modo servidor, `token` é o JWT de acesso; o token opaco da vaga não
      // pode sobrescrevê-lo numa reconexão. Ele fica em `seatToken`.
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
      // Um refresh guardado de outro modo (servidor) não vale no local: sem
      // isso o modal ficaria escondido esperando uma sessão que não existe.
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
      // Publicada para o roteiro que prova o TURN; em uso normal ninguém lê.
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
      // A senha não fica guardada para a reconexão: o refresh assume o papel.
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
      // O nonce é gerado pelo cliente e guardado pelo servidor; o eco só
      // confirma que ele foi aceito.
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
      // A captura foi fechada ao sair da chamada anterior: reabre se a pessoa
      // está desmutada, em vez de deixá-la "desmutada" e sem áudio.
      void acoesDeAudio.aplicarMicrofoneNaSala();
      som("entrou");
      return;
    }
    case "retomado": {
      // Voltamos à mesma vaga: as conexões de mídia continuaram de pé.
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
      // O JWT pode ter vencido durante a queda; a vaga já está garantida, então
      // renovar agora só atualiza o token das rotas HTTP.
      if (chamada.modo === "servidor") renovarAgora();
      avisar(i18n.t("runtime.connectionRestored"));
      return;
    }
    case "retomada-falhou":
      sinalizacao.seatToken = null;
      desmontarPares();
      if (chamada.modo === "servidor") {
        // A conta já está autenticada no canal; só a vaga expirou. Depois do
        // auth (renovar/autenticar), a sala é reentrada pelo handler de `auth`.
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
    case "bot:acao:resultado":
      // O card já desabilita o botão enquanto espera; aqui só o que deu errado
      // precisa de voz (bot fora do ar, ação que ele não tem mais…).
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
      // O servidor conferiu acesso/senha e já mandou o histórico; aqui só se
      // abre o painel central (a sala de voz, se houver, continua de pé).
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
      // Uma senha guardada que não serve mais não pode ficar atrapalhando as
      // próximas tentativas.
      if (mensagem.tentativaErrada) senhasDasSalas.delete(mensagem.code);
      chamada.pedirSenhaDaSala(mensagem.code, mensagem.tentativaErrada, mensagem.texto);
      return;
    case "sala:erro":
      // Só o erro de abrir sala de texto é mostrado aqui; o da tela de
      // permissões é tratado pela store dela.
      if (mensagem.texto)
        avisar(traduzirMensagemDoServidor(mensagem.message));
      return;
    case "acesso-negado":
      // A sala existe, mas a exceção de @all/cargo/conta não deixa entrar.
      chamada.fecharPedidoDeSenha();
      avisar(traduzirMensagemDoServidor(mensagem.message));
      return;
    case "acesso-removido":
      // A permissão foi tirada com a pessoa dentro: sai da chamada. O App
      // fecha o chat sozinho quando `sala` fica nula.
      desmontarPares();
      sinalizacao.salaParaRetomar = null;
      useChamada.getState().definirSala(null);
      avisar(traduzirMensagemDoServidor(mensagem.message));
      return;
    case "sala-apagada":
      // Mesma saída de "acesso removido", com o motivo próprio.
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
  // No modo servidor, a sessão lembrada (refresh) tem prioridade.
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
  // Entrar como visitante é escolher não usar a conta lembrada.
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
  // Com conta, o nome temporário não vale mais: senão a próxima abertura
  // entraria sozinha como visitante.
  esquecerNome();
  lembrarSessao = lembrar;
  if (!lembrar) {
    esquecerRefresh();
    sinalizacao.refreshToken = null;
  }
  // A senha fica só até a resposta; depois quem reconecta é o refresh.
  sinalizacao.credenciais = { type: tipo, username, password };
  sinalizacao.enviar({ type: tipo, username, password });
}

/** Login Google: o ID token veio do GIS e o nonce já foi registrado. */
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

/** Registra o nonce antes de abrir o seletor do Google (uso único, 5 min). */
export function pedirDesafioGoogle(nonce: string): void {
  sinalizacao.enviar({ type: "google:desafio", nonce });
}

export function sairDaConta(): void {
  sinalizacao.enviar({ type: "logout" });
  esquecerNome();
  terminarSessao(null);
}

// Ações de sala.
/**
 * Senhas de sala usadas nesta sessão, para reentrar sem perguntar de novo —
 * ao voltar de uma queda, por exemplo. Ficam só na memória: uma senha não
 * sobrevive ao fechar o aplicativo.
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
  /** Código para convites; em branco, sai do nome. */
  codigo?: string;
  nome?: string;
  /** "texto" troca a chamada pelo chat no centro da tela. */
  tipo?: "voz" | "texto";
  senha?: string;
  /** Some quando a última pessoa sai. */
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
