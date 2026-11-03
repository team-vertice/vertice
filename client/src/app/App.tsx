import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Aviso } from "@/components/Notice";
import { AvisoDeIncompatibilidade } from "@/features/auth/IncompatibilityNotice";
import { EntradaModal } from "@/features/auth/LoginModal";
import { AvisoDeServidorFora } from "@/features/connection/ConnectionLostNotice";
import { AvisoDeReconexao } from "@/features/connection/ReconnectingBanner";
import { AtualizacaoPronta } from "@/features/updates/UpdateReadyBanner";
import { PainelDeEfeitos } from "@/features/effects/EffectsPanel";
import { PainelDeAudio } from "@/features/audio/AudioPanel";
import {
  PainelDeVolume,
  type AlvoDoVolume,
} from "@/features/audio/VolumePanel";
import { ControlesDaChamada } from "@/features/call/CallControls";
import { PalcoDeVoz } from "@/features/call/VoiceStage";
import { PreviaDaSala } from "@/features/call/RoomPreview";
import { Icone } from "@/components/Icon";
import { BotaoDoChat } from "@/features/chat/ChatButton";
import { GavetaDoChat } from "@/features/chat/ChatDrawer";
import { GavetaDePessoas } from "@/features/chat/PeopleDrawer";
import { useOnlineInChannel } from "@/features/chat/PeopleList";
import { SalaDeTexto } from "@/features/chat/TextRoom";
import { JanelaDoChat } from "@/features/chat/ChatWindow";
import { Topo } from "@/features/call/Top";
import { BarraLateral } from "@/features/rooms/Sidebar";
import { CriarSalaModal } from "@/features/rooms/CreateRoomModal";
import { PermissoesDaSalaModal } from "@/features/rooms/RoomPermissionsModal";
import { SenhaDaSalaModal } from "@/features/rooms/RoomPasswordModal";
import { GerenciadorDeCargos } from "@/features/roles/RoleManager";
import { AvisoDoApp } from "@/features/downloads/AppNotice";
import { BarraDeTitulo } from "@/features/window/TitleBar";
import { SeletorDeTela } from "@/features/screenshare/ScreenSelector";
import {
  closeTextRoom,
  connectChat,
  leaveChat,
  openTextRoom,
  peekChat,
  stopPeeking,
} from "@/lib/chat/client";
import { connectRoles } from "@/lib/roles/client";
import { getDesktopBridge } from "@/lib/desktop/bridge";
import { ligarEfeitos } from "@/lib/effects/client";
import { ligarIdentidade } from "@/lib/identity/client";
import { connectRoomPermissions } from "@/lib/rooms/client";
import { connectGroups, requestGroups } from "@/lib/rooms/groups";
import { ligarComandos } from "@/lib/rooms/commands";
import { connectPeople, requestPeople } from "@/lib/rooms/people";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import type { AcaoDeAtalho } from "@/lib/shortcuts/shortcuts";
import {
  alternarMicrofone,
  alternarSoSom,
  alternarSurdez,
  canalDeSinalizacao,
  entrarNaSala,
  start,
} from "@/lib/runtime";
import { enderecoHttpDoServidor } from "@/lib/signaling/client";
import { useCall } from "@/stores/call";
import { useChat } from "@/stores/chat";
import { useBodyClasses } from "./useBodyClasses";

