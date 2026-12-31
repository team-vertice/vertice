import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Notice } from "@/components/Notice";
import { STORAGE } from "@/config";
import { desktopHandoffLink } from "@/features/deeplink/handoff";
import {
  HandoffNotice,
  HandoffPrompt,
} from "@/features/deeplink/HandoffNotice";
import { IncompatibilityNotice } from "@/features/auth/IncompatibilityNotice";
import { LoginModal } from "@/features/auth/LoginModal";
import { ConnectionLostNotice } from "@/features/connection/ConnectionLostNotice";
import { ReconnectingBanner } from "@/features/connection/ReconnectingBanner";
import { UpdateReadyBanner } from "@/features/updates/UpdateReadyBanner";
import { AndroidUpdate } from "@/features/updates/AndroidUpdate";
import { CallControls } from "@/features/call/CallControls";
import { RoomPreview } from "@/features/call/RoomPreview";
import { Icon } from "@/components/Icon";
import { ChatButton } from "@/features/chat/ChatButton";
import { useOnlineInChannel } from "@/features/chat/PeopleList";
import { TopBar } from "@/features/call/Top";
import { Sidebar } from "@/features/rooms/Sidebar";
import { HomeScreen } from "@/features/home/HomeScreen";
import { canEditHomeScreen } from "@/lib/home/permissions";
import { AppNotice } from "@/features/downloads/AppNotice";
import { ModerationMenu } from "@/features/moderation/ModerationMenu";
import { UserCard } from "@/features/profile/UserCard";
import { TitleBar } from "@/features/window/TitleBar";
import {
  closeTextRoom,
  connectChat,
  leaveChat,
  openTextRoom,
  peekChat,
  stopPeeking,
} from "@/lib/chat/client";
import { connectRoles } from "@/lib/roles/client";
import {
  getDesktopBridge,
  type GlobalPreferences,
} from "@/lib/desktop/bridge";
import { isAndroidNativeApp } from "@/lib/native/background";
import { connectEffects } from "@/lib/effects/client";
import { connectIdentity } from "@/lib/identity/client";
import { connectRoomPermissions } from "@/lib/rooms/client";
import { connectGroups, requestGroups } from "@/lib/rooms/groups";
import { connectCommands } from "@/lib/rooms/commands";
import { connectPeople, requestPeople } from "@/lib/rooms/people";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import type { ShortcutAction } from "@/lib/shortcuts/shortcuts";
import {
  toggleMicrophone,
  toggleDeafenedOnly,
  toggleDeafened,
  signalingChannel,
  joinRoom,
  start,
} from "@/lib/runtime";
import { serverHttpAddress } from "@/lib/signaling/client";
import { useAudio } from "@/stores/audio";
import { useCall } from "@/stores/call";
import { useChat } from "@/stores/chat";
import { unreadCount, useNotifications } from "@/stores/notifications";
import { connectHome, useHome } from "@/stores/home";
import { useLocalVpn } from "@/stores/localVpn";
import { useVpn } from "@/stores/vpn";
import { useTheme } from "@/stores/theme";
import { ForcedThemeBanner } from "@/features/theme/ForcedThemeBanner";
import { AppInvite } from "@/features/apps/AppInvite";
import { loadOfficialApps } from "@/lib/apps/official";
import { useApps } from "@/stores/apps";
import type { VolumeTarget } from "@/features/audio/VolumePanel";
import { LazyLoad } from "./Lazy";
import {
  LazyAppCenter,
  LazyAppPanel,
  LazyAppWindow,
  LazyAudioPanel,
  LazyChatDrawer,
  LazyChatWindow,
  LazyCreateRoomModal,
  LazyEffectsPanel,
  LazyPeopleDrawer,
  LazyRoleManager,
  LazyRoomPasswordModal,
  LazyRoomPermissionsModal,
  LazyScreenSelector,
  LazyStageWindow,
  LazyTextRoom,
  LazyThemeStore,
  LazyVoiceStage,
  LazyVolumePanel,
  LazyWhatsNewModal,
  preloadAccountSettings,
  preloadChat,
  preloadMedia,
} from "./lazy-features";
import { AppBackground } from "./AppBackground";
import { useStreaming } from "@/stores/streaming";
import type { AppNotification } from "@/stores/notifications";
import { useBodyClasses } from "./useBodyClasses";

type HandoffState = "pending" | "opened" | "choice" | "continued";

