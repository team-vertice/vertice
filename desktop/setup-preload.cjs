// Minimal bridge for the first-run screen: only saves the server choice.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("verticeSetup", {
  save: (server) => ipcRenderer.invoke("vertice:definir-servidor", server),
  // Temporary fallback from the recovery screen: starts the embedded server
  // without overwriting the configured address.
  startLocal: () => ipcRenderer.invoke("vertice:setup-local"),
});
