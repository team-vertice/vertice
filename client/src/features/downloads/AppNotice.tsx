import "./AppNotice.css";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icone } from "@/components/Icon";
import {
  buscarDownloads,
  escolhaInicial,
  sistemaDoNavegador,
  versaoMaisNova,
  type DownloadsDoServidor,
  type SistemaDeDownload,
} from "@/lib/downloads/downloads";
import { getDesktopBridge } from "@/lib/desktop/bridge";
import { appNativoAndroid } from "@/lib/native/background";
import { enderecoHttpDoServidor } from "@/lib/signaling/client";
import { version } from "../../../../package.json";

// Only once per session (the tab): marked when the warning appears, not when it is
// closed — reloading the page does not bring it back.
const JA_MOSTRADO = "vertice-aviso-do-app";

const SISTEMA_DO_DESKTOP: Record<string, SistemaDeDownload> = {
  win32: "windows",
  linux: "linux",
  darwin: "macos",
};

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
  /**
 * Version of this app (only counts on desktop, for update notice).
 */
  versaoInstalada?: string;
}

/**
 * Banner at the top of the screen. In the browser, it invites you to download the app, with the installer
 * of the person's already chosen system; in the desktop app it only appears when there is a version
 * younger. Independent: searches for what it needs and does not depend on the rest of the screen.
 */
export function AvisoDoApp({
  servidor: server = enderecoHttpDoServidor,
  versaoInstalada = version,
}: Props) {
  const { t } = useTranslation();
  const [dados, setDados] = useState<DownloadsDoServidor | null>(null);
  const [aberto, setAberto] = useState(false);
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const ponte = getDesktopBridge();
  const sistema = ponte
    ? (SISTEMA_DO_DESKTOP[ponte.platform] ?? null)
    : appNativoAndroid()
      ? null
      : sistemaDoNavegador(navigator.userAgent);
  const atualizacao = Boolean(ponte);

  useEffect(() => {
    if (jaMostrado()) return;
    // iPhone/iPad have no app; Android does.
    if (!ponte && !sistema) return;
    const cancel = new AbortController();
    void buscarDownloads(server(), cancel.signal).then((recebido) => {
      if (!recebido || cancel.signal.aborted || recebido.links.length === 0)
        return;
      const escolha = escolhaInicial(recebido.links, sistema);
      // On Android, never offer a Windows/Linux file just because the APK has
      // not been uploaded yet.
      if (!escolha || (sistema === "android" && escolha.sistema !== "android"))
        return;
      // Each system may have its own version (Android can move ahead of the
      // desktop, for example). Compare the version of the chosen link.
      const versaoDoLink = escolha.versao ?? recebido.versao;
      if (
        atualizacao &&
        !(versaoDoLink && versaoMaisNova(versaoDoLink, versaoInstalada))
      )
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
  if (!aberto || !dados || !link) return null;

  return (
    <aside className="app-notice" role="status" data-testid="aviso-do-app">
      <span className="app-notice-text">
        {atualizacao
          ? t("downloads.update", {
              versao: link.versao ?? dados.versao,
              atual: versaoInstalada,
            })
          : t("downloads.invite")}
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
