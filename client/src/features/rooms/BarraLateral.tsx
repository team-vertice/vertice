import "./BarraLateral.css";
import { useState, type FormEvent } from "react";
import { ARMAZENAMENTO } from "@/config";
import { MedidorDePing } from "@/features/call/MedidorDePing";
import { EtiquetaDeCargo } from "@/features/cargos/EtiquetaDeCargo";
import { iniciais } from "@/lib/formato";
import { Icone } from "@/components/Icone";
import { abrirSalaDeTexto, espiarChat } from "@/lib/chat/cliente";
import { pedirPermissaoDeNotificacao } from "@/lib/notificacoes/avisar";
import { entrarNaSala } from "@/lib/runtime";
import type { ParticipanteDaLista } from "@/types/signaling";
import { useChamada } from "@/stores/chamada";
import { version } from "../../../../package.json";
import { IoSettingsOutline } from "react-icons/io5";

interface Props {
  aoAbrirConta: () => void;
  aoCriarSala: () => void;
  aoGerenciarSala: (codigo: string) => void;
}

/** O estado em palavras: serve ao leitor de tela e aos testes. */
const estadoDe = (p: ParticipanteDaLista): string =>
  [
    p.deafened ? "surdo" : p.muted ? "mudo" : "",
    p.screenSharing ? "transmitindo" : "",
  ]
    .filter(Boolean)
    .join(" ");

function Participante({
  codigo,
  pessoa,
  eu,
}: {
  codigo: string;
  pessoa: ParticipanteDaLista;
  eu: boolean;
}) {
  // Só salas de voz têm participantes; sala de texto é canal e não entra aqui.
  const estado = estadoDe(pessoa);
  return (
    <li
      className="room-member"
      data-testid={`participante-${codigo}-${pessoa.id}`}
      data-estado={estado}
    >
      <span className="room-member-name">
        {pessoa.name}
        {eu && <small> (você)</small>}
        <EtiquetaDeCargo cargo={pessoa.cargo} pequena />
      </span>
      <span className="room-member-state" title={estado || "falando"}>
        {pessoa.screenSharing && <Icone nome="tela" tamanho={12} />}
        {pessoa.deafened ? (
          <Icone nome="fone" tamanho={12} />
        ) : (
          pessoa.muted && <Icone nome="microfone" tamanho={12} />
        )}
      </span>
    </li>
  );
}

/** Salas cuja lista de participantes foi recolhida; guardado para sobreviver a recarregar. */
function lerRecolhidas(): string[] {
  try {
    const lidas = JSON.parse(
      localStorage.getItem(ARMAZENAMENTO.participantesRecolhidos) ?? "[]",
    );
    return Array.isArray(lidas)
      ? lidas.filter((c): c is string => typeof c === "string")
      : [];
  } catch {
    return [];
  }
}

