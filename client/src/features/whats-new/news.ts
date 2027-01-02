import {
  parseReleaseInfo,
  releaseInfoItems,
} from "@shared/release-info.js";
import { normalizeLanguage, type Language } from "@/i18n/languages";

export interface WhatsNewRelease {
  version: string;
  items: Record<Language, string[]>;
}

export interface WhatsNewSection {
  title?: string;
  items: string[];
}

export interface WhatsNewEntry {
  version: string;
  name: string;
  date: string;
  url: string;
  sections: WhatsNewSection[];
}

export interface WhatsNewData {
  current: WhatsNewEntry | null;
  previous: WhatsNewEntry[];
}

const SERVER_RELEASES_URL = "/api/releases";
const RELEASES_URL =
  "https://api.github.com/repos/team-vertice/vertice-releases/releases?per_page=20";

/**
 * Fallback notes bundled with the app. The primary source is the
 * `info-release.yml` asset attached to each public GitHub release; these are
 * used when the asset is missing or the network is unavailable.
 */
export const WHATS_NEW_RELEASES: WhatsNewRelease[] = [
  {
    version: "2.18.1",
    items: {
      pt: [
        "Aplicativos da sala agora podem travar o ponteiro do mouse para jogos e atividades que precisam de movimentos contínuos, como jogos em primeira pessoa.",
      ],
      en: [
        "Room apps can now lock the mouse pointer for games and activities that need continuous movement, such as first-person games.",
      ],
      es: [
        "Las apps de la sala ahora pueden bloquear el puntero del mouse para juegos y actividades que necesitan movimiento continuo, como juegos en primera persona.",
      ],
    },
  },
  {
    version: "2.18.0",
    items: {
      pt: [
        "A Central de Aplicativos chegou para deixar a sala ainda mais divertida: abra Quiz, Jogo da Velha, Ourtube e apps da comunidade sem sair da chamada.",
        "Vários jogos podem ficar abertos ao mesmo tempo na sala, com convite para entrar, indicador de atividade, aba de recentes, busca por nome e filtro por avaliação.",
        "No Quiz, são 100 perguntas em português, inglês e espanhol, temas variados e rodadas escolhidas pelo anfitrião. Todo mundo responde no próprio dispositivo e a resposta só é revelada quando todos marcarem.",
        "O Jogo da Velha ganhou assentos para jogar ou assistir, melhor de três rounds, placar, revanche e uma comemoração com louros, confetes e sons.",
        "O Ourtube toca vídeos do YouTube em grupo com playlist compartilhada, reordenação, tela cheia nativa e sincronização inteligente de play, pausa e avanço — inclusive em outra janela.",
        "No Ourtube, o anfitrião distribui estrelinhas: quem tem estrela controla tudo e quem não tem só assiste. Volume, idioma e legendas continuam individuais.",
        "O painel do desenvolvedor está disponível em verticedeveloper.devcesar.com: entre com sua conta Vértice, peça acesso, publique apps da comunidade e acompanhe aprovações, avaliações e denúncias.",
        "Correções na criação de salas VPN: o servidor agora abre por uma origem segura, liberando microfone e câmera, e a conexão da sala VPN ficou mais estável.",
      ],
      en: [
        "The App Center is here to make rooms even more fun: open Quiz, Tic-Tac-Toe, Ourtube and community apps without leaving the call.",
        "Several games can stay open in the room at once, with invitations, activity indicators, a Recent tab, name search and rating filter.",
        "Quiz now has 100 questions in Portuguese, English and Spanish, multiple themes and host-picked rounds. Everyone answers on their own device and answers are only revealed once everyone has picked.",
        "Tic-Tac-Toe now has seats to play or watch, best-of-three rounds, a scoreboard, rematches and a celebration with laurels, confetti and sounds.",
        "Ourtube plays YouTube videos together with a shared playlist, reordering, native fullscreen and smart play, pause and seek sync — even in a separate window.",
        "In Ourtube, the host can hand out stars: starred participants get full control while everyone else watches. Volume, language and subtitles stay personal.",
        "The developer panel is live at verticedeveloper.devcesar.com: sign in with your Vértice account, request access, publish community apps and follow approvals, reviews and reports.",
        "Fixes for VPN room creation: the server now loads from a secure origin, unlocking microphone and camera, and the VPN room connection is more reliable.",
      ],
      es: [
        "¡Llegó la Central de Aplicaciones para animar aún más la sala! Abre Quiz, Tres en Línea, Ourtube y apps de la comunidad sin salir de la llamada.",
        "Se pueden tener varios juegos abiertos a la vez en la sala, con invitaciones, indicador de actividad, pestaña de recientes, búsqueda por nombre y filtro por valoración.",
        "Quiz reúne 100 preguntas en portugués, inglés y español, temas variados y rondas elegidas por el anfitrión. Cada persona responde en su dispositivo y la respuesta solo se revela cuando todos eligen.",
        "Tres en Línea ahora tiene asientos para jugar o mirar, al mejor de tres rondas, marcador, revancha y una celebración con laureles, confeti y sonidos.",
        "Ourtube reproduce videos de YouTube en grupo con lista compartida, reordenación, pantalla completa nativa y sincronización inteligente de play, pausa y avance, incluso en otra ventana.",
        "En Ourtube, el anfitrión reparte estrellas: quien tiene estrella controla todo y quien no, solo mira. El volumen, el idioma y los subtítulos siguen siendo individuales.",
        "El panel del desarrollador está disponible en verticedeveloper.devcesar.com: entra con tu cuenta Vértice, solicita acceso, publica apps de la comunidad y sigue aprobaciones, reseñas y denuncias.",
        "Correcciones al crear salas VPN: el servidor ahora abre desde un origen seguro, liberando micrófono y cámara, y la conexión de la sala VPN es más estable.",
      ],
    },
  },
  {
    version: "2.17.1",
    items: {
      pt: [
        "A Lojinha de temas agora destaca a extensão para VS Code, com download em um clique.",
        "As chamadas de voz passaram a usar o servidor de mídia próprio do Vértice, para uma conexão mais estável em redes restritas.",
      ],
      en: [
        "The theme store now highlights the VS Code extension, with one-click download.",
        "Voice calls now use Vértice's own media server for a more reliable connection on restricted networks.",
      ],
      es: [
        "La tienda de temas ahora destaca la extensión para VS Code, con descarga en un clic.",
        "Las llamadas de voz ahora usan el servidor de medios propio de Vértice para una conexión más estable en redes restringidas.",
      ],
    },
  },
  {
    version: "2.17.0",
    items: {
      pt: [
        "O painel administrativo ganhou abas Simples e Avançado para criar temas, com upload de imagens, conversão de Base64 e importação de pacotes.",
        "A Lojinha agora exporta e importa temas em arquivos ZIP completos, mantendo compatibilidade com os pacotes antigos.",
        "A extensão de temas para VS Code ganhou painel próprio com imagens, sons, autocompletar de CSS, diagnóstico e conversão de Base64 em imagens.",
        "O editor de temas ficou mais fluido, com prévia ao vivo e sincronização dos temas locais entre os servidores abertos.",
        "Os temas personalizados e predefinidos agora acompanham as barras laterais e não piscam mais ao abrir a Lojinha.",
      ],
      en: [
        "The admin panel now has Simple and Advanced tabs for creating themes, with image uploads, Base64 conversion and package import.",
        "The theme store now exports and imports themes as complete ZIP files while staying compatible with older packages.",
        "The VS Code theme extension now has its own panel with images, sounds, CSS autocomplete, diagnostics and Base64-to-image conversion.",
        "The theme editor is smoother, with live previews and local theme sync across open servers.",
        "Custom and preset themes now match the sidebar bars and no longer flash when opening the theme store.",
      ],
      es: [
        "El panel de administración ahora tiene pestañas Simple y Avanzado para crear temas, con subida de imágenes, conversión de Base64 e importación de paquetes.",
        "La tienda de temas ahora exporta e importa temas en archivos ZIP completos, manteniendo la compatibilidad con los paquetes antiguos.",
        "La extensión de temas para VS Code ahora tiene su propio panel con imágenes, sonidos, autocompletado de CSS, diagnóstico y conversión de Base64 a imágenes.",
        "El editor de temas es más fluido, con vista previa en vivo y sincronización de los temas locales entre los servidores abiertos.",
        "Los temas personalizados y predefinidos ahora acompañan las barras laterales y ya no parpadean al abrir la tienda de temas.",
      ],
    },
  },
  {
    version: "2.16.3",
    items: {
      pt: [
        "O editor de temas avançados agora aceita CSS sem o limite de 24 mil caracteres.",
        "Dá para colar e salvar estilos bem maiores, mantendo a validação de segurança do editor.",
      ],
      en: [
        "The advanced theme editor now accepts CSS without the 24,000-character limit.",
        "You can paste and save much larger styles while keeping the editor's safety validation.",
      ],
      es: [
        "El editor de temas avanzados ahora acepta CSS sin el límite de 24.000 caracteres.",
        "Puedes pegar y guardar estilos mucho más grandes, manteniendo la validación de seguridad del editor.",
      ],
    },
  },
  {
    version: "2.16.2",
    items: {
      pt: [
        "No Windows, o aplicativo voltou a abrir com a barra lateral e todas as telas carregando normalmente.",
        "O instalador do Windows agora inclui todos os arquivos necessários da interface, corrigindo a página \"Not found\".",
      ],
      en: [
        "On Windows, the app opens again with the sidebar and all screens loading normally.",
        "The Windows installer now includes all required interface files, fixing the \"Not found\" page.",
      ],
      es: [
        "En Windows, la aplicación vuelve a abrir con la barra lateral y todas las pantallas cargando normalmente.",
        "El instalador de Windows ahora incluye todos los archivos necesarios de la interfaz, corrigiendo la página \"Not found\".",
      ],
    },
  },
  {
    version: "2.16.1",
    items: {
      pt: [
        "A barra de abas da Lojinha de temas agora fica estável, sem encolher nem cortar o texto, e se adapta melhor em telas estreitas.",
        "As ações de cada tema foram organizadas: Aplicar e Editar ficam à vista, e o restante abre no menu de mais ações.",
        "O menu reúne edição avançada, duplicar, enviar ou mover para a conta, exportar e excluir, com a exclusão destacada à parte.",
      ],
      en: [
        "The tab bar in the theme store is now stable, no longer squeezing or clipping text, and fits better on narrow screens.",
        "Theme actions are now organized: Apply and Edit stay visible, and the rest open in the more actions menu.",
        "The menu gathers advanced editing, duplicate, send or move to account, export and delete, with delete highlighted separately.",
      ],
      es: [
        "La barra de pestañas de la tienda de temas ahora es estable, sin encoger ni cortar el texto, y se adapta mejor a pantallas estrechas.",
        "Las acciones de cada tema se organizaron: Aplicar y Editar quedan visibles, y el resto se abre en el menú de más acciones.",
        "El menú reúne edición avanzada, duplicar, enviar o mover a la cuenta, exportar y eliminar, con eliminar destacado aparte.",
      ],
    },
  },
  {
    version: "2.16.0",
    items: {
      pt: [
        "O Vértice ganhou temas de época inspirados em clássicos do computador: Aero 7, Aurora Vista, Retrô 95, Luna XP, AeroGlass, Snow Leopard e Macintosh Clássico.",
        "Os temas agora podem ser personalizados no editor avançado com CSS local, animações e sons próprios para cada detalhe da interface.",
        "Temas de época podem ser duplicados e editados, e o visual escolhido acompanha o app, a barra de chamada e o celular.",
        "O papel de parede do Luna XP voltou a aparecer corretamente.",
      ],
      en: [
        "Vértice now includes era themes inspired by desktop classics: Aero 7, Aurora Vista, Retro 95, Luna XP, AeroGlass, Snow Leopard and Macintosh Classic.",
        "Themes can now be customized in the advanced editor with local CSS, animations and custom sounds for each interface detail.",
        "Era themes can be duplicated and edited, and the chosen look follows the app, the call bar and mobile.",
        "The Luna XP wallpaper is back and displays correctly.",
      ],
      es: [
        "Vértice ahora incluye temas de época inspirados en clásicos del escritorio: Aero 7, Aurora Vista, Retro 95, Luna XP, AeroGlass, Snow Leopard y Macintosh Clásico.",
        "Los temas ahora se pueden personalizar en el editor avanzado con CSS local, animaciones y sonidos propios para cada detalle de la interfaz.",
        "Los temas de época se pueden duplicar y editar, y el aspecto elegido acompaña la app, la barra de llamada y el móvil.",
        "El fondo de pantalla de Luna XP volvió a aparecer correctamente.",
      ],
    },
  },
  {
    version: "2.15.7",
    items: {
      pt: [
        "A aba Bots do painel administrativo agora tem um editor em janela com interruptores para permissões e canais, e permite editar bots já existentes.",
        "A edição de usuários no painel administrativo agora abre em uma janela separada, sem rolar a página.",
        "Corrigido o bloqueio temporário na aba Rede do painel administrativo, que antes podia virar banimento permanente e ignorar o motivo informado.",
        "A configuração do provedor oficial do servidor ficou mais simples: uma única URL define a conta central, os temas oficiais e os emissores confiáveis.",
      ],
      en: [
        "The Bots tab in the admin panel now has a window editor with switches for permissions and channels, and lets you edit existing bots.",
        "Editing users in the admin panel now opens in a separate window without scrolling the page.",
        "Fixed temporary timeouts in the admin panel Network tab, which could become permanent bans and ignore the reason entered.",
        "Configuring the server's official provider is now simpler: one URL defines the central account, official themes and trusted issuers.",
      ],
      es: [
        "La pestaña Bots del panel administrativo ahora tiene un editor en ventana con interruptores para permisos y canales, y permite editar bots existentes.",
        "La edición de usuarios en el panel administrativo ahora se abre en una ventana separada, sin desplazar la página.",
        "Corregido el bloqueo temporal en la pestaña Red del panel administrativo, que antes podía convertirse en un bloqueo permanente e ignorar el motivo indicado.",
        "La configuración del proveedor oficial del servidor ahora es más simple: una sola URL define la cuenta central, los temas oficiales y los emisores confiables.",
      ],
    },
  },
  {
    version: "2.15.6",
    items: {
      pt: [
        "A aba Servidor do painel administrativo agora mostra quando há uma atualização disponível e qual é a nova versão.",
        "No aplicativo para desktop, a versão exibida na barra lateral agora corresponde à versão do servidor, igual ao navegador, em vez de mudar conforme a versão do Electron.",
      ],
      en: [
        "The Server tab in the admin panel now shows when an update is available and which version is available.",
        "In the desktop app, the version shown in the sidebar now matches the server version, just like in the browser, instead of changing with the Electron app version.",
      ],
      es: [
        "La pestaña Servidor del panel administrativo ahora muestra cuándo hay una actualización disponible y cuál es la nueva versión.",
        "En la aplicación de escritorio, la versión que aparece en la barra lateral ahora corresponde a la versión del servidor, igual que en el navegador, en lugar de cambiar con la versión de Electron.",
      ],
    },
  },
  {
    version: "2.15.5",
    items: {
      pt: [
        "As novidades do aplicativo agora carregam pelo servidor, sem depender do limite de requisições do GitHub, e continuam funcionando mesmo quando o GitHub limita o acesso.",
        'Corrigido o modal "O que há de novo" ficar preso em uma versão antiga quando não conseguia carregar as novidades.',
      ],
      en: [
        "The app's What's new notes now load through the server instead of hitting GitHub's request limit, and keep working even when GitHub is rate limited.",
        "Fixed the What's new dialog staying stuck on an old version when it could not load the release notes.",
      ],
      es: [
        "Las novedades de la aplicación ahora se cargan a través del servidor, sin depender del límite de peticiones de GitHub, y siguen funcionando aunque GitHub limite el acceso.",
        'Corregido el cuadro "Novedades" que se quedaba atascado en una versión antigua cuando no podía cargar las novedades.',
      ],
    },
  },
  {
    version: "2.15.4",
    items: {
      pt: [
        "Ao voltar para um servidor VPN depois de trocar de servidor, ele abre normalmente em vez de ficar carregando.",
        "A lista de pessoas do servidor agora mostra os bots corretamente.",
        "No Windows, a instalação ficou mais direta e permite iniciar o Vértice junto com o computador.",
        "O servidor agora pode ser atualizado pelo painel administrativo, mantendo os dados e voltando automaticamente.",
      ],
      en: [
        "Returning to a VPN server after switching servers now opens it normally instead of staying on the loading screen.",
        "The server people list now shows bots correctly.",
        "On Windows, installation is simpler and lets you start Vértice with the computer.",
        "The server can now be updated from the admin panel, keeping the data and coming back automatically.",
      ],
      es: [
        "Al volver a un servidor VPN después de cambiar de servidor, se abre normalmente en lugar de quedarse cargando.",
        "La lista de personas del servidor ahora muestra los bots correctamente.",
        "En Windows, la instalación es más directa y permite iniciar Vértice con el equipo.",
        "El servidor ahora se puede actualizar desde el panel administrativo, conservando los datos y volviendo automáticamente.",
      ],
    },
  },
  {
    version: "2.15.3",
    items: {
      pt: [
        "Agora dá para adicionar servidores VPN .nuuvia.vpn à lista de servidores e abrir convites do aplicativo com um clique.",
        'No modo local com a VPN ativa, os convites de sala usam o endereço da VPN e já abrem a sala no aplicativo, com a senha quando houver.',
        'Temas locais publicados por quem hospeda o servidor local agora aparecem para quem entrar pela VPN na aba "Do servidor".',
        'A aba "Temas oficiais" agora mostra os temas publicados pelo servidor oficial.',
        "Ao voltar para um servidor VPN depois de trocar de servidor, ele abre normalmente em vez de ficar carregando.",
        "A lista de pessoas do servidor agora mostra os bots corretamente.",
        "No Windows, a instalação ficou mais direta e permite iniciar o Vértice junto com o computador.",
      ],
      en: [
        "You can now add .nuuvia.vpn VPN servers to the server list and open app invites with one click.",
        "In local mode with the VPN active, room invites use the VPN address and open the room directly in the app, including the password when set.",
        'Local themes published by whoever hosts the local server now appear for VPN guests under "From the server".',
        'The "Official themes" tab now shows the themes published by the official server.',
        "Returning to a VPN server after switching servers now opens it normally instead of staying on the loading screen.",
        "The server people list now shows bots correctly.",
        "On Windows, installation is simpler and lets you start Vértice with the computer.",
      ],
      es: [
        "Ahora puedes añadir servidores VPN .nuuvia.vpn a la lista de servidores y abrir invitaciones de la aplicación con un clic.",
        "En el modo local con la VPN activa, las invitaciones de sala usan la dirección VPN y abren la sala directamente en la aplicación, con la contraseña si la hay.",
        'Los temas locales publicados por quien hospeda el servidor local ahora aparecen para quienes entran por VPN en la pestaña "Del servidor".',
        'La pestaña "Temas oficiales" ahora muestra los temas publicados por el servidor oficial.',
        "Al volver a un servidor VPN después de cambiar de servidor, se abre normalmente en lugar de quedarse cargando.",
        "La lista de personas del servidor ahora muestra los bots correctamente.",
        "En Windows, la instalación es más directa y permite iniciar Vértice con el equipo.",
      ],
    },
  },
  {
    version: "2.15.2",
    items: {
      pt: [
        "Anexos do chat agora mantêm o nome original e o tipo correto ao baixar, seja áudio, imagem ou arquivo.",
        "Segurança reforçada: todos os uploads passam por limpeza de metadados antes de serem salvos, removendo EXIF/GPS, tags de áudio e dados internos.",
      ],
      en: [
        "Chat attachments now keep their original name and the correct type when downloaded, whether audio, image or file.",
        "Stronger security: every upload is cleaned of metadata before being stored, removing EXIF/GPS, audio tags and internal data.",
      ],
      es: [
        "Los adjuntos del chat ahora conservan el nombre original y el tipo correcto al descargarse, ya sean audio, imagen o archivo.",
        "Seguridad reforzada: todas las subidas se limpian de metadatos antes de guardarse, eliminando EXIF/GPS, etiquetas de audio y datos internos.",
      ],
    },
  },
  {
    version: "2.15.1",
    items: {
      pt: [
        "O botão de novidades agora também aparece na versão web, ao lado das notificações, para você reabrir o que mudou quando quiser.",
        "A edição da tela inicial fica concentrada na própria tela inicial, deixando o painel administrativo mais limpo e sem um editor duplicado.",
      ],
      en: [
        "The What's new button now also appears in the web version, next to notifications, so you can reopen the release notes whenever you want.",
        "Home screen editing stays right on the home screen itself, keeping the admin panel cleaner with no duplicate editor.",
      ],
      es: [
        "El botón de novedades ahora también aparece en la versión web, junto a las notificaciones, para volver a abrir las notas cuando quieras.",
        "La edición de la pantalla inicial sigue directamente en la propia pantalla inicial, con un panel administrativo más limpio y sin un editor duplicado.",
      ],
    },
  },
  {
    version: "2.15.0",
    items: {
      pt: [
        "Tela inicial sob medida: o Dono e administradores agora adicionam textos, imagens, GIFs, vídeos e tópicos direto na tela inicial.",
        "Tópicos na ordem que você quiser: adicione no topo, entre tópicos ou no fim, e mova com as setas.",
        "Vários servidores VPN: adicione endereços .nuuvia.vpn na lista de servidores, com senha opcional, e conecte com um clique.",
        "Mais formatos de imagem e vídeo: PNG, JPG, WebP, AVIF, GIF, BMP, MP4, WebM, MOV, MKV e AVI.",
        "O ícone de jornal no topo reabre estas novidades quando você quiser.",
      ],
      en: [
        "Home screen your way: the Owner and administrators can now add text, images, GIFs, videos and topics directly on the home screen.",
        "Topics in any order: add at the top, between topics or at the bottom, and move them with the arrows.",
        "Multiple VPN servers: add .nuuvia.vpn addresses to the server list, with an optional password, and connect in one click.",
        "More image and video formats: PNG, JPG, WebP, AVIF, GIF, BMP, MP4, WebM, MOV, MKV and AVI.",
        "The newspaper icon in the top bar reopens these notes whenever you want.",
      ],
      es: [
        "Pantalla inicial a tu manera: el Dueño y los administradores ahora añaden textos, imágenes, GIFs, vídeos y temas directamente en la pantalla inicial.",
        "Temas en el orden que quieras: añade al principio, entre temas o al final, y muévelos con las flechas.",
        "Varios servidores VPN: añade direcciones .nuuvia.vpn a la lista de servidores, con contraseña opcional, y conéctate con un clic.",
        "Más formatos de imagen y vídeo: PNG, JPG, WebP, AVIF, GIF, BMP, MP4, WebM, MOV, MKV y AVI.",
        "El icono de periódico en la barra superior vuelve a abrir estas novedades cuando quieras.",
      ],
    },
  },
];

