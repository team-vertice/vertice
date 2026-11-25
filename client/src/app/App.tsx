import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Aviso } from "@/components/Notice";
import { AvisoDeIncompatibilidade } from "@/features/auth/IncompatibilityNotice";
import { EntradaModal } from "@/features/auth/LoginModal";
import { AvisoDeServidorFora } from "@/features/connection/ConnectionLostNotice";
import { AvisoDeReconexao } from "@/features/connection/ReconnectingBanner";
import { AtualizacaoPronta } from "@/features/updates/UpdateReadyBanner";
import { AtualizacaoAndroid } from "@/features/updates/AndroidUpdate";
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
import { JanelaDoPalco } from "@/features/call/StageWindow";
import { Topo } from "@/features/call/Top";
import { BarraLateral } from "@/features/rooms/Sidebar";
import { CriarSalaModal } from "@/features/rooms/CreateRoomModal";
import { PermissoesDaSalaModal } from "@/features/rooms/RoomPermissionsModal";
import { SenhaDaSalaModal } from "@/features/rooms/RoomPasswordModal";
import { GerenciadorDeCargos } from "@/features/roles/RoleManager";
import { AvisoDoApp } from "@/features/downloads/AppNotice";
import { MenuDeModeracao } from "@/features/moderation/ModerationMenu";
import { CartaoDeUsuario } from "@/features/profile/UserCard";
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
import { useLocalVpn } from "@/stores/localVpn";
import { useTheme } from "@/stores/theme";
import { ThemeStore } from "@/features/theme/ThemeStore";
import { ForcedThemeBanner } from "@/features/theme/ForcedThemeBanner";
import { AppBackground } from "./AppBackground";
import { useStreaming } from "@/stores/streaming";
import type { AppNotification } from "@/stores/notifications";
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
  const [themesOpen, setThemesOpen] = useState(false);
  const [abaDaConta, setAbaDaConta] = useState<"account" | "vpn">("account");
  // Boot gate: the local VPN must be up before signaling starts, otherwise a
  // saved join would try to reach the host virtual IP before the TAP exists.
  const [localVpnPronto, setLocalVpnPronto] = useState(false);
  const [cargosAbertos, setCargosAbertos] = useState(false);
  const [salaEmPermissoes, setSalaEmPermissoes] = useState<string | null>(null);
  const [grupoEmPermissoes, setGrupoEmPermissoes] = useState<{
    id: string;
    nome: string;
  } | null>(null);
  const [criandoSala, setCriandoSala] = useState(false);
  // Mobile drawer with rooms and participants: opened by the brand icon.
  const [menuAberto, setMenuAberto] = useState(false);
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
  const palcoDestacado = useStreaming((state) => state.palcoDestacado);
  const lendoDeFora = useChat((state) => state.deFora);
  const codigoLido = useChat((state) => state.sala);
  const onlineNoInicio = useOnlineInChannel(null);
  // The floating people button is part of the initial screen and the text room,
  // never over the voice stage.
  // The welcome screen is shown by `inicio` while the call keeps running, so
  // the people action must win there even though `room` is still set.
  const mostrarPessoas = inicio || !room || salaDeTexto !== null;
  // Voice room whose chat is open in the drawer, without entering it. It is she who
  // occupies the center: reading a room's chat is seeing the room.
  const salaEspiada =
    !salaDeTexto && lendoDeFora
      ? (rooms.find(
          (item) => item.code === codigoLido && item.tipo !== "texto",
        ) ?? null)
      : null;

  useBodyClasses();

  // The button bar travels with the drawer: the footer stays behind it, and the
  // same controls appear at the drawer top.
  useEffect(() => {
    document.body.classList.toggle(
      "audio-drawer-open",
      Boolean(ancoraDosAjustes),
    );
    return () => document.body.classList.remove("audio-drawer-open");
  }, [ancoraDosAjustes]);

  // Desktop: while a call is active, keep the process out of suspension when the
  // window goes to the tray. WebRTC keeps the media alive; this prevents the OS
  // from freezing the app because it has no visible window.
  const emChamada = Boolean(room);
  useEffect(() => {
    const ponte = getDesktopBridge();
    void ponte?.definirSegundoPlano?.(emChamada);
    return () => {
      void ponte?.definirSegundoPlano?.(false);
    };
  }, [emChamada]);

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
    void useLocalVpn
      .getState()
      .iniciar()
      .finally(() => setLocalVpnPronto(true));
  }, []);

  useEffect(() => {
    if (localVpnPronto) start(notify);
  }, [localVpnPronto, notify]);

  useEffect(() => {
    void useTheme.getState().load();
  }, []);

  const perfilId = useCall((state) => state.perfil?.id ?? null);
  useEffect(() => {
    let alive = true;
    const refresh = () => {
      if (alive) void useTheme.getState().loadServerThemes();
    };
    void useTheme
      .getState()
      .setOwner(perfilId)
      .then(refresh);
    // Event themes have a schedule window: refresh often enough for a theme to
    // start and end while the app stays open.
    const timer = setInterval(refresh, 60_000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [perfilId]);

  useEffect(() => {
    if (!localVpnPronto) return;
    void useTheme.getState().loadServerThemes();
  }, [localVpnPronto]);

  useEffect(() => {
    if (!autenticado && useTheme.getState().serverUrl)
      useTheme.getState().leaveServer();
  }, [autenticado]);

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

  useEffect(() => {
    if (!room) useStreaming.getState().recolherPalco();
  }, [room]);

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

  // Android native notification: the activity hands the room code to the web app.
  useEffect(() => {
    const aoAbrir = (event: Event) => {
      const detalhe = (event as CustomEvent).detail;
      const codigo = typeof detalhe === "string" ? detalhe : detalhe?.codigo;
      if (!codigo) return;
      const alvo = useCall
        .getState()
        .salas.find((item) => item.code === String(codigo).toUpperCase());
      setInicio(false);
      if (alvo?.tipo === "texto") openTextRoom(alvo.code);
      else entrarNaSala(String(codigo).toUpperCase());
    };
    window.addEventListener("vertice:abrir-sala", aoAbrir);
    return () => window.removeEventListener("vertice:abrir-sala", aoAbrir);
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

  const abrirNotificacao = useCallback((item: AppNotification) => {
    if (!item.sala) return;
    setInicio(false);
    if (useCall.getState().sala?.code === item.sala.code) return;
    const alvo = useCall
      .getState()
      .salas.find((sala) => sala.code === item.sala?.code);
    if (alvo?.tipo === "texto") openTextRoom(alvo.code);
    else if (alvo) entrarNaSala(alvo.code);
  }, []);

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
  // `leaveChat()` would unbind the room from the chat, and reopening the
  // drawer later would show no messages/pinned/people while the call is still
  // active — so only close the drawer here.
  const irParaInicio = useCallback(() => {
    const chamada = useCall.getState();
    if (chamada.salaDeTexto) closeTextRoom();
    else if (useChat.getState().deFora) stopPeeking();
    else if (!chamada.sala) leaveChat();
    useChat.getState().fechar();
    setInicio(true);
    document
      .querySelector(".content-scroll")
      ?.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const fecharMenu = useCallback(() => setMenuAberto(false), []);
  const alternarMenu = useCallback(
    () => setMenuAberto((aberto) => !aberto),
    [],
  );

  // The drawer belongs to the current screen: changing room or channel closes it.
  useEffect(() => {
    setMenuAberto(false);
  }, [room?.code, salaDeTexto?.code, lendoDeFora, codigoLido]);

  useEffect(() => {
    if (!menuAberto) return;
    const aoTeclar = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuAberto(false);
    };
    document.addEventListener("keydown", aoTeclar);
    return () => document.removeEventListener("keydown", aoTeclar);
  }, [menuAberto]);

  return (
    <>
      <AppBackground />
      <BarraDeTitulo />
      <AvisoDoApp />
      <ForcedThemeBanner />
      <div className="app-shell">
        <BarraLateral
          aoAbrirConta={() => {
            setMenuAberto(false);
            setAbaDaConta("account");
            setContaAberta(true);
          }}
          onOpenThemes={() => {
            setMenuAberto(false);
            setThemesOpen(true);
          }}
          aoAbrirVpn={() => {
            setMenuAberto(false);
            setAbaDaConta("vpn");
            setContaAberta(true);
          }}
          aoCriarSala={() => {
            setMenuAberto(false);
            setInicio(false);
            setCriandoSala(true);
          }}
          aoGerenciarSala={(codigo) => {
            setMenuAberto(false);
            setSalaEmPermissoes(codigo);
          }}
          aoGerenciarGrupo={(grupo) => {
            setMenuAberto(false);
            setGrupoEmPermissoes(grupo);
          }}
          aoInicio={() => {
            irParaInicio();
            setMenuAberto(false);
          }}
          aoAbrirSala={() => {
            setInicio(false);
            setMenuAberto(false);
          }}
          abertaNoCelular={menuAberto}
          aoFecharMenu={fecharMenu}
        />
        {menuAberto && (
          <button
            type="button"
            className="mobile-menu-backdrop"
            aria-label={t("app.closeMenu")}
            data-testid="fundo-menu"
            onClick={fecharMenu}
          />
        )}

        <main className="main-content">
          <div className="main-content__theme" aria-hidden="true">
            <AppBackground />
          </div>
          <Topo
            aoAvisar={notify}
            menuAberto={menuAberto}
            aoAlternarMenu={alternarMenu}
            pessoasAbertas={pessoasNoInicio}
            aoAlternarPessoas={() => setPessoasNoInicio((aberto) => !aberto)}
            pessoasOnline={onlineNoInicio}
            aoAbrirNotificacao={abrirNotificacao}
            inicio={inicio}
          />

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
                      palcoDestacado ? (
                        <section
                          className="room-notes palco-destacado"
                          data-testid="palco-em-janela-separada"
                        >
                          <div className="note-icon">◌</div>
                          <div>
                            <strong>{t("call.stage.detachedTitle")}</strong>
                            <p>{t("call.stage.detachedHint")}</p>
                            <button
                              type="button"
                              className="shake-all"
                              onClick={() =>
                                useStreaming.getState().recolherPalco()
                              }
                            >
                              {t("call.stage.bringBack")}
                            </button>
                          </div>
                        </section>
                      ) : (
                        <PalcoDeVoz aoAbrirVolume={abrirVolume} />
                      )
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

      <MenuDeModeracao />
      <CartaoDeUsuario />
      <Aviso mensagem={aviso} aoExpirar={() => setAviso(null)} />
      <AvisoDeReconexao />
      <AtualizacaoPronta />
      <AtualizacaoAndroid />
      <AvisoDeIncompatibilidade />
      <AvisoDeServidorFora />
      <ThemeStore open={themesOpen} onClose={() => setThemesOpen(false)} />
      {!semConexao && (
        <EntradaModal
          aberto={contaAberta}
          abaInicial={abaDaConta}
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
        controles={
          <ControlesDaChamada
            ajustesAbertos
            aoAlternarAjustes={alternarAjustes}
            efeitosAbertos={Boolean(ancoraDosEfeitos)}
            aoAlternarEfeitos={alternarEfeitos}
          />
        }
      />
      <PainelDeEfeitos
        ancora={ancoraDosEfeitos}
        aoFechar={() => setAncoraDosEfeitos(null)}
      />
      <PainelDeVolume
        alvo={alvoDoVolume}
        aoFechar={() => setAlvoDoVolume(null)}
      />
      {room && palcoDestacado && <JanelaDoPalco aoAbrirVolume={abrirVolume} />}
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
            {room && !mostrarPessoas && <BotaoDoChat />}
          </>
        ))}
    </>
  );
}
