// Minimal bridge for the first-run screen: only saves the server choice.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("verticeSetup", {
  salvar: (servidor) => ipcRenderer.invoke("vertice:definir-servidor", servidor),
});
