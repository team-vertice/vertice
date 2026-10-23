import { useState, type FormEvent } from "react";
import "./CriarSalaModal.css";
import { Modal } from "@/components/Modal";
import { criarSala } from "@/lib/runtime";
import { useChamada } from "@/stores/chamada";

interface Props {
  aberto: boolean;
  aoFechar: () => void;
}

const MINIMO_DA_SENHA = 4;
const MAXIMO_DO_NOME = 40;

export function CriarSalaModal({ aberto, aoFechar }: Props) {
  const [nome, setNome] = useState("");
  const [tipo, setTipo] = useState<"voz" | "texto">("voz");
  const [codigo, setCodigo] = useState("");
  const [comSenha, setComSenha] = useState(false);
  const [senha, setSenha] = useState("");
  const [temporaria, setTemporaria] = useState(false);
  // Convidado e modo local não têm conta para administrar a sala depois: o
  // servidor a cria temporária de qualquer jeito, então a caixa já vem travada.
  const modo = useChamada((estado) => estado.modo);
  const conta = useChamada((estado) => estado.conta);
  const sempreTemporaria = modo === "local" || !conta;
  // Sala de texto é canal e não some ao esvaziar: fica até ser apagada. Como
  // convidado não pode apagar, criar sala de texto exige conta (no modo local
  // ela vive só enquanto o servidor estiver de pé).
  const podeTexto = modo === "local" || conta;
  const efetivaTemporaria =
    tipo === "texto" ? false : temporaria || sempreTemporaria;

  const curta = comSenha && senha.length > 0 && senha.length < MINIMO_DA_SENHA;

  const criar = (evento: FormEvent) => {
    evento.preventDefault();
    if (comSenha && senha.length < MINIMO_DA_SENHA) return;
    criarSala({
      nome: nome.trim() || undefined,
      tipo,
      codigo: codigo.trim() || undefined,
      senha: comSenha ? senha : undefined,
      temporaria: efetivaTemporaria,
    });
    setNome("");
    setTipo("voz");
    setCodigo("");
    setSenha("");
    setComSenha(false);
    setTemporaria(false);
    aoFechar();
  };

  return (
    <Modal
      titulo="Nova sala"
      eyebrow="salas"
      descricao="A sala fica na lista do servidor. Marcada como temporária, some quando a última pessoa sair."
      aberto={aberto}
      aoFechar={aoFechar}
      testId="modal-criar-sala"
    >
      <form onSubmit={criar}>
        <label htmlFor="nomeDaSala">Nome da sala</label>
        <input
          id="nomeDaSala"
          maxLength={MAXIMO_DO_NOME}
          autoFocus
          autoComplete="off"
          placeholder="ex.: Sala do Cesar"
          value={nome}
          data-testid="nome-da-nova-sala"
          onChange={(evento) => setNome(evento.target.value)}
        />

        <span className="criar-sala__rotulo">Tipo</span>
        <div className="tipo-de-sala" role="radiogroup" aria-label="Tipo da sala">
          <button
            type="button"
            role="radio"
            aria-checked={tipo === "voz"}
            className={tipo === "voz" ? "is-ativo" : ""}
            data-testid="sala-tipo-voz"
            onClick={() => setTipo("voz")}
          >
            <span aria-hidden="true">🎙</span>
            <b>Voz</b>
            <small>Chamada no centro</small>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={tipo === "texto"}
            className={tipo === "texto" ? "is-ativo" : ""}
            disabled={!podeTexto}
            title={podeTexto ? undefined : "Entre com uma conta para criar sala de texto"}
            data-testid="sala-tipo-texto"
            onClick={() => podeTexto && setTipo("texto")}
          >
            <span aria-hidden="true">💬</span>
            <b>Texto</b>
            <small>{podeTexto ? "Chat no centro" : "precisa de conta"}</small>
          </button>
        </div>

        <label htmlFor="codigoDaSala">Código (opcional)</label>
        <input
          id="codigoDaSala"
          maxLength={8}
          autoComplete="off"
          placeholder="sai do nome se ficar em branco"
          value={codigo}
          data-testid="codigo-da-nova-sala"
          onChange={(evento) => setCodigo(evento.target.value)}
        />
        <p className="modal-hint">
          O código é o que se digita para entrar direto. Sem ele, o servidor
          monta um a partir do nome.
        </p>

        <label
          className={`panel-check${
            tipo === "texto" || sempreTemporaria ? " is-travada" : ""
          }`}
        >
          <input
            type="checkbox"
            checked={efetivaTemporaria}
            disabled={tipo === "texto" || sempreTemporaria}
            data-testid="sala-temporaria"
            onChange={(evento) => setTemporaria(evento.target.checked)}
          />
          <span>
            Temporária
            <small>
              {tipo === "texto"
                ? modo === "local"
                  ? "Sem banco, a sala de texto fica até o app fechar."
                  : "Sala de texto fica até ser apagada."
                : sempreTemporaria
                  ? "Sem conta, a sala some quando a última pessoa sair."
                  : "Some quando a última pessoa sair."}
            </small>
          </span>
        </label>

        <label className="panel-check">
          <input
            type="checkbox"
            checked={comSenha}
            data-testid="sala-com-senha"
            onChange={(evento) => setComSenha(evento.target.checked)}
          />
          <span>
            Pedir senha para entrar
            <small>A senha vale enquanto o servidor estiver no ar.</small>
          </span>
        </label>

        {comSenha && (
          <>
            <label htmlFor="senhaDaSala">Senha</label>
            <input
              id="senhaDaSala"
              type="password"
              autoComplete="new-password"
              minLength={MINIMO_DA_SENHA}
              placeholder={`mínimo ${MINIMO_DA_SENHA} caracteres`}
              value={senha}
              data-testid="senha-da-nova-sala"
              onChange={(evento) => setSenha(evento.target.value)}
            />
          </>
        )}

        <div className="auth-actions">
          <button type="button" className="secondary-button" onClick={aoFechar}>
            Cancelar
          </button>
          <button
            type="submit"
            className="primary-button"
            disabled={comSenha && senha.length < MINIMO_DA_SENHA}
            data-testid="confirmar-nova-sala"
          >
            Criar sala
          </button>
        </div>
        {curta && (
          <p className="modal-hint" role="alert" data-testid="senha-curta">
            A senha precisa de {MINIMO_DA_SENHA} caracteres ou mais.
          </p>
        )}
      </form>
    </Modal>
  );
}