export function App() {
  const { t } = useTranslation();
  const [aviso, setAviso] = useState<string | null>(null);
  const [ancoraDosAjustes, setAncoraDosAjustes] = useState<DOMRect | null>(
    null,
  );
  const [ancoraDosEfeitos, setAncoraDosEfeitos] = useState<DOMRect | null>(
    null,
  );
  const [contaAberta, setContaAberta] = useState(false);
  const [cargosAbertos, setCargosAbertos] = useState(false);
  const [salaEmPermissoes, setSalaEmPermissoes] = useState<string | null>(null);
  const [grupoEmPermissoes, setGrupoEmPermissoes] = useState<{
    id: string;
    nome: string;
  } | null>(null);
  const [criandoSala, setCriandoSala] = useState(false);
  // The welcome screen is the default start, even when a saved session resumes a voice room.
  const [inicio, setInicio] = useState(true);
  const [pessoasNoInicio, setPessoasNoInicio] = useState(false);
  const [alvoDoVolume, setAlvoDoVolume] = useState<AlvoDoVolume | null>(null);
  const room = useCall((state) => state.sala);
  const salaDeTexto = useCall((state) => state.salaDeTexto);
  const rooms = useCall((state) => state.salas);
  const autenticado = useCall((state) => state.autenticado);
  const perfil = useCall((state) => state.perfil);
  // The recovery screen owns the window while the server is unreachable: the
  // login modal behind it would only invite an attempt that cannot work.
  const semConexao = useCall((state) => state.situacao === "sem-conexao");
  const chatDestacado = useChat((state) => state.destacado);
  const lendoDeFora = useChat((state) => state.deFora);
  const codigoLido = useChat((state) => state.sala);
  const onlineNoInicio = useOnlineInChannel(null);
  // The floating people button is part of the initial screen and the text room,
  // never over the voice stage.
  const mostrarPessoas = !room || salaDeTexto !== null;
  // Voice room whose chat is open in the drawer, without entering it. It is she who
  // occupies the center: reading a room's chat is seeing the room.
  const salaEspiada =
    !salaDeTexto && lendoDeFora
      ? (rooms.find(
          (item) => item.code === codigoLido && item.tipo !== "texto",
        ) ?? null)
      : null;

  useBodyClasses();

  useEffect(() => {
    if (!mostrarPessoas) setPessoasNoInicio(false);
  }, [mostrarPessoas]);

  // Leaving the account closes the manager: it should not be reopened to someone else.
  useEffect(() => {
    if (!autenticado || !perfil) {
      setCargosAbertos(false);
      setSalaEmPermissoes(null);
    }
  }, [autenticado, perfil]);

  const notify = useCallback((message: string) => setAviso(message), []);

  useEffect(() => {
    start(notify);
  }, [notify]);

  // The chat chats via the same channel, but alone: ​​the runtime doesn't know about it.
  useEffect(
    () =>
      connectChat({
        canal: canalDeSinalizacao(),
        meuNome: () => useCall.getState().nome,
        servidor: enderecoHttpDoServidor,
      }),
    [],
  );

  // The effects panel also speaks for the channel, alone.
  useEffect(
    () =>
      ligarEfeitos({
        canal: canalDeSinalizacao(),
        servidor: enderecoHttpDoServidor,
      }),
    [],
  );

  // roles too: the module listens to `cargo:*`/`membro:*` on the same channel.
  useEffect(() => connectRoles({ canal: canalDeSinalizacao() }), []);

  // Permissions per room: same channel, other module.
  useEffect(() => connectRoomPermissions({ canal: canalDeSinalizacao() }), []);

  // Who sees each channel: list and presence notices, on the same channel.
  useEffect(() => connectPeople({ canal: canalDeSinalizacao() }), []);
  // Home badge: the server-wide list, requested after the people channel is wired.
  useEffect(() => {
    if (autenticado && inicio) requestPeople(null, { force: true });
  }, [autenticado, inicio]);
  useEffect(() => ligarComandos({ canal: canalDeSinalizacao() }), []);

  // Identity of the account itself: nickname and login change (Account tab).
  useEffect(() => ligarIdentidade({ canal: canalDeSinalizacao() }), []);

  // Sidebar groups: arrive from the server (the same for everyone) and only
  // Owner/Administrator may change. It asks again at each login.
  useEffect(() => connectGroups({ canal: canalDeSinalizacao() }), []);
  useEffect(() => {
    if (autenticado) requestGroups();
  }, [autenticado]);

  useEffect(() => {
    // It only clears the chat when there is no call, text room or outside reading.
    if (!room && !salaDeTexto && !lendoDeFora) leaveChat();
  }, [room, salaDeTexto, lendoDeFora]);

  const executarAtalho = useCallback((acao: AcaoDeAtalho) => {
    if (acao === "microfone") void alternarMicrofone();
    else if (acao === "som") alternarSoSom();
    else void alternarSurdez();
  }, []);
  useKeyboardShortcuts(executarAtalho, autenticado);

  // Click on a notification: open the chat for that room (peep if you're not in it).
  useEffect(() => {
    const ponte = getDesktopBridge();
    return ponte?.aoClicarNaNotificacao?.((codigo) => {
      setInicio(false);
      peekChat(codigo);
    });
  }, []);

  // An invitation link goes directly into the room once the session is accepted.
  useEffect(() => {
    if (!autenticado) return;
    const codigo = new URLSearchParams(location.search).get("sala");
    if (!codigo) return;
    const alvo = useCall
      .getState()
      .salas.find((item) => item.code === codigo.toUpperCase());
    setInicio(false);
    if (alvo?.tipo === "texto") openTextRoom(alvo.code);
    else entrarNaSala(codigo.toUpperCase());
  }, [autenticado]);

  const abrirVolume = useCallback(
    (peerId: string, name: string, ancora: DOMRect) =>
      setAlvoDoVolume({ peerId, nome: name, ancora }),
    [],
  );

  // Opening one panel closes the other: two floating panels cover each other at the same time.
  const alternarAjustes = useCallback((ancora: DOMRect) => {
    setAlvoDoVolume(null);
    setAncoraDosEfeitos(null);
    setAncoraDosAjustes((atual) => (atual ? null : ancora));
  }, []);

  const alternarEfeitos = useCallback((ancora: DOMRect) => {
    setAlvoDoVolume(null);
    setAncoraDosAjustes(null);
    setAncoraDosEfeitos((atual) => (atual ? null : ancora));
  }, []);

  // Brand click: open the welcome screen without dropping the voice call.
  const irParaInicio = useCallback(() => {
    if (useCall.getState().salaDeTexto) closeTextRoom();
    else if (useChat.getState().deFora) stopPeeking();
    leaveChat();
    setInicio(true);
    document
      .querySelector(".content-scroll")
      ?.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  return (
    <>
      <BarraDeTitulo />
      <AvisoDoApp />
      <div className="app-shell">
        <BarraLateral
          aoAbrirConta={() => setContaAberta(true)}
          aoCriarSala={() => {
            setInicio(false);
            setCriandoSala(true);
          }}
          aoGerenciarSala={setSalaEmPermissoes}
          aoGerenciarGrupo={setGrupoEmPermissoes}
          aoInicio={irParaInicio}
          aoAbrirSala={() => setInicio(false)}
        />

        <main className="main-content">
          <Topo aoAvisar={notify} />

          {/* Kept mounted so the main content never remounts when the button
              appears/disappears (that used to drop audio and screen sharing). */}
          <div className="people-fab-layer" hidden={!mostrarPessoas}>
            <>
              <button
                type="button"
                className={`people-fab home-people-fab${pessoasNoInicio ? " is-open" : ""}`}
                aria-label={t("chat.people.serverTitle")}
                aria-pressed={pessoasNoInicio}
                title={t("chat.people.serverTitle")}
                data-testid="botao-pessoas-inicio"
                onClick={() => setPessoasNoInicio((aberto) => !aberto)}
              >
                <Icone nome="pessoas" tamanho={22} />
                {onlineNoInicio > 0 && (
                  <span className="chat-badge">
                    {onlineNoInicio > 99 ? "99+" : onlineNoInicio}
                  </span>
                )}
              </button>
              <GavetaDePessoas
                code={room?.code}
                aberta={pessoasNoInicio}
                aoFechar={() => setPessoasNoInicio(false)}
              />
            </>
          </div>

          {salaDeTexto ? (
            // Text room: channel in the center. If the person is also in a room
            // voice, the call continues — the controls are still at hand on the footer.
            <>
              <SalaDeTexto />
              {room && (
                <ControlesDaChamada
                  ajustesAbertos={Boolean(ancoraDosAjustes)}
                  aoAlternarAjustes={alternarAjustes}
                  efeitosAbertos={Boolean(ancoraDosEfeitos)}
                  aoAlternarEfeitos={alternarEfeitos}
                />
              )}
            </>
          ) : (
            <>
              <section
                className={`content-scroll${inicio ? " is-inicio" : ""}`}
              >
                {salaEspiada ? (
                  // Reading a room's chat is seeing the room: its stage occupies the
                  // center, even empty, without removing anyone from the call.
                  <PreviaDaSala sala={salaEspiada} />
                ) : (
                  <>
                    <div className="welcome-block">
                      <span className="eyebrow">{t("app.welcomeEyebrow")}</span>
                      <h2>{t("app.welcomeTitle")}</h2>
                      <p>{t("app.welcomeDescription")}</p>
                    </div>

                    {!inicio && room ? (
                      <PalcoDeVoz aoAbrirVolume={abrirVolume} />
                    ) : (
                      <section className="room-notes" data-testid="sem-sala">
                        <div className="note-icon">◌</div>
                        <div>
                          <strong>{t("app.chooseRoomTitle")}</strong>
                          <p>{t("app.chooseRoomDescription")}</p>
                        </div>
                      </section>
                    )}

                    <section className="room-notes">
                      <div className="note-icon">◌</div>
                      <div>
                        <strong>{t("app.listenTitle")}</strong>
                        <p>{t("app.listenDescription")}</p>
                      </div>
                    </section>
                  </>
                )}
              </section>

              <ControlesDaChamada
                ajustesAbertos={Boolean(ancoraDosAjustes)}
                aoAlternarAjustes={alternarAjustes}
                efeitosAbertos={Boolean(ancoraDosEfeitos)}
                aoAlternarEfeitos={alternarEfeitos}
              />
            </>
          )}
        </main>
      </div>

      <Aviso mensagem={aviso} aoExpirar={() => setAviso(null)} />
      <AvisoDeReconexao />
      <AtualizacaoPronta />
      <AvisoDeIncompatibilidade />
      <AvisoDeServidorFora />
      {!semConexao && (
        <EntradaModal
          aberto={contaAberta}
          aoFechar={() => setContaAberta(false)}
          aoAbrirCargos={() => {
            setContaAberta(false);
            setCargosAbertos(true);
          }}
        />
      )}
      <GerenciadorDeCargos
        aberto={cargosAbertos}
        aoFechar={() => setCargosAbertos(false)}
      />
      <SeletorDeTela />
      <CriarSalaModal
        aberto={criandoSala}
        aoFechar={() => setCriandoSala(false)}
      />
      <PermissoesDaSalaModal
        code={salaEmPermissoes}
        grupo={grupoEmPermissoes}
        aoFechar={() => {
          setSalaEmPermissoes(null);
          setGrupoEmPermissoes(null);
        }}
      />
      <SenhaDaSalaModal />
      <PainelDeAudio
        ancora={ancoraDosAjustes}
        aoFechar={() => setAncoraDosAjustes(null)}
      />
      <PainelDeEfeitos
        ancora={ancoraDosEfeitos}
        aoFechar={() => setAncoraDosEfeitos(null)}
      />
      <PainelDeVolume
        alvo={alvoDoVolume}
        aoFechar={() => setAlvoDoVolume(null)}
      />
      {/*
       * In the text room, the chat is already the center of the screen: no drawer or FAB.
       */}
      {!salaDeTexto &&
        (room && chatDestacado ? (
          <JanelaDoChat />
        ) : (
          <>
            {/*
             * Outside a room there is only the reading drawer, opened by the list icon.
             */}
            {(room || lendoDeFora) && <GavetaDoChat />}
            {room && <BotaoDoChat />}
          </>
        ))}
    </>
  );
}
