// Auto-update through the configured Vértice server.
//
// electron-updater is deliberately injected: the main process decides when it
// is safe to load it, and the tests here can exercise the state machine without
// opening an Electron window.
//
// The feed is always `<server>/updates`, served by the same Vértice instance
// the client is talking to. The update is downloaded in the background and
// installed when the app closes; the interface may also offer "restart now".
export const UPDATE_EVENT = "vertice:atualizacao";

const INTERVALO_PADRAO = 4 * 60 * 60 * 1000;
const ESPERA_INICIAL = 2500;

export function estadoIndisponivel(motivo, versaoAtual = null) {
  return { estado: "indisponivel", motivo, versaoAtual };
}

export function criarAtualizador({
  app,
  autoUpdater,
  aoMudar = () => {},
  estaEmpacotado,
  plataforma = process.platform,
  ambiente = process.env,
  intervalo = INTERVALO_PADRAO,
}) {
  let estado = estaEmpacotado
    ? { estado: "indisponivel", motivo: "sem-feed", versaoAtual: app.getVersion() }
    : estadoIndisponivel("desenvolvimento", app.getVersion());
  let relogio = null;
  let relogioInicial = null;
  let feed = null;
  let iniciado = false;
  let verificando = false;

  const publicar = (mudanca) => {
    estado = { ...estado, ...mudanca };
    aoMudar(estado);
    return estado;
  };

  const api = {
    status: () => estado,
    parar() {
      if (relogio) clearInterval(relogio);
      if (relogioInicial) clearTimeout(relogioInicial);
      relogio = null;
      relogioInicial = null;
    },
  };

  if (!estaEmpacotado) {
    return {
      ...api,
      iniciar: () => estado,
      verificar: async () => estado,
      instalar: () => ({ error: "Atualizações disponíveis apenas no aplicativo instalado." }),
    };
  }

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.autoRunAppAfterInstall = true;
  autoUpdater.allowDowngrade = false;
  autoUpdater.allowPrerelease = false;
  autoUpdater.logger = {
    info: (message) => console.log(`[atualização] ${message}`),
    warn: (message) => console.warn(`[atualização] ${message}`),
    error: (message) => console.error(`[atualização] ${message}`),
    debug: (message) => console.log(`[atualização] ${message}`),
  };

  autoUpdater.on("checking-for-update", () =>
    publicar({ estado: "verificando", erro: undefined }),
  );
  autoUpdater.on("update-available", (info) =>
    publicar({
      estado: "disponivel",
      versao: info?.version ?? estado.versao,
      percentual: 0,
      erro: undefined,
    }),
  );
  autoUpdater.on("update-not-available", (info) =>
    publicar({
      estado: "atualizada",
      versao: info?.version ?? estado.versaoAtual,
      percentual: undefined,
      erro: undefined,
    }),
  );
  autoUpdater.on("download-progress", (progress) =>
    publicar({
      estado: "baixando",
      percentual: Math.max(0, Math.min(100, Math.round(progress?.percent ?? 0))),
    }),
  );
  autoUpdater.on("update-downloaded", (info) =>
    publicar({
      estado: "pronta",
      versao: info?.version ?? estado.versao,
      percentual: 100,
      erro: undefined,
    }),
  );
  autoUpdater.on("error", (error) => {
    const detail = String(error?.message || error || "");
    // A server without an /updates folder is not a broken client: it simply
    // does not publish desktop builds.
    if (/404|not found|ENOENT/i.test(detail))
      return publicar({ estado: "indisponivel", motivo: "sem-feed", erro: detail });
    publicar({ estado: "erro", erro: detail });
  });

  const configurar = (base) => {
    const url = `${String(base).replace(/\/+$/, "")}/updates`;
    if (url === feed) return;
    feed = url;
    autoUpdater.setFeedURL({ provider: "generic", url });
    console.log(`[atualização] feed: ${url}`);
  };

  const verificar = async () => {
    if (!feed || verificando) return estado;
    if (estado.estado === "baixando" || estado.estado === "pronta")
      return estado;
    verificando = true;
    try {
      await autoUpdater.checkForUpdates();
    } catch (error) {
      const detail = String(error?.message || error || "");
      if (/404|not found|ENOENT/i.test(detail))
        publicar({ estado: "indisponivel", motivo: "sem-feed", erro: detail });
      else publicar({ estado: "erro", erro: detail });
    } finally {
      verificando = false;
    }
    return estado;
  };

  const iniciar = (base) => {
    if (iniciado) return estado;
    iniciado = true;
    configurar(base);
    relogioInicial = setTimeout(() => {
      relogioInicial = null;
      void verificar();
    }, ESPERA_INICIAL);
    relogio = setInterval(() => void verificar(), intervalo);
    return estado;
  };

  const instalar = () => {
    if (estado.estado !== "pronta")
      return { error: "Nenhuma atualização pronta para instalar." };
    // Silent: the NSIS updater runs with /S. The assisted wizard is only for
    // the first installation; an update should look like Discord/Steam.
    setImmediate(() => autoUpdater.quitAndInstall(true, true));
    return { ok: true };
  };

  return { ...api, iniciar, verificar, instalar };
}
