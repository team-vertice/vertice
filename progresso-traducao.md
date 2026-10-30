# Progresso da tradução

Checklist por arquivo de código. `[ ]` = ainda tem código em português; `[x]` = código, comentários e referências traduzidos, com testes passando.

## Regras

- Cada arquivo é traduzido por inteiro: nomes de funções, variáveis, parâmetros, tipos, interfaces, classes, constantes e comentários.
- Antes de renomear algo exportado, todas as referências são localizadas e atualizadas.
- Campos, tipos de mensagem, rotas e valores do protocolo continuam em português para não quebrar clientes antigos, bots e dados existentes.
- Conteúdo gerado por usuário (nomes de salas, mensagens, nicks, cargos personalizados) não é traduzido.
- Nenhum arquivo é marcado sem rodar o teste/check correspondente.

**Progresso:** 99/451 arquivos.

## Ordem de execução

1. `server/chat` (base do chat, de baixo para cima)
2. `server/accounts`, `server/rooms`, `server/bots`, `server/admin`, `server/effects`, `server/config`, `server/app`, `server/infrastructure`
3. `server` (raiz), `client`, `desktop`, `scripts`, `shared`

## server/chat (14/14)

- [x] `server/chat/chat.test.js`
- [x] `server/chat/database.js`
- [ ] `server/chat/http.js`
- [ ] `server/chat/index.js`
- [x] `server/chat/migration-english.js`
- [x] `server/chat/migrations.js`
- [x] `server/chat/preview.js`
- [x] `server/chat/preview.test.js`
- [x] `server/chat/repository.js`
- [x] `server/chat/service.js`
- [x] `server/chat/signature.js`
- [x] `server/chat/storage-s3.js`
- [x] `server/chat/storage.js`
- [x] `server/chat/storage.test.js`

## server/accounts (20/20)

- [x] `server/accounts/accounts.test.js`
- [x] `server/accounts/google-login.test.js`
- [x] `server/accounts/google.js`
- [x] `server/accounts/guests.test.js`
- [x] `server/accounts/identity.js`
- [x] `server/accounts/identity.test.js`
- [x] `server/accounts/index.js`
- [x] `server/accounts/jwt.js`
- [x] `server/accounts/jwt.test.js`
- [x] `server/accounts/language.test.js`
- [x] `server/accounts/migration-english.js`
- [x] `server/accounts/migrations.js`
- [x] `server/accounts/password.js`
- [x] `server/accounts/policies.js`
- [x] `server/accounts/policies.test.js`
- [x] `server/accounts/repository.js`
- [x] `server/accounts/roles.js`
- [x] `server/accounts/room-permissions.js`
- [x] `server/accounts/room-permissions.test.js`
- [x] `server/accounts/service.js`

## server/rooms (7/7)

- [x] `server/rooms/groups.js`
- [x] `server/rooms/inheritance.js`
- [x] `server/rooms/inheritance.test.js`
- [x] `server/rooms/migration-english.js`
- [x] `server/rooms/migrations.js`
- [x] `server/rooms/persistence.js`
- [x] `server/rooms/persistence.test.js`

## server/bots (0/18)

- [ ] `server/bots/api.js`
- [ ] `server/bots/contract-api.test.js`
- [ ] `server/bots/contract.js`
- [ ] `server/bots/contract.test.js`
- [ ] `server/bots/gateway.js`
- [ ] `server/bots/index.js`
- [ ] `server/bots/migration-english.js`
- [ ] `server/bots/migrations.js`
- [ ] `server/bots/repository.js`
- [ ] `server/bots/service.js`
- [ ] `server/bots/service.test.js`
- [ ] `server/bots/specification/asyncapi.js`
- [ ] `server/bots/specification/index.js`
- [ ] `server/bots/specification/openapi.js`
- [ ] `server/bots/specification/page.js`
- [ ] `server/bots/specification/paths.js`
- [ ] `server/bots/specification/schemas-async.js`
- [ ] `server/bots/specification/schemas.js`

## server/admin (12/13)

- [x] `server/admin/admin.js`
- [x] `server/admin/admin.test.js`
- [x] `server/admin/bots.js`
- [x] `server/admin/installers.js`
- [x] `server/admin/installers.test.js`
- [x] `server/admin/log.js`
- [x] `server/admin/log.test.js`
- [x] `server/admin/migration-english-levels.js`
- [x] `server/admin/migration-english.js`
- [x] `server/admin/migrations.js`
- [ ] `server/admin/page.js`
- [x] `server/admin/persistence.js`
- [x] `server/admin/persistence.test.js`

