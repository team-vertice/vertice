// Textos do processo principal do Electron (bandeja, tela de configuração e
// avisos). O cliente tem o seu próprio i18n; aqui a escolha é a da instância,
// porque estas telas aparecem antes de qualquer conta entrar.
const IDIOMAS = ["pt", "en", "es"];
const CONJUNTO = new Set(IDIOMAS);

/** Aceita `pt`, `pt-BR`, `en_US`, `es-419`; o resto vira `null`. */
export function normalizarIdioma(valor) {
  const bruto = String(valor ?? "")
    .trim()
    .toLowerCase()
    .split(/[-_]/)[0];
  return CONJUNTO.has(bruto) ? bruto : null;
}

/** Idioma do processo: env, locale do sistema e, por fim, português. */
export function idiomaDoDesktop(locale = process.env.LC_ALL || process.env.LANG) {
  return (
    normalizarIdioma(process.env.VERTICE_IDIOMA) ??
    normalizarIdioma(locale) ??
    "pt"
  );
}

const TEXTOS = {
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
    "setup.notVertice": "{{origem}} respondeu, mas não é um servidor Vértice.",
    "setup.refused":
      "Nada está atendendo em {{origem}}. Confira o endereço e a porta.",
    "setup.notFound": "Não encontrei {{origem}}. Confira o endereço.",
    "setup.unreachable":
      "{{origem}} não respondeu. Confira se o servidor está no ar e acessível daqui.",
    "setup.timeout":
      "{{origem}} não respondeu a tempo. Confira o endereço e se o servidor está no ar.",
    "setup.certificate": "O certificado de {{origem}} não foi aceito.",
    "setup.generic": "Não consegui falar com {{origem}}.",
    "setup.genericDetail": "Não consegui falar com {{origem}}: {{detalhe}}",
    "setup.closed":
      "{{origem}} fechou a conexão sem se identificar como servidor Vértice.",
    "setup.versionMismatch":
      "{{origem}} está na versão {{versao}} (protocolo {{protocolo}}) e este aplicativo na {{versaoApp}} (protocolo {{protocoloApp}}). Atualize o lado mais antigo.",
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
    "setup.notVertice": "{{origem}} responded, but it is not a Vértice server.",
    "setup.refused":
      "Nothing is listening at {{origem}}. Check the address and port.",
    "setup.notFound": "I couldn't find {{origem}}. Check the address.",
    "setup.unreachable":
      "{{origem}} did not respond. Check that the server is running and reachable from here.",
    "setup.timeout":
      "{{origem}} did not respond in time. Check the address and whether the server is running.",
    "setup.certificate": "The certificate for {{origem}} was not accepted.",
    "setup.generic": "I couldn't reach {{origem}}.",
    "setup.genericDetail": "I couldn't reach {{origem}}: {{detalhe}}",
    "setup.closed":
      "{{origem}} closed the connection without identifying as a Vértice server.",
    "setup.versionMismatch":
      "{{origem}} is on version {{versao}} (protocol {{protocolo}}) and this app is on {{versaoApp}} (protocol {{protocoloApp}}). Update the older side.",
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
    "setup.notVertice": "{{origem}} respondió, pero no es un servidor Vértice.",
    "setup.refused":
      "Nada está escuchando en {{origem}}. Revisa la dirección y el puerto.",
    "setup.notFound": "No encontré {{origem}}. Revisa la dirección.",
    "setup.unreachable":
      "{{origem}} no respondió. Revisa que el servidor esté en marcha y accesible desde aquí.",
    "setup.timeout":
      "{{origem}} no respondió a tiempo. Revisa la dirección y si el servidor está en marcha.",
    "setup.certificate": "No se aceptó el certificado de {{origem}}.",
    "setup.generic": "No pude hablar con {{origem}}.",
    "setup.genericDetail": "No pude hablar con {{origem}}: {{detalhe}}",
    "setup.closed":
      "{{origem}} cerró la conexión sin identificarse como servidor Vértice.",
    "setup.versionMismatch":
      "{{origem}} está en la versión {{versao}} (protocolo {{protocolo}}) y esta app en la {{versaoApp}} (protocolo {{protocoloApp}}). Actualiza el lado más antiguo.",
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

/** Texto traduzido; chave desconhecida devolve a própria chave. */
export function traduzir(chave, valores = {}, idioma = idiomaDoDesktop()) {
  const textos = TEXTOS[normalizarIdioma(idioma) ?? "pt"];
  const modelo = textos[chave] ?? TEXTOS.pt[chave] ?? chave;
  return modelo.replace(/\{\{(\w+)\}\}/g, (_, nome) =>
    String(valores[nome] ?? ""),
  );
}

export { IDIOMAS };
