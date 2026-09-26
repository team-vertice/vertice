// Ponte mínima da tela de primeira execução: só grava a escolha do servidor.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("verticeSetup", {
  salvar: (servidor) => ipcRenderer.invoke("vertice:definir-servidor", servidor),
});