## server/effects (0/3)

- [ ] `server/effects/effects.test.js`
- [ ] `server/effects/index.js`
- [ ] `server/effects/migration-english.js`

## server/config (6/6)

- [x] `server/config/accounts.js`
- [x] `server/config/accounts.test.js`
- [x] `server/config/ice.js`
- [x] `server/config/language.js`
- [x] `server/config/language.test.js`
- [x] `server/config/server.js`

## server/app (2/2)

- [x] `server/app/create-server.js`
- [x] `server/app/start-server.js`

## server/infrastructure (4/4)

- [x] `server/infrastructure/http/http-handler.js`
- [x] `server/infrastructure/http/static-files.js`
- [x] `server/infrastructure/websocket/connection-handler.js`
- [x] `server/infrastructure/websocket/message-handler.js`

## server (raiz) (2/16)

- [ ] `server/accounts.integration.test.js`
- [ ] `server/accounts.local.test.js`
- [ ] `server/bots-buttons.integration.test.js`
- [ ] `server/bots-group.integration.test.js`
- [ ] `server/bots-presence.integration.test.js`
- [ ] `server/bots-restricted.integration.test.js`
- [ ] `server/bots-voice.integration.test.js`
- [ ] `server/bots.integration.test.js`
- [ ] `server/group-permissions.integration.test.js`
- [ ] `server/groups.integration.test.js`
- [x] `server/index.js`
- [ ] `server/mentions.integration.test.js`
- [ ] `server/people.integration.test.js`
- [ ] `server/room-permissions.integration.test.js`
- [ ] `server/rooms.test.js`
- [x] `server/server.js`

## client (0/255)

