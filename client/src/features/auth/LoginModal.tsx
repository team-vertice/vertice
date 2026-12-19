import "./LoginModal.css";
import "@/components/Modal.css";
import "@/styles/actions.css";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Icon } from "@/components/Icon";
import { STORAGE } from "@/config";
import { RoleBadge } from "@/features/roles/RoleBadge";
import { UserAvatar } from "@/components/UserAvatar";
import { TabBar } from "@/components/TabBar";
import {
  setDisplayName,
  changeUsername,
  uploadAvatar,
} from "@/lib/identity/client";
import { forgetName, rememberedName } from "@/lib/identity/rememberedName";
import {
  signIn,
  enterAsGuest,
  signOut,
  unlinkCentralAccount,
} from "@/lib/runtime";
import { centralUrl } from "@/lib/accounts/central";
import { getDesktopBridge } from "@/lib/desktop/bridge";
import { LazyLoad } from "@/app/Lazy";
import {
  LazyLanguageSelector,
  LazyLocalAccountsModal,
  LazyNotificationSettings,
  LazyShortcutSettings,
  LazyUpdateSettings,
  LazyVpnSettings,
} from "@/app/lazy-features";
import { useCall } from "@/stores/call";
import { useIdentity } from "@/stores/identity";
import { canInProfile } from "@/types/roles";
import { GoogleButton } from "./GoogleButton";
import { CentralAccountLink } from "./CentralAccountLink";
import { CentralLoginModal } from "./CentralLoginModal";

interface Props {
  /**
   * Reopened by the sidebar gear, already with an active session.
   */
  open?: boolean;
  onClose?: () => void;
  /**
   * Open the job manager (only appears with permission).
   */
  onOpenRoles?: () => void;
  /** Direct entry: the sidebar VPN button opens the VPN tab. */
  initialTab?: "guest" | "account" | "config" | "vpn";
}

type Tab = "guest" | "account" | "config" | "vpn";

