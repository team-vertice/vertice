# Progresso da tradução

> Revisado em **2026-12-17**: este é o checklist histórico da tradução concluída
> em 2026-10. Módulos e arquivos criados depois (ex.: `server/releases.js`,
> `server/home/`, `server/vpn/`, `server/central-*.js`, `desktop/update-*.js`)
> seguem a mesma convenção, mas não fazem parte desta contagem antiga.

Checklist por arquivo de código. `[ ]` = ainda tem código em português; `[x]` = código, comentários e referências traduzidos, com testes passando.

## Regras

- Cada arquivo é traduzido por inteiro: nomes de funções, variáveis, parâmetros, tipos, interfaces, classes, constantes e comentários.
- Antes de renomear algo exportado, todas as referências são localizadas e atualizadas.
- Campos, tipos de mensagem, rotas e valores do protocolo continuam em português para não quebrar clientes antigos, bots e dados existentes.
- Conteúdo gerado por usuário (nomes de salas, mensagens, nicks, cargos personalizados) não é traduzido.
- Nenhum arquivo é marcado sem rodar o teste/check correspondente.

**Progresso:** 451/451 arquivos.

## Ordem de execução

1. `server/chat` (base do chat, de baixo para cima)
2. `server/accounts`, `server/rooms`, `server/bots`, `server/admin`, `server/effects`, `server/config`, `server/app`, `server/infrastructure`
3. `server` (raiz), `client`, `desktop`, `scripts`, `shared`

## server/chat (14/14)

- [x] `server/chat/chat.test.js`
- [x] `server/chat/database.js`
- [x] `server/chat/http.js`
- [x] `server/chat/index.js`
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

## server/bots (18/18)

- [x] `server/bots/api.js`
- [x] `server/bots/contract-api.test.js`
- [x] `server/bots/contract.js`
- [x] `server/bots/contract.test.js`
- [x] `server/bots/gateway.js`
- [x] `server/bots/index.js`
- [x] `server/bots/migration-english.js`
- [x] `server/bots/migrations.js`
- [x] `server/bots/repository.js`
- [x] `server/bots/service.js`
- [x] `server/bots/service.test.js`
- [x] `server/bots/specification/asyncapi.js`
- [x] `server/bots/specification/index.js`
- [x] `server/bots/specification/openapi.js`
- [x] `server/bots/specification/page.js`
- [x] `server/bots/specification/paths.js`
- [x] `server/bots/specification/schemas-async.js`
- [x] `server/bots/specification/schemas.js`

## server/admin (13/13)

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
- [x] `server/admin/page.js`
- [x] `server/admin/persistence.js`
- [x] `server/admin/persistence.test.js`

## server/effects (3/3)

- [x] `server/effects/effects.test.js`
- [x] `server/effects/index.js`
- [x] `server/effects/migration-english.js`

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

## server (raiz) (16/16)

- [x] `server/accounts.integration.test.js`
- [x] `server/accounts.local.test.js`
- [x] `server/bots-buttons.integration.test.js`
- [x] `server/bots-group.integration.test.js`
- [x] `server/bots-presence.integration.test.js`
- [x] `server/bots-restricted.integration.test.js`
- [x] `server/bots-voice.integration.test.js`
- [x] `server/bots.integration.test.js`
- [x] `server/group-permissions.integration.test.js`
- [x] `server/groups.integration.test.js`
- [x] `server/index.js`
- [x] `server/mentions.integration.test.js`
- [x] `server/people.integration.test.js`
- [x] `server/room-permissions.integration.test.js`
- [x] `server/rooms.test.js`
- [x] `server/server.js`

## client (255/255)

