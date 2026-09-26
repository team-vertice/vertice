// Ponte entre o renderer e o processo principal. CommonJS de propósito: com
// `sandbox: true` o preload não pode ser ESM.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("vertice", {
  desktop: true,
  platform: process.platform,
  listSources: () => ipcRenderer.invoke("vertice:sources"),
  listAudioOutputs: () => ipcRenderer.invoke("vertice:audio-outputs"),
  prepareCapture: (options) => ipcRenderer.invoke("vertice:prepare-capture", options),
  releaseCapture: () => ipcRenderer.invoke("vertice:release-capture"),
  servidor: () => ipcRenderer.invoke("vertice:servidor"),
  // Grava o endereço e reinicia o app para valer já.
  definirServidor: (endereco) =>
    ipcRenderer.invoke("vertice:definir-servidor", endereco),
});