export function LoginModal({
  open = false,
  initialTab,
  onClose,
  onOpenRoles,
}: Props) {
  const { t, i18n } = useTranslation();
  const authenticated = useCall((state) => state.authenticated);
  const currentName = useCall((state) => state.name);
  const error = useCall((state) => state.authenticationError);
  const enteringAlone = useCall((state) => state.enteringAlone);
  const mode = useCall((state) => state.mode);
  const profile = useCall((state) => state.profile);
  const google = useCall((state) => state.google);
  const googleClientId = useCall((state) => state.googleClientId);
  const guests = useCall((state) => state.guests);
  const minimumPasswordLength = useCall((state) => state.minimumPasswordLength);
  const sessionExpired = useCall((state) => state.sessionExpired);
  // Local VPN join: the page is served by our local server but the data comes
  // from the host. Its local accounts belong to the host, not to this screen.
  const remoteServer = (() => {
    // The shell content view always uses its own page origin; an old saved
    // address is not a second server there.
    if (getDesktopBridge()?.shell) return false;
    try {
      const saved = localStorage.getItem(STORAGE.server);
      return Boolean(
        saved && saved.replace(/\/$/, "") !== location.origin.replace(/\/$/, ""),
      );
    } catch {
      return false;
    }
  })();

  const server = mode === "server";
  const officialUrl = centralUrl();
  const centralVisible = (() => {
    if (!officialUrl) return false;
    try {
      return new URL(officialUrl).origin !== location.origin;
    } catch {
      return false;
    }
  })();
  // Real account (guest also has a profile, but without `id`): this is the one
  // get the summary with nickname and login in the Account tab.
  const ownAccount = authenticated && Boolean(profile?.id);
  const [tab, setTab] = useState<Tab>(server ? "account" : "guest");
  // The sidebar opens the VPN tab; an explicit request must win over the
  // "account" auto-selection below while the modal stays open.
  const requestedTab = useRef<Tab | null>(null);
  useEffect(() => {
    if (!open) {
      requestedTab.current = null;
      return;
    }
    if (!initialTab) return;
    requestedTab.current = initialTab;
    setTab(initialTab);
  }, [open, initialTab]);
  // A local host/account reopens the modal on the Account tab so the local
  // account administration is at hand; a guest stays on the guest tab.
  useEffect(() => {
    if (ownAccount && !requestedTab.current) setTab("account");
  }, [ownAccount]);
  const [remembered, setRemembered] = useState(() => rememberedName());
  const [name, setName] = useState(
    () => localStorage.getItem(STORAGE.name) ?? "",
  );
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [registering, setRegistering] = useState(false);
  const [remember, setRemember] = useState(true);
  const [localError, setLocalError] = useState<string | null>(null);
  const [localAccountsOpen, setLocalAccountsOpen] = useState(false);
  const [centralLoginOpen, setCentralLoginOpen] = useState(false);
  const avatarInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setLocalAccountsOpen(false);
      setCentralLoginOpen(false);
      setRegistering(false);
    }
  }, [open]);

  // Account identity (Account tab): free nickname, login with a deadline.
  const [displayName, setDisplayNameValue] = useState(profile?.displayName ?? "");
  const [newUsername, setNewUsername] = useState(profile?.userName ?? "");
  const [changePassword, setChangePassword] = useState("");
  const saving = useIdentity((state) => state.saving);
  const identityError = useIdentity((state) => state.error);

  const currentDisplayName = profile?.displayName ?? profile?.userName ?? "";
  const nextChange = profile?.usernameChange?.nextChangeAt ?? null;
  const canChangeUsername = Boolean(profile) && !nextChange;
  const changeDays = profile?.usernameChange?.days ?? 30;
  const usernameDeadline = !profile
    ? ""
    : nextChange
      ? t("auth.account.changeAvailableOn", {
          data: new Intl.DateTimeFormat(i18n.language, {
            dateStyle: "short",
          }).format(new Date(nextChange)),
        })
      : t("auth.account.changeCooldown", { count: changeDays });

  // The profile arrives after the first render and changes again after a
  // exchange: the fields follow what the server confirmed.
  useEffect(() => setDisplayNameValue(currentDisplayName), [currentDisplayName]);
  useEffect(() => setNewUsername(profile?.userName ?? ""), [profile?.userName]);

  const saveDisplayName = () => {
    const clean = displayName.trim();
    if (!clean || clean === currentDisplayName) return;
    setDisplayName(clean);
  };

  const submitUsernameChange = () => {
    const clean = newUsername.trim();
    if (!canChangeUsername || !clean || clean === profile?.userName) return;
    changeUsername(clean, changePassword);
  };

  // With an active session, the modal only appears when requested, and then you can close it.
  if (authenticated && !open) return null;
  // Entering the name/session remembered: nothing to ask.
  if (!authenticated && enteringAlone) return null;
  const canClose = authenticated && Boolean(onClose);

  // The temporary-name tab belongs to entering/keeping a guest. Once a real
  // account is signed in, it disappears; a guest keeps it to edit the name/avatar.
  const showGuest =
    (!server || guests) && (!authenticated || Boolean(profile?.guest));
  const tabs: { id: Tab; label: string }[] = [
    ...(showGuest
      ? [
          {
            id: "guest" as const,
            label: t(server ? "account.guest" : "account.temporaryName"),
          },
        ]
      : []),
    { id: "account", label: t("account.title") },
    { id: "config", label: t("config.title") },
    // Always present: the browser/mobile sees the "download the desktop app"
    // notice instead of controls that cannot work there.
    { id: "vpn", label: t("config.vpn") },
  ];
  const currentTab = tabs.some((item) => item.id === tab)
    ? tab
    : (tabs[0]?.id ?? "account");

  const enterGuest = (event: FormEvent) => {
    event.preventDefault();
    const clean = name.trim();
    if (!clean) return;
    localStorage.setItem(STORAGE.name, clean);
    if (clean !== currentName) enterAsGuest(clean);
    setRemembered(clean);
  };

  // Entering the form respects the tab: he tries to enter the account, does not turn
  // a guest by accident. With an active session there is only the summary, and there each
  // action has its button — Enter should not try to enter again.
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (authenticated && profile?.id) return;
    if (currentTab === "guest") enterGuest(event);
    else if (currentTab === "account" && !(server && authenticated))
      withAccount(registering ? "register" : "login");
  };

  const withAccount = (type: "login" | "register") => {
    const clean = username.trim();
    if (!clean) {
      setLocalError(t("auth.errors.usernameRequired"));
      return;
    }
    if (password.length < minimumPasswordLength) {
      setLocalError(t("auth.errors.passwordMin", { min: minimumPasswordLength }));
      return;
    }
    if (type === "register" && password !== confirmation) {
      setLocalError(t("auth.errors.passwordMismatch"));
      return;
    }
    setLocalError(null);
    // Always calls: even if the name matches a guest, it is now a
    // account attempt (and the server decides).
    signIn(type, clean, password, remember);
  };

  const featuredRole = profile?.owner
    ? { name: t("auth.account.owner"), color: "#f0c674" }
    : (profile?.roles[0] ?? null);
  // Roles belong to server mode; in local mode the host manages only the local
  // accounts, not a role hierarchy.
  const canManage =
    server &&
    (canInProfile(profile, "gerenciar_cargos") ||
      canInProfile(profile, "gerenciar_membros"));

  // The boot screen is already the login: there is nothing to animate in. The
  // entry animation here would leave the app shell visible for 160 ms after the
  // splash goes away, which reads as a flash before the form appears.
  const initial = !authenticated && !open;

  return (
    <>
      <div
        className={`modal-backdrop${initial ? " modal-backdrop--initial" : ""}`}
        data-testid="login-modal"
      >
        <form className="modal" onSubmit={send}>
          <header className="auth-modal-header">
            {canClose && (
              <button
                type="button"
                className="modal-close"
                aria-label={t("auth.close")}
                data-testid="close-login"
                onClick={onClose}
              >
                ×
              </button>
            )}
            <span className="eyebrow">
              {ownAccount
                ? t("auth.eyebrow.account")
                : authenticated && profile?.guest
                  ? t("auth.eyebrow.guest")
                  : server
                    ? t("auth.eyebrow.serverAccount")
                    : t("auth.eyebrow.enter")}
            </span>
            <h2>
              {ownAccount
                ? t("auth.title.account")
                : authenticated && profile?.guest
                  ? t("auth.title.guest")
                  : t("auth.title.login")}
            </h2>
          </header>

          {sessionExpired && (
            <p
              className="modal-hint"
              role="alert"
              data-testid="session-expired"
            >
              {sessionExpired}
            </p>
          )}

          <TabBar
            className="tabs--auth"
            items={tabs.map((item) => ({
              id: item.id,
              label: item.label,
              testId:
                item.id === "config"
                  ? "tab-settings"
                  : item.id === "vpn"
                    ? "tab-vpn"
                    : item.id === "account"
                      ? "tab-account"
                      : item.id === "guest"
                        ? "tab-guest"
                        : undefined,
            }))}
            value={currentTab}
            onChange={(id) => {
              setTab(id);
              setLocalError(null);
            }}
          />

          {currentTab === "config" ? (
            <div>
              <LazyLoad variant="inline" skeleton="config">
                <LazyLanguageSelector />
                <LazyShortcutSettings />
                <LazyNotificationSettings />
                <LazyUpdateSettings />
              </LazyLoad>
              {remembered && (
                <p className="modal-hint">
                  <Trans
                    i18nKey="auth.rememberedDevice"
                    values={{ nome: remembered }}
                    components={{ b: <b /> }}
                  />{" "}
                  <button
                    type="button"
                    className="link-button"
                    data-testid="forget-name"
                    onClick={() => {
                      forgetName();
                      setRemembered(null);
                    }}
                  >
                    {t("auth.forgetName")}
                  </button>
                </p>
              )}
            </div>
          ) : currentTab === "vpn" ? (
            <LazyLoad variant="inline" skeleton="vpn">
              <LazyVpnSettings />
            </LazyLoad>
          ) : currentTab === "guest" ? (
            <div className="auth-guest">
              {!server && authenticated && !ownAccount && (
                <div
                  className="account-summary"
                  data-testid="account-summary-guest"
                >
                  <p className="modal-hint account-summary__avatar-hint">
                    {t("auth.account.avatarHint")}
                  </p>
                  <div className="account-summary__person">
                    <button
                      type="button"
                      className="account-summary__avatar"
                      data-testid="avatar-button"
                      aria-label={t("auth.account.avatarUpload")}
                      disabled={saving}
                      onClick={() => avatarInput.current?.click()}
                    >
                      <UserAvatar
                        name={profile?.displayName ?? profile?.userName ?? name}
                        avatar={profile?.avatar}
                        avatarMime={profile?.avatarMime}
                      />
                      <span
                        className="account-summary__avatar-overlay"
                        aria-hidden="true"
                      >
                        <Icon name="pencil" size={20} />
                      </span>
                    </button>
                  </div>

                  <input
                    ref={avatarInput}
                    id="avatarInput"
                    type="file"
                    accept="image/png,image/jpeg,image/gif,image/webp"
                    hidden
                    disabled={saving}
                    data-testid="avatar-input"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) void uploadAvatar(file).catch(() => undefined);
                      event.target.value = "";
                    }}
                  />

                  {identityError && (
                    <p
                      className="modal-hint account-identity__error"
                      role="alert"
                      data-testid="identity-error"
                    >
                      {identityError}
                    </p>
                  )}
                </div>
              )}

              <label htmlFor="nameInput">{t("auth.guest.nameLabel")}</label>
              <input
                id="nameInput"
                autoFocus
                maxLength={20}
                autoComplete="off"
                placeholder={t("auth.guest.namePlaceholder")}
                value={name}
                data-testid="name-input"
                onChange={(event) => setName(event.target.value)}
              />
              <button
                className="primary-button"
                type="submit"
                data-testid="guest-button"
              >
                {authenticated
                  ? t("auth.guest.saveName")
                  : t("auth.guest.continue")}
              </button>
              {!guests && server && (
                <p className="modal-hint">{t("auth.guest.disabled")}</p>
              )}
              {mode === "local" && !remoteServer && profile?.owner && (
                <button
                  type="button"
                  className="secondary-button"
                  data-testid="open-local-accounts"
                  onClick={() => setLocalAccountsOpen(true)}
                  style={{ width: "100%" }}
                >
                  {t("auth.account.localAccounts")}
                </button>
              )}
            </div>
          ) : ownAccount && profile ? (
            <div className="account-summary" data-testid="account-summary">
              <div className="account-summary__person">
                <button
                  type="button"
                  className="account-summary__avatar"
                  data-testid="avatar-button"
                  aria-label={t("auth.account.avatarUpload")}
                  disabled={saving}
                  onClick={() => avatarInput.current?.click()}
                >
                  <UserAvatar
                    name={profile.displayName ?? profile.userName}
                    avatar={profile.avatar}
                    avatarMime={profile.avatarMime}
                  />
                  <span
                    className="account-summary__avatar-overlay"
                    aria-hidden="true"
                  >
                    <Icon name="pencil" size={20} />
                  </span>
                </button>
                <div className="account-summary__identity">
                  <div className="account-summary__title">
                    <strong>{profile.displayName ?? profile.userName}</strong>
                    <RoleBadge role={featuredRole} />
                  </div>
                  {profile.displayName && profile.displayName !== profile.userName && (
                    <small>@{profile.userName}</small>
                  )}
                  {profile.email && <small>{profile.email}</small>}
                </div>
              </div>
              <input
                ref={avatarInput}
                id="avatarInput"
                type="file"
                accept="image/png,image/jpeg,image/gif,image/webp"
                hidden
                disabled={saving}
                data-testid="avatar-input"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void uploadAvatar(file).catch(() => undefined);
                  event.target.value = "";
                }}
              />
              <p className="modal-hint account-summary__avatar-hint">
                {t("auth.account.avatarHint")}
              </p>

              <div className="account-identity" data-testid="account-identity">
                <label htmlFor="displayNameInput">
                  {t("auth.account.displayName")}
                </label>
                <div className="account-identity__row">
                  <input
                    id="displayNameInput"
                    maxLength={20}
                    autoComplete="nickname"
                    placeholder={t("auth.account.displayNamePlaceholder")}
                    value={displayName}
                    data-testid="display-name-input"
                    onChange={(event) => setDisplayNameValue(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key !== "Enter") return;
                      event.preventDefault();
                      saveDisplayName();
                    }}
                  />
                  <button
                    type="button"
                    className="secondary-button"
                    data-testid="save-display-name"
                    disabled={
                      saving || !displayName.trim() || displayName === currentDisplayName
                    }
                    onClick={saveDisplayName}
                  >
                    {t("common.save")}
                  </button>
                </div>
                <p className="modal-hint">
                  <Trans
                    i18nKey="auth.account.displayNameHint"
                    components={{ b: <b /> }}
                  />
                </p>

                <label htmlFor="newUsernameInput">
                  {t("auth.account.username")}
                </label>
                <div className="account-identity__row">
                  <input
                    id="newUsernameInput"
                    maxLength={20}
                    autoComplete="username"
                    value={newUsername}
                    data-testid="new-username-input"
                    disabled={!canChangeUsername}
                    onChange={(event) => setNewUsername(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key !== "Enter") return;
                      event.preventDefault();
                      submitUsernameChange();
                    }}
                  />
                  <button
                    type="button"
                    className="secondary-button"
                    data-testid="save-username"
                    disabled={
                      !canChangeUsername ||
                      saving ||
                      !newUsername.trim() ||
                      newUsername === profile.userName
                    }
                    onClick={submitUsernameChange}
                  >
                    {t("auth.account.change")}
                  </button>
                </div>
                {canChangeUsername &&
                  profile.hasPassword !== false &&
                  !profile.central && (
                    <>
                      <label htmlFor="changePasswordInput">
                        {t("auth.account.currentPassword")}
                      </label>
                      <input
                        id="changePasswordInput"
                        type="password"
                        autoComplete="current-password"
                        value={changePassword}
                        data-testid="change-password-input"
                        onChange={(event) => setChangePassword(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key !== "Enter") return;
                          event.preventDefault();
                          submitUsernameChange();
                        }}
                      />
                    </>
                  )}
                {canChangeUsername && profile.central && (
                  <p
                    className="modal-hint"
                    data-testid="central-password-not-needed"
                  >
                    {t("auth.account.centralNoPassword")}
                  </p>
                )}
                <p className="modal-hint" data-testid="username-deadline">
                  {usernameDeadline}
                </p>
                {identityError && (
                  <p
                    className="modal-hint account-identity__error"
                    role="alert"
                    data-testid="identity-error"
                  >
                    {identityError}
                  </p>
                )}
              </div>

              <CentralAccountLink
                handle={profile.userName}
                linked={profile.central ?? null}
              />

              <div className="auth-actions">
                {mode === "local" && !remoteServer && profile.owner && (
                  <button
                    type="button"
                    className="secondary-button"
                    data-testid="open-local-accounts"
                    onClick={() => setLocalAccountsOpen(true)}
                  >
                    {t("auth.account.localAccounts")}
                  </button>
                )}
                {canManage && onOpenRoles && (
                  <button
                    type="button"
                    className="secondary-button"
                    data-testid="open-roles"
                    onClick={onOpenRoles}
                  >
                    {t("auth.account.manageRoles")}
                  </button>
                )}
                {profile.central && (
                  <button
                    type="button"
                    className="secondary-button"
                    data-testid="unlink-central-account"
                    onClick={() => {
                      if (window.confirm(t("auth.central.unlinkConfirm")))
                        unlinkCentralAccount();
                    }}
                  >
                    {t("auth.central.unlink")}
                  </button>
                )}
                <button
                  type="button"
                  className="primary-button"
                  data-testid="leave-account"
                  onClick={() => signOut()}
                >
                  {t("auth.account.logout")}
                </button>
              </div>
            </div>
          ) : (
            <div>
              <label htmlFor="usernameInput">{t("auth.login.username")}</label>
              <input
                id="usernameInput"
                maxLength={20}
                autoComplete="username"
                placeholder={t("auth.login.usernamePlaceholder")}
                value={username}
                data-testid="username-input"
                onChange={(event) => setUsername(event.target.value)}
              />
              <label htmlFor="passwordInput">{t("auth.login.password")}</label>
              <input
                id="passwordInput"
                type="password"
                minLength={minimumPasswordLength}
                autoComplete={registering ? "new-password" : "current-password"}
                placeholder={t("auth.login.passwordPlaceholder", {
                  min: minimumPasswordLength,
                })}
                value={password}
                data-testid="password-input"
                onChange={(event) => setPassword(event.target.value)}
              />
              {registering && (
                <>
                  <label htmlFor="passwordConfirm">
                    {t("auth.login.confirmPassword")}
                  </label>
                  <input
                    id="passwordConfirm"
                    type="password"
                    autoComplete="new-password"
                    value={confirmation}
                    data-testid="password-confirmation-input"
                    onChange={(event) => setConfirmation(event.target.value)}
                  />
                </>
              )}
              {server && (
                <>
                  <label className="panel-check">
                    <input
                      type="checkbox"
                      checked={remember}
                      data-testid="keep-connected"
                      onChange={(event) => setRemember(event.target.checked)}
                    />
                    <span>{t("auth.login.keepConnected")}</span>
                  </label>
                </>
              )}
              <div className="auth-actions">
                <button
                  className="primary-button"
                  type="button"
                  data-testid={registering ? "register-button" : "login-button"}
                  onClick={() =>
                    withAccount(registering ? "register" : "login")
                  }
                >
                  {registering
                    ? t("auth.login.createAccount")
                    : t("auth.login.signIn")}
                </button>
              </div>
              <button
                type="button"
                className="link-button auth-switch"
                data-testid="toggle-register"
                onClick={() => {
                  setRegistering((value) => !value);
                  setLocalError(null);
                }}
              >
                {registering
                  ? t("auth.login.haveAccount")
                  : t("auth.login.createAccount")}
              </button>
              {!registering && centralVisible && (
                <>
                  <div className="auth-divider" aria-hidden="true">
                    <span>{t("auth.central.or")}</span>
                  </div>
                  <button
                    type="button"
                    className="secondary-button central-login-button"
                    data-testid="central-login-open"
                    onClick={() => setCentralLoginOpen(true)}
                  >
                    {t("auth.central.loginWith")}
                  </button>
                </>
              )}
              {!registering && server && google && googleClientId && (
                <GoogleButton clientId={googleClientId} remember={remember} />
              )}

              {localError && (
                <p className="modal-hint" data-testid="local-error" role="alert">
                  {localError}
                </p>
              )}
              {error && (
                <p
                  className="modal-hint"
                  data-testid="authentication-error"
                  role="alert"
                >
                  {error}
                </p>
              )}
              <p className="modal-hint">
                {server
                  ? t("auth.login.serverHint")
                  : t("auth.login.localHint")}
              </p>
            </div>
          )}
        </form>
      </div>
      <CentralLoginModal
        open={centralLoginOpen}
        onClose={() => setCentralLoginOpen(false)}
      />
      {open && localAccountsOpen && (
        <LazyLoad variant="modal" skeleton="local-accounts">
          <LazyLocalAccountsModal
            open
            onClose={() => setLocalAccountsOpen(false)}
          />
        </LazyLoad>
      )}
    </>
  );
}
