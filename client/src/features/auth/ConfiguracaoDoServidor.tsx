import { useEffect, useState } from "react";
import { obterPonte } from "@/lib/desktop/ponte";

/** Só aparece no desktop: no navegador o servidor é a própria origem. */
export function ConfiguracaoDoServidor() {
  const ponte = obterPonte();
  const [endereco, setEndereco] = useState("");
  const [dica, setDica] = useState("");

  useEffect(() => {
    if (!ponte) return;
    void ponte.servidor().then((dados) => {
      setEndereco(dados.configurado ?? "");
      setDica(
        dados.embutido
          ? `Usando o servidor embutido em ${dados.emUso}.`
          : `Conectado a ${dados.emUso}.`,
      );
    });
  }, [ponte]);

  if (!ponte) return null;

  const salvar = async (valor: string | null) => {
    const resposta = await ponte.definirServidor(valor);
    if (resposta.error) setDica(resposta.error);
    else setDica("Salvo. Reiniciando o aplicativo...");
  };

  return (
    <div className="server-settings" data-testid="config-servidor">
      <h3>Servidor</h3>
      <label htmlFor="serverInput">Endereço</label>
      <input
        id="serverInput"
        type="url"
        autoComplete="off"
        placeholder="https://vertice.exemplo.com"
        value={endereco}
        data-testid="entrada-servidor"
        onChange={(evento) => setEndereco(evento.target.value)}
      />
      <div className="auth-actions">
        <button
          className="secondary-button"
          type="button"
          data-testid="servidor-local"
          onClick={() => void salvar(null)}
        >
          Usar esta máquina
        </button>
        <button
          className="primary-button"
          type="button"
          data-testid="servidor-salvar"
          onClick={() => void salvar(endereco.trim() || null)}
        >
          Salvar e reiniciar
        </button>
      </div>
      <p className="modal-hint">{dica}</p>
    </div>
  );
}
