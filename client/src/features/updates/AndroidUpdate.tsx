import "./AndroidUpdate.css";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  atualizacaoAndroidMaisNova,
  buscarDownloads,
} from "@/lib/downloads/downloads";
import {
  atualizacaoAndroidDisponivel,
  infoDoAppAndroid,
  instalarAtualizacaoAndroid,
} from "@/lib/native/updates";
import { enderecoHttpDoServidor } from "@/lib/signaling/client";
import { version as versaoDoPacote } from "../../../../package.json";

interface Atualizacao {
  versao: string;
  url: string;
  sha512?: string;
}

/**
 * Checks the server catalogue and offers the Android APK. Android requires the
 * person to confirm the system installer, so "automatic" means checking and
 * downloading without opening the panel; the final install is one tap.
 */
export function AtualizacaoAndroid() {
  const { t } = useTranslation();
  const [atualizacao, setAtualizacao] = useState<Atualizacao | null>(null);
  const [baixando, setBaixando] = useState<number | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [dispensado, setDispensado] = useState(false);

  useEffect(() => {
    if (!atualizacaoAndroidDisponivel()) return;
    let ativo = true;
    const cancelar = new AbortController();
    const id = window.setTimeout(() => {
      void (async () => {
        const info = await infoDoAppAndroid();
        const atual = info?.versionName ?? versaoDoPacote;
        const dados = await buscarDownloads(
          enderecoHttpDoServidor(),
          cancelar.signal,
        );
        if (!ativo || cancelar.signal.aborted || !dados) return;
        const maisNova = atualizacaoAndroidMaisNova(dados.links, atual);
        if (!maisNova?.versao) return;
        setAtualizacao({
          versao: maisNova.versao,
          url: new URL(maisNova.url, enderecoHttpDoServidor()).href,
          sha512: maisNova.sha512,
        });
      })();
    }, 4000);
    return () => {
      ativo = false;
      cancelar.abort();
      window.clearTimeout(id);
    };
  }, []);

  if (!atualizacao || dispensado) return null;

  const instalar = async () => {
    if (baixando !== null) return;
    setErro(null);
    setBaixando(0);
    try {
      const resultado = await instalarAtualizacaoAndroid(
        atualizacao.url,
        atualizacao.sha512,
        (percentual) => setBaixando(Math.max(0, Math.min(100, percentual))),
      );
      if (resultado.needsPermission) {
        setErro(t("updates.androidPermission"));
      } else if (resultado.error) {
        setErro(t("updates.androidError", { motivo: resultado.error }));
      }
    } catch (error) {
      setErro(
        t("updates.androidError", {
          motivo: error instanceof Error ? error.message : String(error),
        }),
      );
    } finally {
      setBaixando(null);
    }
  };

  return (
    <aside
      className="android-update-banner"
      role="status"
      data-testid="atualizacao-android"
    >
      <span className="android-update-banner__copy">
        <strong>
          {t("updates.androidAvailable", { versao: atualizacao.versao })}
        </strong>
        {baixando !== null && (
          <small data-testid="progresso-atualizacao-android">
            {t("updates.androidDownloading", { percentual: baixando })}
          </small>
        )}
        {erro && (
          <small className="android-update-banner__error" role="alert">
            {erro}
          </small>
        )}
      </span>
      <button
        type="button"
        className="android-update-banner__install"
        data-testid="instalar-atualizacao-android"
        disabled={baixando !== null}
        onClick={() => void instalar()}
      >
        {baixando !== null
          ? t("updates.androidDownloadingShort")
          : t("updates.installNow")}
      </button>
      <button
        type="button"
        className="android-update-banner__close"
        aria-label={t("downloads.close")}
        onClick={() => setDispensado(true)}
      >
        ×
      </button>
    </aside>
  );
}