export function App() {
  const { t, i18n } = useTranslation();
  const [notice, setNotice] = useState<string | null>(null);
  const [settingsAnchor, setSettingsAnchor] = useState<DOMRect | null>(
    null,
  );
  const [effectsAnchor, setEffectsAnchor] = useState<DOMRect | null>(
    null,
  );
  const [accountOpen, setAccountOpen] = useState(false);
  const [themesOpen, setThemesOpen] = useState(false);
  const [appsOpen, setAppsOpen] = useState(false);
  const [accountTab, setAccountTab] = useState<"account" | "vpn">("account");
  // Boot gate: the local VPN must be up before signaling starts, otherwise a
  // saved join would try to reach the host virtual IP before the TAP exists.
  const [localVpnReady, setLocalVpnReady] = useState(false);
  const [rolesOpen, setRolesOpen] = useState(false);
  const [roomInPermissions, setRoomInPermissions] = useState<string | null>(null);
  const [groupInPermissions, setGroupInPermissions] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [creatingRoom, setCreatingRoom] = useState(false);
  // Mobile drawer with rooms and participants: opened by the brand icon.
  const [menuOpen, setMenuOpen] = useState(false);
  // The welcome screen is the default start, even when a saved session resumes a voice room.
  const [home, setHome] = useState(true);
  // In-place home editor: true while an administrator is editing the screen.
  const [homeEditing, setHomeEditing] = useState(false);
  const [peopleOnHome, setPeopleOnHome] = useState(false);
  const [volumeTarget, setVolumeTarget] = useState<VolumeTarget | null>(null);
  // A vertice:// link may arrive before the server session is ready.
  const pendingRoom = useRef<string | null>(null);
  const autoHandoffTried = useRef(false);
  // In the browser, ?sala= tries the installed app once. A focus/visibility
  // loss is the only success signal browsers expose; otherwise we stay here.
  const [handoff, setHandoff] = useState<HandoffState>(() => {
    if (!new URLSearchParams(location.search).get("sala")) return "continued";
    if (getDesktopBridge() || isAndroidNativeApp()) return "continued";
    return "pending";
  });
  const handoffCode = new URLSearchParams(location.search).get("sala");
  const handoffHref = handoffCode
    ? desktopHandoffLink(location, handoffCode)
    : "";
  const mode = useCall((state) => state.mode);
  const room = useCall((state) => state.room);
  const roomAskingPassword = useCall((state) => state.roomAskingPassword);
  const textRoom = useCall((state) => state.textRoom);
  const rooms = useCall((state) => state.rooms);
  const authenticated = useCall((state) => state.authenticated);
  const profile = useCall((state) => state.profile);
  // The recovery screen owns the window while the server is unreachable: the
  // login modal behind it would only invite an attempt that cannot work.
  const offline = useCall((state) => state.connection === "offline");
  const chatDetached = useChat((state) => state.detached);
  const homeContent = useHome((state) => state.content);
  const customTopics = Boolean(homeContent?.topics.length);
  const canEditHome = canEditHomeScreen(profile, { local: mode === "local" });
  const chatOpen = useChat((state) => state.open);
  const appJoined = useApps((state) => state.joinedId !== null);
  const appDetached = useApps((state) => state.detached);
  const selectorOpen = useStreaming((state) => state.selectorOpen);
  const stageDetached = useStreaming((state) => state.stageDetached);
  const readingOutside = useChat((state) => state.outside);
  const readCode = useChat((state) => state.room);
  const onlineOnHome = useOnlineInChannel(null);
  const shellBridge = getDesktopBridge()?.shell ?? null;
  const unreadNotifications = useNotifications((state) =>
    unreadCount(state.items),
  );
  // The floating people button is part of the initial screen and the text room,
  // never over the voice stage.
  // The welcome screen is shown by `home` while the call keeps running, so
  // the people action must win there even though `room` is still set.
  const showPeople = home || !room || textRoom !== null;
  // Voice room whose chat is open in the drawer, without entering it. It is she who
  // occupies the center: reading a room's chat is seeing the room.
  const peekedRoom =
    !textRoom && readingOutside
      ? (rooms.find(
          (item) => item.code === readCode && item.kind !== "text",
        ) ?? null)
      : null;

  useBodyClasses();

  // Next screens are likely to need chat/media; warm them after the first
  // paint, but respect a metered/save-data connection.
  useEffect(() => {
    const connection = (
      navigator as Navigator & { connection?: { saveData?: boolean } }
    ).connection;
    if (connection?.saveData) return;
    const run = () => {
      void preloadChat();
      void preloadMedia();
    };
    const idleWindow = window as Window & {
      requestIdleCallback?: (
        callback: () => void,
        options?: { timeout: number },
      ) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (idleWindow.requestIdleCallback) {
      const id = idleWindow.requestIdleCallback(run, { timeout: 4000 });
      return () => idleWindow.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(run, 2500);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!room && !textRoom) return;
    void preloadChat();
    void preloadMedia();
  }, [room?.code, textRoom?.code]);

  useEffect(() => {
    if (chatOpen) void preloadChat();
  }, [chatOpen]);

  useEffect(() => {
    if (appJoined) void LazyAppWindow.preload();
  }, [appJoined]);

  // The persistent shell shows the unread badge and the room name in its own
  // top bar. The client remains the source of truth for both.
  useEffect(() => {
    shellBridge?.badge(unreadNotifications);
  }, [shellBridge, unreadNotifications]);
  useEffect(() => {
    shellBridge?.room(room?.roomName ?? "");
  }, [shellBridge, room?.roomName]);
  const inVoice = Boolean(room && room.kind !== "text");
  useEffect(() => {
    shellBridge?.voice?.(inVoice);
  }, [shellBridge, inVoice]);
  useEffect(() => {
    shellBridge?.language?.(
      i18n.resolvedLanguage ?? i18n.language ?? "pt",
    );
  }, [shellBridge, i18n.resolvedLanguage, i18n.language]);

  // Language and notifications are device-wide. The preload seeds fresh pages;
  // this also catches a page that was already loading when another server
  // changed the choice, and keeps following later changes.
  useEffect(() => {
    const bridge = getDesktopBridge();
    if (!bridge) return;
    const apply = (prefs: GlobalPreferences | null | undefined) => {
      if (!prefs) return;
      if (prefs.language) {
        try {
          localStorage.setItem(STORAGE.language, prefs.language);
        } catch {
          /* storage unavailable: the global file remains the source */
        }
        if (prefs.language !== i18n.resolvedLanguage)
          void i18n.changeLanguage(prefs.language);
      }
      if (typeof prefs.notifications === "boolean")
        useAudio.getState().setNotifications(prefs.notifications);
      if (typeof prefs.notificationSound === "boolean")
        useAudio.getState().setNotificationSound(prefs.notificationSound);
      if (typeof prefs.vpnFirewall === "string" && prefs.vpnFirewall.trim()) {
        try {
          localStorage.setItem(STORAGE.vpnFirewall, prefs.vpnFirewall);
        } catch {
          /* storage unavailable: the shared file remains the source */
        }
        useVpn.setState({ firewall: prefs.vpnFirewall });
      }
      if (prefs.audio) {
        for (const [key, value] of Object.entries(prefs.audio)) {
          try {
            if (value === null) localStorage.removeItem(key);
            else localStorage.setItem(key, value);
          } catch {
            /* storage unavailable: the global file remains the source */
          }
        }
        useAudio.getState().hydrateAudio();
      }
    };
    void bridge
      .lerPreferencias?.()
      .then((response) => apply(response?.preferencias));
    return bridge.aoPreferenciasMudarem?.(apply);
  }, [i18n]);

  // The button bar travels with the drawer: the footer stays behind it, and the
  // same controls appear at the drawer top.
  useEffect(() => {
    document.body.classList.toggle(
      "audio-drawer-open",
      Boolean(settingsAnchor),
    );
    return () => document.body.classList.remove("audio-drawer-open");
  }, [settingsAnchor]);

  // Desktop: while a call is active, keep the process out of suspension when the
  // window goes to the tray. WebRTC keeps the media alive; this prevents the OS
  // from freezing the app because it has no visible window.
  const inCall = Boolean(room);
  useEffect(() => {
    const bridge = getDesktopBridge();
    void bridge?.definirSegundoPlano?.(inCall);
    return () => {
      void bridge?.definirSegundoPlano?.(false);
    };
  }, [inCall]);

  useEffect(() => {
    if (!showPeople) setPeopleOnHome(false);
  }, [showPeople]);

  // The real drawer owns this class when it mounts; applying it here already
  // reserves the drawer width while the chunk (and its CSS) is still loading.
  useEffect(() => {
    const open = peopleOnHome && showPeople;
    document.body.classList.toggle("people-open", open);
    return () => document.body.classList.remove("people-open");
  }, [peopleOnHome, showPeople]);

  // Leaving the account closes the manager: it should not be reopened to someone else.
  useEffect(() => {
    if (!authenticated || !profile) {
      setRolesOpen(false);
      setRoomInPermissions(null);
    }
  }, [authenticated, profile]);

  const notify = useCallback((message: string) => setNotice(message), []);

  useEffect(() => {
    void useLocalVpn
      .getState()
      .start()
      .finally(() => setLocalVpnReady(true));
  }, []);

  useEffect(() => {
    if (localVpnReady) start(notify);
  }, [localVpnReady, notify]);

  useEffect(() => {
    if (localVpnReady) void loadOfficialApps();
  }, [localVpnReady]);

  useEffect(() => {
    const store = useTheme.getState();
    const desktop = getDesktopBridge();
    const local = desktop?.themes?.local;
    const editor = desktop?.themes?.editor;
    const offLibrary = local?.onChanged?.(() => {
      void useTheme.getState().syncLocalLibrary();
    });
    const offPreview = editor?.onPreview?.((update) => {
      const themeId = String(update?.themeId ?? "");
      if (!themeId) return;
      if (typeof update.css === "string") {
        useTheme.getState().syncEditorPreview(themeId, update.css);
      } else {
        void useTheme.getState().syncLocalLibrary();
      }
    });
    void store
      .load()
      .then(async () => {
        let previews: Array<{ themeId: string; css: string }> = [];
        try {
          previews = (await editor?.previews?.()) ?? [];
        } catch {
          previews = [];
        }
        for (const item of previews) {
          if (item?.themeId && typeof item.css === "string")
            useTheme.getState().syncEditorPreview(item.themeId, item.css);
        }
      })
      .catch(() => undefined);
    return () => {
      offLibrary?.();
      offPreview?.();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let stop = () => {};
    const timer = window.setTimeout(() => {
      void import("@/lib/editor/bridge")
        .then(({ startEditorBridge }) => {
          if (cancelled) return;
          stop = startEditorBridge();
        })
        .catch(() => undefined);
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      stop();
    };
  }, []);

  const profileId = useCall((state) => state.profile?.id ?? null);
  const accountMode = useCall((state) => state.mode);
  useEffect(() => {
    let alive = true;
    const refresh = () => {
      if (alive) void useTheme.getState().loadServerThemes();
    };
    void useTheme
      .getState()
      .setOwner(profileId)
      .then(refresh);
    // Event themes have a schedule window: refresh often enough for a theme to
    // start and end while the app stays open.
    const timer = setInterval(refresh, 60_000);
    // The server pushes this when the admin saves a theme, so a forced theme
    // can apply immediately instead of waiting for the next poll.
    window.addEventListener("vertice:themes-changed", refresh);
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener("vertice:themes-changed", refresh);
    };
  }, [profileId, accountMode]);

  useEffect(() => {
    if (!localVpnReady) return;
    void useTheme.getState().loadServerThemes();
  }, [localVpnReady]);

  useEffect(() => {
    if (!authenticated && useTheme.getState().serverUrl)
      useTheme.getState().leaveServer();
  }, [authenticated]);

  // Public home content: loaded once and refreshed when the admin saves it.
  useEffect(() => connectHome(), []);

  // The chat chats via the same channel, but alone: ​​the runtime doesn't know about it.
  useEffect(
    () =>
      connectChat({
        channel: signalingChannel(),
        myName: () => useCall.getState().name,
        server: serverHttpAddress,
      }),
    [],
  );

  // The effects panel also speaks for the channel, alone.
  useEffect(
    () =>
      connectEffects({
        channel: signalingChannel(),
        server: serverHttpAddress,
      }),
    [],
  );

  // roles too: the module listens to `role:*`/`member:*` on the same channel.
  useEffect(() => connectRoles({ channel: signalingChannel() }), []);

  // Permissions per room: same channel, other module.
  useEffect(() => connectRoomPermissions({ channel: signalingChannel() }), []);

  // Who sees each channel: list and presence notices, on the same channel.
  useEffect(() => connectPeople({ channel: signalingChannel() }), []);
  // Home badge: the server-wide list, requested after the people channel is wired.
  useEffect(() => {
    if (authenticated && home) requestPeople(null, { force: true });
  }, [authenticated, home]);
  useEffect(() => connectCommands({ channel: signalingChannel() }), []);

  // Identity of the account itself: nickname and login change (Account tab).
  useEffect(() => connectIdentity({ channel: signalingChannel() }), []);

  // Sidebar groups: arrive from the server (the same for everyone) and only
  // Owner/Administrator may change. It asks again at each login.
  useEffect(() => connectGroups({ channel: signalingChannel() }), []);
  useEffect(() => {
    if (authenticated) requestGroups();
  }, [authenticated]);

  useEffect(() => {
    // It only clears the chat when there is no call, text room or outside reading.
    if (!room && !textRoom && !readingOutside) leaveChat();
  }, [room, textRoom, readingOutside]);

  useEffect(() => {
    if (!room) useStreaming.getState().attachStage();
  }, [room]);

  const runShortcut = useCallback((action: ShortcutAction) => {
    if (action === "microfone") void toggleMicrophone();
    else if (action === "som") toggleDeafenedOnly();
    else void toggleDeafened();
  }, []);
  useKeyboardShortcuts(runShortcut, authenticated);

  // Click on a notification: open the chat for that room (peep if you're not in it).
  useEffect(() => {
    const bridge = getDesktopBridge();
    return bridge?.aoClicarNaNotificacao?.((code) => {
      setHome(false);
      peekChat(code);
    });
  }, []);

  const openRoom = useCallback((raw: string) => {
    const code = String(raw ?? "").trim().toUpperCase();
    if (!code) return;
    if (!useCall.getState().authenticated) {
      pendingRoom.current = code;
      return;
    }
    if (useCall.getState().room?.code === code) return;
    setHome(false);
    const targetRoom = useCall.getState().rooms.find(
      (item) => item.code === code,
    );
    if (targetRoom?.kind === "text") openTextRoom(code);
    else joinRoom(code);
  }, []);

  // Android native notification: the activity hands the room code to the web app.
  useEffect(() => {
    const onOpen = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      const code = typeof detail === "string" ? detail : detail?.codigo;
      if (code) openRoom(code);
    };
    window.addEventListener("vertice:abrir-sala", onOpen);
    return () => window.removeEventListener("vertice:abrir-sala", onOpen);
  }, [openRoom]);

  // vertice:// link while the app is already open.
  useEffect(() => {
    const bridge = getDesktopBridge();
    return bridge?.aoEntrarSala?.(openRoom);
  }, [openRoom]);

  // The link may arrive before login: keep the room and enter after auth.
  useEffect(() => {
    if (!authenticated) return;
    const code = pendingRoom.current;
    if (!code) return;
    pendingRoom.current = null;
    openRoom(code);
  }, [authenticated, openRoom]);

  // While the browser holds the invite, losing focus means the installed app
  // took over. The automatic attempt also has a deadline; after the choice
  // appears, the real link may open the app at any time.
  useEffect(() => {
    if (handoff !== "pending" && handoff !== "choice") return;
    let settled = false;
    let timer: number | undefined;
    let blurTimer: number | undefined;
    const onBlur = () => {
      blurTimer = window.setTimeout(() => finish(true), 30);
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") finish(true);
    };
    const cleanup = () => {
      if (timer) window.clearTimeout(timer);
      if (blurTimer) window.clearTimeout(blurTimer);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("visibilitychange", onVisibility);
    };
    const finish = (opened: boolean) => {
      if (settled) return;
      settled = true;
      cleanup();
      setHandoff(opened ? "opened" : "choice");
    };
    window.addEventListener("blur", onBlur);
    document.addEventListener("visibilitychange", onVisibility);
    if (handoff === "pending") {
      timer = window.setTimeout(() => finish(false), 1800);
    }
    return cleanup;
  }, [handoff]);

  // Automatic attempt once. Chrome may block it without a user gesture; the
  // prompt then offers the same link through a real click.
  useEffect(() => {
    if (handoff !== "pending" || autoHandoffTried.current) return;
    autoHandoffTried.current = true;
    const code = new URLSearchParams(location.search).get("sala");
    if (!code) {
      setHandoff("continued");
      return;
    }
    const frame = document.createElement("iframe");
    frame.style.display = "none";
    frame.setAttribute("aria-hidden", "true");
    frame.src = desktopHandoffLink(location, code);
    document.body.appendChild(frame);
    const timer = window.setTimeout(() => frame.remove(), 2000);
    return () => {
      window.clearTimeout(timer);
      frame.remove();
    };
  }, [handoff]);

  // An invitation link goes directly into the room once the session is accepted.
  // While the browser is handing off to the installed app, do not join here.
  useEffect(() => {
    if (!authenticated) return;
    if (handoff !== "continued") return;
    const code = new URLSearchParams(location.search).get("sala");
    if (code) openRoom(code);
  }, [authenticated, handoff, openRoom]);

  const openVolume = useCallback((peerId: string, name: string, anchor: DOMRect) => {
    void LazyVolumePanel.preload();
    setVolumeTarget({ peerId, name, anchor });
  }, []);

  const openNotification = useCallback((item: AppNotification) => {
    if (!item.room) return;
    setHome(false);
    if (useCall.getState().room?.code === item.room.code) return;
    const targetRoom = useCall
      .getState()
      .rooms.find((roomItem) => roomItem.code === item.room?.code);
    if (targetRoom?.kind === "text") openTextRoom(targetRoom.code);
    else if (targetRoom) joinRoom(targetRoom.code);
  }, []);

  // Opening one panel closes the other: two floating panels cover each other at the same time.
  const toggleSettings = useCallback((anchor: DOMRect) => {
    void LazyAudioPanel.preload();
    setVolumeTarget(null);
    setEffectsAnchor(null);
    setSettingsAnchor((current) => (current ? null : anchor));
  }, []);

  const toggleEffects = useCallback((anchor: DOMRect) => {
    void LazyEffectsPanel.preload();
    setVolumeTarget(null);
    setSettingsAnchor(null);
    setEffectsAnchor((current) => (current ? null : anchor));
  }, []);

  const openApps = useCallback(() => {
    void LazyAppCenter.preload();
    setVolumeTarget(null);
    setSettingsAnchor(null);
    setEffectsAnchor(null);
    setAppsOpen(true);
  }, []);

  // Brand click: open the welcome screen without dropping the voice call.
  // `leaveChat()` would unbind the room from the chat, and reopening the
  // drawer later would show no messages/pinned/people while the call is still
  // active — so only close the drawer here.
  const goHome = useCallback(() => {
    const callState = useCall.getState();
    if (callState.textRoom) closeTextRoom();
    else if (useChat.getState().outside) stopPeeking();
    else if (!callState.room) leaveChat();
    useChat.getState().closeChat();
    setHome(true);
    document
      .querySelector(".content-scroll")
      ?.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const toggleMenu = useCallback(
    () => setMenuOpen((open) => !open),
    [],
  );

  // The drawer belongs to the current screen: changing room or channel closes it.
  useEffect(() => {
    setMenuOpen(false);
  }, [room?.code, textRoom?.code, readingOutside, readCode]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  return (
    <>
      <AppBackground />
      <TitleBar />
      <AppNotice />
      <ForcedThemeBanner />
      <div className="app-shell">
        <Sidebar
          onOpenAccount={() => {
            setMenuOpen(false);
            setAccountTab("account");
            void preloadAccountSettings();
            setAccountOpen(true);
          }}
          onOpenThemes={() => {
            setMenuOpen(false);
            void LazyThemeStore.preload();
            setThemesOpen(true);
          }}
          onOpenVpn={() => {
            setMenuOpen(false);
            setAccountTab("vpn");
            void preloadAccountSettings();
            setAccountOpen(true);
          }}
          onCreateRoom={() => {
            setMenuOpen(false);
            void LazyCreateRoomModal.preload();
            setHome(false);
            setCreatingRoom(true);
          }}
          onManageRoom={(code) => {
            setMenuOpen(false);
            void LazyRoomPermissionsModal.preload();
            setRoomInPermissions(code);
          }}
          onManageGroup={(group) => {
            setMenuOpen(false);
            void LazyRoomPermissionsModal.preload();
            setGroupInPermissions(group);
          }}
          onHome={() => {
            goHome();
            setMenuOpen(false);
          }}
          onOpenRoom={() => {
            setHome(false);
            setMenuOpen(false);
          }}
          mobileOpen={menuOpen}
          onCloseMenu={closeMenu}
        />
        {menuOpen && (
          <button
            type="button"
            className="mobile-menu-backdrop"
            aria-label={t("app.closeMenu")}
            data-testid="menu-background"
            onClick={closeMenu}
          />
        )}

        <main className="main-content">
          <div className="main-content__theme" aria-hidden="true">
            <AppBackground />
          </div>
          <TopBar
            onNotify={notify}
            menuOpen={menuOpen}
            onToggleMenu={toggleMenu}
            peopleOpen={peopleOnHome}
            onTogglePeople={() => setPeopleOnHome((open) => !open)}
            peopleOnline={onlineOnHome}
            onOpenNotification={openNotification}
            home={home}
          />

          {/* Kept mounted so the main content never remounts when the button
              appears/disappears (that used to drop audio and screen sharing). */}
          <div className="people-fab-layer" hidden={!showPeople}>
            <>
              <button
                type="button"
                className={`people-fab home-people-fab${peopleOnHome ? " is-open" : ""}`}
                aria-label={t("chat.people.serverTitle")}
                aria-pressed={peopleOnHome}
                title={t("chat.people.serverTitle")}
                data-testid="people-home-button"
                onClick={() => setPeopleOnHome((open) => !open)}
              >
                <Icon name="people" size={22} />
                {onlineOnHome > 0 && (
                  <span className="chat-badge">
                    {onlineOnHome > 99 ? "99+" : onlineOnHome}
                  </span>
                )}
              </button>
              {peopleOnHome && (
                <LazyLoad variant="panel" skeleton="drawer">
                  <LazyPeopleDrawer
                    code={room?.code}
                    open
                    onClose={() => setPeopleOnHome(false)}
                  />
                </LazyLoad>
              )}
            </>
          </div>

          {textRoom ? (
            // Text room: channel in the center. If the person is also in a room
            // voice, the call continues — the controls are still at hand on the footer.
            <>
              <LazyLoad variant="content" skeleton="text-room">
                <LazyTextRoom />
              </LazyLoad>
              {room && (
                <CallControls
                  settingsOpen={Boolean(settingsAnchor)}
                  onToggleSettings={toggleSettings}
                  effectsOpen={Boolean(effectsAnchor)}
                  onToggleEffects={toggleEffects}
                  onOpenApps={openApps}
                />
              )}
            </>
          ) : (
            <>
              <section
                className={`content-scroll${home ? " is-home" : ""}${!home && room && appJoined && !appDetached ? " is-app" : ""}`}
              >
                {peekedRoom ? (
                  // Reading a room's chat is seeing the room: its stage occupies the
                  // center, even empty, without removing anyone from the call.
                  <RoomPreview room={peekedRoom} />
                ) : (
                  <>
                    <HomeScreen
                      content={homeContent}
                      canEdit={canEditHome && home}
                      onEditingChange={setHomeEditing}
                    />

                    {!home && room ? (
                      <>
                        {!appJoined && <AppInvite />}
                        {appJoined && !appDetached ? (
                          <LazyLoad variant="content" skeleton="stage">
                            <LazyAppPanel />
                          </LazyLoad>
                        ) : stageDetached ? (
                          <section
                            className="room-notes palco-destacado"
                            data-testid="stage-in-separate-window"
                          >
                            <div className="note-icon">◌</div>
                            <div>
                              <strong>{t("call.stage.detachedTitle")}</strong>
                              <p>{t("call.stage.detachedHint")}</p>
                              <button
                                type="button"
                                className="shake-all"
                                onClick={() =>
                                  useStreaming.getState().attachStage()
                                }
                              >
                                {t("call.stage.bringBack")}
                              </button>
                            </div>
                          </section>
                        ) : (
                          <LazyLoad variant="content" skeleton="stage">
                            <LazyVoiceStage onOpenVolume={openVolume} />
                          </LazyLoad>
                        )}
                      </>
                    ) : homeEditing || customTopics ? null : (
                      <section className="room-notes" data-testid="no-room">
                        <div className="note-icon">◌</div>
                        <div>
                          <strong>{t("app.chooseRoomTitle")}</strong>
                          <p>{t("app.chooseRoomDescription")}</p>
                        </div>
                      </section>
                    )}

                    {homeEditing || customTopics ? null : (
                      <section className="room-notes">
                        <div className="note-icon">◌</div>
                        <div>
                          <strong>{t("app.listenTitle")}</strong>
                          <p>{t("app.listenDescription")}</p>
                        </div>
                      </section>
                    )}
                  </>
                )}
              </section>

              <CallControls
                settingsOpen={Boolean(settingsAnchor)}
                onToggleSettings={toggleSettings}
                effectsOpen={Boolean(effectsAnchor)}
                onToggleEffects={toggleEffects}
                onOpenApps={openApps}
              />
            </>
          )}
        </main>
      </div>

      <ModerationMenu />
      <UserCard />
      <LazyLoad variant="modal" skeleton="none">
        <LazyWhatsNewModal />
      </LazyLoad>
      <Notice message={notice} onExpire={() => setNotice(null)} />
      <ReconnectingBanner />
      <UpdateReadyBanner />
      <AndroidUpdate />
      <IncompatibilityNotice />
      <ConnectionLostNotice />
      {handoff === "opened" && (
        <HandoffNotice onContinue={() => setHandoff("continued")} />
      )}
      {handoff === "choice" && (
        <HandoffPrompt
          href={handoffHref}
          onContinue={() => setHandoff("continued")}
        />
      )}
      {themesOpen && (
        <LazyLoad variant="modal" skeleton="theme">
          <LazyThemeStore open onClose={() => setThemesOpen(false)} />
        </LazyLoad>
      )}
      {appsOpen && (
        <LazyLoad variant="modal" skeleton="theme">
          <LazyAppCenter open onClose={() => setAppsOpen(false)} />
        </LazyLoad>
      )}
      {!offline && (!authenticated || accountOpen) && (
        <LoginModal
          open={accountOpen}
          initialTab={accountTab}
          onClose={() => setAccountOpen(false)}
          onOpenRoles={() => {
            setAccountOpen(false);
            void LazyRoleManager.preload();
            setRolesOpen(true);
          }}
        />
      )}
      {rolesOpen && (
        <LazyLoad variant="modal" skeleton="roles">
          <LazyRoleManager open onClose={() => setRolesOpen(false)} />
        </LazyLoad>
      )}
      {selectorOpen && (
        <LazyLoad variant="modal" skeleton="share">
          <LazyScreenSelector />
        </LazyLoad>
      )}
      {creatingRoom && (
        <LazyLoad variant="modal" skeleton="form">
          <LazyCreateRoomModal open onClose={() => setCreatingRoom(false)} />
        </LazyLoad>
      )}
      {(roomInPermissions || groupInPermissions) && (
        <LazyLoad variant="modal" skeleton="permissions">
          <LazyRoomPermissionsModal
            code={roomInPermissions}
            group={groupInPermissions}
            onClose={() => {
              setRoomInPermissions(null);
              setGroupInPermissions(null);
            }}
          />
        </LazyLoad>
      )}
      {roomAskingPassword && (
        <LazyLoad variant="modal" skeleton="form-small">
          <LazyRoomPasswordModal />
        </LazyLoad>
      )}
      {settingsAnchor && (
        <LazyLoad variant="panel" skeleton="audio" anchor={settingsAnchor}>
          <LazyAudioPanel
            anchor={settingsAnchor}
            onClose={() => setSettingsAnchor(null)}
            controls={
              <CallControls
                settingsOpen
                onToggleSettings={toggleSettings}
                effectsOpen={Boolean(effectsAnchor)}
                onToggleEffects={toggleEffects}
                onOpenApps={openApps}
              />
            }
          />
        </LazyLoad>
      )}
      {effectsAnchor && (
        <LazyLoad variant="panel" skeleton="effects" anchor={effectsAnchor}>
          <LazyEffectsPanel
            anchor={effectsAnchor}
            onClose={() => setEffectsAnchor(null)}
          />
        </LazyLoad>
      )}
      {volumeTarget && (
        <LazyLoad
          variant="panel"
          skeleton="volume"
          anchor={volumeTarget.anchor}
        >
          <LazyVolumePanel
            target={volumeTarget}
            onClose={() => setVolumeTarget(null)}
          />
        </LazyLoad>
      )}
      {room && stageDetached && (
        <LazyLoad variant="content" skeleton="none">
          <LazyStageWindow onOpenVolume={openVolume} />
        </LazyLoad>
      )}
      {room && appJoined && appDetached && (
        <LazyLoad variant="content" skeleton="none">
          <LazyAppWindow />
        </LazyLoad>
      )}
      {/*
       * In the text room, the chat is already the center of the screen: no drawer or FAB.
       */}
      {!textRoom &&
        (room && chatDetached ? (
          <LazyLoad variant="content" skeleton="none">
            <LazyChatWindow />
          </LazyLoad>
        ) : (
          <>
            {/*
             * Outside a room there is only the reading drawer, opened by the list icon.
             */}
            {chatOpen && (room || readingOutside) && (
              <LazyLoad variant="panel" skeleton="drawer">
                <LazyChatDrawer />
              </LazyLoad>
            )}
            {room && !showPeople && <ChatButton />}
          </>
        ))}
    </>
  );
}
