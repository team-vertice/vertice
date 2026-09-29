import { useState, type FormEvent } from "react";
import { Modal } from "@/components/Modal";
import { criarSala } from "@/lib/runtime";

interface Props {
  aberto: boolean;
  aoFechar: () => void;
}

const MINIMO_DA_SENHA = 4;

export function CriarSalaModal({ aberto, aoFechar }: Props) {
  const [codigo, setCodigo] = useState("");
  const [comSenha, setComSenha] = useState(false);
  const [senha, setSenha] = useState("");

  const curta = comSenha && senha.length > 0 && senha.length < MINIMO_DA_SENHA;

  const criar = (evento: FormEvent) => {
    evento.preventDefault();
    if (comSenha && senha.length < MINIMO_DA_SENHA) return;
    criarSala(codigo.trim() || undefined, comSenha ? senha : undefined);
    setCodigo("");
    setSenha("");
    setComSenha(false);
    aoFechar();
  };

  return (
    <Modal titulo="Nova sala" aberto={aberto} aoFechar={aoFechar} testId="modal-criar-sala">
      <form onSubmit={criar}>
        <label htmlFor="codigoDaSala">Código (opcional)</label>
        <input
          id="codigoDaSala"
          maxLength={8}
          autoComplete="off"
          placeholder="sorteado se ficar em branco"
          value={codigo}
          data-testid="codigo-da-nova-sala"
          onChange={(evento) => setCodigo(evento.target.value)}
        />

        <label className="panel-check">
          <input
            type="checkbox"
            checked={comSenha}
            data-testid="sala-com-senha"
            onChange={(evento) => setComSenha(evento.target.checked)}
          />
          <span>Pedir senha para entrar</span>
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
            <p className="modal-hint">
              Quem tiver o código ainda precisa da senha. Ela vale enquanto o
              servidor estiver no ar e não fica guardada no seu computador.
            </p>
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
