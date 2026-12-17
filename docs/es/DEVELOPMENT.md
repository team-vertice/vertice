# Guía de desarrollo de Vértice

**Português:** [DEVELOPMENT.md](../pt/DEVELOPMENT.md) · **English:** [DEVELOPMENT.md](../en/DEVELOPMENT.md) · **Español:** este archivo

Para quien vaya a tocar el código: qué existe, por qué está como está y dónde
están las trampas. El [README](README.md) cubre el uso y el alojamiento; esto es
la parte de dentro.

Lee [Trampas aprendidas a la fuerza](#trampas-aprendidas-a-la-fuerza) antes de
tocar audio o vídeo. Casi todas se escribieron después de un bug en producción.

---

## Las cuatro partes

```
client/     front-end React + TypeScript (Vite). Build en client/dist.
server/     server.js — señalización WebSocket y entrega de estáticos.
desktop/    Electron: ventana, captura de pantalla, audio del sistema, configuración.
scripts/    pruebas de extremo a extremo y utilidades.
```

El cliente es **el mismo** en el navegador y en la app de escritorio. La
diferencia es un puente (`desktop/preload.cjs`) que, cuando existe, habilita el
selector de pantalla propio y la captura de audio del sistema. Sin él, el
cliente cae en el selector nativo del navegador. Por eso existe
`lib/desktop/bridge.ts`: toda decisión de "¿estoy en el escritorio o en el
navegador?" pasa por `obterPonte()`.

### Dentro del cliente

Organización con el patrón Bulletproof React:

```
app/         composición de la pantalla y clases del <body>
features/    auth, rooms, call, chat, audio, roles, effects, screenshare,
             notifications, shortcuts, downloads, window
components/  piezas base (modal, aviso, slider, botón, icono)
stores/      estado de la interfaz (Zustand): call, audio, streaming, chat,
             people, groups, roles, roomPermissions, shortcuts, identity
lib/         lo que no es interfaz — y es la mayor parte
config/      números y claves de almacenamiento, en un solo lugar
hooks/       piezas de comportamiento reutilizables (atajos, panel flotante,
             ventana en foco, quién habla)
testing/     superficie de inspección para las pruebas (solo con ?teste=1)
```

**`lib/runtime/` es el centro.** Es el único módulo que conoce señalización,
WebRTC y audio a la vez. Las features llaman a sus acciones y leen las stores;
ninguna habla con WebRTC directamente. Si necesitas una acción nueva que cruce
capas, nace ahí. (`lib/runtime.ts` es solo una reexportación de una línea para
ese directorio.)

Las stores guardan **solo lo que provoca un render**. Nivel de micrófono,
ganancia de nodos de audio y similares se leen por muestreo
(`features/audio/useMicrophoneLevel.ts`, `hooks/useSpeaking.ts`), nunca se
guardan en la store — si no, la sala entera renderizaría diez veces por segundo.

---

**En producción**, lo que importa es el ICE: sin TURN, dos redes restrictivas no
se alcanzan (`ICE_SERVERS_JSON` o `TURN_URL`/`TURN_USER`/`TURN_PASSWORD`;
`CLOUDFLARE_TURN_KEY_ID` + `CLOUDFLARE_TURN_API_TOKEN` para credenciales
temporales). **El servidor no tiene puerto de medios**: solo señaliza, y los
medios van de navegador a navegador — en Docker, solo coturn usa
`network_mode: host`, porque es quien necesita los puertos UDP.

## El protocolo

WebSocket, JSON, un mensaje por frame. Los tipos están en
`client/src/types/signaling.ts` y son la documentación viva — el servidor es
JavaScript y no los comparte, así que **los dos lados tienen que avanzar juntos a
mano**. La matriz que garantiza cobertura (todo mensaje y toda ruta tienen
política) está en `server/accounts/policies.js`.

### Handshake

Toda conexión empieza así, y nada más ocurre antes:

```
servidor → { type: "vertice", protocolo, versao }    primer mensaje, siempre
cliente  → { type: "cliente", protocolo, versao }
servidor → session, ice-config, rooms               solo después de esto
```

Protocolos distintos se rechazan en ambos lados con `incompativel`, diciendo las
dos versiones. El número de protocolo está en `shared/version.js` (`PROTOCOL`) y
lo importan cliente, servidor y escritorio; sube cuando un cambio rompe la
conversación. Cliente/Electron toman la versión del `package.json` raíz; el
servidor empaquetado usa `server/package.json` (ambos suben juntos en el
release). `minimumVersion` en los package.json es el cliente más antiguo aceptado.

Es este handshake el que valida la dirección en la pantalla de configuración:
responder a una petición no prueba nada (cualquier sitio responde); hablar el
protocolo sí.

### Mensajes

La lista completa con política de acceso es `MENSAGENS`, en
`server/accounts/policies.js` — un mensaje nuevo fuera de ahí se rechaza y rompe
`policies.test.js`. Por familia:

| Familia | Cliente → servidor | Servidor → cliente |
| --- | --- | --- |
| Handshake y medición | `cliente`, `eco`, `pong` | `vertice`, `incompativel`, `session`, `ice-config`, `eco`, `ping` |
| Entrada y sesión | `register`, `login`, `guest`, `login:google`, `google:desafio`, `autenticar`, `renovar`, `logout`, `retomar` | `auth`, `auth-error`, `authenticated`, `deslogado`, `sessao-expirada`, `google:desafio`, `retomado`, `retomada-falhou` |
| Identidad de la cuenta | `conta:exibicao`, `conta:usuario` | `conta:perfil`, `conta:erro` (con `origem`) |
| Roles y miembros | `cargo:listar/criar/editar/remover/reordenar`, `membro:listar/cargos/atribuir/retirar` | `cargo:lista`, `cargo:criado`, `cargo:atualizado`, `cargo:removido`, `membro:lista`, `membro:atualizado` |
| Salas y llamada | `create-room`, `join-room`, `leave-room`, `presence`, `signal`, `shake` | `rooms`, `room-created`, `room-joined`, `senha-necessaria`, `acesso-negado`, `acesso-removido`, `sala-apagada`, `peer-joined`, `peer-updated`, `peer-left`, `shake`, `signal` |
| Permisos y grupos | `sala:permissoes`, `sala:permissao`, `sala:herdar`, `sala:grupo:permissoes`, `sala:grupo:permissao`, `sala:grupos`, `sala:grupos:salvar`, `sala:pessoas`, `sala:abrir`, `sala:apagar` | `sala:permissoes`, `sala:grupo:permissoes`, `sala:pessoas`, `sala:grupos`, `sala:erro`, `sala-aberta` |
| Chat | `chat:historico`, `chat:espiar`, `chat:parar-de-espiar`, `chat:enviar`, `chat:fixar`, `chat:apagar` | `chat:historico`, `chat:mensagem`, `chat:mencao`, `chat:fixacao`, `chat:excluida`, `chat:previa`, `chat:removidas`, `chat:erro` |
| Efectos | `efeito:listar`, `efeito:tocar`, `efeito:remover` | `efeito:lista`, `efeito:novo`, `efeito:removido`, `efeito:tocou` |
| Genéricos | — | `error`, `incompativel` |

### Caída de conexión

Que la señalización caiga **no** tumba la llamada: las conexiones de medios son
entre navegadores (`RTCPeerConnection` por par, en `lib/webrtc/peers.ts`) y
siguen en pie sin el WebSocket. El servidor guarda la plaza durante
`VERTICE_RETOMADA_MS` (20 s por defecto) y el cliente intenta `retomar` con el
token. Nadie en la sala ve una salida ni una entrada. Si la retomada falla, el
cliente entra de nuevo por el camino normal — y por eso guarda la contraseña de
la sala en memoria durante la sesión.

---

## Idioma

La interfaz se traduce con `i18next`/`react-i18next`. Los catálogos están en
`shared/i18n/locales/{pt,en,es}/common.json` y los comparten el cliente y el
panel de administración. `client/src/i18n/index.ts` resuelve el idioma en este
orden: `?lang=`, la preferencia de la cuenta (`perfil.idioma`), el
almacenamiento del navegador (`vertice-idioma`), `window.__VERTICE_IDIOMA__`
(servido por `/config.js` desde `VERTICE_IDIOMA`), el idioma del navegador/SO y,
por último, `pt`.

La preferencia de la cuenta viaja en `conta:idioma` y vuelve en
`perfil.idioma`; la columna `accounts.language` la guarda. Los invitados solo
tienen el almacenamiento local. El servidor sigue emitiendo los mensajes de
protocolo en portugués — los clientes antiguos y los bots dependen de ellos — y
`client/src/lib/serverMessages.ts` traduce los mensajes conocidos a claves
del catálogo. El panel de administración tiene su propio catálogo y guarda la
elección en `vertice-admin-idioma`; el proceso principal del escritorio usa
`desktop/i18n.js` y sigue `VERTICE_IDIOMA`, después el locale del SO y, por
último, `pt`.

## Audio: el mapa

La parte más difícil del proyecto. Los módulos principales de `lib/audio/`:

**`graph.ts`** — un único `AudioContext` para todo lo que la app reproduce. Único
a propósito: el medidor de la protección tiene que escuchar la MISMA salida que
va a los altavoces, y nodos de contextos distintos ni se conectan. Cada
participante tiene dos canales (`voz` y `transmissao`), cada uno con su nodo de
ganancia — así funciona el volumen por persona.

**`microphone.ts`** — captura → ganancia → puerta de sensibilidad → destino. La
ganancia va antes de la puerta, y el medidor lee después de la ganancia: el nivel
que ves es el mismo que decide abrir o cerrar.

**Micrófono × llamada** — `mudo` en `stores/audio.ts` es la *preferencia* de la
persona y nace `false` (sin silenciar). `sairDaSala` cierra la captura pero
mantiene la preferencia; al entrar, `room-joined` llama a
`aplicarMicrofoneNaSala()` (`lib/runtime/audio.ts`), que reabre la captura cuando
está sin silenciar y, si falta permiso, avisa y marca silenciado — sin eso, quien
salía sin silenciar volvía con el icono abierto y sin ninguna pista. Fuera de una
sala, `alternarMicrofone` solo cambia la preferencia: nada de retener el
micrófono (ni pedir permiso) sin estar hablando con alguien.

**`protection.ts`** — el mix-minus: resta del audio capturado lo que la propia app
está reproduciendo (con `echoEstimator.ts` midiendo la latencia). Es lo que
evita el eco en Windows sin el helper nativo y en Linux sin `pw-link`.

**`speech.ts`** — decide cuándo se enciende el borde de "hablando", a partir del
audio que ya llega (nadie anuncia "estoy hablando" por la red).

### Audio del sistema: dos mundos

**Linux** — `desktop/system-audio.js` crea una fuente virtual y enlaza en ella,
con `pw-link`, **solo las aplicaciones que no son Vértice**. El audio de la app
nunca se captura. Es exclusión en el origen, y es el mejor camino: nada que
cancelar después.

`desktop/audio-capture.js` selecciona el backend por plataforma. El proceso
principal usa solo la misma interfaz (`start`, `stop`, disponibilidad y
diagnóstico) para ambos; Linux se queda en `system-audio.js` y el código de
Windows vive en `windows-system-audio.js`.

**Windows** — `desktop/process-loopback.cs` usa WASAPI process-loopback en modo
`EXCLUDE_TARGET_PROCESS_TREE`, excluyendo el proceso de Electron y sus hijos en
el origen. El audio de las demás aplicaciones sigue entero; no hay ducking ni
mix-minus en esa ruta. Requiere Windows 10 build 20348 o posterior. El helper se
compila con `pnpm build:process-loopback` y se empaqueta fuera del `asar`.

Si la captura nativa no está disponible (build antiguo o helper ausente), el
camino es `loopback-cancel`: Electron entrega `audio: "loopback"` y el
**mix-minus** (`client/public/mix-minus.js`, vía `lib/audio/protection.ts`) resta el
sonido de la propia app — sin bajar los demás sonidos. Quien decide es
`lib/runtime/streaming.ts`, y el aviso en pantalla dice qué modo entró.

La **puerta** (cerrar el audio compartido mientras la app emite sonido) queda
restringida a **Linux sin `pw-link`**, el único caso de captura que no excluye ni
cancela. Engranaje → Transmisión muestra qué modo está activo.

---

## Pruebas

Tres capas, con propósitos distintos.

### Unidad — `pnpm test:unit`

Vitest + Testing Library, junto al código (`*.test.ts[x]`). Cubren reglas puras y
comportamiento de componentes. Rápidas: corren en segundos.

### Servidor — `pnpm test:server` y `pnpm test:admin`

`node --test` directamente en los módulos: unidad de regla pura (roles, permisos,
herencia, identidad, markdown del chat…) y archivos `*.integration.test.js` que
levantan el servidor real con `VERTICE_AUTH=servidor` y hablan WebSocket como un
cliente. Usan SQLite en memoria y puertos falsos; ninguno abre ventana.

### Extremo a extremo — `pnpm test:e2e`

Abren **ventanas de Electron de verdad**, con audio de verdad. Necesitan sesión
gráfica (`xvfb-run -a pnpm test` en CI) y PipeWire/PulseAudio con `paplay`.

| Prueba | Lo que demuestra |
| --- | --- |
| `test:signaling` | salas, presencia, autenticación, handshake |
| `node scripts/test-rooms.mjs` | salas con contraseña, por la interfaz, con dos clientes |
| `node scripts/test-heartbeat.mjs` | el canal sobrevive a proxies silenciosos |
| `node scripts/test-reconnect.mjs` | una caída de la señalización no tumba la llamada |
| `test:sons` | cada aviso sonoro sale por la salida de la app |
| `test:setup` | la pantalla de configuración rechaza direcciones inválidas y sitios cualquiera |
| `test:hosted` | app de escritorio como cliente de un servidor externo |
| `test:deeplink` | enlaces `vertice://`, salas VPN e invitaciones |
| `test:audio` | el audio del sistema llega a la app con señal |
| `test:echo` (`test:echo:gate`) | el propio sonido no va con la transmisión |
| `test:return` (`test:return:gate`) | la voz de quien escucha no vuelve en la transmisión |
| `node scripts/test-voice.mjs` | calidad de voz: claridad, continuidad, ganancia |
| `node scripts/test-speech.mjs` | la marca de "hablando" se enciende y apaga con la voz |
| `test:call` | el segundo participante oye y ve al primero |
| `node scripts/test-effects.mjs` | el panel de efectos: crear, reproducir, quitar (con el audio llegando) |
| `test:chat` | chat por sala entre dos clientes: enviar, adjuntar imagen y fijar |
| `node scripts/test-groups.mjs` | cuatro personas en dos salas (guion antiguo, de la era del SFU — ver Pendientes) |
| `test:controls` | volúmenes, micrófono, sordera, calidad, modos, vista previa |
| `test:theme-local` | biblioteca de temas local, publicación y entrega de medios |
| `node scripts/test-sweep.mjs` | abre pantalla por pantalla y falla si alguna lanza un error |
| `test:mobile` | encaje de la interfaz en pantalla de teléfono |
| `test:turn` | el TURN retransmite de verdad (se omite sin `TURN_URL`) |

Ejecuta `pnpm test:desktop` para las pruebas del shell/proceso principal de
Electron. Algunos scripts (`test-rooms.mjs`, `test-heartbeat.mjs`,
`test-reconnect.mjs`, `test-effects.mjs`, `test-voice.mjs`, `test-speech.mjs`,
`test-sweep.mjs`) los lanza directamente `pnpm test:e2e`, sin alias en package.

### Cómo las pruebas dirigen la app

El cliente publica una superficie de inspección **solo** cuando la página se abre
con `?teste=1` (`client/src/testing/exposure.ts`). Quien activa la flag es el
arnés — `desktop/electron-main.js` cuando hay `VERTICE_TEST_SCRIPT`, y
`scripts/listener/main.cjs`. En uso normal nada de eso existe en `window`.

La superficie da:

- `state` — sala, participantes, silenciado, sordera, calidad, modo, micrófono,
  estado de la conexión, transmisiones…
- `ui` — `clicar`, `definir`, `marcar`, `texto`, `existe`, `elemento`
  (disparando los eventos que React escucha)
- `playback`, `duck`, `mixMinus` — nodos e informes de audio
- `share` — si la captura del sistema ya excluye la propia app
- `acoes` — `falarTom`, `definirVolumeDoTom`, `alternarSurdez` y similares
- `avisos` — reproducir e inspeccionar avisos sonoros
- `trilhasEnviadas()` — lo que este cliente está enviando de verdad a cada par

**Escribir una prueba nueva**: un guion en `scripts/drive-*.js` (corre dentro de
la página, devuelve un objeto) y un arnés en `scripts/test-*.mjs` (levanta los
procesos, lee `RESULTADO` y verifica). Para dos clientes, el segundo viene de
`scripts/listener/`, que es el camino "navegador" — sin el puente del escritorio.

Dos hábitos que salieron de errores cometidos aquí:

1. **Limpia el `--user-data-dir` en cada ejecución.** Una preferencia dejada por
   una ejecución anterior ya hizo pasar una prueba sin ejercitar nada.
2. **Rompe el código a propósito y mira fallar la prueba.** Una prueba que nunca
   falló no demuestra nada — dos pruebas de esta suite pasaban con el bug
   presente antes de corregirlas.

---

## Trampas aprendidas a la fuerza

Cada una costó un bug en producción. Están aquí para que no vuelvan.

### El `<video>` remoto necesita `muted`

El flujo remoto trae las pistas de audio junto con la imagen. Un `<video>` sin
`muted` reproduce ese audio **en paralelo** con el grafo — sonido duplicado, y la
copia se escapa del volumen por persona, del volumen general y de la sordera, que
solo actúan en el grafo. Guardado por una prueba en
`features/call/RemoteVideo.test.tsx`.

### Una pista silenciada no tumba el panel

Una pista de vídeo remota queda muda cuando el codificador pausa, y pausa
siempre que la pantalla compartida está **quieta**. Quitar el panel ahí hace que
la transmisión desaparezca y vuelva sola. La regla está aislada en
`lib/webrtc/stage.ts`: muda solo impide que nazca el panel, nunca lo tumba.

### `confiavel` no es `reducao_dB`

El mix-minus publica los dos. `confiavel` solo dice que el estimador aceptó una
ganancia varias veces seguidas; `reducao_dB` mide energía que entró contra
energía que salió. Ya apareció `confiavel: true` con `reducao_dB: 0` — convergió
sin cancelar nada. **Decide por la reducción medida.**

### Opus: las dos m-lines comparten el payload 111

Voz y transmisión van en el mismo grupo BUNDLE y el navegador exige parámetros
**idénticos** para un payload ahí; divergir tumba la negociación con
`codec collision for payload_type` y degrada los dos canales a la vez. Por eso
`lib/webrtc/sdp.ts` (`ajustarSdpDoAudio`, llamado desde `peers.ts` en la oferta y
en la respuesta) escribe estéreo y tasa en **todas** las m-lines de audio, no
solo en la de la transmisión. El límite fino de banda por pista sigue siendo
`setParameters`. Quien toque ese archivo tiene que recordarlo: la prueba
(`sdp.test.ts`) cubre justamente el caso de que las dos m-lines queden iguales.

### El `AudioContext` nace con el primer sonido

La tasa de muestreo se fija en la creación. Crearlo al abrir la app lo ata a la
tasa del dispositivo que esté activo en ese instante; si la persona cambia de
auriculares después, todo pasa a remuestrearse y suena metálico.

### Unidades del control de sensibilidad

El control va de 0 a 30; el umbral de la puerta es **amplitud de 0 a 1**. Pasar
el valor crudo cierra el micrófono para siempre. La store convierte y migra
valores antiguos guardados mal.

### La hoja de estilo es la original

El aspecto viene de la app anterior a React y **depende de los nombres de clase
antiguos** y de clases en el `<body>` (`in-room`, `tem-transmissao`, `view-*`,
`em-tela-cheia`), que `app/useBodyClasses.ts` mantiene. Cambiar un nombre de
clase por otro "más bonito" borra el estilo en silencio — así estuvo el aviso
flotante como texto suelto en el pie durante semanas.

### Los paneles flotantes se posicionan en JS

`.floating-panel` es `position: fixed` sin coordenadas en la hoja: quien lo
posiciona es `hooks/useFloatingPanel.ts`. Renderizar uno sin él lo deja fuera
de la pantalla.

### Hay dos `package.json`, y los dos están versionados

El de la raíz (scripts, devDependencies, versión de la app) y el de `server/`
(solo lo que instala el alojamiento: `ws`, `kysely`, `pg`, `minio`, `jose`, Node
22.5+). Se desincronizan fácilmente, así que **la versión sube en los dos
juntos** — es el primer paso de [Publicar una versión](#publicar-una-versión). El
`package.json` de la raíz ya se guardó truncado una vez, llevándose los scripts y
las devDependencies (la recuperación vino de `pnpm-lock.yaml`); hoy está en git,
y vale la pena revisar su `git diff` antes de commitear.

---

## Cuentas, JWT y roles (modo servidor)

El modo se resuelve una vez en `server/config/accounts.js`:

- `DATABASE_URL` presente → **servidor**: cuentas en Postgres, JWT, Google,
  invitado y roles. `VERTICE_AUTH=local` lo apaga; `VERTICE_AUTH=servidor` lo
  enciende incluso en SQLite. El escritorio pasa `auth: "local"` y nunca lo
  enciende solo.
- sin `DATABASE_URL` → **local**: cuentas en `contas-locais.json` (contraseña
  con hash), sin JWT y sin roles. La máquina que aloja el servidor (loopback o una IP local)
  administra las demás. Es el comportamiento histórico y no debe cambiar.

El módulo `server/accounts/` recibe del servidor solo el puerto `conexoes`
(`enviar`, `todos`, `aoDeslogar`, `aoTrocarNome`, `anunciarSalas`,
`anunciarSalasPara`) y devuelve `aoMensagem`, `pode`, `socketPorAcesso`,
`cargoPrincipalDe`, `perfisDasContas` y `membrosPublicos`. `server.js` no conoce
las reglas de roles; el chat y los efectos reciben
`podeAcessar`/`podeConversar`/`podeModerar`/`podeFixar` como funciones, sin
importar el módulo.

- **Access JWT** HS256 (15 min) + **refresh opaco rotativo** (30 días); el refresh
  se guarda solo como SHA-256 y reutilizarlo revoca la sesión. `tv` en la cuenta
  invalida todos los access tokens.
- **Google**: ID token de GIS verificado contra el JWKS, con nonce de un solo uso
  atado al socket; no hay `client_secret`.
- **Invitado**: JWT sin cuenta y sin roles (`VERTICE_CONVIDADOS=0` lo apaga).
- **Roles**: posiciones + permisos; solo se gestiona por debajo del propio rol y
  nadie concede lo que no tiene. El Dueño es implícito e inmutable.
- **Crear cuenta en modo local**: el formulario de la pestaña Cuenta
  (`LoginModal`) compara las dos contraseñas antes de enviar, y el campo de
  confirmación aparece en los dos modos — antes solo existía en modo servidor y,
  sin él, "Crear cuenta" en modo local siempre se rechazaba con "Las contraseñas
  no coinciden".
- **Permisos por sala** (`server/accounts/room-permissions.js`, módulo puro):
  `acessar` y `conversar`, con excepciones por `@all`, rol o cuenta. Orden:
  predeterminado → `@all` → roles (permitir vence a negar) → cuenta.
  Dueño/Administrador pasan por encima, y quien creó la sala mantiene el acceso a
  su propia sala. `server.js` resuelve y entrega al chat y a los efectos por el
  puerto `portaDasSalas` (`podeAcessar`/`podeConversar`), así que ningún módulo
  importa roles.
- **Permisos de grupo y herencia** (`server/rooms/inheritance.js`, módulo puro): el
  grupo guarda el mismo mapa de excepciones (dentro del layout JSON, limpiado por
  `limparLayout`), y cada sala tiene la opción `herda_grupo` (columna de la tabla
  `salas`, migración `004_salas_herda_grupo`). `permissoesDaSala(room)` en
  `server.js` es el único lugar que resuelve la capa: sin herencia valen solo las
  excepciones de la sala; con herencia, las del grupo entran **por debajo** y la
  sala vence clave por clave. Todo lo que decide acceso pasa por ahí — lista,
  entrada, chat, efectos y la lista de quien ve el canal. Mensajes:
  `sala:grupo:permissoes` (lectura) y `sala:grupo:permissao` (escritura), ambos
  solo para quien organiza grupos, y `sala:herdar { code, herdar }` para el
  interruptor de la sala (quien gestiona la sala). Cambiar cualquiera de las capas
  recalcula la lista y saca a quien perdió el acceso
  (`expulsarQuemPerdeuAcesso`). Las excepciones del grupo solo viajan a
  Dueño/Administrador en `sala:grupos`; para los demás, el grupo va sin ellas.
- **Añadir efectos** es permiso de rol (`adicionar_efeitos`): sin él, el POST
  `/efeitos` responde 403 y el panel esconde el botón.
- **Salas** (`server/rooms/`): tabla `salas`, con migraciones propias. En modo
  servidor `server.js` carga todo al arrancar **antes del chat** (la limpieza de
  huérfanos usa `salasExistentes()`) y guarda nombre, tipo (`voz`/`texto`),
  contraseña (scrypt en base64), dueño, permisos y `temporaria`. `sala:apagar`
  quita de la memoria, de la base y el chat, avisando a quien está dentro con
  `sala-apagada`. Una sala temporal que quedó en la base (una caída con gente
  dentro) se descarta al arrancar: una sala temporal solo existe mientras tiene
  gente. Sin base (escritorio), las salas viven en memoria y toda sala creada es
  temporal; un invitado también crea solo temporales, porque no habría cómo
  administrarlas después.
- **Sala de texto**: es canal, no llamada. `sala:abrir { code, password }`
  comprueba `acessar` y la contraseña y llama a `chat.abrirLeitura` (el mismo
  mecanismo de `chat:espiar`, con la contraseña ya validada); la respuesta
  `sala-aberta` abre `TextRoom` en el centro. Nadie se vuelve miembro,
  `room-joined` no ocurre y `join-room` en una sala de texto se rechaza — quien
  ya está en una sala de voz sigue en ella (la llamada continúa, con los controles
  en el pie). El historial usa la store del chat, y los permisos siguen valiendo:
  `conversar` negado esconde el compositor. Una sala de texto nunca es temporal y
  un invitado (sin cuenta) no la crea; en modo local vive mientras el proceso esté
  en marcha.
- **Quién ve el canal**: `sala:pessoas { code }` solo responde a quien tiene
  `acessar` (si no, vuelve `sala:pessoas` con `erro` y lista vacía), suscribe el
  socket a esa sala y devuelve `pessoas`: las cuentas con `acessar`, el rol
  principal y `online`, más los invitados conectados que @all deja ver.
  `anunciarPessoas()` reenvía la lista a quien la tiene abierta después de entrar,
  salir, quedar offline o cambiar permisos — y no consulta la base cuando nadie
  está mirando. El cliente guarda por sala en `stores/people.ts`, pide en
  `lib/rooms/people.ts` y dibuja en `PeopleList`, usado en la pestaña
  **Personas** de la gaveta del chat y en `PeopleDrawer`, que el punto abre en
  la sala de texto — la misma `.chat-drawer` (ancho, encaje, animación y
  `body.pessoas-aberto` empujando la sala), solo con el título en lugar de las
  pestañas.
- **Leer el chat sin entrar**: `chat:espiar` no abre solo la gaveta. El cliente
  cierra la sala de texto, si había una (el panel central y la gaveta mostrarían
  chats distintos), marca `deFora` y `RoomPreview` dibuja la sala en el centro —
  participantes de la lista pública, sin volumen, "llamar la atención" ni vídeo —,
  aunque esté vacía. La gaveta empuja la sala (`body.chat-aberto`, que ya no
  depende de estar en una llamada), la barra lateral destaca la sala leída (con el
  icono del chat encendido) y `Top` muestra "en voz en X" cuando la llamada es
  otra. Cerrar la gaveta termina la lectura y devuelve el escenario de la llamada;
  la limpieza automática del chat solo ocurre sin llamada, sin canal y sin lectura
  de fuera. **Quien lee de fuera escribe ahí**: `salaDoChat` es la sala que la
  persona abrió (`espiando`) y solo después la sala en la que está — antes era al
  revés, y quien estaba en una llamada y abría el chat de otra sala escribía en la
  propia. Entrar en una sala termina la lectura de fuera (`chat.aoEntrar`), así
  que después de cambiar de sala escribir vuelve a ser en la sala nueva.
- **Grupos de la barra lateral**: `sala:grupos` entrega `{ layout, podeEditar }` a
  quien está logueado (va junto del login y de la retomada) y
  `sala:grupos:salvar` guarda el layout entero — solo para
  Dueño/Administrador (`podeEditarGrupos`; en modo local, donde no hay roles,
  vale la cuenta creada en la app — invitado nunca). El layout pasa por
  `server/rooms/groups.js` (id válido y único, nombre ≤ 30, código en mayúsculas,
  sala repetida fuera) y queda en `salas_grupos` (una fila JSON; migración
  `003_grupos`), con broadcast para todos. En el cliente, `lib/rooms/groups.ts`
  habla el protocolo y `stores/groups.ts` guarda; el layout local
  (`vertice-grupos-das-salas`) es solo caché para la primera pintura. Quien dibuja
  es `features/rooms/Sidebar.tsx`: sin `podeEditar` no hay asa ni controles
  de grupo (plegar sigue siendo de quien mira, guardado en
  `vertice-grupos-recolhidos`). El arrastre sigue el puntero en la **ventana** (al
  cambiar de grupo la fila se remonta y el asa antigua sale del documento) y el
  objetivo es la sala bajo el puntero, la etiqueta del grupo o el aviso
  `room-group-vazio` — que existe justamente para que un grupo sin salas acepte el
  arrastre. La **cabecera** tiene el asa del grupo (`mover-grupo-<id>`): arrastra
  la categoría entera (`moverGrupo` compara el puntero con el medio de cada grupo;
  `moverGrupoNaLista` hace lo mismo por teclado) y manda el layout en `pointerup`,
  como el arrastre de sala. El engranaje del grupo abre el mismo
  `RoomPermissionsModal`, ahora con objetivo: `alvo = { tipo: "sala" | "grupo" }`
  en la store `stores/roomPermissions` y
  `abrirPermissoesDaSala`/`abrirPermissoesDoGrupo` en `lib/rooms/client.ts`. En
  la pantalla de la sala, la franja de herencia (`sala-herdar-grupo`) manda
  `sala:herdar`; las filas que vienen del grupo aparecen marcadas con "Del grupo:
  …".
- **Rutas**: `/chat/arquivos` y `/efeitos` (POST) validan el JWT y resuelven el
  socket por `sid`; `/api` desconocida es 404 JSON; la descarga del chat usa URL
  firmada y el audio de los efectos es público por UUID. El panel de
  administración sigue en Basic auth, en el puerto separado.
- La matriz de rutas/mensajes está en `server/accounts/policies.js`; una ruta o
  mensaje nuevo sin política se rechaza y rompe
  `server/accounts/policies.test.js`.

Variables: `VERTICE_JWT_SEGREDO` (obligatoria con Postgres), `GOOGLE_CLIENT_ID`,
`VERTICE_DONO`, `VERTICE_CONVIDADOS`, `VERTICE_SENHA_MINIMA`,
`VERTICE_ACESSO_MIN`, `VERTICE_REFRESH_DIAS`, `VERTICE_CONVIDADO_HORAS`,
`VERTICE_TROCAR_USUARIO_DIAS`.

- **Identidad**: `perfil.usuario` es el login y `perfil.exibicao` es el nick; quien
  se vuelve `socket.name` (y por lo tanto el `autor` del chat, el `name` de los
  pares y el nombre en la lista de quien ve) es el **nick**.
  `server/accounts/identity.js` es puro (`limparExibicao`, `chaveDeExibicao`,
  `proximaTrocaDeUsuario`, `diasAte`) y el servicio solo aplica: nick único
  contra nick y contra login, login único y con plazo
  (`VERTICE_TROCAR_USUARIO_DIAS`, por defecto 30, `0` = libre), contado desde el
  último cambio (`contas.usuario_trocado_em`, migración `006`). Los mensajes
  `conta:exibicao` y `conta:usuario` están en la matriz y el error vuelve en
  `conta:erro` con `origem` — roles e identidad comparten ese tipo, y cada
  pantalla muestra solo lo suyo. Después de cambiar el nombre, el servidor
  corrige lo que guardaba nombres: la plaza de retomada, el participante en la
  sala (`peer-updated`) y la lista de quien ve (`conexoes.aoTrocarNome`).
- **Autoría en el chat**: el mensaje guarda `autor` (el nick de ese momento) **y**
  `autor_conta` (migración `004` del chat). "Solo quien envió borra" compara la
  cuenta, así que cambiar de nick no quita el derecho a borrar lo que ya escribió,
  ni entrega el mensaje a quien tome el nombre antiguo; los mensajes antiguos, sin
  cuenta, caen en el nombre.
- **Modo local**: sin base ni roles, pero con la misma regla — la cuenta en
  memoria tiene `exibicao` y `usuarioTrocadoEm`, el login manda un `perfil`
  completo en `authenticated` (la pestaña Cuenta es una sola) y
  `aplicarNomeLocal` hace el trabajo de `aoTrocarNome`. `logout` también se trata
  aquí; antes el socket seguía con el nombre antiguo después de salir.
- **Menciones**: `features/chat/mentions.ts` encuentra el fragmento alrededor del
  cursor (`mencaoEmCurso`), filtra quien ve el canal (`filtrarMencoes`, nick y
  login, sin acento), cambia el texto (`aplicarMencao`) y separa lo que pintar
  (`realcarMencoes`); el compositor solo dibuja y cuida el teclado (↑↓, Enter,
  Tab, Esc). **Lo que entra en el texto es el `@login`**, no el nombre de
  exhibición: no tiene espacio (el texto sigue siendo recortable), es único y
  sobrevive a un nick nuevo. La lista sale de `sala:pessoas`, que ahora manda
  `exibicao` en cada persona, y la piden el compositor (al escribir `@`) y la
  lista del chat (`useDiretorioDoChat`), porque de ahí sale el verde del
  historial: solo es mención quien ve el canal, igual que la regla del aviso. El
  mensaje que te menciona gana `is-mencao` (borde verde) y el aviso acepta los dos
  nombres (`mencionaAlgum`, usado por `ChatItem` y por
  `notifications/notify`).
- **El aviso de mención cruza la sala**: `chat:mensagem` solo va a quien está en
  la sala (o leyendo de fuera), así que la mención no puede depender de ella. En
  `publicar`, el chat entrega `{ id, sala, texto, autor, autorConta }` al gancho
  `mencionar`; quien resuelve es `server.js` (`avisarMencoes`), que recorre los
  sockets conectados, casa `usuario` **y** `exibicao` (misma regla de borde del
  cliente, `mencionaNoTexto`) y entrega `chat:mencao` a cada cuenta que ve la
  sala — esté donde esté. El autor no recibe aviso de sí mismo, y el invitado no
  tiene `@`, así que se queda en el camino antiguo. En el cliente,
  `lib/chat/client.ts` manda `chat:mencao` a `avisarMencao` (sonido + tarjeta de
  la app o notificación del sistema, respetando la preferencia);
  `avisarSeNecessario` sale de escena cuando la cuenta fue mencionada, para no
  avisar dos veces el mismo mensaje.

---

## Bots (`server/bots/`)

Un bot **no es una cuenta**: tiene tabla, token y perfil propios, y no aparece en
la gestión de miembros ni recibe rol. Lo que tiene es un perfil sintético
(`{ id, usuario, exibicao, bot: true, cargos: [], permisos: [] }`) que entra en
el servidor como si fuera el de una persona — por eso `podeVerSala`, las
excepciones `conta:<id>` de la sala y el aviso de mención funcionan sin ningún
caso especial.

**Piezas** (`server/bots/`):

| Archivo | Qué es |
| --- | --- |
| `contract.js` | reglas puras: código de canal, login, canales con `escutar`/`falar`/`prefixo`, intents, perfil, token |
| `migrations.js` | tablas `bots` y `bots_tokens` (prefijo `bots_`, migraciones separadas) |
| `repository.js` | consultas (Kysely, SQLite o Postgres) |
| `service.js` | crear/configurar, girar y revocar token, cambiar token por sesión, descubrimiento |
| `api.js` | `/api/bots/*`: descubrimiento, sesión, `me` y mensajes (texto y audio) |
| `gateway.js` | `wss://host/bots/gateway`: hello/identify/ready/dispatch/latido/resume, mensajes y voz |
| `index.js` | monta todo y devuelve los ganchos (`aoHttp`, `aoUpgrade`, `servico`, `perfilDe`) |
| `README.md` | **el contrato** — lo que un bot hecho a mano tiene que seguir |

**Token y sesión.** El panel genera `vtb_…` y lo muestra **una vez**; la base
guarda solo el SHA-256. El programa del bot cambia ese token por una sesión JWT de
15 min (audiencia `vertice:bot`, clave derivada por HKDF en `accounts/jwt.js`) y
abre el gateway con ella. Girar o revocar el token sube `tv` y tumba las sesiones
y la conexión abierta (`4009`) al instante — `service.aoEncerrarSessao` avisa al
gateway.

**El upgrade se enruta por camino.** En `createVerticeServer`, `ws` dejó de ser
`{ server }` y pasó a `noServer`: el listener de `upgrade` pregunta primero al
módulo de bots (`/bots/gateway`) y, si no es suyo, lo entrega al `handleUpgrade`
de siempre. Es el único punto donde la señalización y los bots se encuentran.

**El bot en el chat es un socket virtual.** `gateway.js` monta
`{ id, name, conta, readyState: 1, send }`; `send` deshace el JSON y se vuelve
evento del gateway. Con eso el chat entrega `chat:mensagem` a él como a cualquier
persona. Del lado del chat entraron tres ganchos (sin camino paralelo):

- `observar(socket, codigos)` — suscripción a **varios** canales (distinto de
  `espiar`, que es una sola sala y se vuelve objetivo de escritura);
- `enviarTextoEm(socket, codigo, texto)` y `apagarEm(socket, codigo, id)`;
- `historicoDe(socket, codigo, { antesDe })`.

La columna `autor_bot` (migración `005_autor_bot`) guarda la marca, para que la
insignia sobreviva en el historial; `paraCliente` devuelve `autorBot`. El
`chat:mensagem` pasó a llevar `sala` en el sobre — quien oye varios canales
necesita saber de cuál es cada mensaje.

**La voz del bot es la misma malla que la de las personas.** `server.js` expone
`portaDaVoz` (`entrar`, `sair`, `enviarPara`) y el gateway solo reenvía:
`voz.entrar` mete el socket virtual dentro de la sala con `joinRoom` — así
`peer-joined`, `peer-left`, `roomSnapshot`, la lista de personas y el relay de
`signal` funcionan sin camino nuevo. El bot no vive en el mapa `sockets`, por eso
el handler de `signal` cae en `bots.socketDe(id)` cuando el destino no es una
persona; y `peer-joined`, `roomSnapshot` y `sala:pessoas` llevan `bot: true`. Al
cerrar el gateway, la plaza se libera (`peer-left`). Nada de audio pasa por el
servidor: el bot negocia WebRTC como cualquier participante, con el ICE del
`ready`.

**Botones en la tarjeta del bot.** El bot anuncia `botoes` en `identify`
(limpiados por `limparBotoes`) y los cambia con la acción op 4 `botoes`; el
gateway guarda en `estado.botoes` y `server.js` inyecta `peer.botoes` en
`roomSnapshot`, `peer-joined` y `peer-updated` — la tarjeta del escenario no
pregunta nada más. Dos formatos: icono (clic directo) y texto `{texto, actions}`,
en el que cada `[clave]` casada con `actions` se vuelve botón dentro del popup —
en la tarjeta aparece como pista del rótulo. `gateway.acionar` aplana las dos
formas (`acoesDeBotoes`) para encontrar la acción clicada, que es única en todo el
bot. El clic del cliente se vuelve `bot:acao`, el servidor comprueba sala
(`roomCode` + `acessar`) y la acción en la lista actual, y llama a `bots.acionar`
→ evento `interaction.created` en el bot, con `autorVoz` igual al de
`message.created`. Cambiar la lista avisa a la sala al instante vía
`portaDaVoz.reanunciar`. En el cliente, el SVG pasa por `svgSeguro` (DOMParser +
allowlist de tags/atributos) y los `styles` por `estilosSeguros` — string u
objeto, siempre filtrado.

**El bot no recibe medios (política de medios).** El bot publica en `audio[0]`
(`sendonly`) y, cuando transmite, en `video[0]`; `audio[1]` y el vídeo parado
quedan `inactive`. Ninguna m-line recibe: **el bot no oye ni mira a nadie**. Quien
manda es el SDP — el bot escribe la dirección en la oferta *y* en la respuesta, y
el navegador ajusta el otro lado. En paralelo el cliente hace lo mismo por su
cuenta (`direcaoDoPar(ehBot)` en `webrtc/peers.ts`: las tres m-lines se vuelven
`recvonly` y no se engancha ninguna pista local), así que ni un bot que pida
`sendrecv` recibe algo. Efecto colateral que cubren las pruebas: **bot ↔ bot no
intercambia medios** (`testes/voz.mjs` lo demostró), y la prueba de vídeo
(`testes/video.mjs`) usa un peer tipo navegador, no otro bot. El `aoReceberTrack`
del SDK quedó en la API por compatibilidad y no se llama.

**Vídeo del bot: la m-line ya está ahí.** El layout de la malla siempre reservó
`video[0]` = pantalla, y el servidor no mira el SDP. Publicar es cambiar la pista
de esa m-line y renegociar con cada par — el SDK lo hace en
`Voz.transmitir(track)` (`replaceTrack` + `createOffer` por conexión; con `null`,
la m-line se vuelve `recvonly`, porque wrtc mantiene el `msid` y seguiría mandando
el último cuadro). El anuncio es aparte y obligatorio:
`{op:4, tipo:"voz.presenca", transmitindo}` cae en `portaDaVoz.presenca`, que
repite el camino del mensaje `presence` (`socket.presence` → `updateMember` →
`peer-updated`, más `announceRooms`). Sin él el cliente recibe la pista y **no**
monta el panel (`stage.ts`: la presencia manda). Al entrar en la sala la
presencia se pone a cero — el SDK reanuncia si ya había vídeo.

La prueba `testes/video.mjs` (SDK) demostró el camino entero y reveló un bug de
malla: un candidato ICE que llegaba antes de la descripción remota se descartaba
("Failed to set ICE candidate"), así que dos bots no cerraban ninguna conexión.
Ahora `Voz` encola por par y vacía después de aplicar oferta/respuesta — el
`server/bots-voice.integration.test.js` (navegador ↔ bot) sigue pasando.

**El bot no queda bloqueado por sala.** `podeNaSala` tiene el atajo `perfil.bot`
junto con `dono`/`administrador`: excepción de `@all`, de `conta:<id>`, grupo
heredado y contraseña no valen para bot. Quien limita es el **token** — la lista
de canales del panel, comprobada en cada evento (`podeAcessar`) y en
`podeEntrarNaVoz` — y la contraseña de la sala se ignora para socket de bot
(`joinRoom` y `portaDaVoz.entrar`), porque no tiene cómo escribirla.

Editar el bot en el panel vale para las conexiones abiertas:
`service.atualizar` avisa (`aoMudarConfiguracao`) y el gateway aplica
(`gateway.aoMudarConfiguracao`) — reinscribe los canales de texto, saca de voz la
sala que salió de `canaisVoz` (`voice.left { motivo: "acesso" }`) y tumba la
conexión si un intent pedido en `identify` dejó de existir (4003). Sin eso,
"restringido por el token" solo valdría después de reiniciar el bot.

**La mención cruza el prefijo.** `contract.js` ganó
`mencionaNome`/`mencionaOBot` (misma regla del cliente y del aviso de personas,
sin caja y **sin acento**), y el gateway lo usa en `aoChat`: un canal con
`escutar` entrega `message.created` solo para lo que empieza con el prefijo, pero
un `@bot` entrega el evento `mention` de todos modos. Si el mensaje tiene prefijo
*y* mención vienen los dos, con el mismo `id` — el SDK documenta `mention` como
aviso, no como segundo mensaje. El bot se filtra de sus propias menciones para no
llamarse en bucle.

**Contrato publicado (OpenAPI + AsyncAPI).** El contrato de los bots existe en dos
formas: `bots/README.md` (lectura humana) y los documentos de máquina en
`bots/specification/` — OpenAPI 3.1 para el HTTP (`openapi.js` + `paths.js`) y
AsyncAPI 3.0 para el gateway (`asyncapi.js`), con los schemas separados. El panel
de administración sirve los tres en `GET /api/bots/docs`, `/openapi.json` y
`/asyncapi.json` **en su puerto** (Basic auth; no es ruta de la API del bot, así
que no aparece en OpenAPI ni en el servidor principal), y la pestaña **Bots**
tiene los enlaces. Los `.json` versionados se generan con `npm run spec:bots`. Lo
que mantiene honesto al SDK es `contract-api.test.js`: lee el fuente del gateway y
lo compara con el documento (eventos vía `enviar(estado, 0, "…")`, acciones vía
`tipo === "…"`, códigos de cierre vía `FECHAMENTOS`), comprueba que toda ruta de
la matriz de políticas está publicada y que ningún `$ref` apunta al vacío. Cambiar
el gateway sin actualizar la especificación rompe la suite — a propósito. La
página `/api/bots/docs` es HTML autosuficiente (sin CDN), en el mismo estilo del
panel.

**Dónde está el autor en la voz.** `message.created` y `mention` llevan
`autorVoz: { code, nome } | null` — la sala de voz en la que está quien escribió
en ese instante. Quien responde es `portaDaVoz.ondeEsta` (busca por `contaId` y,
para invitado, por el nombre, recorriendo `rooms`), inyectada en el gateway; por
eso el bot puede `!tocar` → entrar directo en la sala en la que está la persona.
Es un retrato del momento: no va al historial ni a la base.

**Comodín de canales (`*`).** En el panel, "todos los canales de texto" y "todos
los canales de voz" guardan `{ code: "*" }` / `"*"` en la lista. El contrato lo
resuelve en `canalDoBot` (el explícito vence al comodín),
`canalParaOuvir`/`canalParaFalar` y `podeEntrarNaVoz`; así la API, el webhook, las
menciones y la voz no necesitan saber del comodín, solo llamar a las mismas
funciones de antes. La **suscripción** al chat es el único punto con estado:
`canaisParaOuvir` expande el `*` a las salas de texto existentes y `server.js`
llama a `bots.aoSalaCriada(code, "texto")` cuando nace una, reinscribiendo a quien
tiene el comodín — sin eso, "todos" valdría solo para las salas del momento. En el
descubrimiento, el `*` queda al final de la lista, después de los canales que
existen ahora.

**Autocompletar de comandos.** El bot anuncia los comandos en `identify` (y en
`resume`, para no perderlos en una reconexión); el gateway guarda por conexión y
`server.js` responde `sala:comandos` a quien ve la sala, listando solo bots que
**escriben** en ese canal y están conectados. En el cliente, `stores/commands.ts`
guarda por sala (como `pessoas`), `lib/rooms/commands.ts` habla con el socket y
`features/chat/commands.ts` tiene la regla pura: un comando solo vale en el
**primer token** del mensaje y con un prefijo del canal, de ahí `filtrarComandos`
y `aplicarComando`. El compositor reutiliza el menú de las menciones (una lista a
la vez, `@` tiene prioridad) — ↑↓, Enter/Tab y Esc son los mismos. Registrar un
comando después de conectar manda la acción `comandos` y la lista cambia sin
reconectar.

**Webhook de entrada.** Además del gateway, un bot puede publicar sin ningún
proceso: `POST /api/bots/webhook/<secreto>?canal=CODE`. El secreto (`vtw_…`) es
otra credencial, guardada como hash en `bots.webhook_segredo_hash`, generada en el
panel y mostrada una vez; por eso está fuera del header (`policies.js` marca la
ruta como `publico` — la URL es la credencial). Cuerpo de texto puro o
`{content}`, y las reglas de canal (`falar`) y la ráfaga son las mismas de la ruta
autenticada. Girar el token del gateway no gira el webhook.

**Audio como mensaje de voz.** La ruta de mensajes acepta dos cuerpos: JSON
(texto) y **crudo** con `Content-Type` de audio, `X-Vertice-Nome` y
`X-Vertice-Tipo: voz` — el mismo diseño de la subida del chat, sin multipart y sin
retener el archivo en memoria (`chat.enviarArquivoEm` guarda en streaming vía
`armazenamento.salvar`, publica con `publicarArquivoEm` y borra el archivo si el
permiso cae a mitad). El elemento sale con `tipo: "voz"` y `arquivo.url` firmada,
que es lo que usa el `<audio>` del cliente.

**En el cliente** el único añadido es la insignia: `chat-bot-tag` en `ChatItem`
y `people-bot` en `PeopleList` (cuando el servidor manda `bot: true` en la
presencia). Tipos: `autorBot` en `types/chat.ts`, `bot` en `PeerDoCanal`.

**Pruebas.** `server/bots/*.test.js` cubren regla y servicio (SQLite en memoria);
`server/bots.integration.test.js` levanta el servidor real y ejercita panel, API y
gateway (hello, ready, `message.created`, `4002`, `4003`, `4009`).

**El SDK** (`@vertice/bot-sdk`) vive en `bot-service-sdk/`, fuera de este
repositorio (está en `.gitignore`) y lo versiona y publica él mismo. El SDK ya
cubre texto, mensaje de voz y voz en la sala: `Bot`
(start/on/command/enviar/enviarVoz/historico/apagar), `wavDeTom` y `Voz` con
`@roamhq/wrtc` (`criarTransporteWrtc`, `tocarTom`) y mención
(`bot.on("mention")`). El backlog del plan está cerrado. Queda como idea para
después: comando de barra con `/` (hoy el prefijo es el del canal), bot recibiendo
archivos enviados en un canal liberado y un `bot.ajuda()` que monta el mensaje a
partir de `bot.comandos`.

---

## Publicar una versión

```bash
# 1. versión en package.json Y server/package.json (los dos juntos),
#    info-release.yml y notas de fallback en WHATS_NEW_RELEASES
# 2. validar
pnpm check
pnpm check:release-info
pnpm test
# 3. paquetes (builds locales)
pnpm build:linux      # .deb + AppImage x64/arm64
pnpm build:windows    # .exe (usa Wine fuera de Windows)
pnpm build:server     # tar.gz de alojamiento (server/ + shared/ + client/dist)
VITE_SERVIDOR=https://tu-servidor.ejemplo pnpm build:android
# 4. tag e imagen GHCR
git tag vX.Y.Z && git push origin vX.Y.Z   # docker.yml genera amd64+arm64
```

El tag dispara los workflows (`main.yml`/`release.yml` publican la release en
`team-vertice/vertice-releases`; `docker.yml` publica la imagen multiarquitectura
en GHCR). Como los artefactos de CI pueden no estar disponibles, el flujo manual
usa los builds locales como fuente de verdad y adjunta el tarball del servidor y
el APK a la misma release. El actualizador de escritorio lee el feed fijo
`latest*.yml` del repositorio público; el modal "Novedades" lee el
`info-release.yml` mediante la caché `/api/releases` del servidor (con fallback a
la API de GitHub).

**Revisa los artefactos, no solo la suite.** Tres defectos se escaparon de las
pruebas y solo aparecieron al ejecutar lo empaquetado: el paquete de alojamiento
llevando el servidor equivocado, el servidor cayendo al arrancar por leer el
`package.json` de la raíz (que no existe en ese layout) y la versión saliendo
`undefined` en la imagen Docker. Extrae el tarball en un directorio limpio y
levántalo; corre la imagen y comprueba el handshake.

---

## Pendientes conocidos

Honestamente, lo que está abierto:

1. **Fallback en Windows anterior al build 20348.** En esos sistemas el WASAPI
   process-loopback no existe; la app usa loopback de Electron y mix-minus, sin
   puerta. El helper nativo debe compilarse en Windows con `csc.exe`.
2. **Retorno en Linux.** Reportado, pero no reproducido: con exclusión en el
   origen ni el cancelador ni la puerta actúan. Si ocurre, la hipótesis es que la
   exclusión falla — engranaje → Transmisión dice qué modo está activo.
3. **Inestabilidad ocasional en las pruebas.** `scripts/test-sweep.mjs` ya dio
   2/3 una vez y 3/3 en las siguientes, sin causa identificada.
   `scripts/test-reconnect.mjs` ya falló porque el segundo cliente no reportó a
   tiempo.
4. **Layout de móvil solo verificado por el navegador.** La ventana de Electron
   tiene mínimo de 900×620; `pnpm test:mobile` usa el camino del navegador para
   medir 390×780 y 780×390.
5. **Guiones antiguos de la era del SFU.** Cinco archivos en `scripts/`
   (`test-groups.mjs`, `test-controls.mjs`, `listener/measure.js`,
   `drive-controls.js`, `drive-observe.js`) todavía tienen comentarios y
   aserciones escritas cuando los medios pasaban por un SFU — no por la malla
   actual. `test-groups` ni siquiera está en `test:e2e`. Vale la pena releer esos
   guiones antes de usar sus números como prueba de algo.

---

## Dónde tocar cada cosa

| Quiero… | Ve a |
| --- | --- |
| cambiar lo que aparece en pantalla | `client/src/features/` |
| añadir una acción que cruza capas | `client/src/lib/runtime/` (`runtime.ts` es solo reexportación) |
| tocar el protocolo | `types/signaling.ts` **y** `server/server.js` |
| tocar el audio | `client/src/lib/audio/` |
| tocar la captura de pantalla/sistema | `desktop/electron-main.js`, `desktop/audio-capture.js` |
| tocar el audio del sistema (Linux/Windows) | `desktop/system-audio.js`, `desktop/windows-system-audio.js` |
| ajustar números (umbrales, tiempos) | `client/src/config/index.ts` |
| cambiar la ventana, el selector, la configuración | `desktop/electron-main.js` |
| cambiar salas, autenticación, ICE | `server/server.js` |
| crear/ajustar bot, gateway, contrato | `server/bots/` (contrato en `server/bots/README.md`) |
| cambiar el aspecto de una pantalla | el `.css` junto al componente, en `client/src/features/` |

### CSS

No existe una hoja de componentes central. Cada componente dueño importa su
propio archivo al lado (por ejemplo `features/chat/ChatDrawer.css` lo importa
`ChatDrawer.tsx`), y el inicio de cada archivo dice quién es el dueño. Solo es
global:

- `client/src/styles/base.css` — colores, tipografía y el layout de la cáscara;
- `client/src/styles/scrollbars.css` — barras de desplazamiento;
- `client/src/styles/actions.css` — `.link-button`, usado por tres features.

El CSS global entra antes de App en `main.tsx`; el de los componentes viene
después. Cuando una regla necesita vencer a otra sin depender de ese orden (por
ejemplo el ancho de `.modal.modal--cargos` sobre `.modal`), el selector ya nace
con la especificidad necesaria.