- [ ] `client/index.html`
- [ ] `client/public/config.js`
- [ ] `client/public/fonts.css`
- [ ] `client/public/mix-minus.js`
- [ ] `client/public/process-loopback.js`
- [ ] `client/src/app/App.tsx`
- [ ] `client/src/app/useBodyClasses.ts`
- [ ] `client/src/components/Button.css`
- [ ] `client/src/components/Button.tsx`
- [ ] `client/src/components/Icon.tsx`
- [ ] `client/src/components/Icons/mic.tsx`
- [ ] `client/src/components/Icons/phone.tsx`
- [ ] `client/src/components/Modal.css`
- [ ] `client/src/components/Modal.test.tsx`
- [ ] `client/src/components/Modal.tsx`
- [ ] `client/src/components/Notice.css`
- [ ] `client/src/components/Notice.test.tsx`
- [ ] `client/src/components/Notice.tsx`
- [ ] `client/src/components/Panel.css`
- [ ] `client/src/components/Panel.tsx`
- [ ] `client/src/components/Slider.css`
- [ ] `client/src/components/Slider.tsx`
- [ ] `client/src/components/Switch.css`
- [ ] `client/src/components/Switch.tsx`
- [ ] `client/src/config/index.ts`
- [ ] `client/src/features/audio/AudioPanel.test.tsx`
- [ ] `client/src/features/audio/AudioPanel.tsx`
- [ ] `client/src/features/audio/VolumePanel.tsx`
- [ ] `client/src/features/audio/useDevices.ts`
- [ ] `client/src/features/audio/useMicrophoneLevel.ts`
- [ ] `client/src/features/auth/GoogleButton.css`
- [ ] `client/src/features/auth/GoogleButton.tsx`
- [ ] `client/src/features/auth/IncompatibilityNotice.tsx`
- [ ] `client/src/features/auth/LoginModal.css`
- [ ] `client/src/features/auth/LoginModal.server.test.tsx`
- [ ] `client/src/features/auth/LoginModal.test.tsx`
- [ ] `client/src/features/auth/LoginModal.tsx`
- [ ] `client/src/features/auth/ServerSettings.tsx`
- [ ] `client/src/features/call/BotButtons.test.tsx`
- [ ] `client/src/features/call/BotButtons.tsx`
- [ ] `client/src/features/call/CallControls.test.tsx`
- [ ] `client/src/features/call/CallControls.tsx`
- [ ] `client/src/features/call/PingMeter.css`
- [ ] `client/src/features/call/PingMeter.test.tsx`
- [ ] `client/src/features/call/PingMeter.tsx`
- [ ] `client/src/features/call/RemoteVideo.css`
- [ ] `client/src/features/call/RemoteVideo.test.tsx`
- [ ] `client/src/features/call/RemoteVideo.tsx`
- [ ] `client/src/features/call/RoomPreview.css`
- [ ] `client/src/features/call/RoomPreview.test.tsx`
- [ ] `client/src/features/call/RoomPreview.tsx`
- [ ] `client/src/features/call/Top.test.tsx`
- [ ] `client/src/features/call/Top.tsx`
- [ ] `client/src/features/call/VoiceStage.tsx`
- [ ] `client/src/features/chat/ChatButton.css`
- [ ] `client/src/features/chat/ChatButton.tsx`
- [ ] `client/src/features/chat/ChatDrawer.css`
- [ ] `client/src/features/chat/ChatDrawer.test.tsx`
- [ ] `client/src/features/chat/ChatDrawer.tsx`
- [ ] `client/src/features/chat/ChatItem.css`
- [ ] `client/src/features/chat/ChatItem.test.tsx`
- [ ] `client/src/features/chat/ChatItem.tsx`
- [ ] `client/src/features/chat/ChatList.css`
- [ ] `client/src/features/chat/ChatList.tsx`
- [ ] `client/src/features/chat/ChatWindow.test.tsx`
- [ ] `client/src/features/chat/ChatWindow.tsx`
- [ ] `client/src/features/chat/Composer.css`
- [ ] `client/src/features/chat/Composer.test.tsx`
- [ ] `client/src/features/chat/Composer.tsx`
- [ ] `client/src/features/chat/ImageViewer.css`
- [ ] `client/src/features/chat/ImageViewer.tsx`
- [ ] `client/src/features/chat/MessageText.css`
- [ ] `client/src/features/chat/MessageText.tsx`
- [ ] `client/src/features/chat/PeopleDrawer.tsx`
- [ ] `client/src/features/chat/PeopleList.css`
- [ ] `client/src/features/chat/PeopleList.test.tsx`
- [ ] `client/src/features/chat/PeopleList.tsx`
- [ ] `client/src/features/chat/PreviewCard.css`
- [ ] `client/src/features/chat/PreviewCard.tsx`
- [ ] `client/src/features/chat/TextRoom.css`
- [ ] `client/src/features/chat/TextRoom.test.tsx`
- [ ] `client/src/features/chat/TextRoom.tsx`
- [ ] `client/src/features/chat/YouTubeEmbed.css`
- [ ] `client/src/features/chat/YouTubeEmbed.tsx`
- [ ] `client/src/features/chat/commands.test.ts`
- [ ] `client/src/features/chat/commands.ts`
- [ ] `client/src/features/chat/mentions.test.ts`
- [ ] `client/src/features/chat/mentions.ts`
- [x] `client/src/features/chat/types.ts`
- [ ] `client/src/features/chat/useButtonDrag.ts`
- [ ] `client/src/features/chat/useChosenOutput.test.tsx`
- [ ] `client/src/features/chat/useChosenOutput.ts`
- [ ] `client/src/features/chat/useFileDrag.ts`
- [ ] `client/src/features/downloads/AppNotice.css`
- [ ] `client/src/features/downloads/AppNotice.test.tsx`
- [ ] `client/src/features/downloads/AppNotice.tsx`
- [ ] `client/src/features/effects/ClipEditor.tsx`
- [ ] `client/src/features/effects/EffectIcon.tsx`
- [ ] `client/src/features/effects/EffectsPanel.css`
- [ ] `client/src/features/effects/EffectsPanel.test.tsx`
- [ ] `client/src/features/effects/EffectsPanel.tsx`
- [ ] `client/src/features/language/LanguageSelector.css`
- [ ] `client/src/features/language/LanguageSelector.test.tsx`
- [ ] `client/src/features/language/LanguageSelector.tsx`
- [ ] `client/src/features/notifications/NotificationSettings.test.tsx`
- [ ] `client/src/features/notifications/NotificationSettings.tsx`
- [ ] `client/src/features/roles/RoleBadge.css`
- [ ] `client/src/features/roles/RoleBadge.tsx`
- [ ] `client/src/features/roles/RoleManager.css`
- [ ] `client/src/features/roles/RoleManager.test.tsx`
- [ ] `client/src/features/roles/RoleManager.tsx`
- [ ] `client/src/features/rooms/CreateRoomModal.css`
- [ ] `client/src/features/rooms/CreateRoomModal.test.tsx`
- [ ] `client/src/features/rooms/CreateRoomModal.tsx`
- [ ] `client/src/features/rooms/RoomPasswordModal.test.tsx`
- [ ] `client/src/features/rooms/RoomPasswordModal.tsx`
- [ ] `client/src/features/rooms/RoomPermissionsModal.css`
- [ ] `client/src/features/rooms/RoomPermissionsModal.test.tsx`
- [ ] `client/src/features/rooms/RoomPermissionsModal.tsx`
- [ ] `client/src/features/rooms/RoomRow.tsx`
- [ ] `client/src/features/rooms/Sidebar.css`
- [ ] `client/src/features/rooms/Sidebar.test.tsx`
- [ ] `client/src/features/rooms/Sidebar.tsx`
- [ ] `client/src/features/screenShake/index.ts`
- [ ] `client/src/features/screenshare/LocalPreview.css`
- [ ] `client/src/features/screenshare/LocalPreview.test.tsx`
- [ ] `client/src/features/screenshare/LocalPreview.tsx`
- [ ] `client/src/features/screenshare/ScreenSelector.css`
- [ ] `client/src/features/screenshare/ScreenSelector.test.tsx`
- [ ] `client/src/features/screenshare/ScreenSelector.tsx`
- [ ] `client/src/features/shortcuts/ShortcutSettings.css`
- [ ] `client/src/features/shortcuts/ShortcutSettings.test.tsx`
- [ ] `client/src/features/shortcuts/ShortcutSettings.tsx`
- [ ] `client/src/features/window/TitleBar.css`
- [ ] `client/src/features/window/TitleBar.test.tsx`
- [ ] `client/src/features/window/TitleBar.tsx`
- [ ] `client/src/hooks/useFloatingPanel.test.tsx`
- [ ] `client/src/hooks/useFloatingPanel.ts`
- [ ] `client/src/hooks/useKeyboardShortcuts.test.tsx`
- [ ] `client/src/hooks/useKeyboardShortcuts.ts`
- [ ] `client/src/hooks/useSpeaking.ts`
- [ ] `client/src/hooks/useWindowFocus.ts`
- [ ] `client/src/i18n/i18n.test.ts`
- [ ] `client/src/i18n/index.ts`
- [ ] `client/src/i18n/languages.ts`
- [ ] `client/src/i18n/locales.test.ts`
- [ ] `client/src/i18n/types.d.ts`
- [ ] `client/src/i18n/useLanguage.ts`
- [x] `client/src/lib/accounts/session.ts`
- [ ] `client/src/lib/audio/echoEstimator.test.ts`
- [x] `client/src/lib/audio/echoEstimator.ts`
- [ ] `client/src/lib/audio/graph.test.ts`
- [x] `client/src/lib/audio/graph.ts`
- [ ] `client/src/lib/audio/microphone.test.ts`
- [x] `client/src/lib/audio/microphone.ts`
- [ ] `client/src/lib/audio/microphoneRecording.ts`
- [ ] `client/src/lib/audio/mixMinus.test.ts`
- [ ] `client/src/lib/audio/notices.test.ts`
- [x] `client/src/lib/audio/notices.ts`
- [x] `client/src/lib/audio/protection.ts`
- [ ] `client/src/lib/audio/speech.test.ts`
- [x] `client/src/lib/audio/speech.ts`
- [ ] `client/src/lib/button-styles.test.ts`
- [ ] `client/src/lib/button-styles.ts`
- [ ] `client/src/lib/chat/client.test.ts`
- [x] `client/src/lib/chat/client.ts`
- [ ] `client/src/lib/chat/highlight.test.ts`
- [x] `client/src/lib/chat/highlight.ts`
- [ ] `client/src/lib/chat/links.test.ts`
- [x] `client/src/lib/chat/links.ts`
- [ ] `client/src/lib/chat/markdown.test.ts`
- [x] `client/src/lib/chat/markdown.ts`
- [ ] `client/src/lib/chat/recorder.test.ts`
- [x] `client/src/lib/chat/recorder.ts`
- [ ] `client/src/lib/desktop/bridge.ts`
- [ ] `client/src/lib/downloads/downloads.test.ts`
- [ ] `client/src/lib/downloads/downloads.ts`
- [ ] `client/src/lib/effects/audio.test.ts`
- [ ] `client/src/lib/effects/audio.ts`
- [ ] `client/src/lib/effects/client.ts`
- [ ] `client/src/lib/format.test.ts`
- [ ] `client/src/lib/format.ts`
- [ ] `client/src/lib/identity/client.test.ts`
- [ ] `client/src/lib/identity/client.ts`
- [ ] `client/src/lib/identity/rememberedName.test.ts`
- [ ] `client/src/lib/identity/rememberedName.ts`
- [ ] `client/src/lib/notifications/notify.test.ts`
- [ ] `client/src/lib/notifications/notify.ts`
- [ ] `client/src/lib/notifications/rules.test.ts`
- [ ] `client/src/lib/notifications/rules.ts`
- [ ] `client/src/lib/roles/client.test.ts`
- [x] `client/src/lib/roles/client.ts`
- [ ] `client/src/lib/roles/displayName.ts`
- [x] `client/src/lib/rooms/client.ts`
- [ ] `client/src/lib/rooms/commands.test.ts`
- [ ] `client/src/lib/rooms/commands.ts`
- [ ] `client/src/lib/rooms/groups.test.ts`
- [x] `client/src/lib/rooms/groups.ts`
- [ ] `client/src/lib/rooms/layout.test.ts`
- [x] `client/src/lib/rooms/layout.ts`
- [ ] `client/src/lib/rooms/people.test.ts`
- [x] `client/src/lib/rooms/people.ts`
- [ ] `client/src/lib/runtime.test.ts`
- [ ] `client/src/lib/runtime.ts`
- [ ] `client/src/lib/runtime/attention.ts`
- [ ] `client/src/lib/runtime/audio.test.ts`
- [ ] `client/src/lib/runtime/audio.ts`
- [ ] `client/src/lib/runtime/index.ts`
- [ ] `client/src/lib/runtime/streaming.ts`
- [ ] `client/src/lib/serverMessages.test.ts`
- [ ] `client/src/lib/serverMessages.ts`
- [ ] `client/src/lib/shortcuts/shortcuts.test.ts`
- [ ] `client/src/lib/shortcuts/shortcuts.ts`
- [ ] `client/src/lib/signaling/client.ts`
- [ ] `client/src/lib/svg.test.ts`
- [ ] `client/src/lib/svg.ts`
- [ ] `client/src/lib/text-with-buttons.test.ts`
- [ ] `client/src/lib/text-with-buttons.ts`
- [ ] `client/src/lib/webrtc/peers.test.ts`
- [x] `client/src/lib/webrtc/peers.ts`
- [ ] `client/src/lib/webrtc/quality.test.ts`
- [x] `client/src/lib/webrtc/quality.ts`
- [ ] `client/src/lib/webrtc/sdp.test.ts`
- [x] `client/src/lib/webrtc/sdp.ts`
- [ ] `client/src/lib/webrtc/stage.test.ts`
- [x] `client/src/lib/webrtc/stage.ts`
- [ ] `client/src/main.tsx`
- [ ] `client/src/stores/audio.test.ts`
- [x] `client/src/stores/audio.ts`
- [ ] `client/src/stores/call.test.ts`
- [x] `client/src/stores/call.ts`
- [ ] `client/src/stores/chat.test.ts`
- [ ] `client/src/stores/chat.ts`
- [ ] `client/src/stores/commands.ts`
- [ ] `client/src/stores/effects.ts`
- [ ] `client/src/stores/groups.ts`
- [x] `client/src/stores/identity.ts`
- [ ] `client/src/stores/people.ts`
- [x] `client/src/stores/roles.ts`
- [x] `client/src/stores/roomPermissions.ts`
- [ ] `client/src/stores/shortcuts.test.ts`
- [ ] `client/src/stores/shortcuts.ts`
- [ ] `client/src/stores/streaming.test.ts`
- [x] `client/src/stores/streaming.ts`
- [ ] `client/src/styles/actions.css`
- [ ] `client/src/styles/base.css`
- [ ] `client/src/styles/scrollbars.css`
- [ ] `client/src/testing/exposure.ts`
- [ ] `client/src/testing/setup.ts`
- [x] `client/src/types/chat.ts`
- [x] `client/src/types/domain.ts`
- [x] `client/src/types/roles.ts`
- [ ] `client/src/types/signaling.ts`
- [ ] `client/src/types/vite-env.d.ts`
- [ ] `client/vite.config.ts`

