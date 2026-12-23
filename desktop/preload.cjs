// Bridge between the renderer and the main process. CommonJS on purpose: with
// `sandbox: true` the preload cannot be ESM.
const { contextBridge, ipcRenderer } = require("electron");

const subscribe = (channel, listener) => {
  const handler = (_event, payload) => listener(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};

const appVersion = process.argv
  .find((argument) => argument.startsWith("--vertice-version="))
  ?.slice("--vertice-version=".length);

// Device-wide choices are seeded into this origin's localStorage before the
// page scripts run: i18n and the audio store read these keys at import.
const PREFERENCE_STORAGE = {
  language: "vertice-idioma",
  notifications: "vertice-notificacoes",
  notificationSound: "vertice-som-das-notificacoes",
  vpnFirewall: "vertice-vpn-firewall",
  whatsNewSeen: "vertice-novidades-vistas",
};
// Audio-panel choices that follow the person across servers.
const AUDIO_STORAGE = [
  "vertice-ganho-microfone",
  "vertice-sensibilidade",
  "vertice-microfone",
  "vertice-microfone-modo",
  "vertice-dispositivo-microfone",
  "vertice-dispositivo-saida",
  "vertice-volume-geral",
  "vertice-volume-dos-efeitos",
  "vertice-avisos-sonoros",
  "vertice-receive-shake",
  "vertice-protecao-retorno",
];
let globalPreferences = null;
try {
  globalPreferences = ipcRenderer.sendSync("vertice:preferencias-ler-sync") ?? null;
} catch {
  globalPreferences = null;
}
if (globalPreferences) {
  for (const [key, storageKey] of Object.entries(PREFERENCE_STORAGE)) {
    const value = globalPreferences[key];
    if (value === undefined) continue;
    try {
      localStorage.setItem(
        storageKey,
        typeof value === "boolean" ? (value ? "1" : "0") : String(value),
      );
    } catch {
      /* storage unavailable: the page keeps its own value */
    }
  }
  for (const storageKey of AUDIO_STORAGE) {
    const value = globalPreferences.audio?.[storageKey];
    if (value === undefined) continue;
    try {
      if (value === null) localStorage.removeItem(storageKey);
      else localStorage.setItem(storageKey, value);
    } catch {
      /* storage unavailable: the page keeps its own value */
    }
  }
  // Upgrade an older global preferences file: the VPN firewall used to live
  // only in each origin's localStorage. Promote the first one that exists.
  if (globalPreferences.vpnFirewall === undefined) {
    try {
      const localVpn = localStorage.getItem(PREFERENCE_STORAGE.vpnFirewall);
      if (localVpn)
        void ipcRenderer
          .invoke("vertice:preferencias-salvar", { vpnFirewall: localVpn })
          .catch(() => {});
    } catch {
      /* storage unavailable */
    }
  }
} else {
  // First run of a device-wide build: promote this origin's choices (if any)
  // to the global file. The server views that never saved anything keep the
  // defaults.
  const local = {};
  try {
    const rawLanguage = localStorage.getItem(PREFERENCE_STORAGE.language);
    const language = String(rawLanguage ?? "")
      .toLowerCase()
      .split(/[-_]/)[0];
    if (["pt", "en", "es"].includes(language)) local.language = language;
    const rawNotifications = localStorage.getItem(PREFERENCE_STORAGE.notifications);
    if (rawNotifications !== null)
      local.notifications = rawNotifications !== "0";
    const rawSound = localStorage.getItem(PREFERENCE_STORAGE.notificationSound);
    if (rawSound !== null) local.notificationSound = rawSound !== "0";
    const rawVpnFirewall = localStorage.getItem(
      PREFERENCE_STORAGE.vpnFirewall,
    );
    if (rawVpnFirewall !== null) local.vpnFirewall = rawVpnFirewall;
    const audio = {};
    for (const storageKey of AUDIO_STORAGE) {
      const value = localStorage.getItem(storageKey);
      if (value !== null) audio[storageKey] = value;
    }
    if (Object.keys(audio).length) local.audio = audio;
  } catch {
    /* storage unavailable: nothing to migrate */
  }
  if (Object.keys(local).length)
    void ipcRenderer.invoke("vertice:preferencias-salvar", local).catch(() => {});
}

contextBridge.exposeInMainWorld("vertice", {
  desktop: true,
  platform: process.platform,
  appVersion,
  listSources: () => ipcRenderer.invoke("vertice:sources"),
  listAudioOutputs: () => ipcRenderer.invoke("vertice:audio-outputs"),
  prepareCapture: (options) => ipcRenderer.invoke("vertice:prepare-capture", options),
  releaseCapture: () => ipcRenderer.invoke("vertice:release-capture"),
  onProcessLoopbackFrame: (listener) => subscribe("vertice:process-loopback-frame", listener),
  servidor: () => ipcRenderer.invoke("vertice:servidor"),
  // Saves the address and restarts the app to take effect immediately.
  definirServidor: (address) =>
    ipcRenderer.invoke("vertice:definir-servidor", address),
  // Temporary fallback when the configured server is down. The saved address
  // remains, so the next launch tries it again.
  iniciarServidorLocal: () => ipcRenderer.invoke("vertice:iniciar-servidor-local"),
  themes: {
    publish: (input) => ipcRenderer.invoke("vertice:themes-publish", input),
    unpublish: (id) => ipcRenderer.invoke("vertice:themes-unpublish", id),
    // Local bridge with the VS Code extension (Electron main process, not the
    // Vértice server). The renderer uses IPC; the extension uses loopback HTTP.
    editor: {
      info: () => ipcRenderer.invoke("vertice:editor-info"),
      pending: (waitMs) => ipcRenderer.invoke("vertice:editor-pending", waitMs),
      createSession: (input) =>
        ipcRenderer.invoke("vertice:editor-create", input),
      snapshot: (session) =>
        ipcRenderer.invoke("vertice:editor-snapshot", session),
      attach: (session) => ipcRenderer.invoke("vertice:editor-attach", session),
      postEvent: (session, payload) =>
        ipcRenderer.invoke("vertice:editor-post", session, payload),
      events: (session, options) =>
        ipcRenderer.invoke("vertice:editor-events", session, options),
      close: (session) => ipcRenderer.invoke("vertice:editor-close", session),
      previews: () => ipcRenderer.invoke("vertice:editor-previews"),
      sharePreview: (themeId, css) =>
        ipcRenderer.invoke("vertice:editor-preview", themeId, css),
      onPreview: (listener) => subscribe("vertice:themes-preview", listener),
    },
    // Device-wide library, persisted in userData by the main process.
    local: {
      load: () => ipcRenderer.invoke("vertice:themes-local-load"),
      save: (library) =>
        ipcRenderer.invoke("vertice:themes-local-save", library),
      saveAsset: (input) =>
        ipcRenderer.invoke("vertice:themes-local-save-asset", input),
      readAsset: (id) =>
        ipcRenderer.invoke("vertice:themes-local-read-asset", id),
      deleteAsset: (id) =>
        ipcRenderer.invoke("vertice:themes-local-delete-asset", id),
      loadPreferences: (scope) =>
        ipcRenderer.invoke("vertice:themes-local-load-preferences", scope),
      savePreferences: (scope, value) =>
        ipcRenderer.invoke(
          "vertice:themes-local-save-preferences",
          scope,
          value,
        ),
      onChanged: (listener) =>
        subscribe("vertice:themes-library-changed", listener),
      migrationState: () =>
        ipcRenderer.invoke("vertice:themes-local-migration-state"),
      markMigrated: (version) =>
        ipcRenderer.invoke("vertice:themes-local-mark-migrated", version),
    },
  },
  // Virtual LAN agent (Nuuvia). The renderer never talks to the agent
  // directly: this is a small JSON-over-IPC bridge.
  vpn: {
    disponivel: () => ipcRenderer.invoke("vertice:vpn-disponivel"),
    status: () => ipcRenderer.invoke("vertice:vpn-status"),
    install: () => ipcRenderer.invoke("vertice:vpn-install"),
    connect: (input) => ipcRenderer.invoke("vertice:vpn-connect", input),
    setFirewall: (profile) =>
      ipcRenderer.invoke("vertice:vpn-firewall", profile),
    listApps: () => ipcRenderer.invoke("vertice:vpn-apps"),
    disconnect: (room) => ipcRenderer.invoke("vertice:vpn-disconnect", room),
    onStatus: (listener) => subscribe("vertice:vpn-event", listener),
  },
  // Auto-update from <server>/updates. The main process decides whether this
  // installation supports it (AppImage/NSIS; not development).
  atualizacao: {
    status: () => ipcRenderer.invoke("vertice:atualizacao-status"),
    verificar: () => ipcRenderer.invoke("vertice:atualizacao-verificar"),
    instalar: () => ipcRenderer.invoke("vertice:atualizacao-instalar"),
    aoMudar: (listener) => subscribe("vertice:atualizacao", listener),
  },
  // Keeps the call alive when the window goes to the tray.
  definirSegundoPlano: (ativo) =>
    ipcRenderer.invoke("vertice:segundo-plano", ativo),
  // Global shortcuts: one device-wide map shared by every server view.
  lerAtalhos: () => ipcRenderer.invoke("vertice:atalhos-ler"),
  definirAtalhos: (mapa, opcoes) =>
    ipcRenderer.invoke("vertice:atalhos", {
      mapa,
      persistir: opcoes?.persistir === true,
    }),
  aoAtalhosMudarem: (listener) =>
    subscribe("vertice:atalhos-globais", listener),
  // Device-wide language and notification choices.
  preferenciasGlobais: globalPreferences,
  lerPreferencias: () => ipcRenderer.invoke("vertice:preferencias-ler"),
  salvarPreferencias: (change) =>
    ipcRenderer.invoke("vertice:preferencias-salvar", change),
  aoPreferenciasMudarem: (listener) =>
    subscribe("vertice:preferencias-globais", listener),
  aoAtalho: (listener) => subscribe("vertice:atalho", listener),
  // Steam-style notification, and clicking it (opens the room).
  notificar: (notice) => ipcRenderer.invoke("vertice:notificar", notice),
  aoClicarNaNotificacao: (listener) => subscribe("vertice:abrir-sala", listener),
  // vertice:// link: enter the room on the selected server.
  aoEntrarSala: (listener) => subscribe("vertice:entrar-sala", listener),
  // Newspaper button in the persistent shell: open the release notes.
  aoAbrirNovidades: (listener) => subscribe("vertice:abrir-novidades", listener),
  // The persistent shell owns the title bar and the rail. The client reports
  // the resolved palette, the room and the unread count so the chrome follows
  // the active server without a second connection.
  shell: {
    theme: (palette) => ipcRenderer.send("vertice:content-theme", palette),
    brand: (icons) => ipcRenderer.send("vertice:content-brand", icons),
    badge: (count) => ipcRenderer.send("vertice:content-badge", count),
    room: (name) => ipcRenderer.send("vertice:content-room", name),
    voice: (active) =>
      ipcRenderer.send("vertice:content-voice", Boolean(active)),
    language: (language) =>
      ipcRenderer.send("vertice:content-language", language),
    openExternal: (url) => ipcRenderer.invoke("vertice:open-external", url),
  },
});
