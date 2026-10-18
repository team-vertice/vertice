import { useState, type FormEvent } from "react";
import { MedidorDePing } from "@/features/call/MedidorDePing";
import { iniciais } from "@/lib/formato";
import { entrarNaSala } from "@/lib/runtime";
import { useChamada } from "@/stores/chamada";
import { version } from "../../../../package.json";
import { IoSettingsOutline } from "react-icons/io5";

interface Props {
  aoAbrirConta: () => void;
  aoCriarSala: () => void;
}

export function BarraLateral({ aoAbrirConta, aoCriarSala }: Props) {
  const { salas, sala, nome } = useChamada();
  const [codigo, setCodigo] = useState("");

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
          <button
            key={item.code}
            type="button"
            className={`room-button ${sala?.code === item.code ? "active" : ""}`}
            title={item.description}
            data-testid={`sala-${item.code}`}
            onClick={() => entrarNaSala(item.code)}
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
            <span className="room-count">{item.count}</span>
          </button>
        ))}
      </nav>

      <div className="sidebar-footer">
        <div className="profile-row">
          <div className="avatar avatar-coral">
            {iniciais(nome || "visitante")}
          </div>
          <div className="profile-details">
            <strong data-testid="meu-nome">{nome || "visitante"}</strong>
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
