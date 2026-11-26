import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAudio } from "@/stores/audio";
import { useCall } from "@/stores/call";
import { useChat } from "@/stores/chat";
import type { ChatMessage } from "@/types/chat";
import {
  notifyMention,
  notifyIfNeeded,
  requestNotificationPermission,
} from "./notify";

const playNotice = vi.hoisted(() => vi.fn());
vi.mock("@/lib/audio/notices", () => ({ playNotice }));

const msg = (author: string, text: string): ChatMessage => ({
  id: "m1", author, kind: "text", messageText: text, createdAt: 1, pinnedAt: null, pinnedBy: null, attachment: null,
});

const MENCAO = {
  id: "m1",
  from: "bia",
  room: { code: "MURAL", name: "Mural" },
  messageText: "oi @ana, olha isso",
};

describe("notify", () => {
  let notify: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    notify = vi.fn();
    playNotice.mockClear();
    useAudio.setState({ notifications: true, notificationSound: true, soundNotices: true, deafened: false } as never);
    (window as { vertice?: unknown }).vertice = { desktop: true, platform: "linux", notificar: notify };
    useCall.setState({ name: "ana", room: { code: "PATIO", name: "Pátio", description: "", icon: "x" } } as never);
    useCall.setState({ participants: [{ id: "2", name: "bia" }] } as never);
    // Real account: it is the one that receives mention by the server.
    useCall.setState({
      profile: {
        id: "conta-ana",
        userName: "ana",
        displayName: "Ana",
        owner: false,
        guest: false,
        roles: [],
        permissions: [],
      },
    } as never);
    useChat.setState({ open: false, room: "PATIO" } as never);
  });
  afterEach(() => {
    delete (window as { vertice?: unknown }).vertice;
    vi.unstubAllGlobals();
  });

  it("in the installed app, send it to its own notification, with room and author", () => {
    notifyIfNeeded(msg("bia", "oi"));
    expect(notify).toHaveBeenCalledWith({ titulo: "bia", corpo: "oi", sala: "Pátio", codigoDaSala: "PATIO" });
  });

  it("anyone who is not on the call does not trigger a notice", () => {
    notifyIfNeeded(msg("caio", "@ana oi"));
    expect(notify).not.toHaveBeenCalled();
  });

  // In an account, the mention is notified by the server (`chat:mention`), which delivers
  // in any room; the message path does not repeat the warning.
  it("in the account, the mention is not notified this way", () => {
    useChat.setState({ open: false } as never);
    notifyIfNeeded(msg("bia", "@ana olha isso"));
    expect(notify).not.toHaveBeenCalled();
  });

  it("no guest (no account, no @), the mention follows the usual path", () => {
    useCall.setState({ profile: null } as never);
    useChat.setState({ open: true } as never);
    notifyIfNeeded(msg("bia", "@ana olha isso"));
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({ titulo: "bia mencionou você" }),
    );
  });

  describe("mention notified by the server", () => {
    it("shows the app card with whom you dialed and the message room", () => {
      notifyMention(MENCAO);
      expect(notify).toHaveBeenCalledWith({
        titulo: "bia mencionou você",
        corpo: "oi @ana, olha isso",
        sala: "Mural",
        codigoDaSala: "MURAL",
      });
    });

    it("plays the sound of notifications", () => {
      notifyMention(MENCAO);
      expect(playNotice).toHaveBeenCalledWith("notification", true);
    });

    // It's valid even without being in the message room: it's the point of the server's announcement.
    it("does not depend on being in the room or on the call", () => {
      useCall.setState({ room: null, participants: [] } as never);
      useChat.setState({ open: false, room: null } as never);
      notifyMention(MENCAO);
      expect(notify).toHaveBeenCalledTimes(1);
    });

    it("in the browser, use system notification", () => {
      delete (window as { vertice?: unknown }).vertice;
      const criadas: { title: string }[] = [];
      class NotificationMock {
        static permission = "granted";
        constructor(public title: string) { criadas.push(this); }
      }
      vi.stubGlobal("Notification", NotificationMock);
      notifyMention(MENCAO);
      expect(criadas[0]?.title).toBe("bia mencionou você");
    });

    it("with notifications turned off, neither card nor sound", () => {
      useAudio.setState({ notifications: false } as never);
      notifyMention(MENCAO);
      expect(notify).not.toHaveBeenCalled();
      expect(playNotice).not.toHaveBeenCalled();
    });
  });

  it("in the browser, uses system notification when permission has been given", () => {
    delete (window as { vertice?: unknown }).vertice;
    const criadas: unknown[] = [];
    class NotificationMock {
      static permission = "granted";
      constructor(public title: string, public opcoes: unknown) { criadas.push(this); }
    }
    vi.stubGlobal("Notification", NotificationMock);
    notifyIfNeeded(msg("bia", "oi"));
    expect(criadas).toHaveLength(1);
    expect((criadas[0] as NotificationMock).title).toBe("bia");
  });

  it("in the browser without permission, it does nothing", () => {
    delete (window as { vertice?: unknown }).vertice;
    class NotificationMock {
      static permission = "denied";
      constructor() { throw new Error("should not be created"); }
    }
    vi.stubGlobal("Notification", NotificationMock);
    expect(() => notifyIfNeeded(msg("bia", "oi"))).not.toThrow();
  });

  it("ask for permission only when it has not yet been decided", async () => {
    delete (window as { vertice?: unknown }).vertice;
    const pedir = vi.fn(async () => "granted");
    class NotificationMock {
      static permission = "default";
      static requestPermission = pedir;
    }
    vi.stubGlobal("Notification", NotificationMock);
    await requestNotificationPermission();
    expect(pedir).toHaveBeenCalledTimes(1);
  });

  describe("sound", () => {
    it("plays the notice when the notification is shown", () => {
      notifyIfNeeded(msg("bia", "oi"));
      expect(playNotice).toHaveBeenCalledWith("notification", true);
    });

    it("does not play when the rule bars the notice", () => {
      notifyIfNeeded(msg("caio", "@ana oi"));
      expect(playNotice).not.toHaveBeenCalled();
    });

    it("deafened user, the sound stops along with the voices, but the card continues", () => {
      useAudio.setState({ deafened: true } as never);
      notifyIfNeeded(msg("bia", "oi"));
      expect(playNotice).not.toHaveBeenCalled();
      expect(notify).toHaveBeenCalledTimes(1);
    });

    it("with the notification sound turned off, the card appears and does not ring", () => {
      useAudio.setState({ notificationSound: false } as never);
      notifyIfNeeded(msg("bia", "oi"));
      expect(notify).toHaveBeenCalledTimes(1);
      expect(playNotice).toHaveBeenCalledWith("notification", false);
    });

    it("room sound notices do not control the sound of notifications", () => {
      useAudio.setState({ soundNotices: false } as never);
      notifyIfNeeded(msg("bia", "oi"));
      expect(playNotice).toHaveBeenCalledWith("notification", true);
    });

    it("in the browser, the system notification will change: the sound is that of the app", () => {
      delete (window as { vertice?: unknown }).vertice;
      const criadas: { opcoes: { silent?: boolean } }[] = [];
      class NotificationMock {
        static permission = "granted";
        constructor(public title: string, public opcoes: { silent?: boolean }) { criadas.push(this); }
      }
      vi.stubGlobal("Notification", NotificationMock);
      notifyIfNeeded(msg("bia", "oi"));
      expect(criadas[0]?.opcoes.silent).toBe(true);
      expect(playNotice).toHaveBeenCalledWith("notification", true);
    });
  });

  describe("notifications turned off", () => {
    beforeEach(() => useAudio.setState({ notifications: false } as never));

    it("in the installed app, neither card nor sound", () => {
      notifyIfNeeded(msg("bia", "@ana oi"));
      expect(notify).not.toHaveBeenCalled();
      expect(playNotice).not.toHaveBeenCalled();
    });

    it("in the browser, neither system notification nor sound", () => {
      delete (window as { vertice?: unknown }).vertice;
      class NotificationMock {
        static permission = "granted";
        constructor() { throw new Error("should not be created"); }
      }
      vi.stubGlobal("Notification", NotificationMock);
      expect(() => notifyIfNeeded(msg("bia", "oi"))).not.toThrow();
      expect(playNotice).not.toHaveBeenCalled();
    });
  });
});
