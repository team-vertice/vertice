// Bridge for the notification window: only receives the data and returns click
// and close. No Node exposed to the page.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("notificacao", {
  aoDados: (listener) => {
    ipcRenderer.on("notificacao:dados", (_evento, data) => listener(data));
  },
  clicar: () => ipcRenderer.send("notificacao:clicar"),
  fechar: () => ipcRenderer.send("notificacao:fechar"),
});
