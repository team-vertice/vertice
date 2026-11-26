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
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [accounts, setAccounts] = useState<LocalAccountSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [passwordFor, setPasswordFor] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setAccounts(await listLocalAccounts());
    } catch (error) {
      setError(error instanceof Error ? error.message : t("auth.account.localError"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    void load();
    // The list is requested each time the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const savePassword = async (accountId: string) => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await changeLocalPassword(accountId, password);
      setPassword("");
      setPasswordFor(null);
      setNotice(t("auth.account.localPasswordChanged"));
    } catch (error) {
      setError(error instanceof Error ? error.message : t("auth.account.localError"));
    } finally {
      setSaving(false);
    }
  };

  const deleteAccount = async (accountId: string) => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await deleteLocalAccount(accountId);
      setConfirming(null);
      setNotice(t("auth.account.localAccountDeleted"));
      await load();
    } catch (error) {
      setError(error instanceof Error ? error.message : t("auth.account.localError"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={t("auth.account.localAccounts")}
      description={t("auth.account.localAccountsHint")}
      open={open}
      onClose={onClose}
      testId="local-accounts-modal"
      className="local-accounts-modal"
    >
      <div className="local-accounts" data-testid="local-accounts">
      {loading && (
        <p className="modal-hint" role="status">
          {t("auth.account.localLoading")}
        </p>
      )}
      {error && (
        <p className="modal-hint account-identity__error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="modal-hint account-identity__notice" role="status">
          {notice}
        </p>
      )}
      <ul className="local-accounts__list">
        {accounts.map((account, index) => (
          <li
            className="local-account"
            key={account.id}
            data-testid={`local-account-${account.id}`}
          >
            <div className="local-account__person">
              <UserAvatar
                name={account.exibicao ?? account.username}
                avatar={account.avatar}
                avatarMime={account.avatarMime}
                colorIndex={index}
              />
              <div className="local-account__identity">
                <strong>{account.exibicao ?? account.username}</strong>
                <small>
                  @{account.username}
                  {account.current ? ` · ${t("auth.account.localHost")}` : ""}
                  {account.online ? ` · ${t("auth.account.localOnline")}` : ""}
                </small>
              </div>
            </div>
            <div className="local-account__actions">
              <button
                type="button"
                className="link-button"
                data-testid={`change-local-password-${account.id}`}
                onClick={() => {
                  setConfirming(null);
                  setPasswordFor(passwordFor === account.id ? null : account.id);
                  setPassword("");
                }}
              >
                {t("auth.account.localChangePassword")}
              </button>
              {!account.current && (
                <button
                  type="button"
                  className="link-button danger"
                  data-testid={`delete-local-account-${account.id}`}
                  onClick={() => {
                    setPasswordFor(null);
                    setConfirming(account.id);
                  }}
                >
                  {t("auth.account.localDelete")}
                </button>
              )}
            </div>

            {passwordFor === account.id && (
              <form
                className="local-account__password"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (password.length >= 4) void savePassword(account.id);
                }}
              >
                <input
                  type="password"
                  minLength={4}
                  autoComplete="new-password"
                  placeholder={t("auth.account.localNewPassword")}
                  value={password}
                  data-testid={`local-password-${account.id}`}
                  onChange={(event) => setPassword(event.target.value)}
                />
                <button
                  type="submit"
                  className="secondary-button"
                  data-testid={`save-local-password-${account.id}`}
                  disabled={saving || password.length < 4}
                >
                  {t("common.save")}
                </button>
                <button
                  type="button"
                  className="link-button"
                  onClick={() => {
                    setPasswordFor(null);
                    setPassword("");
                  }}
                >
                  {t("common.cancel")}
                </button>
              </form>
            )}

            {confirming === account.id && (
              <div className="local-account__confirm">
                <span>{t("auth.account.localDeleteConfirm")}</span>
                <button
                  type="button"
                  className="secondary-button danger"
                  data-testid={`confirm-delete-local-account-${account.id}`}
                  disabled={saving}
                  onClick={() => void deleteAccount(account.id)}
                >
                  {t("auth.account.localDelete")}
                </button>
                <button
                  type="button"
                  className="link-button"
                  onClick={() => setConfirming(null)}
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