- [x] `client/index.html`
- [x] `client/public/config.js`
- [x] `client/public/fonts.css`
- [x] `client/public/mix-minus.js`
- [x] `client/public/process-loopback.js`
- [x] `client/src/app/App.tsx`
- [x] `client/src/app/useBodyClasses.ts`
- [x] `client/src/components/Button.css`
- [x] `client/src/components/Button.tsx`
- [x] `client/src/components/Icon.tsx`
- [x] `client/src/components/Icons/mic.tsx`
- [x] `client/src/components/Icons/phone.tsx`
- [x] `client/src/components/Modal.css`
- [x] `client/src/components/Modal.test.tsx`
- [x] `client/src/components/Modal.tsx`
- [x] `client/src/components/Notice.css`
- [x] `client/src/components/Notice.test.tsx`
- [x] `client/src/components/Notice.tsx`
- [x] `client/src/components/Panel.css`
- [x] `client/src/components/Panel.tsx`
- [x] `client/src/components/Slider.css`
- [x] `client/src/components/Slider.tsx`
- [x] `client/src/components/Switch.css`
- [x] `client/src/components/Switch.tsx`
- [x] `client/src/config/index.ts`
- [x] `client/src/features/audio/AudioPanel.test.tsx`
- [x] `client/src/features/audio/AudioPanel.tsx`
- [x] `client/src/features/audio/VolumePanel.tsx`
- [x] `client/src/features/audio/useDevices.ts`
- [x] `client/src/features/audio/useMicrophoneLevel.ts`
- [x] `client/src/features/auth/GoogleButton.css`
- [x] `client/src/features/auth/GoogleButton.tsx`
- [x] `client/src/features/auth/IncompatibilityNotice.tsx`
- [x] `client/src/features/auth/LoginModal.css`
- [x] `client/src/features/auth/LoginModal.server.test.tsx`
- [x] `client/src/features/auth/LoginModal.test.tsx`
- [x] `client/src/features/auth/LoginModal.tsx`
- [x] `client/src/features/auth/ServerSettings.tsx`
- [x] `client/src/features/call/BotButtons.test.tsx`
- [x] `client/src/features/call/BotButtons.tsx`
- [x] `client/src/features/call/CallControls.test.tsx`
- [x] `client/src/features/call/CallControls.tsx`
- [x] `client/src/features/call/PingMeter.css`
- [x] `client/src/features/call/PingMeter.test.tsx`
- [x] `client/src/features/call/PingMeter.tsx`
- [x] `client/src/features/call/RemoteVideo.css`
- [x] `client/src/features/call/RemoteVideo.test.tsx`
- [x] `client/src/features/call/RemoteVideo.tsx`
- [x] `client/src/features/call/RoomPreview.css`
- [x] `client/src/features/call/RoomPreview.test.tsx`
- [x] `client/src/features/call/RoomPreview.tsx`
- [x] `client/src/features/call/Top.test.tsx`
- [x] `client/src/features/call/Top.tsx`
- [x] `client/src/features/call/VoiceStage.tsx`
- [x] `client/src/features/chat/ChatButton.css`
- [x] `client/src/features/chat/ChatButton.tsx`
- [x] `client/src/features/chat/ChatDrawer.css`
- [x] `client/src/features/chat/ChatDrawer.test.tsx`
- [x] `client/src/features/chat/ChatDrawer.tsx`
- [x] `client/src/features/chat/ChatItem.css`
- [x] `client/src/features/chat/ChatItem.test.tsx`
- [x] `client/src/features/chat/ChatItem.tsx`
- [x] `client/src/features/chat/ChatList.css`
- [x] `client/src/features/chat/ChatList.tsx`
- [x] `client/src/features/chat/ChatWindow.test.tsx`
- [x] `client/src/features/chat/ChatWindow.tsx`
- [x] `client/src/features/chat/Composer.css`
- [x] `client/src/features/chat/Composer.test.tsx`
- [x] `client/src/features/chat/Composer.tsx`
- [x] `client/src/features/chat/ImageViewer.css`
- [x] `client/src/features/chat/ImageViewer.tsx`
- [x] `client/src/features/chat/MessageText.css`
- [x] `client/src/features/chat/MessageText.tsx`
- [x] `client/src/features/chat/PeopleDrawer.tsx`
- [x] `client/src/features/chat/PeopleList.css`
- [x] `client/src/features/chat/PeopleList.test.tsx`
- [x] `client/src/features/chat/PeopleList.tsx`
- [x] `client/src/features/chat/PreviewCard.css`
- [x] `client/src/features/chat/PreviewCard.tsx`
- [x] `client/src/features/chat/TextRoom.css`
- [x] `client/src/features/chat/TextRoom.test.tsx`
- [x] `client/src/features/chat/TextRoom.tsx`
- [x] `client/src/features/chat/YouTubeEmbed.css`
- [x] `client/src/features/chat/YouTubeEmbed.tsx`
- [x] `client/src/features/chat/commands.test.ts`
- [x] `client/src/features/chat/commands.ts`
- [x] `client/src/features/chat/mentions.test.ts`
- [x] `client/src/features/chat/mentions.ts`
- [x] `client/src/features/chat/types.ts`
- [x] `client/src/features/chat/useButtonDrag.ts`
- [x] `client/src/features/chat/useChosenOutput.test.tsx`
- [x] `client/src/features/chat/useChosenOutput.ts`
- [x] `client/src/features/chat/useFileDrag.ts`
- [x] `client/src/features/downloads/AppNotice.css`
- [x] `client/src/features/downloads/AppNotice.test.tsx`
- [x] `client/src/features/downloads/AppNotice.tsx`
- [x] `client/src/features/effects/ClipEditor.tsx`
- [x] `client/src/features/effects/EffectIcon.tsx`
- [x] `client/src/features/effects/EffectsPanel.css`
- [x] `client/src/features/effects/EffectsPanel.test.tsx`
- [x] `client/src/features/effects/EffectsPanel.tsx`
- [x] `client/src/features/language/LanguageSelector.css`
- [x] `client/src/features/language/LanguageSelector.test.tsx`
- [x] `client/src/features/language/LanguageSelector.tsx`
- [x] `client/src/features/notifications/NotificationSettings.test.tsx`
- [x] `client/src/features/notifications/NotificationSettings.tsx`
- [x] `client/src/features/roles/RoleBadge.css`
- [x] `client/src/features/roles/RoleBadge.tsx`
- [x] `client/src/features/roles/RoleManager.css`
- [x] `client/src/features/roles/RoleManager.test.tsx`
- [x] `client/src/features/roles/RoleManager.tsx`
- [x] `client/src/features/rooms/CreateRoomModal.css`
- [x] `client/src/features/rooms/CreateRoomModal.test.tsx`
- [x] `client/src/features/rooms/CreateRoomModal.tsx`
- [x] `client/src/features/rooms/RoomPasswordModal.test.tsx`
- [x] `client/src/features/rooms/RoomPasswordModal.tsx`
- [x] `client/src/features/rooms/RoomPermissionsModal.css`
- [x] `client/src/features/rooms/RoomPermissionsModal.test.tsx`
- [x] `client/src/features/rooms/RoomPermissionsModal.tsx`
- [x] `client/src/features/rooms/RoomRow.tsx`
- [x] `client/src/features/rooms/Sidebar.css`
- [x] `client/src/features/rooms/Sidebar.test.tsx`
- [x] `client/src/features/rooms/Sidebar.tsx`
- [x] `client/src/features/screenShake/index.ts`
- [x] `client/src/features/screenshare/LocalPreview.css`
- [x] `client/src/features/screenshare/LocalPreview.test.tsx`
- [x] `client/src/features/screenshare/LocalPreview.tsx`
- [x] `client/src/features/screenshare/ScreenSelector.css`
- [x] `client/src/features/screenshare/ScreenSelector.test.tsx`
- [x] `client/src/features/screenshare/ScreenSelector.tsx`
- [x] `client/src/features/shortcuts/ShortcutSettings.css`
- [x] `client/src/features/shortcuts/ShortcutSettings.test.tsx`
- [x] `client/src/features/shortcuts/ShortcutSettings.tsx`
- [x] `client/src/features/window/TitleBar.css`
- [x] `client/src/features/window/TitleBar.test.tsx`
- [x] `client/src/features/window/TitleBar.tsx`
- [x] `client/src/hooks/useFloatingPanel.test.tsx`
- [x] `client/src/hooks/useFloatingPanel.ts`
- [x] `client/src/hooks/useKeyboardShortcuts.test.tsx`
- [x] `client/src/hooks/useKeyboardShortcuts.ts`
- [x] `client/src/hooks/useSpeaking.ts`
- [x] `client/src/hooks/useWindowFocus.ts`
- [x] `client/src/i18n/i18n.test.ts`
- [x] `client/src/i18n/index.ts`
- [x] `client/src/i18n/languages.ts`
- [x] `client/src/i18n/locales.test.ts`
- [x] `client/src/i18n/types.d.ts`
- [x] `client/src/i18n/useLanguage.ts`
- [x] `client/src/lib/accounts/session.ts`
- [x] `client/src/lib/audio/echoEstimator.test.ts`
- [x] `client/src/lib/audio/echoEstimator.ts`
- [x] `client/src/lib/audio/graph.test.ts`
- [x] `client/src/lib/audio/graph.ts`
- [x] `client/src/lib/audio/microphone.test.ts`
- [x] `client/src/lib/audio/microphone.ts`
- [x] `client/src/lib/audio/microphoneRecording.ts`
- [x] `client/src/lib/audio/mixMinus.test.ts`
- [x] `client/src/lib/audio/notices.test.ts`
- [x] `client/src/lib/audio/notices.ts`
- [x] `client/src/lib/audio/protection.ts`
- [x] `client/src/lib/audio/speech.test.ts`
- [x] `client/src/lib/audio/speech.ts`
- [x] `client/src/lib/button-styles.test.ts`
- [x] `client/src/lib/button-styles.ts`
- [x] `client/src/lib/chat/client.test.ts`
- [x] `client/src/lib/chat/client.ts`
- [x] `client/src/lib/chat/highlight.test.ts`
- [x] `client/src/lib/chat/highlight.ts`
- [x] `client/src/lib/chat/links.test.ts`
- [x] `client/src/lib/chat/links.ts`
- [x] `client/src/lib/chat/markdown.test.ts`
- [x] `client/src/lib/chat/markdown.ts`
- [x] `client/src/lib/chat/recorder.test.ts`
- [x] `client/src/lib/chat/recorder.ts`
- [x] `client/src/lib/desktop/bridge.ts`
- [x] `client/src/lib/downloads/downloads.test.ts`
- [x] `client/src/lib/downloads/downloads.ts`
- [x] `client/src/lib/effects/audio.test.ts`
- [x] `client/src/lib/effects/audio.ts`
- [x] `client/src/lib/effects/client.ts`
- [x] `client/src/lib/format.test.ts`
- [x] `client/src/lib/format.ts`
- [x] `client/src/lib/identity/client.test.ts`
- [x] `client/src/lib/identity/client.ts`
- [x] `client/src/lib/identity/rememberedName.test.ts`
- [x] `client/src/lib/identity/rememberedName.ts`
- [x] `client/src/lib/notifications/notify.test.ts`
- [x] `client/src/lib/notifications/notify.ts`
- [x] `client/src/lib/notifications/rules.test.ts`
- [x] `client/src/lib/notifications/rules.ts`
- [x] `client/src/lib/roles/client.test.ts`
- [x] `client/src/lib/roles/client.ts`
- [x] `client/src/lib/roles/displayName.ts`
- [x] `client/src/lib/rooms/client.ts`
- [x] `client/src/lib/rooms/commands.test.ts`
- [x] `client/src/lib/rooms/commands.ts`
- [x] `client/src/lib/rooms/groups.test.ts`
- [x] `client/src/lib/rooms/groups.ts`
- [x] `client/src/lib/rooms/layout.test.ts`
- [x] `client/src/lib/rooms/layout.ts`
- [x] `client/src/lib/rooms/people.test.ts`
- [x] `client/src/lib/rooms/people.ts`
- [x] `client/src/lib/runtime.test.ts`
- [x] `client/src/lib/runtime.ts`
- [x] `client/src/lib/runtime/attention.ts`
- [x] `client/src/lib/runtime/audio.test.ts`
- [x] `client/src/lib/runtime/audio.ts`
- [x] `client/src/lib/runtime/index.ts`
- [x] `client/src/lib/runtime/streaming.ts`
- [x] `client/src/lib/serverMessages.test.ts`
- [x] `client/src/lib/serverMessages.ts`
- [x] `client/src/lib/shortcuts/shortcuts.test.ts`
- [x] `client/src/lib/shortcuts/shortcuts.ts`
- [x] `client/src/lib/signaling/client.ts`
- [x] `client/src/lib/svg.test.ts`
- [x] `client/src/lib/svg.ts`
- [x] `client/src/lib/text-with-buttons.test.ts`
- [x] `client/src/lib/text-with-buttons.ts`
- [x] `client/src/lib/webrtc/peers.test.ts`
- [x] `client/src/lib/webrtc/peers.ts`
- [x] `client/src/lib/webrtc/quality.test.ts`
- [x] `client/src/lib/webrtc/quality.ts`
- [x] `client/src/lib/webrtc/sdp.test.ts`
- [x] `client/src/lib/webrtc/sdp.ts`
- [x] `client/src/lib/webrtc/stage.test.ts`
- [x] `client/src/lib/webrtc/stage.ts`
- [x] `client/src/main.tsx`
- [x] `client/src/stores/audio.test.ts`
- [x] `client/src/stores/audio.ts`
- [x] `client/src/stores/call.test.ts`
- [x] `client/src/stores/call.ts`
- [x] `client/src/stores/chat.test.ts`
- [x] `client/src/stores/chat.ts`
- [x] `client/src/stores/commands.ts`
- [x] `client/src/stores/effects.ts`
- [x] `client/src/stores/groups.ts`
- [x] `client/src/stores/identity.ts`
- [x] `client/src/stores/people.ts`
- [x] `client/src/stores/roles.ts`
- [x] `client/src/stores/roomPermissions.ts`
- [x] `client/src/stores/shortcuts.test.ts`
- [x] `client/src/stores/shortcuts.ts`
- [x] `client/src/stores/streaming.test.ts`
- [x] `client/src/stores/streaming.ts`
- [x] `client/src/styles/actions.css`
- [x] `client/src/styles/base.css`
- [x] `client/src/styles/scrollbars.css`
- [x] `client/src/testing/exposure.ts`
- [x] `client/src/testing/setup.ts`
- [x] `client/src/types/chat.ts`
- [x] `client/src/types/domain.ts`
- [x] `client/src/types/roles.ts`
- [x] `client/src/types/signaling.ts`
- [x] `client/src/types/vite-env.d.ts`
- [x] `client/vite.config.ts`

