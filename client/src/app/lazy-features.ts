// Feature boundaries. Everything here is loaded on demand; the shell keeps
// the navigation, theme and call controls in the initial chunk.
import { lazyWithPreload } from "./Lazy";

export const LazyThemeStore = lazyWithPreload(() =>
  import("@/features/theme/ThemeStore").then((module) => ({
    default: module.ThemeStore,
  })),
);

export const LazyChatDrawer = lazyWithPreload(() =>
  import("@/features/chat/ChatDrawer").then((module) => ({
    default: module.ChatDrawer,
  })),
);
export const LazyTextRoom = lazyWithPreload(() =>
  import("@/features/chat/TextRoom").then((module) => ({
    default: module.TextRoom,
  })),
);
export const LazyChatWindow = lazyWithPreload(() =>
  import("@/features/chat/ChatWindow").then((module) => ({
    default: module.ChatWindow,
  })),
);
export const LazyPeopleDrawer = lazyWithPreload(() =>
  import("@/features/chat/PeopleDrawer").then((module) => ({
    default: module.PeopleDrawer,
  })),
);
export const LazyVoiceStage = lazyWithPreload(() =>
  import("@/features/call/VoiceStage").then((module) => ({
    default: module.VoiceStage,
  })),
);
export const LazyStageWindow = lazyWithPreload(() =>
  import("@/features/call/StageWindow").then((module) => ({
    default: module.StageWindow,
  })),
);
export const LazyScreenSelector = lazyWithPreload(() =>
  import("@/features/screenshare/ScreenSelector").then((module) => ({
    default: module.ScreenSelector,
  })),
);

export const LazyAudioPanel = lazyWithPreload(() =>
  import("@/features/audio/AudioPanel").then((module) => ({
    default: module.AudioPanel,
  })),
);
export const LazyVolumePanel = lazyWithPreload(() =>
  import("@/features/audio/VolumePanel").then((module) => ({
    default: module.VolumePanel,
  })),
);
export const LazyEffectsPanel = lazyWithPreload(() =>
  import("@/features/effects/EffectsPanel").then((module) => ({
    default: module.EffectsPanel,
  })),
);

export const LazyAppCenter = lazyWithPreload(() =>
  import("@/features/apps/AppCenter").then((module) => ({
    default: module.AppCenter,
  })),
);
export const LazyAppPanel = lazyWithPreload(() =>
  import("@/features/apps/AppPanel").then((module) => ({
    default: module.AppPanel,
  })),
);
export const LazyAppWindow = lazyWithPreload(() =>
  import("@/features/apps/AppWindow").then((module) => ({
    default: module.AppWindow,
  })),
);

export const LazyCreateRoomModal = lazyWithPreload(() =>
  import("@/features/rooms/CreateRoomModal").then((module) => ({
    default: module.CreateRoomModal,
  })),
);
export const LazyRoomPermissionsModal = lazyWithPreload(() =>
  import("@/features/rooms/RoomPermissionsModal").then((module) => ({
    default: module.RoomPermissionsModal,
  })),
);
export const LazyRoomPasswordModal = lazyWithPreload(() =>
  import("@/features/rooms/RoomPasswordModal").then((module) => ({
    default: module.RoomPasswordModal,
  })),
);
export const LazyRoleManager = lazyWithPreload(() =>
  import("@/features/roles/RoleManager").then((module) => ({
    default: module.RoleManager,
  })),
);

export const LazyUpdateSettings = lazyWithPreload(() =>
  import("@/features/updates/UpdateSettings").then((module) => ({
    default: module.UpdateSettings,
  })),
);
export const LazyVpnSettings = lazyWithPreload(() =>
  import("@/features/vpn/VpnSettings").then((module) => ({
    default: module.VpnSettings,
  })),
);
export const LazyShortcutSettings = lazyWithPreload(() =>
  import("@/features/shortcuts/ShortcutSettings").then((module) => ({
    default: module.ShortcutSettings,
  })),
);
export const LazyNotificationSettings = lazyWithPreload(() =>
  import("@/features/notifications/NotificationSettings").then((module) => ({
    default: module.NotificationSettings,
  })),
);
export const LazyLanguageSelector = lazyWithPreload(() =>
  import("@/features/language/LanguageSelector").then((module) => ({
    default: module.LanguageSelector,
  })),
);
export const LazyLocalAccountsModal = lazyWithPreload(() =>
  import("@/features/auth/LocalAccountsModal").then((module) => ({
    default: module.LocalAccountsModal,
  })),
);
export const LazyWhatsNewModal = lazyWithPreload(() =>
  import("@/features/whats-new/WhatsNewModal").then((module) => ({
    default: module.WhatsNewModal,
  })),
);

/** Warm the features the next screen is likely to need. */
export const preloadChat = () =>
  Promise.all([
    LazyChatDrawer.preload(),
    LazyTextRoom.preload(),
    LazyChatWindow.preload(),
  ]).catch(() => undefined);

export const preloadMedia = () =>
  Promise.all([
    LazyVoiceStage.preload(),
    LazyStageWindow.preload(),
    LazyAppWindow.preload(),
    LazyScreenSelector.preload(),
  ]).catch(() => undefined);

export const preloadAccountSettings = () =>
  Promise.all([
    LazyUpdateSettings.preload(),
    LazyVpnSettings.preload(),
    LazyShortcutSettings.preload(),
    LazyNotificationSettings.preload(),
    LazyLanguageSelector.preload(),
    LazyLocalAccountsModal.preload(),
  ]).catch(() => undefined);
