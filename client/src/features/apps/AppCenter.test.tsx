import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { StatusIcons } from "@/components/Icons/status";
import { useApps } from "@/stores/apps";
import { useCall } from "@/stores/call";
import type { Profile } from "@/types/roles";
import type { AppSession, Room } from "@/types/signaling";

const startApp = vi.fn((..._args: unknown[]) => undefined);
const joinApp = vi.fn((..._args: unknown[]) => undefined);
const endApp = vi.fn((..._args: unknown[]) => undefined);
const leaveApp = vi.fn((..._args: unknown[]) => undefined);
const sendAppMessage = vi.fn((..._args: unknown[]) => true);
const saveAppSnapshot = vi.fn((..._args: unknown[]) => true);
const fetchAppCatalog = vi.fn(async (..._args: unknown[]): Promise<any> => ({
  version: 1,
  revision: 0,
  apps: [],
}));
const fetchAppSubmissions = vi.fn(
  async (..._args: unknown[]): Promise<any> => ({
    canSubmit: true,
    canManage: false,
    pending: [],
    managed: [],
  }),
);
const fetchRecentApps = vi.fn(
  async (..._args: unknown[]): Promise<any> => ({ apps: [] }),
);
const fetchOfficialAppCatalog = vi.fn(
  async (..._args: unknown[]): Promise<any> => ({
    version: 1,
    revision: 0,
    server: [],
    community: [],
  }),
);
const isOfficialServer = vi.fn(async (..._args: unknown[]) => false);
const uploadCommunityApp = vi.fn(
  async (..._args: unknown[]): Promise<any> => ({
    status: "pending",
    app: null,
    pending: null,
  }),
);
const approveCommunityApp = vi.fn(async (..._args: unknown[]) => undefined);
const rejectCommunityApp = vi.fn(async (..._args: unknown[]) => undefined);
const setCommunityAppDisabled = vi.fn(async (..._args: unknown[]) => undefined);
const removeCommunityApp = vi.fn(async (..._args: unknown[]) => undefined);
const fetchAppReviews = vi.fn(
  async (..._args: unknown[]): Promise<any> => ({
    appId: String(_args[0] ?? ""),
    rating: { average: 4, count: 2 },
    reviews: [],
    myReview: null,
  }),
);
const submitAppReview = vi.fn(
  async (..._args: unknown[]): Promise<any> => {
    const input = (_args[1] ?? {}) as { rating?: number; comment?: string };
    return {
      appId: String(_args[0] ?? ""),
      rating: { average: input.rating ?? 0, count: 3 },
      reviews: [],
      myReview: {
        rating: input.rating ?? 0,
        comment: input.comment ?? "",
        mine: true,
      },
      updated: false,
    };
  },
);
const reportApp = vi.fn(
  async (..._args: unknown[]): Promise<any> => ({
    report: {
      id: "report-1",
      appId: String(_args[0] ?? ""),
      reason: String(_args[1] ?? ""),
      status: "open",
    },
    updated: false,
  }),
);

vi.mock("@/lib/server-identity", () => ({
  isOfficialServer: (...args: unknown[]) => isOfficialServer(...args),
}));
vi.mock("@/lib/runtime", () => ({
  startApp: (...args: unknown[]) => startApp(...args),
  joinApp: (...args: unknown[]) => joinApp(...args),
  endApp: (...args: unknown[]) => endApp(...args),
  leaveApp: (...args: unknown[]) => leaveApp(...args),
  sendAppMessage: (...args: unknown[]) => sendAppMessage(...args),
  saveAppSnapshot: (...args: unknown[]) => saveAppSnapshot(...args),
}));
vi.mock("@/lib/apps/client", () => ({
  fetchAppCatalog: (...args: unknown[]) => fetchAppCatalog(...args),
  fetchAppSubmissions: (...args: unknown[]) => fetchAppSubmissions(...args),
  fetchRecentApps: (...args: unknown[]) => fetchRecentApps(...args),
  fetchOfficialAppCatalog: (...args: unknown[]) =>
    fetchOfficialAppCatalog(...args),
  uploadCommunityApp: (...args: unknown[]) => uploadCommunityApp(...args),
  approveCommunityApp: (...args: unknown[]) => approveCommunityApp(...args),
  rejectCommunityApp: (...args: unknown[]) => rejectCommunityApp(...args),
  setCommunityAppDisabled: (...args: unknown[]) =>
    setCommunityAppDisabled(...args),
  removeCommunityApp: (...args: unknown[]) => removeCommunityApp(...args),
  fetchAppReviews: (...args: unknown[]) => fetchAppReviews(...args),
  submitAppReview: (...args: unknown[]) => submitAppReview(...args),
  reportApp: (...args: unknown[]) => reportApp(...args),
}));

const { AppCenter } = await import("./AppCenter");
const { AppInvite } = await import("./AppInvite");
const { AppPanel } = await import("./AppPanel");
const { useApps: appsStore } = await import("@/stores/apps");

const room: Room = {
  code: "PATIO",
  roomName: "Pátio",
  description: "",
  icon: "⌁",
  canUseApps: true,
};

const quiz: AppSession = {
  id: "q1",
  appId: "quiz",
  hostId: "ana",
  hostName: "Ana",
  participants: [
    { id: "ana", name: "Ana" },
    { id: "bia", name: "Bia" },
  ],
};

