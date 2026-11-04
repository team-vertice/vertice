import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "@/components/Modal";
import { UserAvatar } from "@/components/UserAvatar";
import {
  changeLocalPassword,
  deleteLocalAccount,
  listLocalAccounts,
  type LocalAccountSummary,
} from "@/lib/localAccounts/client";

/**
 * Host-only administration dialog: any session on the machine that hosts the
 * server (account or guest) manages the local accounts. The server enforces the
 * same rule on every route.
 */
export function LocalAccountsModal({
  aberto,
  aoFechar,
}: {
  aberto: boolean;
  aoFechar: () => void;
}) {
  const { t } = useTranslation();
  const [contas, setContas] = useState<LocalAccountSummary[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [senhaDe, setSenhaDe] = useState<string | null>(null);
  const [senha, setSenha] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [confirmando, setConfirmando] = useState<string | null>(null);

  const carregar = async () => {
    setCarregando(true);
    setErro(null);
    try {
      setContas(await listLocalAccounts());
    } catch (error) {
      setErro(error instanceof Error ? error.message : t("auth.account.localError"));
    } finally {
      setCarregando(false);
    }
  };

  useEffect(() => {
    if (!aberto) return;
    void carregar();
    // The list is requested each time the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto]);

  const salvarSenha = async (accountId: string) => {
    setSalvando(true);
    setErro(null);
    setAviso(null);
    try {
      await changeLocalPassword(accountId, senha);
      setSenha("");
      setSenhaDe(null);
      setAviso(t("auth.account.localPasswordChanged"));
    } catch (error) {
      setErro(error instanceof Error ? error.message : t("auth.account.localError"));
    } finally {
      setSalvando(false);
    }
  };

  const excluir = async (accountId: string) => {
    setSalvando(true);
    setErro(null);
    setAviso(null);
    try {
      await deleteLocalAccount(accountId);
      setConfirmando(null);
      setAviso(t("auth.account.localAccountDeleted"));
      await carregar();
    } catch (error) {
      setErro(error instanceof Error ? error.message : t("auth.account.localError"));
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Modal
      titulo={t("auth.account.localAccounts")}
      descricao={t("auth.account.localAccountsHint")}
      aberto={aberto}
      aoFechar={aoFechar}
      testId="modal-contas-locais"
      className="contas-locais-modal"
    >
      <div className="contas-locais" data-testid="contas-locais">
      {carregando && (
        <p className="modal-hint" role="status">
          {t("auth.account.localLoading")}
        </p>
      )}
      {erro && (
        <p className="modal-hint conta-identidade__erro" role="alert">
          {erro}
        </p>
      )}
      {aviso && (
        <p className="modal-hint conta-identidade__aviso" role="status">
          {aviso}
        </p>
      )}
      <ul className="contas-locais__lista">
        {contas.map((conta, indice) => (
          <li
            className="conta-local"
            key={conta.id}
            data-testid={`conta-local-${conta.id}`}
          >
            <div className="conta-local__pessoa">
              <UserAvatar
                name={conta.exibicao ?? conta.username}
                avatar={conta.avatar}
                avatarMime={conta.avatarMime}
                colorIndex={indice}
              />
              <div className="conta-local__identidade">
                <strong>{conta.exibicao ?? conta.username}</strong>
                <small>
                  @{conta.username}
                  {conta.current ? ` · ${t("auth.account.localHost")}` : ""}
                  {conta.online ? ` · ${t("auth.account.localOnline")}` : ""}
                </small>
              </div>
            </div>
            <div className="conta-local__acoes">
              <button
                type="button"
                className="link-button"
                data-testid={`alterar-senha-local-${conta.id}`}
                onClick={() => {
                  setConfirmando(null);
                  setSenhaDe(senhaDe === conta.id ? null : conta.id);
                  setSenha("");
                }}
              >
                {t("auth.account.localChangePassword")}
              </button>
              {!conta.current && (
                <button
                  type="button"
                  className="link-button perigo"
                  data-testid={`excluir-local-${conta.id}`}
                  onClick={() => {
                    setSenhaDe(null);
                    setConfirmando(conta.id);
                  }}
                >
                  {t("auth.account.localDelete")}
                </button>
              )}
            </div>

            {senhaDe === conta.id && (
              <form
                className="conta-local__senha"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (senha.length >= 4) void salvarSenha(conta.id);
                }}
              >
                <input
                  type="password"
                  minLength={4}
                  autoComplete="new-password"
                  placeholder={t("auth.account.localNewPassword")}
                  value={senha}
                  data-testid={`senha-local-${conta.id}`}
                  onChange={(event) => setSenha(event.target.value)}
                />
                <button
                  type="submit"
                  className="secondary-button"
                  data-testid={`salvar-senha-local-${conta.id}`}
                  disabled={salvando || senha.length < 4}
                >
                  {t("common.save")}
                </button>
                <button
                  type="button"
                  className="link-button"
                  onClick={() => {
                    setSenhaDe(null);
                    setSenha("");
                  }}
                >
                  {t("common.cancel")}
                </button>
              </form>
            )}

            {confirmando === conta.id && (
              <div className="conta-local__confirmar">
                <span>{t("auth.account.localDeleteConfirm")}</span>
                <button
                  type="button"
                  className="secondary-button perigo"
                  data-testid={`confirmar-excluir-local-${conta.id}`}
                  disabled={salvando}
                  onClick={() => void excluir(conta.id)}
                >
                  {t("auth.account.localDelete")}
                </button>
                <button
                  type="button"
                  className="link-button"
                  onClick={() => setConfirmando(null)}
                >
                  {t("common.cancel")}
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      </div>
    </Modal>
  );
}
