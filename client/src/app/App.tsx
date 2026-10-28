import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Aviso } from "@/components/Aviso";
import { AvisoDeIncompatibilidade } from "@/features/auth/AvisoDeIncompatibilidade";
import { EntradaModal } from "@/features/auth/EntradaModal";
import { PainelDeEfeitos } from "@/features/efeitos/PainelDeEfeitos";
import { PainelDeAudio } from "@/features/audio/PainelDeAudio";
import { PainelDeVolume, type AlvoDoVolume } from "@/features/audio/PainelDeVolume";
import { ControlesDaChamada } from "@/features/call/ControlesDaChamada";
import { PalcoDeVoz } from "@/features/call/PalcoDeVoz";
import { PreviaDaSala } from "@/features/call/PreviaDaSala";
import { BotaoDoChat } from "@/features/chat/BotaoDoChat";
import { GavetaDoChat } from "@/features/chat/GavetaDoChat";
import { SalaDeTexto } from "@/features/chat/SalaDeTexto";
import { JanelaDoChat } from "@/features/chat/JanelaDoChat";
import { Topo } from "@/features/call/Topo";
import { BarraLateral } from "@/features/rooms/BarraLateral";
import { CriarSalaModal } from "@/features/rooms/CriarSalaModal";
import { PermissoesDaSalaModal } from "@/features/rooms/PermissoesDaSalaModal";
import { SenhaDaSalaModal } from "@/features/rooms/SenhaDaSalaModal";
import { GerenciadorDeCargos } from "@/features/cargos/GerenciadorDeCargos";
import { AvisoDoApp } from "@/features/downloads/AvisoDoApp";
import { BarraDeTitulo } from "@/features/janela/BarraDeTitulo";
import { SeletorDeTela } from "@/features/screenshare/SeletorDeTela";
import { abrirSalaDeTexto, espiarChat, ligarChat, sairDoChat } from "@/lib/chat/cliente";
import { ligarCargos } from "@/lib/cargos/cliente";
import { obterPonte } from "@/lib/desktop/ponte";
import { ligarEfeitos } from "@/lib/efeitos/cliente";
import { ligarIdentidade } from "@/lib/identidade/cliente";
import { ligarPermissoesDeSala } from "@/lib/salas/cliente";
import { ligarGrupos, pedirGrupos } from "@/lib/salas/grupos";
import { ligarComandos } from "@/lib/salas/comandos";
import { ligarPessoas } from "@/lib/salas/pessoas";
import { useAtalhosDeTeclado } from "@/hooks/useAtalhosDeTeclado";
import type { AcaoDeAtalho } from "@/lib/atalhos/atalhos";
import {
  alternarMicrofone,
  alternarSoSom,
  alternarSurdez,
  canalDeSinalizacao,
  entrarNaSala,
  iniciar,
} from "@/lib/runtime";
import { enderecoHttpDoServidor } from "@/lib/signaling/cliente";
import { useChamada } from "@/stores/chamada";
import { useChat } from "@/stores/chat";
import { useClassesDoCorpo } from "./useClassesDoCorpo";