const quiz2: AppSession = {
  id: "q2",
  appId: "quiz",
  hostId: "caio",
  hostName: "Caio",
  participants: [{ id: "caio", name: "Caio" }],
};

const ticTacToe: AppSession = {
  id: "t1",
  appId: "tictactoe",
  hostId: "bia",
  hostName: "Bia",
  participants: [
    { id: "bia", name: "Bia" },
    { id: "caio", name: "Caio" },
  ],
};

describe("app components", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchAppCatalog.mockResolvedValue({ version: 1, revision: 0, apps: [] });
    fetchAppSubmissions.mockResolvedValue({
      canSubmit: true,
      canManage: false,
      pending: [],
      managed: [],
    });
    fetchRecentApps.mockResolvedValue({ apps: [] });
    fetchOfficialAppCatalog.mockResolvedValue({
      version: 1,
      revision: 0,
      server: [],
      community: [],
    });
    isOfficialServer.mockResolvedValue(false);
    useApps.getState().reset();
    useApps.getState().setServerCatalog([], 0);
    useApps.setState({
      officialCatalog: [],
      officialRevision: 0,
      officialStatus: "idle",
      officialError: null,
    });
    useCall.setState({
      room,
      rooms: [{ ...room, count: 2 }],
      myId: "ana",
      name: "Ana",
      profile: null,
      authenticated: false,
      account: false,
      mode: "local",
    });
  });

  it("shows the built-in catalog and starts an app in the room", () => {
    const onClose = vi.fn();
    render(<AppCenter open onClose={onClose} />);
    expect(screen.getByTestId("app-center")).toBeInTheDocument();
    expect(screen.getByTestId("app-card-quiz")).toHaveTextContent("Quiz");
    expect(screen.getByTestId("app-card-tictactoe")).toHaveTextContent(
      "Jogo da Velha",
    );
    expect(screen.getByTestId("app-card-ourtuber")).toHaveTextContent(
      "Ourtube",
    );
    fireEvent.click(screen.getByTestId("app-action-quiz"));
    expect(startApp).toHaveBeenCalledWith("quiz");
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("disables apps when the room denies usar_apps or there is no room", () => {
    useCall.setState({
      room: { ...room, canUseApps: false },
      rooms: [{ ...room, count: 1, canUseApps: false }],
    });
    const { rerender } = render(<AppCenter open onClose={() => {}} />);
    expect(screen.getByTestId("app-no-permission")).toBeInTheDocument();
    expect(screen.getByTestId("app-action-quiz")).toBeDisabled();

    useCall.setState({ room: null, rooms: [] });
    rerender(<AppCenter open onClose={() => {}} />);
    expect(screen.getByTestId("app-action-quiz")).toBeDisabled();
  });

  it("lists every active session, including several of the same app, and starts another one from the card", () => {
    appsStore.getState().setSessions([quiz, quiz2, ticTacToe]);
    const onClose = vi.fn();
    render(<AppCenter open onClose={onClose} />);
    expect(screen.getByTestId("app-active-q1")).toHaveTextContent("Quiz");
    expect(screen.getByTestId("app-active-q2")).toHaveTextContent("Quiz");
    expect(screen.getByTestId("app-active-t1")).toHaveTextContent(
      "Jogo da Velha",
    );
    expect(screen.getByTestId("app-active-q1")).toHaveTextContent("Anfitrião: Ana");
    expect(screen.getByTestId("app-active-q2")).toHaveTextContent("Anfitrião: Caio");
    expect(screen.getByTestId("app-active-t1")).toHaveTextContent("Anfitrião: Bia");

    // Cards stay enabled and start another session even when the app is active.
    const quizButton = screen.getByTestId("app-action-quiz");
    expect(quizButton).toBeEnabled();
    expect(quizButton).toHaveTextContent("Iniciar outra partida");
    expect(screen.getByTestId("app-action-tictactoe")).toBeEnabled();
    fireEvent.click(quizButton);
    expect(startApp).toHaveBeenCalledWith("quiz");
    expect(onClose).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByTestId("app-active-enter-t1"));
    expect(joinApp).toHaveBeenCalledWith("t1");
    expect(onClose).toHaveBeenCalledTimes(2);

    // Ana hosts q1 only; q2 belongs to Caio.
    const endQuiz = screen.getByTestId("app-active-end-q1");
    expect(endQuiz).toBeInTheDocument();
    expect(endQuiz).toHaveTextContent("✕");
    expect(endQuiz).toHaveAccessibleName("Encerrar");
    expect(screen.queryByTestId("app-active-end-q2")).toBeNull();
    expect(screen.queryByTestId("app-active-end-t1")).toBeNull();
    fireEvent.click(screen.getByTestId("app-active-end-q1"));
    expect(endApp).toHaveBeenCalledWith("q1");
  });

  it("returns to the joined game or joins another active one", () => {
    appsStore.getState().setSessions([quiz, ticTacToe]);
    appsStore.getState().joinedSession(quiz, null);
    appsStore.getState().setPanelOpen(false);
    render(<AppCenter open onClose={() => {}} />);
    expect(screen.getByTestId("app-active-enter-q1")).toHaveTextContent(
      "Voltar para o app",
    );
    expect(screen.getByTestId("app-active-enter-t1")).toHaveTextContent(
      "Entrar no jogo",
    );
    fireEvent.click(screen.getByTestId("app-active-enter-q1"));
    expect(appsStore.getState().panelOpen).toBe(true);
    expect(joinApp).not.toHaveBeenCalled();

    appsStore.getState().joinedSession(ticTacToe, null);
    fireEvent.click(screen.getByTestId("app-active-enter-t1"));
    expect(appsStore.getState().joinedId).toBe("t1");
  });

  it("shows one invite per active session, including same-app sessions, and can join or dismiss each", () => {
    appsStore.getState().setSessions([quiz, quiz2, ticTacToe]);
    useCall.setState({ myId: "davi", name: "Davi" });
    render(<AppInvite />);
    const container = screen.getByTestId("app-invite");
    expect(container).toHaveTextContent("Ana abriu Quiz");
    expect(container).toHaveTextContent("Caio abriu Quiz");
    expect(container).toHaveTextContent("Bia abriu Jogo da Velha");
    fireEvent.click(screen.getByTestId("app-invite-join-q1"));
    expect(joinApp).toHaveBeenCalledWith("q1");

    fireEvent.click(screen.getByTestId("app-invite-dismiss-t1"));
    expect(appsStore.getState().dismissed).toContain("t1");
    expect(screen.getByTestId("app-invite").textContent).not.toContain(
      "Jogo da Velha",
    );
    expect(screen.getByTestId("app-invite").textContent).toContain(
      "Caio abriu Quiz",
    );
  });

  it("hides invites once the user is inside a game", () => {
    appsStore.getState().setSessions([quiz, ticTacToe]);
    appsStore.getState().joinedSession(quiz, null);
    const { container } = render(<AppInvite />);
    expect(container.firstChild).toBeNull();
  });

  it("panel embeds the app in a sandboxed iframe without same-origin", () => {
    appsStore.getState().joinedSession(quiz, null);
    render(<AppPanel />);
    const frame = screen.getByTestId("app-frame");
    expect(frame).toHaveAttribute("sandbox", "allow-scripts allow-pointer-lock");
    expect(frame.getAttribute("src")).toContain("/apps/quiz/index.html");
    expect(frame).toHaveAttribute("referrerpolicy", "no-referrer");
    expect(screen.getByTestId("app-loading")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("app-leave"));
    expect(leaveApp).toHaveBeenCalledWith("q1");
  });

  it("panel has a detach button next to the app name that toggles the detached window", () => {
    appsStore.getState().joinedSession(quiz, null);
    const { rerender } = render(<AppPanel />);
    const detach = screen.getByTestId("app-detach");
    expect(detach).toHaveAccessibleName("Destacar jogo em outra janela");
    expect(detach.closest(".app-panel__title-row")).toContainElement(
      screen.getByText("Quiz"),
    );
    fireEvent.click(detach);
    expect(appsStore.getState().detached).toBe(true);
    expect(appsStore.getState().panelOpen).toBe(false);

    rerender(<AppPanel detached />);
    const attach = screen.getByTestId("app-attach");
    expect(attach).toHaveAccessibleName("Trazer jogo de volta para a sala");
    fireEvent.click(attach);
    expect(appsStore.getState().detached).toBe(false);
    expect(appsStore.getState().panelOpen).toBe(true);
  });

  it("panel action buttons are icon-only with a megaphone icon for report", () => {
    appsStore.getState().joinedSession(quiz, null);
    render(<AppPanel />);
    const fullscreen = screen.getByTestId("app-fullscreen");
    expect(fullscreen).toHaveTextContent("");
    expect(fullscreen).toHaveAccessibleName("Tela cheia");
    expect(fullscreen.querySelector('[data-theme-icon="expand"]')).toBeTruthy();
    const rate = screen.getByTestId("app-rate-button");
    expect(rate).toHaveTextContent("");
    expect(rate).toHaveAccessibleName("Avaliar");
    expect(rate.querySelector('[data-theme-icon="star"]')).toBeTruthy();
    const report = screen.getByTestId("app-report-button");
    expect(report).toHaveTextContent("");
    expect(report).toHaveAccessibleName("Denunciar");
    expect(report.querySelector('[data-theme-icon="megaphone"]')).toBeTruthy();
    const leave = screen.getByTestId("app-leave");
    expect(leave).toHaveTextContent("");
    expect(leave).toHaveAccessibleName("Sair do app");
    expect(leave.querySelector('[data-theme-icon="leave"]')).toBeTruthy();
  });

  it("panel has a fullscreen control that requests fullscreen", async () => {
    appsStore.getState().joinedSession(quiz, null);
    const requestFullscreen = vi.fn(async () => undefined);
    const original = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      "requestFullscreen",
    );
    Object.defineProperty(HTMLElement.prototype, "requestFullscreen", {
      configurable: true,
      value: requestFullscreen,
    });
    try {
      render(<AppPanel />);
      const button = screen.getByTestId("app-fullscreen");
      expect(button).toHaveAccessibleName("Tela cheia");
      fireEvent.click(button);
      await Promise.resolve();
      expect(requestFullscreen).toHaveBeenCalledOnce();
    } finally {
      if (original)
        Object.defineProperty(HTMLElement.prototype, "requestFullscreen", original);
      else delete (HTMLElement.prototype as unknown as Record<string, unknown>).requestFullscreen;
    }
  });

  it("panel bridges init, events and app messages through a private MessageChannel", async () => {
    class FakePort {
      onmessage: ((event: { data: unknown }) => void) | null = null;
      peer: FakePort | null = null;
      sent: unknown[] = [];
      start() {}
      close() {}
      postMessage(data: unknown) {
        this.sent.push(data);
        this.peer?.onmessage?.({ data });
      }
    }
    class FakeChannel {
      port1 = new FakePort();
      port2 = new FakePort();
      constructor() {
        this.port1.peer = this.port2;
        this.port2.peer = this.port1;
      }
    }
    sendAppMessage.mockClear();
    saveAppSnapshot.mockClear();
    vi.stubGlobal("MessageChannel", FakeChannel);
    appsStore.getState().joinedSession(quiz, { phase: "ready" });
    const { unmount } = render(<AppPanel />);
    const frame = screen.getByTestId("app-frame") as HTMLIFrameElement;
    const postMessage = vi.fn();
    const source = { postMessage } as unknown as Window;
    Object.defineProperty(frame, "contentWindow", {
      value: source,
      configurable: true,
    });

    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          source,
          data: { type: "vertice-app:ready" },
        }),
      );
    });
    expect(postMessage).toHaveBeenCalledOnce();
    const [init, targetOrigin, transfer] = postMessage.mock.calls[0] as [
      { type: string; context: { appId: string; isHost: boolean }; snapshot: unknown },
      string,
      [FakePort],
    ];
    expect(targetOrigin).toBe("*");
    expect(init.type).toBe("vertice-app:init");
    expect(init.context).toMatchObject({ appId: "quiz", isHost: true });
    expect(init.snapshot).toEqual({ phase: "ready" });
    expect(screen.queryByTestId("app-loading")).toBeNull();
    const port2 = transfer[0];

    port2.postMessage({ type: "vertice-app:send", data: { kind: "state" } });
    expect(sendAppMessage).toHaveBeenCalledWith({ kind: "state" });
    port2.postMessage({ type: "vertice-app:snapshot", data: { board: [] } });
    expect(saveAppSnapshot).toHaveBeenCalledWith({ board: [] });

    const port1 = port2.peer!;
    act(() =>
      appsStore.getState().receiveEvent("q1", "bia", { kind: "move", index: 4 }),
    );
    expect(port1.sent).toContainEqual({
      type: "vertice-app:event",
      from: "bia",
      data: { kind: "move", index: 4 },
    });
    unmount();
    vi.unstubAllGlobals();
  });

  it("activity icon shows in the presence indicators and its popover joins the game", () => {
    appsStore.getState().setSessions([quiz, ticTacToe]);
    useCall.setState({ myId: "davi", name: "Davi" });
    render(<StatusIcons participantId="ana" muted />);
    const icon = screen.getByTestId("activity-icon-ana");
    expect(icon).toBeInTheDocument();
    expect(icon).toHaveAttribute("aria-label", "Em atividade: Quiz");
    fireEvent.mouseEnter(icon);
    const popover = screen.getByTestId("activity-popover-ana");
    expect(popover).toHaveTextContent("Quiz");
    expect(popover).toHaveTextContent("Anfitrião: Ana");
    const button = screen.getByTestId("activity-join-ana");
    expect(button).toHaveTextContent("Entrar no jogo");
    fireEvent.click(button);
    expect(joinApp).toHaveBeenCalledWith("q1");
    expect(screen.queryByTestId("activity-popover-ana")).toBeNull();
  });

  it("shows an approved community app in the catalog, panel and invites", async () => {
    const community = {
      id: "trivia",
      name: "Trivia Comunidade",
      description: "Perguntas da galera",
      version: "1.0.0",
      entry: "/community-apps/trivia/abc/index.html",
      icon: "🎯",
      color: "#f0c674",
      minPlayers: 1,
      maxPlayers: 6,
      source: "community" as const,
      author: "Marina",
    };
    fetchAppCatalog.mockResolvedValueOnce({
      version: 1,
      revision: 3,
      apps: [community],
    });
    render(<AppCenter open onClose={() => {}} />);
    const card = await screen.findByTestId("app-card-trivia");
    expect(card).toHaveTextContent("Trivia Comunidade");
    expect(card).toHaveTextContent("Comunidade");
    expect(card).toHaveTextContent("Perguntas da galera");
    expect(card).toHaveTextContent("Marina");
    fireEvent.click(screen.getByTestId("app-action-trivia"));
    expect(startApp).toHaveBeenCalledWith("trivia");

    appsStore.getState().joinedSession(
      {
        id: "s-trivia",
        appId: "trivia",
        hostId: "ana",
        hostName: "Ana",
        participants: [{ id: "ana", name: "Ana" }],
      },
      null,
    );
    render(<AppPanel />);
    const frame = screen.getByTestId("app-frame");
    expect(frame.getAttribute("src")).toContain(
      "/community-apps/trivia/abc/index.html",
    );
    expect(frame).toHaveAttribute("sandbox", "allow-scripts allow-pointer-lock");

    appsStore.getState().leaveLocal();
    appsStore.setState({ dismissed: [] });
    render(<AppInvite />);
    expect(screen.getByTestId("app-invite")).toHaveTextContent(
      "Ana abriu Trivia Comunidade",
    );
  });

  it("shows the upload control and pending submission for an account", async () => {
    const profile: Profile = {
      id: "member-1",
      userName: "marina",
      displayName: "Marina",
      owner: false,
      guest: false,
      roles: [],
      permissions: [],
    };
    useCall.setState({ profile, authenticated: true, account: true });
    fetchAppSubmissions.mockResolvedValue({
      canSubmit: true,
      canManage: false,
      pending: [
        {
          id: "trivia",
          name: "Trivia",
          version: "1.0.0",
          icon: "🎯",
          author: "Marina",
          submittedAt: 100,
        },
      ],
      managed: [],
    });
    render(<AppCenter open onClose={() => {}} />);
    expect(await screen.findByTestId("app-pending-trivia")).toHaveTextContent(
      "aguardando aprovação",
    );
    expect(screen.queryByTestId("app-approve-trivia")).toBeNull();
    expect(screen.getByTestId("app-upload-button")).toBeEnabled();

    const file = new File(["zip"], "trivia.zip", { type: "application/zip" });
    uploadCommunityApp.mockResolvedValueOnce({
      status: "pending",
      app: null,
      pending: null,
    });
    fireEvent.change(screen.getByTestId("app-upload-input"), {
      target: { files: [file] },
    });
    await waitFor(() => expect(uploadCommunityApp).toHaveBeenCalledWith(file));
    await waitFor(() =>
      expect(screen.getByTestId("app-community-feedback")).toHaveTextContent(
        "App enviado para aprovação.",
      ),
    );
  });

  it("moderates pending and published community apps", async () => {
    const profile: Profile = {
      id: "owner-1",
      userName: "owner",
      displayName: "Owner",
      owner: true,
      guest: false,
      roles: [],
      permissions: [],
    };
    useCall.setState({ profile, authenticated: true, account: true });
    fetchAppSubmissions.mockResolvedValue({
      canSubmit: true,
      canManage: true,
      pending: [
        {
          id: "trivia",
          name: "Trivia",
          version: "1.0.0",
          icon: "🎯",
          author: "Marina",
          submittedAt: 100,
        },
      ],
      managed: [
        {
          id: "tool",
          name: "Ferramenta",
          version: "2.0.0",
          icon: "🛠️",
          author: "Caio",
          disabled: false,
          status: "approved",
          publishedVersion: "2.0.0",
          pendingVersion: null,
        },
      ],
    });
    render(<AppCenter open onClose={() => {}} />);
    expect(await screen.findByTestId("app-pending-trivia")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("app-approve-trivia"));
    await waitFor(() => expect(approveCommunityApp).toHaveBeenCalledWith("trivia"));

    fireEvent.click(screen.getByTestId("app-reject-trivia"));
    await waitFor(() => expect(rejectCommunityApp).toHaveBeenCalledWith("trivia"));

    expect(await screen.findByTestId("app-managed-tool")).toHaveTextContent(
      "Ferramenta",
    );
    fireEvent.click(screen.getByTestId("app-toggle-tool"));
    await waitFor(() =>
      expect(setCommunityAppDisabled).toHaveBeenCalledWith("tool", true),
    );
    fireEvent.click(screen.getByTestId("app-delete-tool"));
    await waitFor(() => expect(removeCommunityApp).toHaveBeenCalledWith("tool"));
  });

  it("in local mode keeps the server tab with upload and adds an Official tab with both sections", async () => {
    const profile: Profile = {
      id: "local-owner",
      userName: "local",
      displayName: "Local",
      owner: true,
      guest: false,
      roles: [],
      permissions: [],
    };
    useCall.setState({ profile, authenticated: true, account: true });
    fetchOfficialAppCatalog.mockResolvedValue({
      version: 1,
      revision: 2,
      server: [
        {
          id: "official-server-app",
          name: "App do Servidor Oficial",
          description: "Oficial",
          version: "1.0.0",
          entry: "https://official.test/community-apps/a/t/index.html",
          icon: "✨",
          color: "#7dd3fc",
          minPlayers: 1,
          maxPlayers: 8,
          scope: "server",
        },
      ],
      community: [
        {
          id: "official-community-app",
          name: "App da Comunidade Oficial",
          description: "Comunidade oficial",
          version: "2.0.0",
          entry: "https://official.test/community-apps/b/t/index.html",
          icon: "🌎",
          color: "#f0c674",
          minPlayers: 1,
          maxPlayers: 8,
          scope: "community",
        },
      ],
    });
    render(<AppCenter open onClose={() => {}} />);
    expect(screen.getByTestId("app-tab-server")).toHaveTextContent("Do servidor");
    expect(screen.getByTestId("app-tab-official")).toHaveTextContent("Oficial");
    expect(screen.queryByTestId("app-tab-community")).toBeNull();
    expect(screen.getByTestId("app-upload-button")).toBeInTheDocument();
    expect(screen.getByTestId("app-community")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("app-tab-official"));
    expect(await screen.findByTestId("official-server-section")).toHaveTextContent(
      "Do servidor oficial",
    );
    expect(screen.getByTestId("official-community-section")).toHaveTextContent(
      "Da comunidade oficial",
    );
    expect(screen.getByTestId("app-card-official-server-app")).toHaveTextContent(
      "App do Servidor Oficial",
    );
    expect(screen.getByTestId("app-card-official-community-app")).toHaveTextContent(
      "App da Comunidade Oficial",
    );
    fireEvent.click(screen.getByTestId("app-action-official-server-app"));
    expect(startApp).toHaveBeenCalledWith("official-server-app");
    expect(screen.queryByTestId("app-community")).toBeNull();
  });

  it("in deploy mode shows Do servidor, Comunidade and Oficial tabs without upload controls", async () => {
    const profile: Profile = {
      id: "member-1",
      userName: "marina",
      displayName: "Marina",
      owner: false,
      guest: false,
      roles: [],
      permissions: [],
    };
    useCall.setState({
      mode: "server",
      profile,
      authenticated: true,
      account: true,
    });
    fetchAppCatalog.mockResolvedValue({
      version: 1,
      revision: 3,
      apps: [
        {
          id: "quiz",
          name: "Quiz",
          version: "1.0.0",
          entry: "apps/quiz/index.html",
          minPlayers: 1,
          maxPlayers: 12,
          source: "builtin",
          scope: "server",
        },
        {
          id: "server-app",
          name: "App do Servidor",
          description: "Publicado pelo admin",
          version: "1.0.0",
          entry: "/community-apps/server-app/token/index.html",
          icon: "🛠️",
          color: "#7dd3fc",
          minPlayers: 1,
          maxPlayers: 8,
          source: "server",
          scope: "server",
          author: "Admin",
        },
        {
          id: "community-app",
          name: "App da Comunidade",
          description: "De terceiros",
          version: "1.0.0",
          entry: "/community-apps/community-app/token/index.html",
          icon: "🧩",
          color: "#f0c674",
          minPlayers: 1,
          maxPlayers: 8,
          source: "community",
          scope: "community",
          author: "Dev",
        },
      ],
    });
    render(<AppCenter open onClose={() => {}} />);
    expect(await screen.findByTestId("app-tab-community")).toHaveTextContent(
      "Comunidade",
    );
    expect(screen.getByTestId("app-tab-server")).toHaveTextContent("Do servidor");
    expect(screen.getByTestId("app-tab-official")).toHaveTextContent("Oficial");
    expect(screen.queryByTestId("app-upload-button")).toBeNull();
    expect(screen.queryByTestId("app-community")).toBeNull();
    await waitFor(() =>
      expect(screen.getByTestId("app-card-server-app")).toBeInTheDocument(),
    );
    expect(screen.queryByTestId("app-card-community-app")).toBeNull();

    fireEvent.click(screen.getByTestId("app-tab-community"));
    expect(screen.getByTestId("app-card-community-app")).toHaveTextContent(
      "App da Comunidade",
    );
    expect(screen.queryByTestId("app-card-server-app")).toBeNull();
    fireEvent.click(screen.getByTestId("app-tab-official"));
    expect(await screen.findByTestId("official-server-section")).toBeInTheDocument();
  });

  it("hides the Official tab on the official server in deploy mode", async () => {
    isOfficialServer.mockResolvedValueOnce(true);
    useCall.setState({ mode: "server", profile: null, authenticated: false });
    render(<AppCenter open onClose={() => {}} />);
    await waitFor(() =>
      expect(screen.queryByTestId("app-tab-official")).toBeNull(),
    );
    expect(screen.getByTestId("app-tab-server")).toBeInTheDocument();
    expect(screen.getByTestId("app-tab-community")).toBeInTheDocument();
  });

  it("shows Recentes as the first tab with apps used recently on the server", async () => {
    fetchRecentApps.mockResolvedValue({
      apps: [
        {
          id: "recent-app",
          name: "App Recente",
          description: "Usado agora há pouco",
          version: "1.0.0",
          entry: "/community-apps/recent-app/token/index.html",
          icon: "🕘",
          color: "#7dd3fc",
          minPlayers: 1,
          maxPlayers: 8,
          source: "community",
          scope: "community",
        },
        {
          id: "quiz",
          name: "Quiz",
          version: "1.0.0",
          entry: "apps/quiz/index.html",
          minPlayers: 1,
          maxPlayers: 12,
          source: "builtin",
          scope: "server",
          rating: { average: 4.5, count: 2 },
        },
      ],
    });
    render(<AppCenter open onClose={() => {}} />);
    const recentTab = await screen.findByTestId("app-tab-recent");
    expect(recentTab).toHaveTextContent("Recentes");
    expect(screen.getAllByRole("tab")[0]).toBe(recentTab);
    expect(recentTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByTestId("app-card-recent-app")).toHaveTextContent(
      "App Recente",
    );
    expect(screen.getByTestId("app-card-quiz")).toHaveTextContent("Quiz");
    expect(screen.getByTestId("app-card-quiz")).toHaveTextContent("4.5");

    fireEvent.change(screen.getByTestId("app-filter-search"), {
      target: { value: "recente" },
    });
    expect(screen.getByTestId("app-card-recent-app")).toBeInTheDocument();
    expect(screen.queryByTestId("app-card-quiz")).toBeNull();
    fireEvent.change(screen.getByTestId("app-filter-search"), {
      target: { value: "" },
    });
    fireEvent.change(screen.getByTestId("app-filter-stars"), {
      target: { value: "4" },
    });
    expect(screen.getByTestId("app-card-quiz")).toBeInTheDocument();
    expect(screen.queryByTestId("app-card-recent-app")).toBeNull();
  });

  it("filters apps by name and minimum stars in the App Center modal", async () => {
    isOfficialServer.mockResolvedValue(true);
    useCall.setState({ mode: "server", profile: null, authenticated: false });
    fetchAppCatalog.mockResolvedValue({
      version: 1,
      revision: 6,
      apps: [
        {
          id: "alpha-app",
          name: "Alpha Game",
          description: "Bem avaliado",
          version: "1.0.0",
          entry: "/community-apps/alpha-app/token/index.html",
          icon: "🅰️",
          color: "#7dd3fc",
          minPlayers: 1,
          maxPlayers: 8,
          source: "community",
          scope: "community",
          rating: { average: 4.8, count: 10 },
        },
        {
          id: "beta-app",
          name: "Beta Tool",
          description: "Nota baixa",
          version: "1.0.0",
          entry: "/community-apps/beta-app/token/index.html",
          icon: "🅱️",
          color: "#f0c674",
          minPlayers: 1,
          maxPlayers: 8,
          source: "community",
          scope: "community",
          rating: { average: 2.5, count: 2 },
        },
        {
          id: "gamma-app",
          name: "Gamma Sem Nota",
          description: "Sem avaliações",
          version: "1.0.0",
          entry: "/community-apps/gamma-app/token/index.html",
          icon: "🇬",
          color: "#c7f277",
          minPlayers: 1,
          maxPlayers: 8,
          source: "community",
          scope: "community",
        },
      ],
    });
    render(<AppCenter open onClose={() => {}} />);
    fireEvent.click(await screen.findByTestId("app-tab-community"));
    expect(await screen.findByTestId("app-card-alpha-app")).toBeInTheDocument();
    expect(screen.getByTestId("app-card-beta-app")).toBeInTheDocument();
    expect(screen.getByTestId("app-card-gamma-app")).toBeInTheDocument();

    const search = screen.getByTestId("app-filter-search");
    fireEvent.change(search, { target: { value: "beta" } });
    expect(screen.getByTestId("app-card-beta-app")).toBeInTheDocument();
    expect(screen.queryByTestId("app-card-alpha-app")).toBeNull();
    expect(screen.queryByTestId("app-card-gamma-app")).toBeNull();

    fireEvent.change(search, { target: { value: "" } });
    fireEvent.change(screen.getByTestId("app-filter-stars"), {
      target: { value: "4" },
    });
    expect(screen.getByTestId("app-card-alpha-app")).toBeInTheDocument();
    expect(screen.queryByTestId("app-card-beta-app")).toBeNull();
    expect(screen.queryByTestId("app-card-gamma-app")).toBeNull();

    fireEvent.change(screen.getByTestId("app-filter-stars"), {
      target: { value: "4.5" },
    });
    expect(screen.getByTestId("app-card-alpha-app")).toBeInTheDocument();

    fireEvent.change(search, { target: { value: "nao-existe" } });
    expect(screen.queryByTestId("app-card-alpha-app")).toBeNull();
    expect(screen.getByTestId("app-filter-empty")).toHaveTextContent(
      "Nenhum aplicativo encontrado",
    );

    // The same filters apply to built-in names on the server tab.
    fireEvent.change(screen.getByTestId("app-filter-stars"), {
      target: { value: "0" },
    });
    fireEvent.change(search, { target: { value: "jogo" } });
    fireEvent.click(screen.getByTestId("app-tab-server"));
    expect(screen.getByTestId("app-card-tictactoe")).toBeInTheDocument();
    expect(screen.queryByTestId("app-card-quiz")).toBeNull();
  });

  it("renders an official provider app with its absolute entry URL", () => {
    appsStore.getState().setOfficialCatalog(
      [
        {
          id: "official-server-app",
          name: "App Oficial",
          description: "Oficial",
          version: "1.0.0",
          entry: "https://official.test/community-apps/a/t/index.html",
          icon: "✨",
          color: "#7dd3fc",
          minPlayers: 1,
          maxPlayers: 8,
          scope: "server",
        },
      ],
      [],
      1,
    );
    appsStore.getState().joinedSession(
      {
        id: "s-official",
        appId: "official-server-app",
        hostId: "ana",
        hostName: "Ana",
        participants: [{ id: "ana", name: "Ana" }],
      },
      null,
    );
    render(<AppPanel />);
    const frame = screen.getByTestId("app-frame");
    expect(frame.getAttribute("src")).toBe(
      "https://official.test/community-apps/a/t/index.html",
    );
    expect(frame).toHaveAttribute("sandbox", "allow-scripts allow-pointer-lock");
    expect(screen.queryByTestId("app-rate-button")).toBeNull();
    expect(screen.queryByTestId("app-report-button")).toBeNull();
  });

  it("shows the average score and review count on app cards", async () => {
    isOfficialServer.mockResolvedValue(true);
    useCall.setState({ mode: "server", profile: null, authenticated: false });
    fetchAppCatalog.mockResolvedValue({
      version: 1,
      revision: 4,
      apps: [
        {
          id: "community-app",
          name: "App Avaliado",
          description: "Com avaliações",
          version: "1.0.0",
          entry: "/community-apps/community-app/token/index.html",
          icon: "⭐",
          color: "#f0c674",
          minPlayers: 1,
          maxPlayers: 8,
          source: "community",
          scope: "community",
          rating: { average: 4.5, count: 12 },
        },
      ],
    });
    render(<AppCenter open onClose={() => {}} />);
    fireEvent.click(await screen.findByTestId("app-tab-community"));
    const card = await screen.findByTestId("app-card-community-app");
    expect(card).toHaveTextContent("4.5");
    expect(card).toHaveTextContent("12 avaliações");
    expect(screen.getByTestId("app-rating-community-app")).toBeInTheDocument();
  });

  it("lets a signed-in user rate with stars and comment and report the running app", async () => {
    const profile: Profile = {
      id: "acc-1",
      userName: "marina",
      displayName: "Marina",
      owner: false,
      guest: false,
      roles: [],
      permissions: [],
    };
    useCall.setState({
      mode: "server",
      profile,
      authenticated: true,
      account: true,
    });
    appsStore.getState().joinedSession(quiz, null);
    render(<AppPanel />);

    fireEvent.click(screen.getByTestId("app-rate-button"));
    expect(await screen.findByTestId("app-rate-modal")).toBeInTheDocument();
    await waitFor(() => expect(fetchAppReviews).toHaveBeenCalledWith("quiz"));
    await waitFor(() =>
      expect(screen.getByTestId("app-rating-average")).toHaveTextContent("4"),
    );
    fireEvent.click(screen.getByTestId("app-rate-star-5"));
    fireEvent.change(screen.getByTestId("app-rate-comment"), {
      target: { value: "Muito bom" },
    });
    fireEvent.click(screen.getByTestId("app-rate-submit"));
    await waitFor(() =>
      expect(submitAppReview).toHaveBeenCalledWith("quiz", {
        rating: 5,
        comment: "Muito bom",
      }),
    );
    expect(await screen.findByTestId("app-feedback-success")).toHaveTextContent(
      "Avaliação salva.",
    );

    fireEvent.click(screen.getAllByRole("button", { name: "Fechar" }).at(0)!);
    expect(screen.queryByTestId("app-rate-modal")).toBeNull();
    fireEvent.click(screen.getByTestId("app-report-button"));
    expect(await screen.findByTestId("app-report-modal")).toBeInTheDocument();
    fireEvent.change(screen.getByTestId("app-report-reason"), {
      target: { value: "Contém bug" },
    });
    fireEvent.click(screen.getByTestId("app-report-submit"));
    await waitFor(() =>
      expect(reportApp).toHaveBeenCalledWith("quiz", "Contém bug"),
    );
    expect(await screen.findByTestId("app-feedback-success")).toHaveTextContent(
      "Denúncia enviada.",
    );
  });

  it("bridges per-user storage between the sandboxed Ourtube iframe and the parent", async () => {
    class FakePort {
      onmessage: ((event: { data: unknown }) => void) | null = null;
      peer: FakePort | null = null;
      sent: unknown[] = [];
      start() {}
      close() {}
      postMessage(data: unknown) {
        this.sent.push(data);
        this.peer?.onmessage?.({ data });
      }
    }
    class FakeChannel {
      port1 = new FakePort();
      port2 = new FakePort();
      constructor() {
        this.port1.peer = this.port2;
        this.port2.peer = this.port1;
      }
    }
    localStorage.clear();
    vi.stubGlobal("MessageChannel", FakeChannel);
    useCall.setState({ myId: "ana", name: "Ana", profile: null, mode: "local" });
    appsStore.getState().joinedSession(
      {
        id: "o1",
        appId: "ourtuber",
        hostId: "ana",
        hostName: "Ana",
        participants: [{ id: "ana", name: "Ana" }],
      },
      null,
    );
    const { unmount } = render(<AppPanel />);
    expect(screen.getByTestId("app-media-layer")).toBeInTheDocument();
    const frame = screen.getByTestId("app-frame") as HTMLIFrameElement;
    const postMessage = vi.fn();
    const source = { postMessage } as unknown as Window;
    Object.defineProperty(frame, "contentWindow", {
      value: source,
      configurable: true,
    });
    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          source,
          data: { type: "vertice-app:ready" },
        }),
      );
    });
    const transfer = postMessage.mock.calls[0]?.[2] as [FakePort];
    const port2 = transfer[0];
    const replies: Array<Record<string, unknown>> = [];
    port2.onmessage = (event) => {
      replies.push(event.data as Record<string, unknown>);
    };
    port2.postMessage({
      type: "vertice-app:storage",
      id: "set-1",
      op: "set",
      key: "playlist",
      value: { playlist: [{ id: "dQw4w9WgXcQ" }] },
    });
    await waitFor(() =>
      expect(replies.find((item) => item.id === "set-1")).toMatchObject({
        ok: true,
      }),
    );
    port2.postMessage({
      type: "vertice-app:storage",
      id: "get-1",
      op: "get",
      key: "playlist",
    });
    await waitFor(() =>
      expect(replies.find((item) => item.id === "get-1")).toMatchObject({
        ok: true,
        value: { playlist: [{ id: "dQw4w9WgXcQ" }] },
      }),
    );
    // Another user on the same server gets an isolated storage scope.
    useCall.setState({ myId: "bia", name: "Bia" });
    port2.postMessage({
      type: "vertice-app:storage",
      id: "get-2",
      op: "get",
      key: "playlist",
    });
    await waitFor(() =>
      expect(replies.find((item) => item.id === "get-2")).toMatchObject({
        ok: true,
        value: null,
      }),
    );
    unmount();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("activity icon does not appear without a session and offers 'back' when already playing", () => {
    const first = render(<StatusIcons participantId="ana" />);
    expect(screen.queryByTestId("activity-icon-ana")).toBeNull();
    first.unmount();

    appsStore.getState().joinedSession(quiz, null);
    useCall.setState({ myId: "ana", name: "Ana" });
    render(<StatusIcons participantId="ana" />);
    fireEvent.mouseEnter(screen.getByTestId("activity-icon-ana"));
    const button = screen.getByTestId("activity-join-ana");
    expect(button).toHaveTextContent("Voltar para o jogo");
    appsStore.getState().setPanelOpen(false);
    fireEvent.click(button);
    expect(appsStore.getState().panelOpen).toBe(true);
  });
});