export function BarraLateral({
  aoAbrirConta,
  aoCriarSala,
  aoGerenciarSala,
}: Props) {
  const { salas, sala, salaDeTexto, nome, meuId, perfil } = useChamada();
  const [codigo, setCodigo] = useState("");
  const [recolhidas, setRecolhidas] = useState<string[]>(lerRecolhidas);

  const alternarRecolhida = (sala: string) => {
    const proximas = recolhidas.includes(sala)
      ? recolhidas.filter((c) => c !== sala)
      : [...recolhidas, sala];
    setRecolhidas(proximas);
    try {
      localStorage.setItem(
        ARMAZENAMENTO.participantesRecolhidos,
        JSON.stringify(proximas),
      );
    } catch {
      /* modo privado: vale só nesta sessão */
    }
  };

  const entrarPorCodigo = (evento: FormEvent) => {
    evento.preventDefault();
    const limpo = codigo.trim().toUpperCase();
    if (!limpo) return;
    entrarNaSala(limpo);
    setCodigo("");
  };

  return (
    <aside className="sidebar" aria-label="Navegação principal">
      <div className="brand-lockup">
        <div className="brand-mark" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
        <div>
          <div className="brand-title">
            <span className="brand-name">Vértice </span>
            <span className="brand-version">v{version}</span>
          </div>
          <span className="brand-caption">conversa sem ruído</span>
        </div>
      </div>

      <div className="sidebar-section-heading">
        <span>Suas salas</span>
        <button
          className="icon-button small"
          title="Criar sala"
          aria-label="Criar sala"
          data-testid="criar-sala"
          onClick={aoCriarSala}
        >
          +
        </button>
      </div>

      <form className="join-room-form" onSubmit={entrarPorCodigo}>
        <input
          maxLength={8}
          autoComplete="off"
          placeholder="código da sala"
          aria-label="Código da sala"
          value={codigo}
          data-testid="entrada-codigo"
          onChange={(evento) => setCodigo(evento.target.value)}
        />
        <button
          type="submit"
          title="Entrar por código"
          aria-label="Entrar por código"
        >
          ↗
        </button>
      </form>

      <nav
        className="room-list"
        aria-label="Salas disponíveis"
        data-testid="lista-de-salas"
      >
        {salas.length === 0 && <p className="room-empty">nenhuma sala ainda</p>}
        {salas.map((item) => (
          <div className="room-item" key={item.code}>
            <div className="room-row">
              <button
                type="button"
                className={`room-button ${
                  sala?.code === item.code || salaDeTexto?.code === item.code ? "active" : ""
                }`}
                title={item.description}
                data-testid={`sala-${item.code}`}
                onClick={() => {
                  // Clique é o gesto que o navegador aceita para pedir a permissão de aviso.
                  void pedirPermissaoDeNotificacao();
                  // Sala de texto é canal: abre no centro e mantém a chamada.
                  if (item.tipo === "texto") abrirSalaDeTexto(item.code);
                  else entrarNaSala(item.code);
                }}
              >
                <span className="room-glyph">{item.icon}</span>
                <span className="room-name">
                  {item.name}
                  {item.protegida && (
                    <i
                      className="room-lock"
                      title="Sala com senha"
                      aria-label="com senha"
                      data-testid={`cadeado-${item.code}`}
                    >
                      🔒
                    </i>
                  )}
                </span>

                {item.tipo !== "texto" && (
                  <span className="room-count">{item.count}</span>
                )}
              </button>

              {/* Permissões da sala: só aparece para quem gerencia (Dono,
                Administrador, `gerenciar_salas` ou criador). */}
              {item.gerenciar && (
                <button
                  type="button"
                  className="room-chat"
                  title={`Permissões de ${item.name}`}
                  aria-label={`Permissões de ${item.name}`}
                  data-testid={`permissoes-da-sala-${item.code}`}
                  onClick={() => aoGerenciarSala(item.code)}
                >
                  <IoSettingsOutline />
                </button>
              )}

              {/* Ler o chat sem entrar: só nas salas de voz sem senha. */}
              {!item.protegida && item.tipo !== "texto" && (
                <button
                  type="button"
                  className="room-chat"
                  title={`Ler o chat de ${item.name} sem entrar`}
                  aria-label={`Ler o chat de ${item.name} sem entrar`}
                  data-testid={`chat-da-sala-${item.code}`}
                  onClick={() => espiarChat(item.code)}
                >
                  <Icone nome="chat" tamanho={15} />
                </button>
              )}

              {!!item.participantes?.length && (
                <button
                  type="button"
                  className="room-members-toggle"
                  aria-expanded={!recolhidas.includes(item.code)}
                  aria-label={
                    recolhidas.includes(item.code)
                      ? `Mostrar participantes de ${item.name}`
                      : `Recolher participantes de ${item.name}`
                  }
                  title={
                    recolhidas.includes(item.code)
                      ? "Mostrar participantes"
                      : "Recolher participantes"
                  }
                  data-testid={`recolher-participantes-${item.code}`}
                  onClick={() => alternarRecolhida(item.code)}
                >
                  {recolhidas.includes(item.code) ? "▸" : "▾"}
                </button>
              )}
            </div>
            {!!item.participantes?.length &&
              !recolhidas.includes(item.code) && (
                <ul
                  className="room-members"
                  data-testid={`participantes-${item.code}`}
                >
                  {item.participantes.map((pessoa) => (
                    <Participante
                      key={pessoa.id}
                      codigo={item.code}
                      pessoa={pessoa}
                      eu={pessoa.id === meuId}
                    />
                  ))}
                </ul>
              )}
          </div>
        ))}
      </nav>

      <div className="sidebar-footer">
        <div className="profile-row">
          <div className="avatar avatar-coral">
            {iniciais(nome || "visitante")}
          </div>
          <div className="profile-details">
            <strong data-testid="meu-nome">{nome || "visitante"}</strong>
            <EtiquetaDeCargo
              cargo={
                perfil?.dono
                  ? { nome: "Dono", cor: "#f0c674" }
                  : (perfil?.cargos?.[0] ?? null)
              }
              pequena
            />
            <span>
              <i className="status-dot" /> disponível
            </span>
          </div>
          {/* Fora do bloco do nome de propósito: na faixa estreita do telefone
              deitado aquele bloco some, e o medidor precisa sobreviver. */}
          <MedidorDePing />
          <button
            className="icon-button"
            title="Nome e servidor"
            aria-label="Nome e servidor"
            data-testid="abrir-conta"
            onClick={aoAbrirConta}
          >
            <IoSettingsOutline />
          </button>
        </div>
      </div>
    </aside>
  );
}