export function App() {
  const { t } = useTranslation();
  const [aviso, setAviso] = useState<string | null>(null);
  const [ancoraDosAjustes, setAncoraDosAjustes] = useState<DOMRect | null>(null);
  const [ancoraDosEfeitos, setAncoraDosEfeitos] = useState<DOMRect | null>(null);
  const [contaAberta, setContaAberta] = useState(false);
  const [cargosAbertos, setCargosAbertos] = useState(false);
  const [salaEmPermissoes, setSalaEmPermissoes] = useState<string | null>(null);
  const [grupoEmPermissoes, setGrupoEmPermissoes] = useState<{
    id: string;
    nome: string;
  } | null>(null);
  const [criandoSala, setCriandoSala] = useState(false);
  const [alvoDoVolume, setAlvoDoVolume] = useState<AlvoDoVolume | null>(null);
  const sala = useChamada((estado) => estado.sala);
  const salaDeTexto = useChamada((estado) => estado.salaDeTexto);
  const salas = useChamada((estado) => estado.salas);
  const autenticado = useChamada((estado) => estado.autenticado);
  const perfil = useChamada((estado) => estado.perfil);
  const chatDestacado = useChat((estado) => estado.destacado);
  const lendoDeFora = useChat((estado) => estado.deFora);
  const codigoLido = useChat((estado) => estado.sala);
  // Voice room whose chat is open in the drawer, without entering it. It is she who
  // occupies the center: reading a room's chat is seeing the room.
  const salaEspiada =
    !salaDeTexto && lendoDeFora
      ? (salas.find((item) => item.code === codigoLido && item.tipo !== "texto") ?? null)
      : null;

  useClassesDoCorpo();

  // Leaving the account closes the manager: it should not be reopened to someone else.
  useEffect(() => {
    if (!autenticado || !perfil) {
      setCargosAbertos(false);
      setSalaEmPermissoes(null);
    }
  }, [autenticado, perfil]);

  const avisar = useCallback((mensagem: string) => setAviso(mensagem), []);

  useEffect(() => {
    iniciar(avisar);
  }, [avisar]);

  // The chat chats via the same channel, but alone: ​​the runtime doesn't know about it.
  useEffect(
    () =>
      ligarChat({
        canal: canalDeSinalizacao(),
        meuNome: () => useChamada.getState().nome,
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
  useEffect(() => ligarCargos({ canal: canalDeSinalizacao() }), []);

  // Permissions per room: same channel, other module.
  useEffect(() => ligarPermissoesDeSala({ canal: canalDeSinalizacao() }), []);

  // Who sees each channel: list and presence notices, on the same channel.
  useEffect(() => ligarPessoas({ canal: canalDeSinalizacao() }), []);
  useEffect(() => ligarComandos({ canal: canalDeSinalizacao() }), []);

  // Identity of the account itself: nickname and login change (Account tab).
  useEffect(() => ligarIdentidade({ canal: canalDeSinalizacao() }), []);

  // Sidebar groups: arrive from the server (the same for everyone) and only
  // Owner/Administrator may change. It asks again at each login.
  useEffect(() => ligarGrupos({ canal: canalDeSinalizacao() }), []);
  useEffect(() => {
    if (autenticado) pedirGrupos();
  }, [autenticado]);

  useEffect(() => {
    // It only clears the chat when there is no call, text room or outside reading.
    if (!sala && !salaDeTexto && !lendoDeFora) sairDoChat();
  }, [sala, salaDeTexto, lendoDeFora]);

  const executarAtalho = useCallback((acao: AcaoDeAtalho) => {
    if (acao === "microfone") void alternarMicrofone();
    else if (acao === "som") alternarSoSom();
    else void alternarSurdez();
  }, []);
  useAtalhosDeTeclado(executarAtalho, autenticado);

  // Click on a notification: open the chat for that room (peep if you're not in it).
  useEffect(() => {
    const ponte = obterPonte();
    return ponte?.aoClicarNaNotificacao?.((codigo) => espiarChat(codigo));
  }, []);

  // An invitation link goes directly into the room once the session is accepted.
  useEffect(() => {
    if (!autenticado) return;
    const codigo = new URLSearchParams(location.search).get("sala");
    if (!codigo) return;
    const alvo = useChamada
      .getState()
      .salas.find((item) => item.code === codigo.toUpperCase());
    if (alvo?.tipo === "texto") abrirSalaDeTexto(alvo.code);
    else entrarNaSala(codigo.toUpperCase());
  }, [autenticado]);

  const abrirVolume = useCallback(
    (peerId: string, nome: string, ancora: DOMRect) =>
      setAlvoDoVolume({ peerId, nome, ancora }),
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

  return (
    <>
      <BarraDeTitulo />
      <AvisoDoApp />
      <div className="app-shell">
        <BarraLateral
          aoAbrirConta={() => setContaAberta(true)}
          aoCriarSala={() => setCriandoSala(true)}
          aoGerenciarSala={setSalaEmPermissoes}
          aoGerenciarGrupo={setGrupoEmPermissoes}
        />

        <main className="main-content">
          <Topo aoAvisar={avisar} />

          {salaDeTexto ? (
            // Text room: channel in the center. If the person is also in a room
            // voice, the call continues — the controls are still at hand on the footer.
            <>
              <SalaDeTexto />
              {sala && (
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
              <section className="content-scroll">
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

                    {sala ? (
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
      <AvisoDeIncompatibilidade />
      <EntradaModal
        aberto={contaAberta}
        aoFechar={() => setContaAberta(false)}
        aoAbrirCargos={() => {
          setContaAberta(false);
          setCargosAbertos(true);
        }}
      />
      <GerenciadorDeCargos
        aberto={cargosAbertos}
        aoFechar={() => setCargosAbertos(false)}
      />
      <SeletorDeTela />
      <CriarSalaModal aberto={criandoSala} aoFechar={() => setCriandoSala(false)} />
      <PermissoesDaSalaModal
        code={salaEmPermissoes}
        grupo={grupoEmPermissoes}
        aoFechar={() => {
          setSalaEmPermissoes(null);
          setGrupoEmPermissoes(null);
        }}
      />
      <SenhaDaSalaModal />
      <PainelDeAudio ancora={ancoraDosAjustes} aoFechar={() => setAncoraDosAjustes(null)} />
      <PainelDeEfeitos ancora={ancoraDosEfeitos} aoFechar={() => setAncoraDosEfeitos(null)} />
      <PainelDeVolume alvo={alvoDoVolume} aoFechar={() => setAlvoDoVolume(null)} />
      {/*
 * In the text room, the chat is already the center of the screen: no drawer or FAB.
 */}
      {!salaDeTexto &&
        (sala && chatDestacado ? (
          <JanelaDoChat />
        ) : (
          <>
            {/*
 * Outside a room there is only the reading drawer, opened by the list icon.
 */}
            {(sala || lendoDeFora) && <GavetaDoChat />}
            {sala && <BotaoDoChat />}
          </>
        ))}
    </>
  );
}