function versionParts(value: string): number[] {
  return String(value ?? "")
    .split(/[.-]/)
    .slice(0, 3)
    .map((part) => Number.parseInt(part, 10) || 0);
}

/**
 * The "What's new" modal opens automatically only when the major or minor
 * component changes (x or y of x.y.z). Patch releases stay available through
 * the newspaper button but do not interrupt the user.
 */
export function shouldAutoShowWhatsNew(
  installedVersion: string,
  seenVersion: string | null | undefined,
): boolean {
  if (!seenVersion) return true;
  if (compareVersions(installedVersion, seenVersion) <= 0) return false;
  const current = versionParts(installedVersion);
  const seen = versionParts(seenVersion);
  return current[0] !== seen[0] || current[1] !== seen[1];
}

export function compareVersions(a: string, b: string): number {
  const left = versionParts(a);
  const right = versionParts(b);
  for (let index = 0; index < 3; index += 1) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

/**
 * Newest bundled release that is not ahead of the installed version.
 */
export function releaseForVersion(version: string): WhatsNewRelease | null {
  let chosen: WhatsNewRelease | null = null;
  for (const release of WHATS_NEW_RELEASES) {
    if (compareVersions(release.version, version) > 0) continue;
    if (!chosen || compareVersions(release.version, chosen.version) > 0)
      chosen = release;
  }
  return chosen;
}

export function releaseItems(
  release: WhatsNewRelease,
  language: string | null | undefined,
): string[] {
  const code = normalizeLanguage(language) ?? "pt";
  return release.items[code] ?? release.items.pt;
}

function entryFromRelease(
  release: WhatsNewRelease,
  language: string | null | undefined,
): WhatsNewEntry {
  return {
    version: release.version,
    name: "",
    date: "",
    url: "",
    sections: [{ items: releaseItems(release, language) }],
  };
}

/** Bundled offline data: current release plus any older bundled releases. */
export function fallbackWhatsNew(
  installedVersion: string,
  language: string | null | undefined,
): WhatsNewData {
  const releases = [...WHATS_NEW_RELEASES].sort((a, b) =>
    compareVersions(b.version, a.version),
  );
  const eligible = releases.filter(
    (release) => compareVersions(release.version, installedVersion) <= 0,
  );
  const exact = eligible.find(
    (release) => compareVersions(release.version, installedVersion) === 0,
  );
  if (!installedVersion) return { current: null, previous: [] };
  // Show the installed version even when this build has no bundled notes yet:
  // falling back to an older release made the modal look stuck on that version.
  const current = exact
    ? entryFromRelease(exact, language)
    : {
        version: installedVersion,
        name: "",
        date: "",
        url: "",
        sections: [],
      };
  const previous = eligible.filter((release) => release !== exact);
  return {
    current,
    previous: previous.slice(0, 10).map((release) =>
      entryFromRelease(release, language),
    ),
  };
}

interface GitHubReleaseAsset {
  name?: string;
  browser_download_url?: string;
}

interface GitHubRelease {
  tag_name?: string;
  name?: string;
  body?: string | null;
  published_at?: string;
  html_url?: string;
  draft?: boolean;
  prerelease?: boolean;
  assets?: GitHubReleaseAsset[];
  info_release?: string | null;
}

export function parseGitHubRelease(raw: GitHubRelease): WhatsNewEntry | null {
  const version = String(raw.tag_name ?? "")
    .trim()
    .replace(/^v/i, "");
  if (!version) return null;
  return {
    version,
    name: String(raw.name ?? "").trim(),
    date: String(raw.published_at ?? ""),
    url: String(raw.html_url ?? ""),
    sections: [],
  };
}

function infoAssetUrl(raw: GitHubRelease): string {
  const asset = (raw.assets ?? []).find((item) =>
    /^info-release\.ya?ml$/i.test(String(item?.name ?? "")),
  );
  return String(asset?.browser_download_url ?? "");
}

async function bundledEntry(
  version: string,
  language: string | null | undefined,
): Promise<WhatsNewEntry | null> {
  const bundled = WHATS_NEW_RELEASES.find(
    (release) => compareVersions(release.version, version) === 0,
  );
  return bundled ? entryFromRelease(bundled, language) : null;
}

function infoEntry(
  infoText: string,
  base: WhatsNewEntry,
  language: string | null | undefined,
): WhatsNewEntry | null {
  try {
    const info = parseReleaseInfo(infoText);
    if (!info.version || compareVersions(info.version, base.version) === 0) {
      const items = releaseInfoItems(info, language);
      if (items.length) return { ...base, sections: [{ items }] };
    }
  } catch {
    /* fall back to the next source */
  }
  return null;
}

async function enrichRelease(
  raw: GitHubRelease,
  base: WhatsNewEntry,
  language: string | null | undefined,
  signal?: AbortSignal,
): Promise<WhatsNewEntry> {
  if (typeof raw.info_release === "string" && raw.info_release.trim()) {
    const embedded = infoEntry(raw.info_release, base, language);
    if (embedded) return embedded;
  }
  const infoUrl = infoAssetUrl(raw);
  if (infoUrl) {
    try {
      const response = await fetch(infoUrl, {
        headers: { Accept: "text/yaml, text/plain" },
        signal: signal ?? null,
        cache: "no-store",
      });
      if (response.ok) {
        const info = parseReleaseInfo(await response.text());
        if (
          !info.version ||
          compareVersions(info.version, base.version) === 0
        ) {
          const items = releaseInfoItems(info, language);
          if (items.length) return { ...base, sections: [{ items }] };
        }
      }
    } catch {
      /* fall back to the bundled text below */
    }
  }
  return (await bundledEntry(base.version, language)) ?? base;
}

async function fetchReleaseList(
  signal?: AbortSignal,
): Promise<unknown[] | null> {
  // Prefer the connected Vértice server: it caches the GitHub list and embeds
  // the notes, avoiding the GitHub API rate limit on every client.
  try {
    const response = await fetch(SERVER_RELEASES_URL, {
      headers: { Accept: "application/json" },
      signal: signal ?? null,
      cache: "no-store",
    });
    if (response.ok) {
      const payload = (await response.json()) as
        | { releases?: unknown }
        | unknown[];
      const list = Array.isArray(payload)
        ? payload
        : Array.isArray(payload?.releases)
          ? payload.releases
          : null;
      if (list?.length) return list;
    }
  } catch {
    /* old server or offline: try GitHub directly */
  }
  try {
    const response = await fetch(RELEASES_URL, {
      headers: { Accept: "application/vnd.github+json" },
      signal: signal ?? null,
      cache: "no-store",
    });
    if (!response.ok) return null;
    const raw = (await response.json()) as unknown;
    return Array.isArray(raw) ? raw : null;
  } catch {
    return null;
  }
}

/**
 * Fetches the public release list, reads each release's `info-release.yml`
 * asset (human-friendly text) and falls back to bundled notes when needed.
 * The GitHub release body itself is never shown in the modal.
 */
export async function fetchWhatsNew(
  installedVersion: string,
  language: string | null | undefined,
  signal?: AbortSignal,
): Promise<WhatsNewData> {
  const fallback = fallbackWhatsNew(installedVersion, language);
  const raw = await fetchReleaseList(signal);
  if (!Array.isArray(raw)) return fallback;
  const releases = raw
    .filter(
      (item): item is GitHubRelease =>
        Boolean(item) &&
        typeof item === "object" &&
        !(item as GitHubRelease).draft &&
        !(item as GitHubRelease).prerelease,
    )
    .map((item) => ({ raw: item, base: parseGitHubRelease(item) }))
    .filter(
      (entry): entry is { raw: GitHubRelease; base: WhatsNewEntry } =>
        Boolean(entry.base),
    )
    .sort((a, b) => compareVersions(b.base.version, a.base.version));
  if (!releases.length) return fallback;

  const load = (
    list: Array<{ raw: GitHubRelease; base: WhatsNewEntry }>,
  ) =>
    Promise.all(
      list.map((item) =>
        enrichRelease(item.raw, item.base, language, signal),
      ),
    );

    const exactIndex = releases.findIndex(
      (item) => compareVersions(item.base.version, installedVersion) === 0,
    );
    if (exactIndex >= 0) {
      const currentItem = releases[exactIndex]!;
      const previousItems = releases
        .filter(
          (item) =>
            compareVersions(item.base.version, currentItem.base.version) < 0,
        )
        .slice(0, 10);
      const [current, ...previous] = await Promise.all([
        enrichRelease(currentItem.raw, currentItem.base, language, signal),
        ...(await load(previousItems)),
      ]);
      return { current, previous };
    }

    // An unpublished build can still show its bundled notes while the repo
    // supplies the previous releases.
    if (
      fallback.current &&
      compareVersions(fallback.current.version, installedVersion) === 0
    ) {
      const previousItems = releases
        .filter(
          (item) => compareVersions(item.base.version, installedVersion) < 0,
        )
        .slice(0, 10);
      return {
        current: fallback.current,
        previous: await load(previousItems),
      };
    }

    const olderIndex = releases.findIndex(
      (item) => compareVersions(item.base.version, installedVersion) < 0,
    );
    if (olderIndex < 0) return fallback;
    const currentItem = releases[olderIndex]!;
    const previousItems = releases
      .filter(
        (item) =>
          compareVersions(item.base.version, currentItem.base.version) < 0,
      )
      .slice(0, 10);
    const [current, ...previous] = await Promise.all([
      enrichRelease(currentItem.raw, currentItem.base, language, signal),
      ...(await load(previousItems)),
    ]);
    return { current, previous };
}
