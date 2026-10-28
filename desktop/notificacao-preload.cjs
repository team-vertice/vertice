// Bridge for the notification window: only receives the data and returns click
// and close. No Node exposed to the page.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("notificacao", {
  aoDados: (ouvinte) => {
    ipcRenderer.on("notificacao:dados", (_evento, dados) => ouvinte(dados));
  },
  clicar: () => ipcRenderer.send("notificacao:clicar"),
  fechar: () => ipcRenderer.send("notificacao:fechar"),
});
