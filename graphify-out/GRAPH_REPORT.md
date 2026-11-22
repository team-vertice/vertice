# Graph Report - discord2  (2026-11-07)

## Corpus Check
- 541 files · ~389,731 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 75 file(s) not represented in the graph (top: .css 47, .xml 10, (none) 5)

## Summary
- 3601 nodes · 8916 edges · 206 communities (137 shown, 69 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 347 edges (avg confidence: 0.89)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `5c2001c1`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- LoginModal.tsx
- Servidor modular (app e config)
- Scripts do package.json
- getDesktopBridge
- MixMinus
- Captura WASAPI no Windows
- server/server.js
- Captura de áudio do sistema
- ref_node_assert
- graph.ts
- runtime/index.ts
- Processo principal do Electron
- test-deaf-stream.mjs
- signaling-internal.ts
- chat.test.js
- notices.ts
- Vértice
- App.tsx
- react
- protocol.ts
- ChatItem.tsx
- ref_node_path
- VoiceStage.tsx
- admin.test.js
- ref_node_fs
- AppNotice.tsx
- EffectsPanel.tsx
- Metadados do package.json
- Dependências do servidor
- Sidebar.tsx
- AudioPanel.tsx
- stores/audio.ts
- runtime/audio.ts
- Configuração do TypeScript
- Composer.tsx
- BotButtons.tsx
- signal
- createAccountService
- ScreenCapturePlugin.java
- createBotService
- room-permissions.js
- send
- CallControls.tsx
- microphone.ts
- domain.ts
- contract.js
- notify.ts
- preview.js
- signaling/client.ts
- com.getcapacitor.PluginCall
- UserAvatar
- Top.tsx
- DevDependencies do projeto
- admin.js
- Teste de chamada
- i18n/index.ts
- CI/CD e empacotamento
- RoleManager.tsx
- bots/index.js
- handleClientMessage
- RoomPermissionsModal.tsx
- createGateway
- migrate-database.mjs
- asyncapi.js
- Dependências de produção
- requestHandler
- bots.js
- notifications.test.js
- chat/client.ts
- Vértice development guide
- test-setup.mjs
- Teste de sinalização
- gateway.js
- accounts/service.js
- effects/index.js
- accounts/index.js
- PeopleList.tsx
- signaling.ts
- screen-capture.ts
- traduzir
- icon.js
- Vértice
- Vértice
- Vértice
- Progresso da tradução
- schemas.js
- peers.ts
- camera-quality.ts
- Process-loopback no Windows
- PeerManager
- mock-users.mjs
- ClienteDeSinalizacao
- camera.test.ts
- Listener (package.json)
- types/roles.ts
- Slider
- Tipos do Vite
- BackgroundCallService.java
- createAudioActions
- deb-updater.test.js
- createAccounts
- updateMember
- CameraSettings.tsx
- identity.test.js
- BackgroundCallService
- MainActivity.java
- signaling/client.test.ts
- PonteDoDesktop
- roomPermissions.ts
- shortcuts.test.js
- Vértice development guide
- ExampleInstrumentedTest.java
- Guía de desarrollo de Vértice
- Guia de desenvolvimento do Vértice
- Hosting the server
- alternarMicrofone
- Pitfalls learned the hard way
- Trampas aprendidas a la fuerza
- Armadilhas aprendidas na marra
- accounts/repository.js
- bots-restricted.integration.test.js
- svgSeguro
- test-rooms.mjs
- HTTP
- ContextoFalso
- updater.test.js
- bots-buttons.integration.test.js
- moderation.integration.test.js
- room-permissions.integration.test.js
- quality.ts
- RoleBadge.tsx
- alternarSurdez
- Running
- Ejecutar
- Executar
- policies.js
- profilePosition
- textChannels
- accounts.js
- groups.integration.test.js
- setGroupPermission
- Alojar el servidor
- Hospedar o servidor
- test-effects.mjs
- rooms.test.js
- highlight.ts
- accounts/language.test.js
- XhrFalso
- stage.test.ts
- Tray
- Button.tsx
- capacitor.config.ts
- Switch.tsx
- notification-i18n.js
- Estrutura do servidor por features

## God Nodes (most connected - your core abstractions)
1. `vitest` - 102 edges
2. `useCall` - 85 edges
3. `react` - 63 edges
4. `App()` - 61 edges
5. `createAccountService()` - 61 edges
6. `scripts` - 60 edges
7. `react-i18next` - 59 edges
8. `handleClientMessage()` - 48 edges
9. `@testing-library/react` - 46 edges
10. `useChat` - 45 edges

## Surprising Connections (you probably didn't know these)
- `Without echo` --references--> `pactl()`  [INFERRED]
  docs/en/README.md → desktop/system-audio.js
- `Sin eco` --references--> `pactl()`  [INFERRED]
  docs/es/README.md → desktop/system-audio.js
- `Sem eco` --references--> `pactl()`  [INFERRED]
  docs/pt/README.md → desktop/system-audio.js
- `Checking that TURN works` --references--> `relay()`  [INFERRED]
  docs/en/README.md → desktop/windows-system-audio.js
- `Comprobar que TURN funciona` --references--> `relay()`  [INFERRED]
  docs/es/README.md → desktop/windows-system-audio.js

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Pipeline de release do Vértice** — _github_workflows_main_build, _github_workflows_ci_ci, _github_workflows_build_linux_buildlinux, _github_workflows_build_windows_buildwindows, _github_workflows_release_publish [EXTRACTED 0.95]
- **Entrega do cliente no desktop** — electron_builder_empacotamento_empacotamento, electron_builder_asarunpack_asarexecao, pnpm_workspace_allowbuilds_allowbuilds, desktop_setup_html_configuracao [INFERRED 0.75]

## Communities (206 total, 69 thin omitted)

### Community 0 - "LoginModal.tsx"
Cohesion: 0.12
Nodes (27): BotaoDoGoogle(), carregarGis(), ContaGoogle, Props, Window, Aba, EntradaModal(), Props (+19 more)

### Community 1 - "Servidor modular (app e config)"
Cohesion: 0.06
Nodes (50): createHash(), scrypt, spendVerificationTime(), verifyHash(), createVerticeServer(), startVerticeServer(), BURST, createChatService() (+42 more)

### Community 2 - "Scripts do package.json"
Cohesion: 0.03
Nodes (60): scripts, build, build:android, build:client, build:dir, build:docker, build:linux, build:process-loopback (+52 more)

### Community 3 - "getDesktopBridge"
Cohesion: 0.07
Nodes (32): CHAVES, Dica, ACOES, ConfiguracaoDeAtalhos(), AtualizacaoPronta(), ConfiguracaoDeAtualizacoes(), useUpdateStatus(), useKeyboardShortcuts() (+24 more)

### Community 4 - "MixMinus"
Cohesion: 0.16
Nodes (11): MixMinus, EchoPath, estimateEchoPath(), fft(), cena(), ruido(), Mensagem, Processador (+3 more)

### Community 5 - "Captura WASAPI no Windows"
Cohesion: 0.09
Nodes (10): ActivationHandler, AudioClientActivationParams, Blob, IActivateAudioInterfaceAsyncOperation, IActivateAudioInterfaceCompletionHandler, IAgileObject, ProcessLoopback, ProcessLoopbackParams (+2 more)

### Community 6 - "server/server.js"
Cohesion: 0.06
Nodes (40): AVATAR_CORS, AVATAR_EXT, AVATAR_MIME, bans, canModerateMembers(), canModerateTarget(), canSeeRoom(), cleanIceServers() (+32 more)

### Community 7 - "Captura de áudio do sistema"
Cohesion: 0.19
Nodes (20): canExcludeSelf(), canTeeStreams(), espelhadosNaSessao, ignoradosNaSessao, isAvailable(), isOwnProcess(), linkedNodes, listOutputs() (+12 more)

### Community 8 - "ref_node_assert"
Cohesion: 0.03
Nodes (50): sockets, abertos, client(), folder, registrar(), abertos, client(), entrarConta() (+42 more)

### Community 9 - "graph.ts"
Cohesion: 0.08
Nodes (48): aplicarSaida(), applyVolume(), ComSaida, connectChatMedia(), connectRemoteAudio(), definirSaida(), getContext(), getMaster() (+40 more)

### Community 10 - "runtime/index.ts"
Cohesion: 0.10
Nodes (39): readRefresh(), saveRefresh(), scheduleRenewal(), SessaoSalva, contextData(), removeParticipant(), BackgroundCallPlugin, manterChamadaNativa() (+31 more)

### Community 11 - "Processo principal do Electron"
Cohesion: 0.11
Nodes (35): abrirConfiguracaoInicial(), ACOES_DE_ATALHO, arquivoDeConfigDoUsuario(), arquivosDeConfig(), atalhosRegistrados, avisoDaNotificacao, cachedSources, configureSession() (+27 more)

### Community 12 - "test-deaf-stream.mjs"
Cohesion: 0.04
Nodes (50): electronArgs(), args, child, env, forwarded, projectRoot, require, resolveElectron() (+42 more)

### Community 13 - "signaling-internal.ts"
Cohesion: 0.10
Nodes (25): message(), open(), QUEM_VE, CartaoDePrevia(), message(), open(), ROOM, byCreation() (+17 more)

### Community 14 - "chat.test.js"
Cohesion: 0.11
Nodes (8): jsonSafe(), pool, stamp, simular, close(), emptyPostgres(), openChats, setup()

### Community 15 - "notices.ts"
Cohesion: 0.12
Nodes (18): ActiveShake, createScreenShake(), playSound(), shake(), stop(), defaults, ScreenShakeController, ScreenShakeOptions (+10 more)

### Community 16 - "Vértice"
Cohesion: 0.20
Nodes (11): Prompt Caveman, Ponto de montagem #raiz do cliente, Tela de configuração do servidor, Serviço coturn (TURN), Serviço Docker vertice-server, Organização Bulletproof React, Hospedagem com TURN (coturn), Ponte desktop (preload.cjs) (+3 more)

### Community 17 - "App.tsx"
Cohesion: 0.05
Nodes (59): App(), useBodyClasses(), Modal(), Props, Aviso(), Props, AvisoDeIncompatibilidade(), room (+51 more)

### Community 18 - "react"
Cohesion: 0.11
Nodes (31): caminhos, Icone(), Nome, Props, BotaoDoChat(), GavetaDoChat(), abrirCom(), client (+23 more)

### Community 19 - "protocol.ts"
Cohesion: 0.06
Nodes (48): base(), BASE_TO_INTERNAL, BASE_TO_WIRE, chatMessage(), command(), Direction, effect(), ENUM_KEYS (+40 more)

### Community 20 - "ChatItem.tsx"
Cohesion: 0.09
Nodes (32): Midia(), BlocoDeCodigo(), ComandoDestacado, DestaquesDeMencao, SEM_DESTAQUES, TextoComComando(), TextoComMencoes(), TextoDaMensagem() (+24 more)

### Community 21 - "ref_node_path"
Cohesion: 0.03
Nodes (63): { version }, currentDir, @vitejs/plugin-react, compilador, compiladores, projectRoot, destino, file (+55 more)

### Community 22 - "VoiceStage.tsx"
Cohesion: 0.15
Nodes (17): Props, fluxo, VideoRemoto(), CameraFeed(), descrever(), EfeitoNoCard(), modos, PalcoDeVoz() (+9 more)

### Community 23 - "admin.test.js"
Cohesion: 0.15
Nodes (15): brand, folders, openPanels, start(), catalogInFile(), createInstallers(), folders, send() (+7 more)

### Community 24 - "ref_node_fs"
Cohesion: 0.10
Nodes (28): cleanName(), compareVersions(), InstallerError, invalid(), ORDER, parts(), SYSTEMS, CORS (+20 more)

### Community 25 - "AppNotice.tsx"
Cohesion: 0.06
Nodes (46): Boot(), Estado, AvisoDoApp(), jaMostrado(), marcarMostrado(), Props, SISTEMA_DO_DESKTOP, links (+38 more)

### Community 26 - "EffectsPanel.tsx"
Cohesion: 0.09
Nodes (40): gravar(), EditorDeTrecho(), arrastar(), teclar(), Props, New(), escolherArquivo(), escolherImagem() (+32 more)

### Community 27 - "Metadados do package.json"
Cohesion: 0.07
Nodes (26): author, email, name, description, desktopName, homepage, jose, kysely (+18 more)

### Community 28 - "Dependências do servidor"
Cohesion: 0.09
Nodes (21): dependencies, jose, kysely, minio, pg, ws, description, engines (+13 more)

### Community 29 - "Sidebar.tsx"
Cohesion: 0.10
Nodes (38): BarraLateral(), lerGruposRecolhidos(), lerRecolhidas(), Props, LAYOUT, leituraDeLayout(), montar(), rooms (+30 more)

### Community 30 - "AudioPanel.tsx"
Cohesion: 0.12
Nodes (25): descreverSensibilidade(), escolhaVisivel(), PainelDeAudio(), Props, SeletorDeDispositivo(), trocas, turn, APELIDOS (+17 more)

### Community 31 - "stores/audio.ts"
Cohesion: 0.17
Nodes (16): EXPERIMENTO_AUDIO, PADROES, STORAGE, ConfiguracaoDeNotificacoes(), AudioState, guardarOuApagar(), lerJson(), lerNumero() (+8 more)

### Community 32 - "runtime/audio.ts"
Cohesion: 0.09
Nodes (23): NoiseAdapter, NoiseCapabilities, NoiseInsert, NoisePreparation, NoiseSuppression, noiseSuppression, rnnoise, createRnnoiseAdapter() (+15 more)

### Community 33 - "Configuração do TypeScript"
Cohesion: 0.11
Nodes (18): compilerOptions, isolatedModules, jsx, lib, module, moduleResolution, noEmit, noFallthroughCasesInSwitch (+10 more)

### Community 34 - "Composer.tsx"
Cohesion: 0.10
Nodes (38): useDiretorioDoChat(), comandoEmCurso(), CommandInProgress, CommandSuggestion, BOTS, Compositor(), terminar(), extensaoDe() (+30 more)

### Community 35 - "BotButtons.tsx"
Cohesion: 0.08
Nodes (31): Props, AlvoDoVolume, PainelDeVolume(), Props, BotoesDoBot(), IconeDaAcao(), PopupDoTexto(), Props (+23 more)

### Community 36 - "signal"
Cohesion: 0.09
Nodes (38): espiar(), aplicarComando(), filtrarComandos(), semAcento(), actions(), Bots (`server/bots/`), Connection loss, Handshake (+30 more)

### Community 37 - "createAccountService"
Cohesion: 0.16
Nodes (33): daysUntil(), nextUsernameChange(), AccountError, createAccountService(), authenticate(), buildProfile(), canAccount(), changeUsername() (+25 more)

### Community 39 - "createBotService"
Cohesion: 0.17
Nodes (32): cleanDisplayName(), cleanIntents(), cleanName(), cleanPrefix(), hasTextWildcard(), hasVoiceWildcard(), newToken(), publicBot() (+24 more)

### Community 40 - "room-permissions.js"
Cohesion: 0.11
Nodes (27): accountTarget(), canInRoom(), cleanRoomPermissions(), PERMISSION_VALUES, readValue(), resolvedPermissions(), roleTarget(), ROOM_DEFAULTS (+19 more)

### Community 41 - "send"
Cohesion: 0.17
Nodes (27): resolveSecret(), createDiskStorage(), createS3Storage(), announcePeople(), announceRooms(), applyLocalName(), broadcast(), closeSession() (+19 more)

### Community 42 - "CallControls.tsx"
Cohesion: 0.15
Nodes (20): CameraIcon(), MicIcon(), MicIconProps, MicIconProps, PhoneIcon(), ScreenIcon(), ScreenIconProps, Props (+12 more)

### Community 43 - "microphone.ts"
Cohesion: 0.12
Nodes (21): AUDIO, aplicarPreferencias(), appliedChain(), atualizarPortao(), Cadeia, Captura, capturaDoNavegador(), capturarDispositivo() (+13 more)

### Community 44 - "domain.ts"
Cohesion: 0.11
Nodes (20): PreviaLocal(), fluxo, pause, play, bitrates, quadros, resolucoes, SeletorDeTela() (+12 more)

### Community 45 - "contract.js"
Cohesion: 0.09
Nodes (32): BUTTON_STYLES, camelCase(), cleanButtonAction(), cleanButtons(), cleanButtonStyles(), cleanLongText(), cleanText(), cleanTextActions() (+24 more)

### Community 46 - "notify.ts"
Cohesion: 0.14
Nodes (20): LocalNotifyPlugin, notificacaoNativaDisponivel(), notificarNativo(), pedirPermissaoNotificacaoNativa(), plugin(), entregar(), MencaoRecebida, notifyIfNeeded() (+12 more)

### Community 47 - "preview.js"
Cohesion: 0.19
Nodes (10): lookup(), createPreviewFetcher(), requestUrl(), decode(), INTERNAL, isPublicAddress(), meta(), safeUrl() (+2 more)

### Community 49 - "signaling/client.ts"
Cohesion: 0.15
Nodes (17): PROTOCOLO, VERSAO, CanalDeIdentidade, RolesChannel, RoomsChannel, CanalDosComandos, GroupsChannel, PeopleChannel (+9 more)

### Community 50 - "com.getcapacitor.PluginCall"
Cohesion: 0.16
Nodes (3): AppUpdatePlugin, BackgroundCallPlugin, LocalNotifyPlugin

### Community 51 - "UserAvatar"
Cohesion: 0.13
Nodes (19): COLORS, Frame, GifCanvas(), Props, clearRect, drawImage, FakeImageDecoder, UserAvatar() (+11 more)

### Community 52 - "Top.tsx"
Cohesion: 0.14
Nodes (18): FAIXAS, MedidorDePing(), Props, ESTUDIO, montar(), NA_CHAMADA, PATIO, Topo() (+10 more)

### Community 53 - "DevDependencies do projeto"
Cohesion: 0.14
Nodes (14): devDependencies, @capacitor/cli, electron, electron-builder, jsdom, @testing-library/jest-dom, @testing-library/react, @testing-library/user-event (+6 more)

### Community 54 - "admin.js"
Cohesion: 0.11
Nodes (30): createAdmin(), handle(), live(), upload(), digest(), equal(), hostName(), json() (+22 more)

### Community 55 - "Teste de chamada"
Cohesion: 0.09
Nodes (19): { contextBridge, ipcRenderer }, { contextBridge, ipcRenderer }, { contextBridge, ipcRenderer }, electron, { app, BrowserWindow, session }, { join }, { readFileSync }, electronBinary (+11 more)

### Community 56 - "i18n/index.ts"
Cohesion: 0.14
Nodes (17): aplicarIdioma(), detector, idiomaForcadoPelaUrl(), IDIOMA_PADRAO, IDIOMAS, Language, LOCALES, NOMES_DOS_IDIOMAS (+9 more)

### Community 57 - "CI/CD e empacotamento"
Cohesion: 0.27
Nodes (11): Composite action setup-project, Workflow Build Linux packages, Workflow Build Windows installer, Workflow CI, Workflow Build (orquestrador), Workflow Publish release, Empacotamento Electron (AppImage, deb, nsis), allowBuilds de binários nativos (+3 more)

### Community 58 - "RoleManager.tsx"
Cohesion: 0.19
Nodes (22): CartaoDeUsuario(), lerCargo(), lerCargos(), valor(), EditorDeCargo(), GerenciadorDeCargos(), ListaDeCargos(), MembrosDoServidor() (+14 more)

### Community 59 - "bots/index.js"
Cohesion: 0.13
Nodes (17): createRoutes(), botFromRequest(), botSocket(), gatewayOrigin(), json(), readJson(), readText(), requestCredential() (+9 more)

### Community 60 - "handleClientMessage"
Cohesion: 0.18
Nodes (26): canClickBot(), canDeleteMessages(), canInRoomDe(), canManagePermissions(), canManageRoom(), canMoveMembers(), canPinMessages(), cleanRoomName() (+18 more)

### Community 61 - "RoomPermissionsModal.tsx"
Cohesion: 0.16
Nodes (21): ALL, Alvo, APARENCIA, BotaoDeAlvo(), PermissoesDaSalaModal(), Props, membro, VAZIO (+13 more)

### Community 62 - "createGateway"
Cohesion: 0.22
Nodes (25): botChannel(), canJoinVoice(), cleanCode(), cleanCommands(), normalizeAction(), mentionsBot(), passesPrefix(), createGateway() (+17 more)

### Community 63 - "migrate-database.mjs"
Cohesion: 0.08
Nodes (24): backup(), main(), MODULES, parseArgs(), englishSchemaMigration, englishLevelsMigration, migrations, openPersistence() (+16 more)

### Community 64 - "asyncapi.js"
Cohesion: 0.11
Nodes (21): CONTRACT, GATEWAY_VERSION, LIMITS, acao(), dispatch(), envelope(), peer, openapi (+13 more)

### Community 65 - "Dependências de produção"
Cohesion: 0.11
Nodes (19): dependencies, @capacitor/android, @capacitor/core, electron-updater, highlight.js, i18next, i18next-browser-languagedetector, jose (+11 more)

### Community 66 - "requestHandler"
Cohesion: 0.12
Nodes (23): filePath(), isHostMachine(), listLocalAccounts(), localAccountSummary(), localAccountVisibleName(), localPasswordHash(), localSocketFromRequest(), localUserToDisk() (+15 more)

### Community 67 - "bots.js"
Cohesion: 0.13
Nodes (19): destination, root, AVATAR_EXT, AVATAR_MIME, createBotRoutes(), json(), readJson(), STATUS (+11 more)

### Community 68 - "notifications.test.js"
Cohesion: 0.31
Nodes (8): areaDeTrabalho(), fecharNotificacao(), mostrarNotificacao(), reposicionarNotificacoes(), MAXIMO_NA_PILHA, posicaoDaPilha(), area, size

### Community 69 - "chat/client.ts"
Cohesion: 0.15
Nodes (18): ArrasteDaSala, estadoDe(), LinhaDaSala(), Participant(), ChatLink, closeTextRoom(), connectChat(), deleteMessage() (+10 more)

### Community 70 - "Vértice development guide"
Cohesion: 0.09
Nodes (23): A muted track does not bring the panel down, `confiavel` is not `reducao_dB`, CSS, End to end — `pnpm test:e2e`, Floating panels are positioned in JS, Inside the client, Known open issues, Language (+15 more)

### Community 71 - "test-setup.mjs"
Cohesion: 0.08
Nodes (19): antigo, checagens, projectRoot, server, vivo, app, env, limite (+11 more)

### Community 72 - "Teste de sinalização"
Cohesion: 0.24
Nodes (7): client(), failed, ids, login(), results, url, wait()

### Community 73 - "gateway.js"
Cohesion: 0.10
Nodes (14): folder, referencias(), source, ACTION_TO_INTERNAL, cloneWithAliases(), normalizeValue(), TO_ENGLISH, TO_INTERNAL (+6 more)

### Community 74 - "accounts/service.js"
Cohesion: 0.19
Nodes (21): displayNameOf(), can(), cleanRoleName(), expandPermissions(), mainRole(), MEMBER_ROLE, OWNER_POSITION, PERMISSION_KEYS (+13 more)

### Community 75 - "effects/index.js"
Cohesion: 0.15
Nodes (13): folders, setup(), CORS, createEffects(), deliver(), receive(), limpar(), migrations (+5 more)

### Community 76 - "accounts/index.js"
Cohesion: 0.16
Nodes (11): createGoogleVerifier(), GOOGLE_JWKS, ACCOUNT_TYPES, createJwt(), sign(), derive(), setup(), migracaoEnglishSchema (+3 more)

### Community 77 - "PeopleList.tsx"
Cohesion: 0.22
Nodes (12): Grupo(), ListaDePessoas(), Person(), PEOPLE, connectPeople(), requestPeople(), resubscribePeople(), subscribe() (+4 more)

### Community 78 - "signaling.ts"
Cohesion: 0.16
Nodes (18): Aberto, BotButton, PresenceStatus, CargoResumido, BotCommand, BotWithCommands, ChannelPerson, ClientMessage (+10 more)

### Community 79 - "screen-capture.ts"
Cohesion: 0.15
Nodes (14): capturaDeTelaNativaDisponivel(), CapturaNativaDeTela, iniciarCapturaDeTelaNativa(), plugin(), PluginListenerHandle, ScreenCapturePlugin, ScreenCaptureStart, adicionarOuvinte (+6 more)

### Community 80 - "traduzir"
Cohesion: 0.19
Nodes (16): createSystemAudioCapture(), unsupportedAudio, explicarFalha(), verificarServidor(), CONJUNTO, idiomaDoDesktop(), IDIOMAS, normalizeLanguage() (+8 more)

### Community 81 - "icon.js"
Cohesion: 0.17
Nodes (12): ANEL, BARRAS, dentroDaBarra(), dentroDoQuadrado(), dentroDoSimbolo(), desenharIcone(), FUNDO, LIMAO (+4 more)

### Community 82 - "Vértice"
Cohesion: 0.11
Nodes (18): Accounts and roles (server mode), Audio controls, Features, Language, On first run (Linux), On mobile, Pointing the desktop app at your server, Production and restricted networks (+10 more)

### Community 83 - "Vértice"
Cohesion: 0.11
Nodes (18): Apuntar la app de escritorio a tu servidor, Audio del sistema, Controles de audio, Cuando alguien no oye a nadie, Cuentas y roles (modo servidor), Desde la configuración de la app, En el móvil, En la primera ejecución (Linux) (+10 more)

### Community 84 - "Vértice"
Cohesion: 0.11
Nodes (18): Apontar o app desktop para o seu servidor, Assistir a uma transmissão, Contas e cargos (servidor publicado), Controles de áudio, Idioma, No celular, O que vai na URL, Pela primeira execução (Linux) (+10 more)

### Community 85 - "Progresso da tradução"
Cohesion: 0.11
Nodes (17): client (255/255), desktop (21/21), Ordem de execução, Progresso da tradução, Regras, scripts (72/72), server/accounts (20/20), server/admin (13/13) (+9 more)

### Community 86 - "schemas.js"
Cohesion: 0.11
Nodes (16): anexo, botPublico, canalDeTexto, canalDeVoz, codigoDeSala, comandoAnunciado, descoberta, erro (+8 more)

### Community 87 - "peers.ts"
Cohesion: 0.15
Nodes (12): limitUrls(), preferredTurn(), usableIceServers(), LocalTracks, Peer, peerDirection(), PeerOptions, SentTrack (+4 more)

### Community 88 - "camera-quality.ts"
Cohesion: 0.24
Nodes (12): restricoesDaCamera(), restricoesDeQualidade(), ajustarQualidadeAoCaps(), ALTURAS, CameraCapabilities, CameraQuality, QUADROS, QUALIDADE_PADRAO (+4 more)

### Community 91 - "mock-users.mjs"
Cohesion: 0.12
Nodes (6): args, count, countIndex, memberRole, moderatorRole, NAMES

### Community 92 - "ClienteDeSinalizacao"
Cohesion: 0.30
Nodes (3): releasePlayback(), start(), ClienteDeSinalizacao

### Community 93 - "camera.test.ts"
Cohesion: 0.28
Nodes (14): capacidadesDaTrack(), createCameraActions(), adotar(), alternarCamera(), aplicarQualidadeNaTrack(), avisarFalha(), capturar(), escolherDispositivo() (+6 more)

### Community 94 - "Listener (package.json)"
Cohesion: 0.50
Nodes (3): main, name, version

### Community 95 - "types/roles.ts"
Cohesion: 0.22
Nodes (13): EditorProps, ListaProps, MembrosProps, RolesState, Cargo, CORES_DE_CARGO, ExcecoesDeSala, MembroDoServidor (+5 more)

### Community 97 - "Tipos do Vite"
Cohesion: 0.50
Nodes (3): ImportMeta, ImportMetaEnv, Window

### Community 99 - "createAudioActions"
Cohesion: 0.19
Nodes (11): setMasterVolume(), createAudioActions(), ajustarVolumeGeral(), alternarSoSom(), prepararSupressao(), reprocessarMicrofone(), trocarMicrofone(), trocarModoDeSupressao() (+3 more)

### Community 100 - "deb-updater.test.js"
Cohesion: 0.21
Nodes (11): compararVersoes(), criarAtualizadorDeb(), pacoteDoFeed(), app(), ativos, BYTES, fetchFake(), montar() (+3 more)

### Community 101 - "createAccounts"
Cohesion: 0.28
Nodes (13): createAccounts(), announceMembers(), announceRoles(), applySession(), forgetSocket(), managesMembers(), onMessage(), profileOfSocket() (+5 more)

### Community 106 - "updateMember"
Cohesion: 0.27
Nodes (15): visibleName(), applyLocalAvatar(), avatarMimeOf(), avatarOf(), botoesDe(), guestProfileOf(), localProfile(), onlineSocketOf() (+7 more)

### Community 107 - "CameraSettings.tsx"
Cohesion: 0.25
Nodes (12): AjustesDaCamera(), PopupDaCamera(), qualidadeDoValor(), escolherCamera, escolherQualidadeDaCamera, listarCameras, valorDaQualidade(), escolherCamera() (+4 more)

### Community 108 - "identity.test.js"
Cohesion: 0.19
Nodes (10): cleanDisplayName(), DEFAULT_DAYS_TO_CHANGE_USERNAME, displayNameKey(), MAX_DISPLAY_NAME, MIN_DISPLAY_NAME, clock, registerAccount(), send() (+2 more)

### Community 112 - "signaling/client.test.ts"
Cohesion: 0.23
Nodes (3): CONEXAO, FakeWebSocket, Ouvinte

### Community 114 - "roomPermissions.ts"
Cohesion: 0.22
Nodes (12): MountedGroup, PermissionsState, PermissionTarget, RoomGroupState, VAZIO, PermissoesDaSala, ROOM_PERMISSIONS, RoomPermission (+4 more)

### Community 115 - "shortcuts.test.js"
Cohesion: 0.22
Nodes (9): obterEscutaPassiva(), registrarAtalhos(), atalhoDoTeclado(), atalhoGlobalValido(), criarEscutaPassiva(), MODIFICADORES, NOME_DO_CODIGO, TECLAS (+1 more)

### Community 116 - "Vértice development guide"
Cohesion: 0.15
Nodes (13): CSS, Database migration script, End to end — `pnpm test:e2e`, Inside the client, Known open issues, Language, Publishing a version, Server — `pnpm test:server` and `pnpm test:admin` (+5 more)

### Community 121 - "Guía de desarrollo de Vértice"
Cohesion: 0.17
Nodes (12): CSS, Dentro del cliente, Dónde tocar cada cosa, Extremo a extremo — `pnpm test:e2e`, Guía de desarrollo de Vértice, Idioma, Las cuatro partes, Pendientes conocidos (+4 more)

### Community 122 - "Guia de desenvolvimento do Vértice"
Cohesion: 0.17
Nodes (12): As quatro partes, CSS, Guia de desenvolvimento do Vértice, Idioma, Onde mexer para cada coisa, Pendências conhecidas, Ponta a ponta — `pnpm test:e2e`, Por dentro do cliente (+4 more)

### Community 124 - "Hosting the server"
Cohesion: 0.18
Nodes (10): Checking that TURN works, Hosting the server, HTTPS is not optional, Portainer, Running with Docker and TURN, Server variables, With Docker, Without Docker (+2 more)

### Community 126 - "alternarMicrofone"
Cohesion: 0.25
Nodes (11): alternarMicrofone(), aplicarMicrofoneNaSala(), ligarCaptura(), Audio: the map, System audio: two worlds, Audio: the map, System audio: two worlds, Audio del sistema: dos mundos (+3 more)

### Community 127 - "Pitfalls learned the hard way"
Cohesion: 0.18
Nodes (11): A muted track does not bring the panel down, `confiavel` is not `reducao_dB`, Floating panels are positioned in JS, Opus: both m-lines share payload 111, Pitfalls learned the hard way, Sensitivity control units, The `AudioContext` is born on the first sound, The modular tree in `server/` is partially dead code (+3 more)

### Community 128 - "Trampas aprendidas a la fuerza"
Cohesion: 0.18
Nodes (11): `confiavel` no es `reducao_dB`, El `AudioContext` nace con el primer sonido, El `<video>` remoto necesita `muted`, El árbol modular de `server/` es en parte código muerto, Hay dos `package.json`, y los dos están versionados, La hoja de estilo es la original, Los paneles flotantes se posicionan en JS, Opus: las dos m-lines comparten el payload 111 (+3 more)

### Community 129 - "Armadilhas aprendidas na marra"
Cohesion: 0.18
Nodes (11): A folha de estilo é a original, A árvore modular em `server/` é parcialmente código morto, Armadilhas aprendidas na marra, `confiavel` não é `reducao_dB`, O `AudioContext` nasce no primeiro som, O `<video>` remoto precisa de `muted`, Opus: as duas m-lines compartilham o payload 111, Painéis flutuantes são posicionados em JS (+3 more)

### Community 130 - "accounts/repository.js"
Cohesion: 0.40
Nodes (10): accountOf(), accountValues(), createRepository(), identityOf(), identityValues(), roleOf(), roleValues(), sessionOf() (+2 more)

### Community 131 - "bots-restricted.integration.test.js"
Cohesion: 0.29
Nodes (10): conectarBot(), criarBot(), criarSala(), doBot, doHumano, doPainel(), esperar(), folder (+2 more)

### Community 132 - "svgSeguro"
Cohesion: 0.36
Nodes (8): ATRIBUTOS_ALLOWEDS, escapar(), hrefLocal(), limparArvore(), serializar(), suspeito(), svgSeguro(), TAGS_PERMITIDAS

### Community 133 - "test-rooms.mjs"
Cohesion: 0.22
Nodes (7): checagens, env, linhaDoDono, matar(), matarTudo(), owner, projectRoot

### Community 134 - "HTTP"
Cohesion: 0.20
Nodes (10): Actions (phase 4), Audio as a voice message, Commands in autocomplete, `GET /api/bots/gateway` — discovery, `GET /api/bots/me`, HTTP, Incoming webhook (without a running process), `POST /api/bots/session` (+2 more)

### Community 136 - "updater.test.js"
Cohesion: 0.36
Nodes (7): startUpdater(), criarAtualizador(), estadoIndisponivel(), fakeUpdater(), montar(), UPDATE_EVENT, electron-updater

### Community 137 - "bots-buttons.integration.test.js"
Cohesion: 0.28
Nodes (7): BOTOES, criarSala(), doBot, doHumano, esperar(), folder, send()

### Community 138 - "moderation.integration.test.js"
Cohesion: 0.33
Nodes (7): client(), folder, guest(), login(), register(), sockets, wait()

### Community 139 - "room-permissions.integration.test.js"
Cohesion: 0.28
Nodes (5): abertos, client(), folder, guest(), registrar()

### Community 140 - "quality.ts"
Cohesion: 0.43
Nodes (6): VIDEO, maxBandwidthDaCamera(), ajustar(), aplicarQualidadeDaCamera(), aplicarQualidadeDeEnvio(), maxBandwidth()

### Community 141 - "RoleBadge.tsx"
Cohesion: 0.36
Nodes (6): EtiquetaDeCargo(), Props, isSystemRoleId(), roleDisplayName(), SYSTEM_ROLE_KEYS, SystemRoleId

### Community 142 - "alternarSurdez"
Cohesion: 0.57
Nodes (8): alternarSurdez(), state(), elemento(), How the tests drive the app, How the tests drive the app, Cómo las pruebas dirigen la app, Como os testes dirigem o app, clicar()

### Community 144 - "Running"
Cohesion: 0.25
Nodes (8): CI and releases, Desktop application, Handshake and versions, If the app does not open, Password-protected rooms, Running, Scripts, Testing like the deployment

### Community 145 - "Ejecutar"
Cohesion: 0.25
Nodes (8): App de escritorio, CI y releases, Ejecutar, Handshake y versiones, Probar como en el despliegue, Salas con contraseña, Scripts, Si la app no abre

### Community 146 - "Executar"
Cohesion: 0.25
Nodes (8): Aperto de mão e versões, Aplicativo desktop, CI e releases, Executar, Salas com senha, Scripts, Se o app não abrir, Testar como no deploy

### Community 147 - "policies.js"
Cohesion: 0.43
Nodes (6): authorizeMessage(), HTTP_ROUTES, httpPolicy(), KNOWN_MESSAGES, KNOWN_ROUTES, MESSAGES

### Community 148 - "profilePosition"
Cohesion: 0.50
Nodes (8): profilePosition(), assignRole(), canManageRole(), memberOf(), removeRole(), removeRoleFrom(), reorderRoles(), require()

### Community 149 - "textChannels"
Cohesion: 0.43
Nodes (7): textChannels(), voiceChannels(), English names (2026-10), createRepository(), json(), toBot(), toRow()

### Community 150 - "accounts.js"
Cohesion: 0.46
Nodes (6): accountMode(), accountsConfig(), daysValue(), MODES, normalizeMode(), numberValue()

### Community 151 - "groups.integration.test.js"
Cohesion: 0.32
Nodes (6): abertos, client(), folder, guest(), LAYOUT, registrar()

### Community 152 - "setGroupPermission"
Cohesion: 0.39
Nodes (8): announceGroups(), canEditGroups(), findGroup(), saveLayoutToDatabase(), sendGroupPermissions(), setGroupPermission(), setGroups(), withPermissions()

### Community 153 - "Alojar el servidor"
Cohesion: 0.29
Nodes (7): Alojar el servidor, Comprobar que TURN funciona, Con Docker, HTTPS no es opcional, Levantar con Docker, junto con TURN, Portainer, Sin Docker

### Community 154 - "Hospedar o servidor"
Cohesion: 0.29
Nodes (7): Com Docker, Conferir que o TURN funciona, Hospedar o servidor, HTTPS não é opcional, Portainer, Sem Docker, Subir com Docker, junto com o TURN

### Community 155 - "test-effects.mjs"
Cohesion: 0.33
Nodes (4): dados, login(), results, wait()

### Community 156 - "rooms.test.js"
Cohesion: 0.38
Nodes (6): abertos, aListaCom(), client(), contaLocal(), folder, room()

### Community 157 - "highlight.ts"
Cohesion: 0.47
Nodes (4): highlight(), knownLanguage(), LANGUAGES, highlight.js

### Community 158 - "accounts/language.test.js"
Cohesion: 0.53
Nodes (5): last(), registerAccount(), send(), socket(), sockets

## Knowledge Gaps
- **27 isolated node(s):** `@capacitor/android`, `@capacitor/core`, `jose`, `kysely`, `minio` (+22 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1339 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **69 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `vitest` connect `App.tsx` to `LoginModal.tsx`, `getDesktopBridge`, `MixMinus`, `svgSeguro`, `ContextoFalso`, `quality.ts`, `signaling-internal.ts`, `notices.ts`, `react`, `protocol.ts`, `ChatItem.tsx`, `ref_node_path`, `VoiceStage.tsx`, `AppNotice.tsx`, `EffectsPanel.tsx`, `Metadados do package.json`, `Sidebar.tsx`, `AudioPanel.tsx`, `stores/audio.ts`, `highlight.ts`, `runtime/audio.ts`, `Composer.tsx`, `BotButtons.tsx`, `stage.test.ts`, `CallControls.tsx`, `microphone.ts`, `domain.ts`, `notify.ts`, `signaling/client.ts`, `UserAvatar`, `Top.tsx`, `i18n/index.ts`, `RoleManager.tsx`, `RoomPermissionsModal.tsx`, `chat/client.ts`, `PeopleList.tsx`, `screen-capture.ts`, `peers.ts`, `camera-quality.ts`, `camera.test.ts`, `CameraSettings.tsx`, `signaling/client.test.ts`?**
  _High betweenness centrality (0.271) - this node is a cross-community bridge._
- **What connects `@capacitor/android`, `@capacitor/core`, `jose` to the rest of the system?**
  _27 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `LoginModal.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.12380952380952381 - nodes in this community are weakly interconnected._
- **Why does `electron` connect `Teste de chamada` to `Processo principal do Electron`, `test-deaf-stream.mjs`, `icon.js`, `ref_node_path`, `Metadados do package.json`?**
  _High betweenness centrality (0.052) - this node is a cross-community bridge._
- **Should `Servidor modular (app e config)` be split into smaller, more focused modules?**
  _Cohesion score 0.057124310288867254 - nodes in this community are weakly interconnected._
- **Why does `Buttons on the bot card` connect `createGateway` to `react`, `signal`?**
  _High betweenness centrality (0.032) - this node is a cross-community bridge._
- **Should `Scripts do package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.03333333333333333 - nodes in this community are weakly interconnected._