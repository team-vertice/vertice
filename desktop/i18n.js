// Electron main-process texts (tray, setup screen and
// notifications). The client has its own i18n; here the choice belongs to the instance,
// because these screens appear before any account signs in.
const LANGUAGES = ["pt", "en", "es"];
const LANGUAGES_SET = new Set(LANGUAGES);

/** Accepts `pt`, `pt-BR`, `en_US`, `es-419`; anything else becomes `null`. */
export function normalizeLanguage(value) {
  const raw = String(value ?? "")
    .trim()
    .toLowerCase()
    .split(/[-_]/)[0];
  return LANGUAGES_SET.has(raw) ? raw : null;
}

/** Process language: env, system locale and, finally, Portuguese. */
export function desktopLanguage(locale = process.env.LC_ALL || process.env.LANG) {
  return (
    normalizeLanguage(process.env.VERTICE_IDIOMA) ??
    normalizeLanguage(locale) ??
    "pt"
  );
}

const TEXTS = {
  pt: {
    "tray.open": "Abrir Vértice",
    "tray.quit": "Sair",
    "notification.close": "Fechar",
    "setup.title": "Vértice — servidor",
    "setup.heading": "Onde fica o seu servidor?",
    "setup.help":
      "É o mesmo endereço que você abriria no navegador. Dá para mudar depois, nas configurações do aplicativo.",
    "setup.address": "Endereço do servidor",
    "setup.connect": "Conectar",
    "setup.useThisMachine": "Usar o servidor desta máquina",
    "setup.footer":
      "O servidor desta máquina atende só você e quem estiver na mesma rede.",
    "setup.checking": "Verificando...",
    "setup.emptyAddress":
      "Informe o endereço ou use o servidor desta máquina.",
    "setup.invalidAddress":
      "Use um endereço começando com http:// ou https://",
    "setup.vpnInvalid":
      "Link VPN inválido. Use o endereço xxxx.nuuvia.vpn (e a senha, se houver).",
    "setup.kindChange":
      "Remova este servidor e adicione novamente para trocar entre servidor e VPN.",
    "setup.notVertice": "{{origin}} respondeu, mas não é um servidor Vértice.",
    "setup.refused":
      "Nada está atendendo em {{origin}}. Confira o endereço e a porta.",
    "setup.notFound": "Não encontrei {{origin}}. Confira o endereço.",
    "setup.unreachable":
      "{{origin}} não respondeu. Confira se o servidor está no ar e acessível daqui.",
    "setup.timeout":
      "{{origin}} não respondeu a tempo. Confira o endereço e se o servidor está no ar.",
    "setup.certificate": "O certificado de {{origin}} não foi aceito.",
    "setup.generic": "Não consegui falar com {{origin}}.",
    "setup.genericDetail": "Não consegui falar com {{origin}}: {{detail}}",
    "setup.closed":
      "{{origin}} fechou a conexão sem se identificar como servidor Vértice.",
    "setup.duplicate": "Esse servidor já está na lista.",
    "setup.serverNotFound": "Servidor não encontrado.",
    "shell.editServer": "Editar",
    "shell.removeServer": "Remover",
    "setup.versionMismatch":
      "{{origin}} está na versão {{version}} (protocolo {{protocol}}) e este aplicativo na {{appVersion}} (protocolo {{appProtocol}}). Atualize o lado mais antigo.",
    "shortcuts.invalid": "combinação inválida",
    "shortcuts.inUse": "em uso por outro programa",
    "audio.unsupported":
      "Captura de áudio do sistema não suportada nesta plataforma.",
    "audio.processLoopbackUnavailable":
      "WASAPI process-loopback indisponível; usando loopback com mix-minus (Windows build {{build}}+ e helper necessários para exclusão na origem).",
    "audio.timeout": "WASAPI não entregou áudio a tempo.",
    "audio.pcm": "Falha ao encaminhar o PCM do WASAPI.",
    "audio.stopped": "A captura WASAPI foi encerrada antes de iniciar.",
    "app.startFailed": "Falha ao iniciar o Vértice",
  },
  en: {
    "tray.open": "Open Vértice",
    "tray.quit": "Quit",
    "notification.close": "Close",
    "setup.title": "Vértice — server",
    "setup.heading": "Where is your server?",
    "setup.help":
      "It is the same address you would open in the browser. You can change it later in the app settings.",
    "setup.address": "Server address",
    "setup.connect": "Connect",
    "setup.useThisMachine": "Use this machine's server",
    "setup.footer":
      "This machine's server only serves you and people on the same network.",
    "setup.checking": "Checking...",
    "setup.emptyAddress": "Enter the address or use this machine's server.",
    "setup.invalidAddress":
      "Use an address starting with http:// or https://",
    "setup.vpnInvalid":
      "Invalid VPN link. Use the address xxxx.nuuvia.vpn (and the password, if any).",
    "setup.kindChange":
      "Remove this server and add it again to switch between a server and a VPN.",
    "setup.notVertice": "{{origin}} responded, but it is not a Vértice server.",
    "setup.refused":
      "Nothing is listening at {{origin}}. Check the address and port.",
    "setup.notFound": "I couldn't find {{origin}}. Check the address.",
    "setup.unreachable":
      "{{origin}} did not respond. Check that the server is running and reachable from here.",
    "setup.timeout":
      "{{origin}} did not respond in time. Check the address and whether the server is running.",
    "setup.certificate": "The certificate for {{origin}} was not accepted.",
    "setup.generic": "I couldn't reach {{origin}}.",
    "setup.genericDetail": "I couldn't reach {{origin}}: {{detail}}",
    "setup.closed":
      "{{origin}} closed the connection without identifying as a Vértice server.",
    "setup.duplicate": "That server is already in the list.",
    "setup.serverNotFound": "Server not found.",
    "shell.editServer": "Edit",
    "shell.removeServer": "Remove",
    "setup.versionMismatch":
      "{{origin}} is on version {{version}} (protocol {{protocol}}) and this app is on {{appVersion}} (protocol {{appProtocol}}). Update the older side.",
    "shortcuts.invalid": "invalid combination",
    "shortcuts.inUse": "in use by another program",
    "audio.unsupported":
      "System audio capture is not supported on this platform.",
    "audio.processLoopbackUnavailable":
      "WASAPI process-loopback unavailable; using loopback with mix-minus (Windows build {{build}}+ and helper required for source exclusion).",
    "audio.timeout": "WASAPI did not deliver audio in time.",
    "audio.pcm": "Failed to forward the WASAPI PCM.",
    "audio.stopped": "WASAPI capture stopped before it started.",
    "app.startFailed": "Failed to start Vértice",
  },
  es: {
    "tray.open": "Abrir Vértice",
    "tray.quit": "Salir",
    "notification.close": "Cerrar",
    "setup.title": "Vértice — servidor",
    "setup.heading": "¿Dónde está tu servidor?",
    "setup.help":
      "Es la misma dirección que abrirías en el navegador. Puedes cambiarla después en los ajustes de la app.",
    "setup.address": "Dirección del servidor",
    "setup.connect": "Conectar",
    "setup.useThisMachine": "Usar el servidor de esta máquina",
    "setup.footer":
      "El servidor de esta máquina solo te atiende a ti y a quien esté en la misma red.",
    "setup.checking": "Comprobando...",
    "setup.emptyAddress":
      "Indica la dirección o usa el servidor de esta máquina.",
    "setup.invalidAddress":
      "Usa una dirección que empiece por http:// o https://",
    "setup.vpnInvalid":
      "Enlace VPN inválido. Usa la dirección xxxx.nuuvia.vpn (y la contraseña, si la hay).",
    "setup.kindChange":
      "Quita este servidor y agrégalo de nuevo para cambiar entre servidor y VPN.",
    "setup.notVertice": "{{origin}} respondió, pero no es un servidor Vértice.",
    "setup.refused":
      "Nada está escuchando en {{origin}}. Revisa la dirección y el puerto.",
    "setup.notFound": "No encontré {{origin}}. Revisa la dirección.",
    "setup.unreachable":
      "{{origin}} no respondió. Revisa que el servidor esté en marcha y accesible desde aquí.",
    "setup.timeout":
      "{{origin}} no respondió a tiempo. Revisa la dirección y si el servidor está en marcha.",
    "setup.certificate": "No se aceptó el certificado de {{origin}}.",
    "setup.generic": "No pude hablar con {{origin}}.",
    "setup.genericDetail": "No pude hablar con {{origin}}: {{detail}}",
    "setup.closed":
      "{{origin}} cerró la conexión sin identificarse como servidor Vértice.",
    "setup.duplicate": "Ese servidor ya está en la lista.",
    "setup.serverNotFound": "Servidor no encontrado.",
    "shell.editServer": "Editar",
    "shell.removeServer": "Quitar",
    "setup.versionMismatch":
      "{{origin}} está en la versión {{version}} (protocolo {{protocol}}) y esta app en la {{appVersion}} (protocolo {{appProtocol}}). Actualiza el lado más antiguo.",
    "shortcuts.invalid": "combinación no válida",
    "shortcuts.inUse": "en uso por otro programa",
    "audio.unsupported":
      "La captura de audio del sistema no es compatible con esta plataforma.",
    "audio.processLoopbackUnavailable":
      "WASAPI process-loopback no disponible; usando loopback con mix-minus (build de Windows {{build}}+ y helper necesarios para la exclusión en origen).",
    "audio.timeout": "WASAPI no entregó audio a tiempo.",
    "audio.pcm": "Fallo al reenviar el PCM de WASAPI.",
    "audio.stopped": "La captura WASAPI se cerró antes de empezar.",
    "app.startFailed": "Fallo al iniciar Vértice",
  },
};

/** Translated text; an unknown key returns the key itself. */
export function translate(key, values = {}, language = desktopLanguage()) {
  const texts = TEXTS[normalizeLanguage(language) ?? "pt"];
  const template = texts[key] ?? TEXTS.pt[key] ?? key;
  return template.replace(/\{\{(\w+)\}\}/g, (_, name) =>
    String(values[name] ?? ""),
  );
}

export { LANGUAGES };