## desktop (0/21)

- [ ] `desktop/audio-capture.js`
- [ ] `desktop/electron-main.js`
- [ ] `desktop/i18n.js`
- [ ] `desktop/icon.js`
- [ ] `desktop/icon.test.js`
- [ ] `desktop/notification-i18n.js`
- [ ] `desktop/notification-page.js`
- [ ] `desktop/notification-preload.cjs`
- [ ] `desktop/notification.html`
- [ ] `desktop/notifications.js`
- [ ] `desktop/notifications.test.js`
- [ ] `desktop/preload.cjs`
- [ ] `desktop/process-loopback.cs`
- [ ] `desktop/setup-preload.cjs`
- [ ] `desktop/setup.html`
- [ ] `desktop/shortcuts.js`
- [ ] `desktop/shortcuts.test.js`
- [ ] `desktop/system-audio.js`
- [ ] `desktop/tray.js`
- [ ] `desktop/tray.test.js`
- [ ] `desktop/windows-system-audio.js`

## scripts (0/72)

- [ ] `scripts/build-process-loopback.mjs`
- [ ] `scripts/build-server.mjs`
- [ ] `scripts/build-windows.mjs`
- [ ] `scripts/drive-audio.js`
- [ ] `scripts/drive-chat.js`
- [ ] `scripts/drive-controls.js`
- [ ] `scripts/drive-deaf-stream.js`
- [ ] `scripts/drive-disconnect.js`
- [ ] `scripts/drive-echo.js`
- [ ] `scripts/drive-hosted.js`
- [ ] `scripts/drive-join-with-password.js`
- [ ] `scripts/drive-listen-return.js`
- [ ] `scripts/drive-listen-voice.js`
- [ ] `scripts/drive-observe-speech.js`
- [ ] `scripts/drive-observe.js`
- [ ] `scripts/drive-return-delay.js`
- [ ] `scripts/drive-room-with-password.js`
- [ ] `scripts/drive-setup.js`
- [ ] `scripts/drive-share-audio.js`
- [ ] `scripts/drive-share.js`
- [ ] `scripts/drive-sounds.js`
- [ ] `scripts/drive-speech-bursts.js`
- [ ] `scripts/drive-speech.js`
- [ ] `scripts/drive-stop-sharing.js`
- [ ] `scripts/drive-sweep.js`
- [ ] `scripts/drive-switch-room.js`
- [ ] `scripts/drive-ui.js`
- [ ] `scripts/electron-args.mjs`
- [ ] `scripts/export-bot-contract.mjs`
- [ ] `scripts/generate-icons.mjs`
- [ ] `scripts/launch.mjs`
- [ ] `scripts/listener/main.cjs`
- [ ] `scripts/listener/measure-chat-audio.js`
- [ ] `scripts/listener/measure-chat.js`
- [ ] `scripts/listener/measure-mobile.js`
- [ ] `scripts/listener/measure-outside.js`
- [ ] `scripts/listener/measure-peek-visual.js`
- [ ] `scripts/listener/measure-peek.js`
- [ ] `scripts/listener/measure-recorded-voice.js`
- [ ] `scripts/listener/measure-rich-chat.js`
- [ ] `scripts/listener/measure-room.js`
- [ ] `scripts/listener/measure-stutter.js`
- [ ] `scripts/listener/measure-turn.js`
- [ ] `scripts/listener/measure-voice-dom.js`
- [ ] `scripts/listener/measure-voice-in-graph.js`
- [ ] `scripts/listener/measure-voice.js`
- [ ] `scripts/listener/measure.js`
- [ ] `scripts/migrate-effects-to-minio.mjs`
- [ ] `scripts/shot.mjs`
- [ ] `scripts/smoke.mjs`
- [ ] `scripts/stutter-detector.js`
- [ ] `scripts/test-audio.mjs`
- [ ] `scripts/test-call.mjs`
- [ ] `scripts/test-chat.mjs`
- [ ] `scripts/test-controls.mjs`
- [ ] `scripts/test-deaf-stream.mjs`
- [ ] `scripts/test-echo.mjs`
- [ ] `scripts/test-effects.mjs`
- [ ] `scripts/test-groups.mjs`
- [ ] `scripts/test-heartbeat.mjs`
- [ ] `scripts/test-hosted.mjs`
- [ ] `scripts/test-mobile.mjs`
- [ ] `scripts/test-reconnect.mjs`
- [ ] `scripts/test-return.mjs`
- [ ] `scripts/test-rooms.mjs`
- [ ] `scripts/test-setup.mjs`
- [ ] `scripts/test-signaling.mjs`
- [ ] `scripts/test-sounds.mjs`
- [ ] `scripts/test-speech.mjs`
- [ ] `scripts/test-sweep.mjs`
- [ ] `scripts/test-turn.mjs`
- [ ] `scripts/test-voice.mjs`

## shared (0/0)
