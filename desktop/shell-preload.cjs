// Bridge for the persistent shell: the rail, the top bar and the window
// controls. The server client runs in a separate WebContentsView and talks to
// the main process through preload.cjs, not through this one.
const { contextBridge, ipcRenderer } = require("electron");

const argument = (prefix, fallback = "") => {
  const value = process.argv.find((item) => item.startsWith(prefix));
  return value ? value.slice(prefix.length) : fallback;
};

const subscribe = (channel, listener) => {
  const handler = (_event, payload) => listener(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};

contextBridge.exposeInMainWorld("verticeShell", {
  version: argument("--vertice-version="),
  language: argument("--vertice-language=", "pt"),
  servers: () => ipcRenderer.invoke("vertice:shell-servers"),
  addServer: (input) => ipcRenderer.invoke("vertice:shell-add-server", input),
  serverMenu: (id, language, name) =>
    ipcRenderer.invoke("vertice:shell-server-menu", id, language, name),
  updateServer: (id, input) =>
    ipcRenderer.invoke("vertice:shell-update-server", id, input),
  dialog: (open) => ipcRenderer.invoke("vertice:shell-dialog", Boolean(open)),
  removeServer: (id) => ipcRenderer.invoke("vertice:shell-remove-server", id),
  selectServer: (id) => ipcRenderer.invoke("vertice:shell-select-server", id),
  retry: () => ipcRenderer.invoke("vertice:shell-retry"),
  whatsNew: () => ipcRenderer.invoke("vertice:shell-whats-new"),
  reload: () => ipcRenderer.invoke("vertice:shell-window", "reload"),
  minimize: () => ipcRenderer.invoke("vertice:shell-window", "minimize"),
  maximize: () => ipcRenderer.invoke("vertice:shell-window", "maximize"),
  close: () => ipcRenderer.invoke("vertice:shell-window", "close"),
  isMaximized: () => ipcRenderer.invoke("vertice:shell-is-maximized"),
  onState: (listener) => subscribe("vertice:shell-state", listener),
  onContent: (listener) => subscribe("vertice:shell-content", listener),
  onTheme: (listener) => subscribe("vertice:shell-theme", listener),
  onLanguage: (listener) => subscribe("vertice:shell-language", listener),
  onMaximized: (listener) => subscribe("vertice:shell-maximized", listener),
});
