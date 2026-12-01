// Bridge for the notification window: only receives the data and returns click
// and close. No Node exposed to the page.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("notification", {
  onData: (listener) => {
    ipcRenderer.on("notificacao:dados", (_event, data) => listener(data));
  },
  click: () => ipcRenderer.send("notificacao:clicar"),
  close: () => ipcRenderer.send("notificacao:fechar"),
});
