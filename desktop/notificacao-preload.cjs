// Ponte da janelinha de notificação: só recebe os dados e devolve clique e
// fechar. Nada de Node exposto à página.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("notificacao", {
  aoDados: (ouvinte) => {
    ipcRenderer.on("notificacao:dados", (_evento, dados) => ouvinte(dados));
  },
  clicar: () => ipcRenderer.send("notificacao:clicar"),
  fechar: () => ipcRenderer.send("notificacao:fechar"),
});
