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
  onProcessLoopbackFrame: (ouvinte) => {
    const repassar = (_evento, pcm) => ouvinte(pcm);
    ipcRenderer.on("vertice:process-loopback-frame", repassar);
    return () => ipcRenderer.removeListener("vertice:process-loopback-frame", repassar);
  },
  servidor: () => ipcRenderer.invoke("vertice:servidor"),
  // Grava o endereço e reinicia o app para valer já.
  definirServidor: (endereco) =>
    ipcRenderer.invoke("vertice:definir-servidor", endereco),
  // Atalhos globais: valem com o app em segundo plano.
  definirAtalhos: (mapa) => ipcRenderer.invoke("vertice:atalhos", mapa),
  aoAtalho: (ouvinte) => {
    const repassar = (_evento, acao) => ouvinte(acao);
    ipcRenderer.on("vertice:atalho", repassar);
    return () => ipcRenderer.removeListener("vertice:atalho", repassar);
  },
  // Notificação estilo Steam, e o clique nela (abre a sala).
  notificar: (aviso) => ipcRenderer.invoke("vertice:notificar", aviso),
  aoClicarNaNotificacao: (ouvinte) => {
    const repassar = (_evento, codigo) => ouvinte(codigo);
    ipcRenderer.on("vertice:abrir-sala", repassar);
    return () => ipcRenderer.removeListener("vertice:abrir-sala", repassar);
  },
  // Barra de título própria: só onde a janela é sem moldura (fora do macOS).
  ...(process.platform === "darwin"
    ? {}
    : {
        janela: {
          minimizar: () => ipcRenderer.invoke("vertice:janela", "minimizar"),
          alternarMaximizar: () => ipcRenderer.invoke("vertice:janela", "alternar-maximizar"),
          fechar: () => ipcRenderer.invoke("vertice:janela", "fechar"),
          maximizada: () =>
            ipcRenderer.invoke("vertice:janela", "estado").then((r) => Boolean(r?.maximizada)),
          aoMudarMaximizada: (ouvinte) => {
            const repassar = (_evento, maximizada) => ouvinte(maximizada);
            ipcRenderer.on("vertice:janela-maximizada", repassar);
            return () => ipcRenderer.removeListener("vertice:janela-maximizada", repassar);
          },
        },
      }),
});
