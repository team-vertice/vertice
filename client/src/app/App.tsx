import { useCallback, useEffect, useState } from "react";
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
  // Sala de voz cujo chat está aberto na gaveta, sem entrar nela. É ela que
  // ocupa o centro: ler o chat de uma sala é ver a sala.
  const salaEspiada =
    !salaDeTexto && lendoDeFora
      ? (salas.find((item) => item.code === codigoLido && item.tipo !== "texto") ?? null)
      : null;

  useClassesDoCorpo();

  // Sair da conta fecha o gerenciador: ele não deve reabrir para outra pessoa.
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

  // O chat conversa pelo mesmo canal, mas sozinho: o runtime não sabe dele.
  useEffect(
    () =>
      ligarChat({
        canal: canalDeSinalizacao(),
        meuNome: () => useChamada.getState().nome,
        servidor: enderecoHttpDoServidor,
      }),
    [],
  );

  // O painel de efeitos também fala pelo canal, sozinho.
  useEffect(
    () =>
      ligarEfeitos({
        canal: canalDeSinalizacao(),
        servidor: enderecoHttpDoServidor,
      }),
    [],
  );

  // Cargos também: o módulo escuta `cargo:*`/`membro:*` no mesmo canal.
  useEffect(() => ligarCargos({ canal: canalDeSinalizacao() }), []);

  // Permissões por sala: o mesmo canal, outro módulo.
  useEffect(() => ligarPermissoesDeSala({ canal: canalDeSinalizacao() }), []);

  // Quem enxerga cada canal: lista e avisos de presença, no mesmo canal.
  useEffect(() => ligarPessoas({ canal: canalDeSinalizacao() }), []);
  useEffect(() => ligarComandos({ canal: canalDeSinalizacao() }), []);

  // Identidade da própria conta: nick e troca de login (aba Conta).
  useEffect(() => ligarIdentidade({ canal: canalDeSinalizacao() }), []);

  // Grupos da barra lateral: chegam do servidor (iguais para todo mundo) e só
  // Dono/Administrador pode mudar. Pede de novo a cada login.
  useEffect(() => ligarGrupos({ canal: canalDeSinalizacao() }), []);
  useEffect(() => {
    if (autenticado) pedirGrupos();
  }, [autenticado]);

  useEffect(() => {
    // Só limpa o chat quando não há chamada, sala de texto nem leitura de fora.
    if (!sala && !salaDeTexto && !lendoDeFora) sairDoChat();
  }, [sala, salaDeTexto, lendoDeFora]);

  const executarAtalho = useCallback((acao: AcaoDeAtalho) => {
    if (acao === "microfone") void alternarMicrofone();
    else if (acao === "som") alternarSoSom();
    else void alternarSurdez();
  }, []);
  useAtalhosDeTeclado(executarAtalho, autenticado);

  // Clique numa notificação: abre o chat daquela sala (espia se não estiver nela).
  useEffect(() => {
    const ponte = obterPonte();
    return ponte?.aoClicarNaNotificacao?.((codigo) => espiarChat(codigo));
  }, []);

  // Um link de convite entra direto na sala assim que a sessão é aceita.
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

  // Abrir um painel fecha o outro: dois flutuantes ao mesmo tempo se cobrem.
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
            // Sala de texto: canal no centro. Se a pessoa também está numa sala
            // de voz, a chamada segue — os controles continuam à mão no rodapé.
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
                  // Ler o chat de uma sala é ver a sala: o palco dela ocupa o
                  // centro, mesmo vazio, sem tirar ninguém da chamada.
                  <PreviaDaSala sala={salaEspiada} />
                ) : (
                  <>
                    <div className="welcome-block">
                      <span className="eyebrow">sala de voz</span>
                      <h2>Encontre seu ritmo.</h2>
                      <p>Entre por código. Áudio e tela ficam sob seu controle.</p>
                    </div>

                    {sala ? (
                      <PalcoDeVoz aoAbrirVolume={abrirVolume} />
                    ) : (
                      <section className="room-notes" data-testid="sem-sala">
                        <div className="note-icon">◌</div>
                        <div>
                          <strong>Escolha uma sala para começar.</strong>
                          <p>Crie uma nova ou entre com um código na barra lateral.</p>
                        </div>
                      </section>
                    )}

                    <section className="room-notes">
                      <div className="note-icon">◌</div>
                      <div>
                        <strong>Um espaço para ouvir.</strong>
                        <p>
                          Ao compartilhar a tela você escolhe a fonte e se o áudio do sistema
                          vai junto.
                        </p>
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
      {/* Na sala de texto o chat já é o centro da tela: nada de gaveta nem FAB. */}
      {!salaDeTexto &&
        (sala && chatDestacado ? (
          <JanelaDoChat />
        ) : (
          <>
            {/* Fora de uma sala só há a gaveta de leitura, aberta pelo ícone da lista. */}
            {(sala || lendoDeFora) && <GavetaDoChat />}
            {sala && <BotaoDoChat />}
          </>
        ))}
    </>
  );
}
