# Vértice

**Português:** [README.md](../pt/README.md) · **English:** [README.md](../en/README.md) · **Español:** este archivo

Salas de voz con React, servidor Node.js y WebRTC. El servidor hace la
**señalización** y entrega el cliente; **los medios van directamente de un
navegador a otro** (malla: cada par tiene su propia `RTCPeerConnection`,
negociada mediante oferta/respuesta por el WebSocket). El audio y el vídeo van
cifrados en tránsito (DTLS-SRTP) y **no pasan por quien aloja** — quien opera el
servidor ve la señalización, el chat y los datos de conexión, no la conversación.

El precio de la malla es el ancho de banda de quien envía: en una sala de cinco,
cada persona **envía** a las otras cuatro. Para grupos grandes el camino es una
SFU, que este proyecto todavía no tiene.

```
client/     front-end React + TypeScript (Vite); la build sale en client/dist
server/     señalización WebSocket, chat, efectos, bots, panel admin y entrega del cliente
desktop/    empaquetado Electron: captura de pantalla, audio del sistema, ventana, actualizador
shared/     constantes de versión/protocolo, parser de release-info y utilidades
scripts/    pruebas automatizadas, builds y utilidades de desarrollo
docs/       traducciones del README (Português, English, Español)
```

**Índice:** [Ejecutar](#ejecutar) · [Scripts](#scripts) · [CI y releases](#ci-y-releases) · [Escritorio](#app-de-escritorio) · [Alojar](#alojar-el-servidor) · [Servidores en escritorio](#servidores-en-la-app-de-escritorio) · [Funciones](#funciones) · [Cuentas y roles](#cuentas-y-roles-modo-servidor)

Para tocar el código, empieza por la
[guía de desarrollo](../../DEVELOPMENT.md): arquitectura, protocolo, mapa del
audio, estrategia de pruebas, las trampas que ya han causado errores y los
pendientes conocidos.

Dentro de `client/src`, la organización sigue el patrón Bulletproof React:

```
app/         composición de la pantalla y las clases del <body>
features/    auth, rooms, call, chat, audio, roles, effects, screenshare,
             notifications, shortcuts, downloads, window — cada una con sus componentes
components/  piezas base reutilizables (modal, aviso, slider, botón, icono)
stores/      estado de la interfaz (Zustand): call, audio, streaming, chat,
             people, groups, roles, roomPermissions, shortcuts, identity
lib/         lo que no es interfaz: señalización, WebRTC, grafo de audio, chat, puente
config/      números y claves de almacenamiento
hooks/       comportamientos reutilizables (atajos, panel flotante, quién habla)
testing/     superficie de inspección usada por las pruebas (?teste=1)
```

`lib/runtime/` es el único punto que conoce todas las piezas: las features llaman
a sus acciones y leen las stores, nunca WebRTC directamente. (`lib/runtime.ts`
existe solo como reexportación de ese directorio.)

El cliente es el mismo en los dos caminos. En la app de escritorio gana el puente
de captura (`desktop/preload.cjs`), que habilita el selector de pantalla propio y
el audio del sistema; en el navegador, esas funciones caen en el selector nativo.

## Ejecutar

### Requisitos

- **Node.js 22.5+** (versión exigida por `server/package.json`).
- **pnpm** recomendado (hay un `pnpm-lock.yaml`); npm también funciona.
- Opcional: **Docker + Docker Compose** para la pila de alojamiento, **JDK 21+ y
  Android SDK** para builds Android, y **Wine** en Linux para generar el
  instalador de Windows.

El proyecto usa pnpm (hay un `pnpm-lock.yaml`), pero npm también funciona.

```bash
pnpm install
pnpm dev          # app de escritorio con servidor integrado, en modo desarrollo
```

Solo el servidor, para usarlo desde el navegador en http://localhost:8081:

```bash
pnpm start
```

Sin base de datos, las cuentas y las salas viven en memoria mientras el servidor
esté en marcha. Con `DATABASE_URL` (Postgres), el servidor entra en **modo
servidor**: cuentas, roles, salas (nombre, contraseña, permisos y modo temporal)
y chat quedan en la base de datos — consulta
[Cuentas y roles](#cuentas-y-roles-modo-servidor).

### Probar como en el despliegue

El `.env` de la raíz es el entorno de staging: Postgres, JWT + refresh, roles y
permisos por sala, chat y efectos en MinIO. **No lo lee solo** `pnpm start` —
los scripts `*:deploy` pasan `--env-file=.env`:

```bash
pnpm deploy:local   # build del cliente + servidor leyendo .env (http://localhost:8081)
pnpm start:deploy   # solo el servidor, leyendo .env
pnpm dev:deploy     # igual, con --watch (reinicia al guardar)
```

Abre **http://localhost:8081** — el servidor publica la misma build que iría a
producción. Las variables del terminal ganan al archivo (`PORT=9000 pnpm
start:deploy`), y la app de escritorio (`pnpm dev`) fuerza el modo local, así que
no sirve para esta prueba. El panel de administración sube en el puerto separado
(`VERTICE_ADMIN_PORT`) con la contraseña de `VERTICE_ADMIN_SENHA`. La base de
datos de staging es `vertice-test` y el bucket es `vertice-test`; no se toca
ningún dato de producción.

### Scripts

**Desarrollo**

| Script | Qué hace |
| --- | --- |
| `pnpm dev` | App de escritorio en modo desarrollo (servidor integrado, DevTools abiertas). |
| `pnpm dev:server` | Solo el servidor, con `node --watch` (reinicia al guardar). |
| `pnpm dev:client` | Solo el front-end, con recarga instantánea (Vite) en http://localhost:5173. |
| `pnpm start` | Solo el servidor, sin watch. |
| `pnpm desktop` | App de escritorio sin DevTools, como la ve el usuario final. |
| `pnpm start:deploy` / `pnpm dev:deploy` | Servidor leyendo `.env` (modo servidor), con y sin watch. |
| `pnpm deploy:local` | Build del cliente + `start:deploy`, para abrir en localhost:8081. |
| `pnpm smoke` | Arranca la app real, comprueba servidor y ventana, y termina. |
| `pnpm shot` | Captura la interfaz en 1280x820 y 900x620 (`--share` abre el selector). |
| `pnpm check` | Tipos del cliente (`tsc --noEmit`) y sintaxis de los archivos JS. |
| `pnpm check:bundle` | Comprueba el bundle del cliente tras el build. |
| `pnpm check:release-info` | Valida `info-release.yml` contra la versión de `package.json`. |
| `pnpm spec:bots` | Exporta el contrato OpenAPI/AsyncAPI de los bots. |

**Pruebas**

| Script | Qué hace |
| --- | --- |
| `pnpm test` | Unidad + escritorio + servidor + admin y, por último, los scripts de extremo a extremo. |
| `pnpm test:unit` | Vitest + Testing Library (stores, componentes y features). |
| `pnpm test:watch` | Lo mismo, en modo watch. |
| `pnpm test:desktop` | `node --test` en los módulos del shell/proceso principal de Electron. |
| `pnpm test:server` | `node --test` en los módulos del servidor (unidad e integración). |
| `pnpm test:admin` | `node --test` en el panel de administración. |
| `pnpm test:e2e` | Los scripts de abajo, con ventanas y audio reales (construye el cliente antes). |
| `pnpm test:signaling` | Clientes reales contra el servidor: salas, presencia, handshake. |
| `pnpm test:sons` | Cada aviso sonoro sale por la salida de la app. |
| `pnpm test:setup` | Primera ejecución: la pantalla pregunta el servidor y guarda la elección. |
| `pnpm test:hosted` | Servidor funcionando solo y app de escritorio solo como cliente. |
| `pnpm test:deeplink` | Enlaces `vertice://`, incluidas salas VPN e invitaciones. |
| `pnpm test:audio` | Reproduce un tono en el PC y comprueba que la app captura el audio del sistema. |
| `pnpm test:echo` / `pnpm test:echo:gate` | La captura incluye otra app y no el sonido de la propia llamada (el segundo fuerza el modo portón). |
| `pnpm test:return` / `pnpm test:return:gate` | La voz de quien escucha no vuelve en la transmisión. |
| `pnpm test:call` | Dos clientes en una llamada: el segundo debe oír y ver al primero. |
| `pnpm test:chat` | Chat por sala con dos clientes: enviar, adjuntar y fijar. |
| `pnpm test:controls` | Volúmenes locales, micrófono, sordera, calidad y modos de vídeo. |
| `pnpm test:theme-local` | Biblioteca de temas local, publicación y entrega de medios. |
| `pnpm test:mobile` | Encaje de la interfaz en pantalla de teléfono, vertical y horizontal. |
| `pnpm test:turn` | Demuestra que TURN retransmite (se omite sin `TURN_URL`). |

`pnpm test:e2e` también ejecuta scripts sin alias en package para salas con
contraseña, latido, reconexión, efectos, voz/habla y recorrido de pantallas. Hay
dos scripts en `scripts/` que **no** forman parte de `test:e2e`:
`node scripts/test-deaf-stream.mjs` (audio de la transmisión con quien comparte
sordo) y `node scripts/test-groups.mjs` (cuatro personas en dos salas) — este
último se escribió cuando los medios pasaban por una SFU y no se ha revisado
para la malla actual (ver Pendientes en la guía de desarrollo).

**Paquetes**

| Script | Qué hace |
| --- | --- |
| `pnpm build:client` | Build del front-end en `client/dist` (se ejecuta antes de empaquetar). |
| `pnpm build` | `build:client` + paquetes Linux + instalador Windows. |
| `pnpm build:linux` | AppImage y `.deb` para x64 y arm64. |
| `pnpm build:windows` | Instalador `.exe` (usa Wine fuera de Windows). |
| `pnpm build:dir` | Empaqueta sin generar instalador (prueba rápida; compila el helper nativo). |
| `pnpm build:process-loopback` | Compila el helper C# de captura de audio del sistema en Windows. |
| `pnpm build:server` | `vertice-server-X.Y.Z.tar.gz` con `server/`, `shared/` y `client/dist`. |
| `pnpm build:docker` | Imagen Docker del servidor. |
| `pnpm cap:sync` / `pnpm build:android` | Sincroniza el cliente con el shell Android / genera el APK debug. |
| `pnpm open:android` | Abre el proyecto Android en Android Studio. |
| `pnpm electron:install` / `pnpm icons` | Reinstala el binario de Electron / regenera los iconos. |

**Base de datos y utilidades**

| Script | Qué hace |
| --- | --- |
| `pnpm db:migrate` / `pnpm db:migrate:dry` | Aplica / previsualiza migraciones de la base de datos. |
| `pnpm db:backup` | Genera una copia de seguridad de la base de datos. |
| `pnpm mock:users` / `pnpm mock:users:clean` | Crea / elimina cuentas ficticias para pruebas locales. |

Las pruebas abren ventanas reales, así que necesitan una sesión gráfica
(`xvfb-run -a pnpm test` en CI) y, para el audio, PipeWire o PulseAudio con
`paplay` disponible.

### CI y releases

Los workflows están en `.github/workflows`:

- `ci.yml` ejecuta `pnpm check`, builda el cliente, ejecuta `pnpm check:bundle` y
  la suite completa bajo `xvfb` con dispositivos PulseAudio virtuales.
- `build-linux.yml` y `build-windows.yml` generan los paquetes Linux y el
  instalador Windows como artefactos del workflow.
- `main.yml` orquesta CI/builds y llama a `release.yml` para tags `v*`.
- `docker.yml` se ejecuta con tags `v*` (o manualmente con `workflow_dispatch`) y
  publica la imagen del servidor en GHCR como
  `ghcr.io/team-vertice/vertice-server:X.Y.Z` y `:latest`, multiarquitectura
  (`linux/amd64` + `linux/arm64`).
- `release.yml` valida que el tag coincide con `package.json`, genera el
  `info-release.yml` en lenguaje humano con OpenCode a partir de los commits
  (usando el archivo versionado si falla), lo valida con
  `scripts/check-release-info.mjs` y publica/actualiza la release en el
  repositorio público `team-vertice/vertice-releases` como `latest`, con los
  artefactos Linux/Windows y el `info-release.yml`.

Los secretos viven en el environment `vertice`: `GH_TOKEN` (PAT fine-grained con
**Contents: read/write** en `team-vertice/vertice-releases`) y `AI_TOKEN` (para
OpenCode). `OPENCODE_MODEL` es opcional. El cliente lee el `info-release.yml` de
ese repositorio público; el cuerpo técnico de la release de GitHub no aparece en
el modal "Novedades".

El repositorio de código puede seguir privado. El repositorio público guarda
solo instaladores/actualizaciones y `info-release.yml`; el actualizador de
escritorio lee allí el feed fijo `latest*.yml`.

Artefactos generados manualmente (adjúntalos a la misma release):

```bash
pnpm build:server
VITE_SERVIDOR=https://tu-servidor.ejemplo pnpm build:android
gh release upload vX.Y.Z dist/vertice-server-X.Y.Z.tar.gz \
  dist/Vertice-X.Y.Z-android-debug.apk \
  --repo team-vertice/vertice-releases --clobber
```

Antes del tag ejecuta al menos `pnpm check`, `pnpm check:release-info` y las
suites de pruebas. Actualiza `package.json` (raíz) y `server/package.json` juntos
y mantén `info-release.yml` con la versión.

Un flujo cómodo para tocar el front-end: deja `pnpm dev:server` en un terminal y
`pnpm dev:client` en otro, y abre http://localhost:5173 — Vite aplica los cambios
sin recargar la página. Para tocar lo que depende de Electron (selector de
pantalla, audio del sistema), usa `pnpm build:client` y luego `pnpm dev`: la app
carga la build de `client/dist`.

Para cambiar el puerto: `PORT=9000 pnpm dev`. Si el puerto está ocupado por otro
programa, la app elige uno libre e informa la URL en el terminal.

### App de escritorio

La app levanta el servidor dentro de su propio proceso (o usa el tuyo, ver
[Servidores en la app de escritorio](#servidores-en-la-app-de-escritorio))
y pide captura nativa de pantalla y audio del sistema.

```bash
pnpm build           # .deb + AppImage + .exe
pnpm build:linux     # solo Linux
pnpm build:windows   # solo Windows
```

El `.exe` se puede generar desde Linux: electron-builder usa Wine para ejecutar
el compilador NSIS. Sin Wine la build falla a medias y deja un `.exe` truncado,
por eso `pnpm build:windows` comprueba antes y elimina restos:

```bash
sudo apt install wine     # Debian/Ubuntu
```

El instalador de Windows no tiene página para indicar servidor. Ofrece
**Iniciar con el equipo**, marcado por defecto, que registra
`HKCU\Software\Microsoft\Windows\CurrentVersion\Run\Vertice` (el desinstalador lo
elimina). Al abrir por primera vez usa el servidor integrado; los servidores
remotos (incluidos `.nuuvia.vpn`) se añaden en la barra de servidores o se abren
con una invitación `vertice://`.

El borde verde en la tarjeta de alguien significa que esa persona está hablando
ahora. La detección es local, hecha con el audio que ya llega: nadie anuncia
"estoy hablando" por la red. Con el micrófono cerrado — o con el portón de
sensibilidad cerrado — tu borde no se enciende, porque nadie te está oyendo de
verdad.

### Handshake y versiones

Al abrir la conexión, servidor y cliente se identifican: el servidor manda su
número de protocolo y su versión como primer mensaje, y solo sigue después de que
el cliente haga lo mismo. Los protocolos distintos se rechazan en ambos lados,
con un mensaje que dice qué lado está desactualizado. El número de protocolo está
en `shared/version.js` (`PROTOCOL`) y lo importan cliente, servidor y escritorio;
sube cuando un cambio rompe la conversación entre las puntas. La versión viene del
`package.json` raíz en cliente/Electron y de `server/package.json` en el paquete
del servidor; el release actualiza ambos juntos. `minimumVersion` (también en los
package.json) es el cliente más antiguo que acepta el servidor y viaja en el
handshake para que los clientes viejos expliquen la incompatibilidad.

Es este handshake el que valida la dirección en la pantalla de configuración.
Responder a una petición HTTP no prueba nada (cualquier sitio responde); hablar
el protocolo, sí. Una dirección de sitio web, una dirección muerta y un servidor
de versión incompatible se rechazan ahí mismo, con el motivo escrito, y la
pantalla sigue abierta para corregir.

La dirección se puede escribir sin `http://` — `192.168.0.10:8081` o
`servidor.local` bastan, y la app asume `http` cuando falta el esquema. Si el
servidor configurado deja de responder, la pantalla de configuración vuelve sola
explicando el motivo, en vez de dejar la app sin salida.

### Salas con contraseña

Al crear una sala se puede exigir una contraseña (4 caracteres o más). Aparece
en la lista con un candado, y quien solo tenga el código sigue sin poder entrar —
el servidor guarda la contraseña derivada con scrypt y sal, nunca el texto. La
contraseña escrita vale mientras la app esté abierta, así que una caída de
conexión no hace que la app pregunte de nuevo; cerrar y reabrir sí.

Una sala marcada como **temporal** desaparece de la lista cuando queda vacía,
con o sin contraseña: al vaciarse, el código queda libre para quien quiera crear
otra con el mismo nombre. Sin esa marca (y en modo local, donde toda sala de voz
es temporal), la sala sigue en la lista aunque esté vacía.

El panel de audio muestra a qué tasa corren la reproducción, el micrófono y la
transmisión, y avisa cuando difieren — tasas distintas significan remuestreo,
que es lo que hace que el sonido parezca metálico.

Mientras compartes, el escenario muestra una vista previa de lo que se envía.
Solo dibuja imagen con la app en foco: fuera de ella nadie está mirando, y
decodificar tu propia pantalla quitaría fotogramas a la transmisión. El
compartir sigue normalmente con la vista previa pausada.

En Windows, la captura de audio del sistema usa el loopback de Electron. En
Linux, mantén PipeWire y `xdg-desktop-portal` activos; en Wayland la app habilita
`WebRTCPipeWireCapturer` automáticamente.

### Si la app no abre

- **`does not provide an export named 'BrowserWindow'`**: el terminal exporta
  `ELECTRON_RUN_AS_NODE=1` (lo predeterminado en las terminales integradas de VS
  Code y Cursor) y eso hace que Electron corra como Node puro. Usa `pnpm dev`,
  que limpia esa variable; `electron .` directo no funciona en esas terminales.
- **`Electron failed to install correctly`**: pnpm bloquea los scripts de
  instalación por defecto. Aprueba la build de Electron y vuelve a descargarlo:

  ```bash
  pnpm approve-builds electron
  pnpm rebuild electron
  ```

## Audio del sistema

Al hacer clic en **Pantalla + audio del PC** la app abre su propio selector:
elige la pantalla o ventana, activa **Audio del sistema** y, en Linux, elige de
qué salida se capturará el sonido. El audio del PC y la pantalla van juntos a los
demás participantes.

Cómo funciona en cada plataforma:

- **Windows**: la app usa un helper nativo en C# (`desktop/process-loopback.cs`,
  compilado por `pnpm build:process-loopback`) para capturar el audio del sistema
  por **WASAPI process-loopback**, ya excluyendo al propio Vértice. Necesita
  Windows 10 build 20348 o más nuevo. Donde eso no existe, cae en el
  `audio: "loopback"` de Electron y cancela el sonido de la llamada con
  mix-minus.
- **Linux**: Chromium no expone los _monitores_ de PulseAudio/PipeWire a la
  página, y en X11 no existe un portal de captura con audio. Entonces la app
  monta su propio camino: un sink virtual que recibe copia del audio de las otras
  aplicaciones (vía `pw-link`) y una fuente virtual encima, capturada como si
  fuera un micrófono. Todo se elimina cuando termina el compartir — incluidos
  restos de un cierre forzado, en la ejecución siguiente.

### Sin eco

Compartir el monitor de toda la salida devolvería las voces de los demás
participantes a ellos mismos, porque también salen por tu altavoz. La app evita
eso de tres maneras, de la mejor a la más improvisada:

1. **Exclusión en el origen (Linux con `pw-link`, Windows 10 build 20348+).** En
   Linux, al sink virtual solo va el sonido de las _otras_ aplicaciones: los
   flujos del propio Vértice se reconocen por el árbol de procesos y quedan
   fuera (`desktop/system-audio.js`; el escaneo se repite cada 1,2 s porque los
   programas abren flujos nuevos todo el tiempo). En Windows, el helper nativo
   (`desktop/process-loopback.cs`) usa WASAPI process-loopback en
   `EXCLUDE_TARGET_PROCESS_TREE` y deja fuera el proceso de Electron y sus hijos.
   Nada que cancelar después — y el aviso dice "sin el sonido de la llamada".
2. **Mix-minus (Windows sin el helper).** Si la captura nativa no está
   disponible, Windows cae en `loopback-cancel`: el audio de la propia app se
   resta de lo que entra (`client/public/mix-minus.js`), sin bajar los demás
   sonidos. El aviso dice "compartiendo con cancelación de retorno".
3. **Portón (Linux sin `pw-link`)** — el último recurso. El audio compartido se
   **cierra** siempre que la app emite sonido y se reabre 0,4 s después del
   último; el portón mide la salida de la propia app, que es exactamente la señal
   que se filtraría. El aviso dice "el sonido de la app se corta para no dar eco".

`VERTICE_SEM_PWLINK=1` fuerza a Linux a usar el portón. Sirve para probar ese
camino (`pnpm test:echo:gate` lo hace) y como salida de emergencia si
`pw-link` da problemas en tu máquina.

Requisitos en Linux: PipeWire o PulseAudio con `pactl` en el `PATH` (lo normal en
prácticamente toda distribución actual). `pw-link` (paquete de PipeWire) es lo
que permite la exclusión en el origen; sin él la app sigue capturando el audio
del sistema, con el portón del punto 3.

En el navegador, en vez del selector de la app aparece el selector nativo de
Chrome — marca **compartir audio de la pestaña/pantalla** ahí. Firefox no ofrece
audio del sistema en esa API.

## Controles de audio

Los volúmenes son **locales**: moverlos solo cambia lo que tú oyes, nunca lo que
reciben los demás. La única excepción es la ganancia del micrófono, que
naturalmente cambia lo que sale de ti — por eso está en una sección aparte del
panel.

En la barra inferior, el grupo con borde reúne micrófono, auriculares y el
engranaje que configura los dos:

- **Micrófono**: enciende y apaga lo que transmites. **Nace encendido** y entrar
  en una llamada no cambia tu elección: si saliste sin silenciar, vuelve sin
  silenciar (y el micrófono se abre de verdad al entrar). Fuera de una sala el
  botón solo guarda la preferencia — la app no retiene el micrófono sin motivo.
- **Auriculares**: silencia todo lo que llega y, como en Discord, cierra el
  micrófono a la vez. Al volver, el micrófono regresa a su estado anterior.
- **Engranaje**: ganancia y **sensibilidad** del micrófono, cancelación de ruido,
  cancelación de eco y ganancia automática, más el volumen general de lo que oyes.

La sensibilidad es un portón: por debajo del umbral el micrófono no transmite
nada, así deja de estar siempre abierto. El medidor bajo el control muestra el
nivel actual y se pone verde cuando el sonido está pasando — es así como se
encuentra el punto justo. En "siempre abierto" el portón queda apagado.

Si el navegador acepta el cambio de cancelación de ruido pero no lo aplica, la
app vuelve a capturar el micrófono para que la elección valga de verdad.

Cada participante tiene un botón de volumen en su tarjeta, con controles
separados para **voz** y **transmisión** (el sonido de la pantalla que comparte
esa persona) de 0 a 200%, además de silenciar solo para ti. Esos ajustes quedan
guardados por nombre y valen en las próximas conversaciones.

## Idioma

La interfaz habla portugués, inglés y español. La instancia empieza en el idioma
de `VERTICE_IDIOMA` (por defecto `pt`); la build del cliente usa `VITE_IDIOMA`
cuando el servidor no inyecta el valor en tiempo de ejecución. Cada cuenta elige
el idioma en la configuración, y la elección acompaña a la cuenta en cualquier
dispositivo. Los invitados guardan la elección en el navegador.

Precedencia: `?lang=` > preferencia de la cuenta > almacenamiento del navegador >
valor de la instancia > idioma del navegador/SO > `pt`. Usa `?lang=en` o
`?lang=es` para abrir la interfaz en un idioma concreto sin cambiar la
preferencia guardada.

El servidor sigue enviando los mensajes de protocolo en portugués para no romper
clientes antiguos ni bots; el cliente traduce los mensajes conocidos. El panel
de administración tiene su propio selector, y la app de escritorio sigue el
idioma de la instancia y del sistema operativo. La documentación está disponible
en [portugués](../pt/README.md), [inglés](../en/README.md) y este archivo.

## Ver una transmisión

Cuando alguien comparte la pantalla, el vídeo gana una barra con el nombre de
quien transmite, el volumen de esa transmisión y el botón de pantalla completa
(doble clic en el vídeo hace lo mismo). Tres modos de visualización están junto a
"en vivo":

| Modo | Para qué |
| --- | --- |
| Cuadrícula | Todos del mismo tamaño, como en una sala de voz normal. |
| Destacado | El vídeo ocupa el escenario y los participantes se vuelven una franja compacta. |
| Solo transmisión | Oculta a los participantes y deja la pantalla con el vídeo. |

Cuando aparece la primera transmisión, la app pasa a Destacado sola; si eliges un
modo a mano, la elección se respeta y se recuerda.

Antes de compartir, el selector deja elegir **resolución** (720p a nativa),
**tasa de fotogramas** (15, 30 o 60) y **calidad del sonido** (64, 128 o 256
kbps). La elección limita la captura y también el ancho de banda de envío, así
que se puede transmitir ligero en una red mala.

El sonido de la transmisión sale en estéreo con la tasa elegida. Sin eso, WebRTC
negocia Opus en el perfil de voz — mono y alrededor de 32 kbps —, que es lo que
hacía que la música y el vídeo sonaran apagados.

### En el móvil

En vertical, la lista de salas se convierte en una franja arriba. En horizontal,
la barra lateral se encoge a un riel de iconos y todo lo que no es la transmisión
sale de delante, porque la altura disponible es poca — era ahí donde el vídeo
desaparecía.

## Alojar el servidor

El servidor necesita `server/`, `shared/` y el cliente compilado (`client/dist`)
— nada de Electron va con él.

### Con Docker

Copia `.env.example` a `.env`, define al menos `VERTICE_HOST`, `TURN_PASSWORD`,
`POSTGRES_PASSWORD`, `MINIO_ROOT_PASSWORD`, `VERTICE_ADMIN_PORT=8082` y
`VERTICE_ADMIN_SENHA`, y ejecuta:

```bash
docker compose up -d --build
```

La pila levanta el servidor Vértice (puerto público por defecto `80` vía
`VERTICE_PORT`, interno `8081`), PostgreSQL 17, MinIO y coturn. El panel de
administración corre en `VERTICE_ADMIN_PORT` (`8082` por defecto) con Basic auth.

El panel de administración está en ese puerto separado e incluye logs en vivo,
temas, usuarios, bots, bloqueos y la pestaña **Servidor** (identidad del
servidor, versión instalada, disponibilidad de actualización y botón de
actualizar).

### Actualizar el servidor desde el panel

La pila incluye un Watchtower opcional (perfil `updater`). Es el único servicio
con acceso al socket de Docker; el panel de administración llama a su API HTTP
interna, y solo observa contenedores con la etiqueta
`com.centurylinklabs.watchtower.scope=vertice`. Para activarlo:

```bash
export VERTICE_UPDATE_TOKEN=$(openssl rand -hex 32)
docker compose pull vertice
docker compose --profile update up -d
```

Pon `VERTICE_UPDATE_TOKEN` en `.env` y mantén `VERTICE_IMAGE_TAG=latest` para
seguir imágenes nuevas (fija una versión para un deploy reproducible). El
servidor necesita `VERTICE_UPDATE_URL=http://updater:8080` (valor por defecto del
compose) y el mismo token.

Abre **Admin → Servidor**. El panel consulta `/v1/check` de Watchtower (digest de
la imagen) y, si `/v1/check` no está habilitado, compara la versión instalada con
la última release, mostrando **Actualización disponible** con la versión nueva (o
que el servidor está actualizado). Al pulsar **Actualizar servidor**, el panel
llama a `/v1/update` de Watchtower: el contenedor se recrea con la imagen
configurada y se conservan el volumen `vertice-dados`, la base de datos y MinIO.
El panel se reconecta y muestra la versión nueva.

El workflow **Publish server image** publica imágenes multiarquitectura (`amd64`
+ `arm64`) en GHCR como `ghcr.io/team-vertice/vertice-server:X.Y.Z` y `:latest`.
Para una imagen privada en GHCR, ejecuta `docker login ghcr.io` en el host y
descomenta el volumen `config.json` del servicio `updater`.

Para evitar el límite de peticiones de GitHub en el modal "Novedades", el
servidor expone el endpoint en caché `/api/releases`, que busca e incrusta el
`info-release.yml` del repositorio público de releases. Define
`VERTICE_GITHUB_TOKEN` (opcional) para subir el límite de la API de GitHub; sin
token, el servidor guarda la lista en memoria y sigue sirviendo la última caché si
GitHub no está disponible.

### Sin Docker

Usa el tarball de la release `vertice-server-X.Y.Z.tar.gz` (generado con
`pnpm build:server`). Contiene `server/`, `shared/` y `client/dist`, sin
`node_modules`:

```bash
scp vertice-server-2.15.6.tar.gz usuario@tu-host:/opt/
ssh usuario@tu-host
tar xzf vertice-server-2.15.6.tar.gz -C /opt/vertice
cd /opt/vertice/server && npm install --omit=dev
PORT=8081 node server.js
```

Alternativamente copia `server/`, `shared/` y `client/` manualmente y ejecuta
`pnpm build:client` antes. Se requiere Node.js **22.5+**.

Para mantenerlo en marcha, un servicio systemd resuelve:

```ini
[Unit]
Description=Vertice
After=network.target

[Service]
WorkingDirectory=/opt/vertice
ExecStart=/usr/bin/node server/server.js
Environment=PORT=8081
Restart=always
User=vertice

[Install]
WantedBy=multi-user.target
```

### HTTPS no es opcional

Fuera de `localhost`, el navegador solo permite micrófono y compartir pantalla en
contexto seguro. Pon un proxy inverso con TLS delante — el servidor también
acepta certificado directo, vía `HTTPS_KEY` y `HTTPS_CERT`. El proxy debe
reenviar WebSocket; en Nginx:

```nginx
location / {
    proxy_pass http://127.0.0.1:8081;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;

    # Sin esto nginx cierra la conexión tras 60 s sin tráfico, y en una sala
    # quieta el participante "sale y vuelve solo". El servidor manda latido
    # cada 25 s, pero este margen evita pelear con el reloj.
    proxy_read_timeout 300s;
    proxy_send_timeout 300s;
}
```

Entre redes distintas, configura también un TURN (sección
[Producción y redes restringidas](#producción-y-redes-restringidas)); solo STUN
no basta cuando los dos lados están detrás de un NAT restrictivo.

### Variables del servidor

La lista completa y comentada está en [`.env.example`](../../.env.example). Las
principales:

| Variable | Para qué |
| --- | --- |
| `PORT` | Puerto HTTP (por defecto 8081). |
| `HTTPS_KEY` / `HTTPS_CERT` | Servir HTTPS directo, sin proxy. |
| `VERTICE_CLIENT_DIR` | Carpeta del cliente, si no está junto al servidor. |
| `ICE_SERVERS_JSON` | Lista de servidores ICE entregada al navegador (vence a las tres de abajo). |
| `TURN_URL` / `TURN_USER` / `TURN_PASSWORD` | Alternativa simple al JSON. |
| `CLOUDFLARE_TURN_KEY_ID` / `CLOUDFLARE_TURN_API_TOKEN` | Credenciales temporales de TURN de Cloudflare. |
| `DATABASE_URL` | Postgres: activa el modo servidor (cuentas, roles, salas y chat). |
| `VERTICE_AUTH` | `local`/`servidor`: fuerza el modo, incluso con Postgres. |
| `VERTICE_JWT_SEGREDO` | Obligatorio con `DATABASE_URL` (32 caracteres o más). |
| `GOOGLE_CLIENT_ID` | Activa el inicio de sesión con Google (ID token, sin client secret). |
| `VERTICE_DONO` / `VERTICE_CONVIDADOS` | Quién es el Dueño / si un invitado puede entrar. |
| `VERTICE_SENHA_MINIMA`, `VERTICE_ACESSO_MIN`, `VERTICE_REFRESH_DIAS`, `VERTICE_CONVIDADO_HORAS`, `VERTICE_TROCAR_USUARIO_DIAS` | Entrada y duración de las sesiones. |
| `VERTICE_CHAT_DIAS`, `VERTICE_CHAT_MAX_MB`, `VERTICE_CHAT_DADOS`, `VERTICE_CHAT_S3_*` | Retención, límite y dónde quedan los mensajes y adjuntos. |
| `VERTICE_CHAT_PREVIAS` | `0` desactiva la vista previa de enlaces en el chat. |
| `VERTICE_PING_MS` / `VERTICE_RETOMADA_MS` | Latido y tiempo de retomada de la plaza (por defecto: 25 s y 20 s). |
| `VERTICE_ADMIN_PORT` / `VERTICE_ADMIN_SENHA` | Panel de administración (puerto separado, Basic auth). La pestaña **Bots** crea los bots y muestra el token una vez. |
| `VERTICE_DEVELOPER_PORT` / `VERTICE_DEVELOPER_HOST` / `VERTICE_DEVELOPER_HOSTS` | Panel de desarrolladores (puerto separado, mismas cuentas del servidor, solo modo deploy). Los desarrolladores piden acceso; los admins aprueban solicitudes de desarrolladores/apps, descargan y prueban paquetes en sandbox. Panel oficial: https://verticedeveloper.devcesar.com. |
| `VERTICE_LOG_DIAS` | Retención de los logs del panel. |
| `VERTICE_UPDATE_URL` / `VERTICE_UPDATE_TOKEN` | API del sidecar Watchtower y token compartido; habilita el botón y la comprobación de actualización. |
| `VERTICE_IMAGE_TAG` | Etiqueta de imagen que descarga Watchtower (`latest` sigue builds; fija una para reproducir). |
| `VERTICE_GITHUB_TOKEN` / `VERTICE_RELEASES_TTL_MS` | Token/TTL opcionales de la caché `/api/releases` de novedades (evita el límite de GitHub). |
| `VERTICE_OFFICIAL_PROVIDER_URL` / `VERTICE_IS_OFFICIAL_SERVER` | URL base del proveedor oficial (cuenta central, temas oficiales y emisor confiable) y rol de servidor oficial (`1`/`0`; vacío = automático). |
| `VERTICE_CENTRAL_URL` / `VERTICE_OFFICIAL_THEMES_URL` / `VERTICE_CENTRAL_ISSUERS` | Sobrescrituras avanzadas cuando esos servicios viven en orígenes distintos. |
| `VERTICE_NOME` | Nombre mostrado del servidor (también editable en Admin → Servidor → identidad). |

### Levantar con Docker, junto con TURN

Cuando aparece "Sin conexión con fulano. En una red restringida hace falta un
servidor TURN", los dos lados están detrás de NAT y solo STUN no alcanza. La pila
de `docker-compose.yml` ya levanta el servidor y un coturn juntos:

```bash
export VERTICE_HOST=vertice.ejemplo.com   # dirección pública que usan los clientes
export TURN_PASSWORD=una-contraseña-larga
docker compose up -d --build
```

`VERTICE_HOST` es la dirección anunciada a los navegadores como la del TURN:
tiene que ser alcanzable desde fuera de la máquina, y no un nombre interno de
Docker. coturn descubre su propia dirección pública al arrancar; si se equivoca
(nube con varias interfaces), fíjala con `TURN_EXTERNAL_IP`.

En el firewall (y en el grupo de seguridad de la nube, si lo hay), abre
**3478/UDP y TCP** y el rango **49160-49200/UDP**, que es por donde pasan los
medios. Esta es la parte que más se olvida: sin los puertos abiertos coturn sube
sin quejarse y no retransmite nada.

El TURN en `turn:` funciona en una página servida por HTTPS. La regla de
contenido mixto del navegador vale para peticiones de la página, no para el ICE
de WebRTC — no hace falta TLS en el TURN para que el sitio en HTTPS funcione. En
redes que bloquean UDP, el propio 3478/TCP ya sirve de salida.

#### Portainer

En Portainer, usa **Stacks → Add stack → Repository**, apuntando a este
repositorio: el método de repositorio sabe construir la imagen a partir del
`Dockerfile`. En *Environment variables*, indica `VERTICE_HOST` y
`TURN_PASSWORD`. Con el editor de texto (*Web editor*) Portainer no tiene el
código para construir — en ese caso publica la imagen en un registro y cambia el
bloque `build:` por `image: tu-registro/vertice-server:1.1.1`.

Si necesitas importar un archivo `.tar` en **Images**, genéralo con
`bash build.sh`. El script exporta directamente en formato Docker, sin
provenance; el archivo creado por `docker save` puede contener metadatos OCI que
Portainer interpreta como varias imágenes y, por eso, ignora el tag indicado en
la importación.

El servicio del TURN usa `network_mode: host`, que Portainer acepta, pero que no
existe en Docker Desktop de macOS y Windows — allí coturn tiene que correr en una
máquina Linux.

#### Comprobar que TURN funciona

Arrancar sin error no basta: una credencial equivocada, un puerto cerrado o una
dirección externa incorrecta dejan coturn en pie e inútil.

```bash
TURN_URL=turn:$VERTICE_HOST:3478 TURN_USER=vertice TURN_PASSWORD=$TURN_PASSWORD \
  pnpm test:turn
```

Obliga a WebRTC a usar solo retransmisión y falla si no aparece ningún candidato
`relay`. En la interfaz, engranaje → Transmisión muestra si el cliente recibió
TURN o está "solo STUN".

## Servidores en la app de escritorio

La app de escritorio tiene una barra lateral fija. El primer elemento es
**Local** (el servidor embebido); el botón **+** agrega un servidor por URL. Los
servidores agregados aparecen debajo, y seleccionar uno cambia solo el contenido
de la derecha: la barra, la ventana y el servidor seleccionado siguen en su
lugar.

El último servidor seleccionado se recuerda al cerrar y abrir. Si está offline,
sigue seleccionado y el contenido muestra el error con **Intentar de nuevo** y
**Abrir Local**; la barra sigue funcionando. Las instalaciones antiguas que solo
tenían `server` en `config.json` se migran automáticamente: ese servidor pasa a
ser el primer elemento y sigue seleccionado.

La pestaña de la cuenta ya no tiene el campo de dirección del servidor; usa la
barra para agregar, quitar o cambiar de servidor.

`config.json` ahora guarda la lista y la selección:

```json
{
  "selected": "https://vertice.ejemplo.com",
  "servers": [
    {
      "id": "https://vertice.ejemplo.com",
      "url": "https://vertice.ejemplo.com",
      "name": "Vértice",
      "addedAt": 0
    }
  ]
}
```

`selected: null` significa Local. El campo antiguo `server` se mantiene
sincronizado durante una versión para permitir rollback. `--server=` y
`VERTICE_SERVER` siguen teniendo prioridad sobre la selección guardada en
desarrollo.

### Qué va en la URL

Es la misma dirección que abrirías en el navegador para usar Vértice: protocolo,
host y puerto, si no es el predeterminado. La app guarda solo el origen — una
ruta al final se ignora, y una barra sobrante no molesta.

```
https://vertice.ejemplo.com          # detrás de un proxy con TLS
https://vertice.ejemplo.com:8443     # puerto propio
http://192.168.0.10:8081            # servidor en tu red local
```

No hace falta configurar nada de WebSocket: la app deriva `ws://`/`wss://` del
propio origen.

Sobre `http://` en una dirección de red: Chromium solo permite micrófono y
captura de pantalla en contexto seguro, así que una página en `http://192.168.x.x`
normalmente quedaría sin audio. La app de escritorio trata el origen que **tú
configuraste** como seguro para que funcione en la red local — y avisa en el
terminal que la señalización (incluidas las contraseñas de cuenta) va sin
cifrar. Fuera de tu red, usa HTTPS. En el navegador no hay ese escape: sin
HTTPS, sin micrófono.

Un aviso que vale la pena repetir: el puente de captura (pantallas, ventanas y
audio del sistema) está habilitado para el origen que carga la app. Apunta la app
solo a servidores en los que confíes.

## Cuando alguien no oye a nadie

Si **algunos pares** se oyen y otros no, el problema casi siempre es NAT: WebRTC
intenta una conexión directa y, detrás de un NAT restrictivo, no existe. Solo
STUN no lo resuelve — hace falta un TURN, que retransmite los medios (ver
[Producción y redes restringidas](#producción-y-redes-restringidas)).

La app lo muestra: la tarjeta de la persona gana un icono de **desconexión** y un
aviso explica el motivo ("Sin conexión con fulano. En una red restringida hace
falta un servidor TURN"; con TURN configurado, dice que está intentando de
nuevo). En engranaje → Transmisión, la última línea dice si hay TURN configurado
o si está "solo STUN".

Una sala en la que **todos** dejan de oírse a la vez suele ser la señalización
cayendo — mira `proxy_read_timeout` en la sección de HTTPS.

## Probar cliente contra cliente

1. Abre la dirección en dos navegadores o dispositivos.
2. Entra con nombres distintos.
3. En un cliente, crea una sala y copia el código que aparece en el encabezado.
4. En el otro, escribe el código en `código de la sala`.
5. Autoriza el micrófono en los dos clientes y prueba el compartir pantalla.

En la misma red, se puede acceder al servidor por la IP de la máquina que ejecuta
Node, por ejemplo `http://192.168.0.10:8081`. Para micrófono y pantalla en otros
dispositivos, prefiere HTTPS.

Mensajes como `Binding request timed out` de STUN no son un crash de Electron.
Significan que esa interfaz de red no pudo consultar el servidor STUN. En una
misma LAN, los candidatos locales todavía pueden funcionar; entre redes
distintas, configura TURN.

## Funciones

- Entra con un nombre temporal o crea una cuenta local.
- Crea una sala y comparte el código o la invitación.
- Micrófono por WebRTC con `echoCancellation`, `noiseSuppression` y `autoGainControl`.
- Compartir pantalla con selector propio: pantallas o ventanas, con miniaturas
  y elección de calidad.
- Volumen por participante (voz y transmisión separadas), silencio local y volumen general.
- Chat por sala, con adjuntos y mensajes fijados. El icono de chat junto a una
  sala **lee el chat sin entrar**: la sala aparece en el centro — incluso vacía —,
  destacada en la barra lateral, y el chat se abre al lado; si ya estás en una
  llamada, sigue en pie y el encabezado recuerda en qué sala estás. Lo que
  escribes ahí **va a la sala abierta**, no a la llamada en la que estás — y
  volver al chat de tu sala vuelve a escribir en ella.
- Micrófono con ganancia y cancelación de ruido/eco configurables.
- Fuentes servidas por el propio servidor (`client/public/fonts`), sin CDN. El
  único contacto externo del cliente es opcional: el script de Google Identity
  Services, cargado solo cuando la persona abre la pestaña Cuenta (sin
  `GOOGLE_CLIENT_ID`, el botón ni aparece), y la vista previa de enlaces pegados
  en el chat, hecha por el **servidor** (`VERTICE_CHAT_PREVIAS=0` la desactiva).
- Audio del sistema junto con la pantalla en Linux (PipeWire/PulseAudio) y en Windows.
- Señalización WebSocket para usuarios en máquinas distintas.
- **Bots** escritos por ti, con el SDK `@vertice/bot-sdk`: un token por bot en el
  panel de administración, gateway propio en `wss://…/bots/gateway` y las mismas
  reglas de canal que las personas. Un bot no es una cuenta: no aparece en la
  gestión de miembros, no recibe roles y solo ve los canales habilitados en el
  panel. También **entra en la sala de voz como un par más de la malla** (WebRTC,
  audio de verdad) cuando el programa lo pide — el servidor sigue solo
  retransmitiendo señalización — y manda **audio como mensaje de voz** en el
  chat. Los mensajes y la presencia de un bot llevan la insignia **BOT** en
  pantalla. El contrato está en [`server/bots/README.md`](../../server/bots/README.md).

## Producción y redes restringidas

WebRTC intenta una conexión directa con STUN. Para usuarios detrás de un NAT
restrictivo hace falta un TURN — la pila de `docker-compose.yml` ya levanta uno
junto con el servidor, y la receta está en
[Levantar con Docker, junto con TURN](#levantar-con-docker-junto-con-turn).

Para usar un TURN que ya existe, sin la pila, apunta el ICE a él:

```bash
export ICE_SERVERS_JSON='[{"urls":["stun:tu-host:3478","turn:tu-host:3478"],"username":"vertice","credential":"cambia-esta-contraseña"}]'
pnpm start
```

Como alternativa al JSON, el servidor arma la configuración automáticamente:

```bash
export TURN_URL='turn:tu-host:3478'
export TURN_USER='vertice'
export TURN_PASSWORD='cambia-esta-contraseña'
pnpm start
```

El navegador recibe esas credenciales solo para negociar la conexión WebRTC. En
producción, prefiere credenciales TURN temporales y usa `turns:` con TLS cuando
el servidor esté configurado para ello.

Para HTTPS, define `HTTPS_KEY` y `HTTPS_CERT` como en `.env.example`. En
producción, usa un certificado válido, base de datos para cuentas/salas y
credenciales TURN temporales en vez de una contraseña fija.

Los detalles de cómo se captura el audio del sistema en cada plataforma están en
[Audio del sistema](#audio-del-sistema).

## Cuentas y roles (modo servidor)

El modo se decide al arrancar:

- **sin `DATABASE_URL`** → modo local: cuentas en `contas-locais.json`, sin JWT y sin roles.
  Es la app de escritorio y el servidor independiente, con el comportamiento de
  siempre. Se puede **crear cuenta** en la pestaña **Cuenta** de la app (nombre,
  contraseña y confirmación); esa cuenta organiza los grupos en modo local — el
  invitado solo mira.
- **con `DATABASE_URL`** → modo servidor: cuentas en Postgres, access JWT de 15
  minutos, refresh rotativo de 30 días, inicio de sesión con Google y roles.
- `VERTICE_AUTH=local` desactiva los roles incluso con Postgres;
  `VERTICE_AUTH=servidor` los activa incluso en SQLite. La app de escritorio
  siempre pasa `auth: "local"`.

En modo servidor, la **primera cuenta registrada se vuelve Dueño** (o la cuenta
indicada en `VERTICE_DONO`, al entrar). El Dueño está por encima de todos los
roles, no se puede editar y es quien crea los roles iniciales:

| Rol | Permisos |
| --- | --- |
| Administrador | `administrador` (todo, menos el Dueño) |
| Moderador | `moderar_chat`, `gerenciar_efeitos` |
| Miembro | ninguno (lo predeterminado para toda cuenta nueva) |

Además de los permisos de rol, **cada sala tiene los suyos**, al estilo Discord:
`acessar` y `conversar`, con excepción para `@todos`, para un rol o para una
cuenta. La sala nace abierta; la excepción de cuenta vence a la de rol y, entre
roles, "permitir" vence a "negar". El Dueño y el Administrador no son bloqueados
por excepción de sala, y quien creó la sala nunca pierde su propio acceso. El
**invitado** no tiene rol, así que solo entra donde `@all` deja — una sala
cerrada para `@todos` desaparece de su lista. El engranaje junto a la sala abre
el editor, para quien creó la sala o tiene `gerenciar_salas`.

**Los grupos también tienen permisos** — las mismas claves, con los mismos
objetivos. El engranaje en el encabezado del grupo abre el editor (solo
Dueño/Administrador, que es quien organiza los grupos): lo que se decide allí
vale para las salas que **elijan heredar**. La herencia es una **opción aparte de
cada sala**, en la misma pantalla de permisos de ella, y es **reversible**: el
interruptor "Heredar los permisos de *grupo*" se activa y desactiva cuando
quieras. Cuando está activo, valen las dos capas — la excepción **de la sala vence
a la del grupo**, clave por clave, y lo que la sala no dice queda con lo del grupo
(la fila muestra "Del grupo: negar" cuando es el caso). Una sala que no está en
ningún grupo no tiene qué heredar y la pantalla lo avisa. Activar la herencia (o
cambiar el grupo) vale al instante: quien perdió el acceso sale de la sala y la
sala desaparece de su lista.

**El nombre de exhibición y el nombre de usuario son cosas distintas.** El
**login** (`nombre de usuario`) es lo que se escribe para entrar; el **nombre de
exhibición** (el nick) es lo que ven los demás. Los dos están en la pestaña
**Cuenta**, con la sesión abierta:

- **Nombre de exhibición**: 2 a 20 caracteres, con letras (el acento vale),
  números, espacio, punto, guion o guion bajo. Es el que aparece en el **chat**,
  en la lista de **quién ve** el canal (junto al `@login`, cuando es otro) y en
  los nombres de la llamada. Se puede cambiar cuantas veces quieras — el
  historial del chat guarda el nombre de quien escribió en ese momento, así que
  los mensajes antiguos mantienen el nick antiguo, pero siguen siendo de quien
  escribió (el servidor guarda la cuenta, no el nombre).
- **Nombre de usuario (login)**: cambia **cada `VERTICE_TROCAR_USUARIO_DIAS`
  días** (por defecto **30**; `0` libera el cambio en cualquier momento). Quien
  nunca lo cambió puede elegir una vez, sin esperar. El cambio pide la
  **contraseña actual** — una cuenta solo-Google, que no tiene contraseña, cambia
  directo — y la pantalla muestra la fecha del próximo cambio. Renombrar no
  tumba la sesión: solo desaparece el nombre antiguo.
- Los dos nombres son **únicos**, y uno no puede repetir al otro: `@nombre` en el
  chat tiene que apuntar a una sola persona, y nadie se hace pasar por un rol. Un
  nick también reserva el nombre para invitados (un visitante no puede usar el
  nick de una cuenta).
- **Menciones**: escribir `@` en el compositor abre la lista de quienes ven el
  canal, filtrando por nick y por login (sin acento, sin mayúsculas). La lista
  muestra el **nombre de exhibición** y, al lado, el `@login` — y es el
  **`@login`** el que entra en el texto: sin espacio, único y estable (cambiar el
  nick no rompe ninguna mención). ↑↓ eligen, Enter o Tab completan, Esc cierra, y
  hacer clic también completa. En el historial, toda mención a alguien del canal
  aparece **en verde**; cuando es **contigo**, el `@` queda en verde lleno y el
  mensaje entero gana el borde verde. **Quien fue marcado recibe el aviso donde
  esté** — en otra sala, en una llamada de voz, sin ninguna sala, solo con la app
  abierta —, siempre que esté online y vea el canal donde se escribió el mensaje
  (avisar a quien no puede leer la sala sería avisarle de algo que no abre). Vale
  tanto por `@login` como por `@nombre de exhibición`, y `email@ana.com` no
  cuenta como mención.

**Añadir un efecto** exige `adicionar_efeitos` (el Dueño siempre puede): sin
ella, el POST `/efeitos` responde 403 y el "+ Nuevo" ni aparece. Quien tiene
`gerenciar_efeitos` sigue pudiendo borrar los de los demás.

### Salas

Con base de datos, las salas quedan en la tabla `salas` (Postgres o SQLite):
**nombre**, código, contraseña (hash scrypt), dueño, permisos y modo temporal.
Las tres predeterminadas — Pátio, Estúdio y Varanda — son permanentes y no se
pueden borrar.

- **Crear**: "Nueva sala" pide el **nombre**, el **tipo** (voz o texto), un
  **código** opcional (sin él, el servidor arma uno a partir del nombre) y la
  contraseña, si quieres cerrarla. La sala de voz se crea ya contigo dentro.
- **El tipo texto es canal, no llamada**: abrir la sala muestra el chat en el
  centro para **leer y escribir**, con el mismo historial y los mismos permisos
  de la sala (`acessar`/`conversar`) — sin volverse miembro y sin tocar el
  micrófono. Se puede seguir en una sala de voz (o fuera de ella) mientras se
  conversa en el canal; cuando hay una llamada, sus controles siguen en el pie y
  la **×** del panel vuelve al escenario. No existe "entrar" a una sala de texto
  por código: la invitación es que la sala aparezca en la lista (permiso
  `acessar`).
- **Quién la ve**: el punto en la esquina de la sala de texto — y la pestaña
  **Personas** del chat, dentro de una sala de voz — lista todas las cuentas con
  `acessar` en ese canal y los invitados conectados, con quien está **online**
  arriba y la etiqueta de rol de cada uno. La lista viene lista del servidor y se
  actualiza sola cuando alguien entra, sale o se cae; en modo local valen las
  cuentas en memoria y los invitados.
- **Lista**: las salas quedan en **grupos personalizados**, como en Discord —
  voz y texto pueden compartir el mismo grupo. Quien organiza el servidor es el
  **Dueño o un Administrador**: "+ Nuevo grupo" crea, ✎ renombra y ✕ elimina
  (eliminar no borra la sala: va a **Sin grupo**), y el asa (⠿) arrastra para
  reordenar o cambiar de grupo — incluso a un grupo vacío, que muestra "Arrastra
  una sala aquí". El asa del **encabezado del grupo** arrastra la categoría
  entera, con las salas dentro (↑↓ en el teclado también funciona), y el
  engranaje de al lado abre los permisos del grupo. Todo el mundo ve los mismos
  grupos; plegar un grupo es preferencia de quien mira (▾), y una sala creada
  después aparece en "Sin grupo" hasta que se arrastre. En **modo local** (sin
  roles) quien organiza es la **cuenta creada en la app** (pestaña Cuenta) — el
  invitado solo mira, como en el servidor. El layout queda en la base de datos
  del servidor (en modo local, mientras esté en marcha).
- **Temporal**: marcando la opción, una sala de voz desaparece cuando sale la
  última persona (y su chat con ella). Sin marcar, queda en la lista aunque esté
  vacía. Una sala de texto nunca es temporal: queda hasta que se borre.
- **Borrar**: engranaje de la sala → **Borrar sala** (Dueño, Administrador,
  `gerenciar_salas` o quien la creó). El historial del chat va con ella.
- **Invitado** crea siempre sala de voz temporal y **no** crea sala de texto (sin
  cuenta no habría cómo borrarla). En **modo local** la sala de texto vale
  mientras el servidor esté en marcha, ya que no hay base de datos.

La jerarquía es por posición: solo se gestionan roles/miembros por debajo del
propio rol, y nadie concede un permiso que no tiene. El gestor está en engranaje
→ **Roles del servidor**; las etiquetas aparecen en la barra lateral y el cambio
vale al instante para quien está conectado.

**Inicio de sesión con Google** usa ID token (Google Identity Services): solo
exige `GOOGLE_CLIENT_ID`, sin client secret. El script de Google se carga solo
cuando la persona abre la pestaña Cuenta; sin red avisa y la contraseña sigue
valiendo. Autoriza el origen de la app (`https://tu-host` y
`http://localhost:8081`) en Google Cloud Console.

**Invitado** recibe un JWT sin cuenta y sin roles (`VERTICE_CONVIDADOS=0` lo
desactiva). **Rutas**: `/chat/arquivos` y `/efeitos` (POST) exigen
`Authorization: Bearer <access JWT>`; un `/api` desconocido devuelve 404 JSON; la
descarga del chat usa URL firmada y el audio de los efectos es público por UUID.
El panel de administración sigue en Basic auth, en el puerto separado.

El refresh queda en el almacenamiento local del cliente (para "mantener la
sesión") y el access JWT solo en memoria. Sirve la app por HTTPS: el refresh
viaja en el inicio de sesión y es lo que permite volver sin escribir la
contraseña.

```bash
VERTICE_JWT_SEGREDO="32-caracteres-o-mas"   # obligatorio con DATABASE_URL
GOOGLE_CLIENT_ID="...apps.googleusercontent.com"
VERTICE_DONO=tu_usuario
```
