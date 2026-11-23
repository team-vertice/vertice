import "./AppNotice.css";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icone } from "@/components/Icon";
import {
  buscarDownloads,
  escolhaInicial,
  sistemaDoNavegador,
  type DownloadsDoServidor,
} from "@/lib/downloads/downloads";
import { getDesktopBridge } from "@/lib/desktop/bridge";
import { appNativoAndroid } from "@/lib/native/background";
import { enderecoHttpDoServidor } from "@/lib/signaling/client";

// Only once per session (the tab): marked when the warning appears, not when it is
// closed — reloading the page does not bring it back.
const JA_MOSTRADO = "vertice-aviso-do-app";

const jaMostrado = (): boolean => {
  try {
    return sessionStorage.getItem(JA_MOSTRADO) === "1";
  } catch {
    return false;
  }
};
const marcarMostrado = (): void => {
  try {
    sessionStorage.setItem(JA_MOSTRADO, "1");
  } catch {
    /*
 * no storage: may reappear; It's just an invitation
 */
  }
};

interface Props {
  /**
 * Server address HTTP, where the links come from.
 */
  servidor?: () => string;
}

/**
 * Banner at the top of the screen. Browser-only: it invites you to download the
 * app with the installer of the person's already chosen system. The Electron app
 * has its own updater and settings, so it never shows this banner.
 */
export function AvisoDoApp({
  servidor: server = enderecoHttpDoServidor,
}: Props) {
  const { t } = useTranslation();
  const [dados, setDados] = useState<DownloadsDoServidor | null>(null);
  const [aberto, setAberto] = useState(false);
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const ponte = getDesktopBridge();
  // This banner belongs to the website. The desktop app has its own update
  // screen and, on Linux, its own deb/AppImage flow: showing "download the
  // app" (or a web version notice) inside Electron is always wrong. The
  // user-agent fallback also covers a window opened without the preload.
  const electron =
    Boolean(ponte) || /\bElectron\//i.test(navigator.userAgent);
  const sistema = ponte
    ? null
    : appNativoAndroid()
      ? null
      : sistemaDoNavegador(navigator.userAgent);

  useEffect(() => {
    if (electron) return;
    if (jaMostrado()) return;
    // iPhone/iPad have no app; Android does.
    if (!sistema) return;
    const cancel = new AbortController();
    void buscarDownloads(server(), cancel.signal).then((recebido) => {
      if (!recebido || cancel.signal.aborted || recebido.links.length === 0)
        return;
      const escolha = escolhaInicial(recebido.links, sistema);
      // On Android, never offer a Windows/Linux file just because the APK has
      // not been uploaded yet.
      if (!escolha || (sistema === "android" && escolha.sistema !== "android"))
        return;
      marcarMostrado();
      setDados(recebido);
      setEscolhido(escolha.id);
      setAberto(true);
    });
    return () => cancel.abort();
    // A mount search: system and mode do not change during the session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!aberto) return;
    document.body.classList.add("com-aviso-do-app");
    return () => document.body.classList.remove("com-aviso-do-app");
  }, [aberto]);

  const link = useMemo(
    () => dados?.links.find((l) => l.id === escolhido) ?? null,
    [dados, escolhido],
  );
  if (electron || !aberto || !dados || !link) return null;

  return (
    <aside className="app-notice" role="status" data-testid="aviso-do-app">
      <span className="app-notice-text">
        {t("downloads.invite")}
      </span>
      <select
        className="app-notice-select"
        aria-label={t("downloads.system")}
        data-testid="aviso-sistema"
        value={link.id}
        onChange={(event) => setEscolhido(event.target.value)}
      >
        {dados.links.map((opcao) => (
          <option key={opcao.id} value={opcao.id}>
            {opcao.rotulo}
          </option>
        ))}
      </select>
      <a
        className="app-notice-button"
        href={link.url}
        target="_blank"
        rel="noreferrer noopener"
        data-testid="aviso-baixar"
      >
        {t("downloads.download")}
      </a>
      <button
        type="button"
        className="app-notice-close"
        aria-label={t("downloads.close")}
        onClick={() => setAberto(false)}
      >
        <Icone nome="fechar" tamanho={14} />
      </button>
    </aside>
  );
}