## desktop (21/21)

- [x] `desktop/audio-capture.js`
- [x] `desktop/electron-main.js`
- [x] `desktop/i18n.js`
- [x] `desktop/icon.js`
- [x] `desktop/icon.test.js`
- [x] `desktop/notification-i18n.js`
- [x] `desktop/notification-page.js`
- [x] `desktop/notification-preload.cjs`
- [x] `desktop/notification.html`
- [x] `desktop/notifications.js`
- [x] `desktop/notifications.test.js`
- [x] `desktop/preload.cjs`
- [x] `desktop/process-loopback.cs`
- [x] `desktop/setup-preload.cjs`
- [x] `desktop/setup.html`
- [x] `desktop/shortcuts.js`
- [x] `desktop/shortcuts.test.js`
- [x] `desktop/system-audio.js`
- [x] `desktop/tray.js`
- [x] `desktop/tray.test.js`
- [x] `desktop/windows-system-audio.js`

## scripts (72/72)

- [x] `scripts/build-process-loopback.mjs`
- [x] `scripts/build-server.mjs`
- [x] `scripts/build-windows.mjs`
- [x] `scripts/drive-audio.js`
- [x] `scripts/drive-chat.js`
- [x] `scripts/drive-controls.js`
- [x] `scripts/drive-deaf-stream.js`
- [x] `scripts/drive-disconnect.js`
- [x] `scripts/drive-echo.js`
- [x] `scripts/drive-hosted.js`
- [x] `scripts/drive-join-with-password.js`
- [x] `scripts/drive-listen-return.js`
- [x] `scripts/drive-listen-voice.js`
- [x] `scripts/drive-observe-speech.js`
- [x] `scripts/drive-observe.js`
- [x] `scripts/drive-return-delay.js`
- [x] `scripts/drive-room-with-password.js`
- [x] `scripts/drive-setup.js`
- [x] `scripts/drive-share-audio.js`
- [x] `scripts/drive-share.js`
- [x] `scripts/drive-sounds.js`
- [x] `scripts/drive-speech-bursts.js`
- [x] `scripts/drive-speech.js`
- [x] `scripts/drive-stop-sharing.js`
- [x] `scripts/drive-sweep.js`
- [x] `scripts/drive-switch-room.js`
- [x] `scripts/drive-ui.js`
- [x] `scripts/electron-args.mjs`
- [x] `scripts/export-bot-contract.mjs`
- [x] `scripts/generate-icons.mjs`
- [x] `scripts/launch.mjs`
- [x] `scripts/listener/main.cjs`
- [x] `scripts/listener/measure-chat-audio.js`
- [x] `scripts/listener/measure-chat.js`
- [x] `scripts/listener/measure-mobile.js`
- [x] `scripts/listener/measure-outside.js`
- [x] `scripts/listener/measure-peek-visual.js`
- [x] `scripts/listener/measure-peek.js`
- [x] `scripts/listener/measure-recorded-voice.js`
- [x] `scripts/listener/measure-rich-chat.js`
- [x] `scripts/listener/measure-room.js`
- [x] `scripts/listener/measure-stutter.js`
- [x] `scripts/listener/measure-turn.js`
- [x] `scripts/listener/measure-voice-dom.js`
- [x] `scripts/listener/measure-voice-in-graph.js`
- [x] `scripts/listener/measure-voice.js`
- [x] `scripts/listener/measure.js`
- [x] `scripts/migrate-effects-to-minio.mjs`
- [x] `scripts/shot.mjs`
- [x] `scripts/smoke.mjs`
- [x] `scripts/stutter-detector.js`
- [x] `scripts/test-audio.mjs`
- [x] `scripts/test-call.mjs`
- [x] `scripts/test-chat.mjs`
- [x] `scripts/test-controls.mjs`
- [x] `scripts/test-deaf-stream.mjs`
- [x] `scripts/test-echo.mjs`
- [x] `scripts/test-effects.mjs`
- [x] `scripts/test-groups.mjs`
- [x] `scripts/test-heartbeat.mjs`
- [x] `scripts/test-hosted.mjs`
- [x] `scripts/test-mobile.mjs`
- [x] `scripts/test-reconnect.mjs`
- [x] `scripts/test-return.mjs`
- [x] `scripts/test-rooms.mjs`
- [x] `scripts/test-setup.mjs`
- [x] `scripts/test-signaling.mjs`
- [x] `scripts/test-sounds.mjs`
- [x] `scripts/test-speech.mjs`
- [x] `scripts/test-sweep.mjs`
- [x] `scripts/test-turn.mjs`
- [x] `scripts/test-voice.mjs`

## shared (0/0)
