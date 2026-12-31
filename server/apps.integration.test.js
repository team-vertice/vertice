// Visual apps through the real WebSocket: room permission, several concurrent
// games, session relay, snapshots, switching and the sandbox headers.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { WebSocket } from "ws";
import { createZip } from "../shared/zip.js";

delete process.env.DATABASE_URL;
delete process.env.VERTICE_CHAT_S3_ENDPOINT;
delete process.env.VERTICE_ADMIN_PORT;
delete process.env.VERTICE_DEVELOPER_PORT;
delete process.env.GOOGLE_CLIENT_ID;
delete process.env.VERTICE_CONVIDADOS;
delete process.env.VERTICE_DONO;
delete process.env.VERTICE_SENHA_MINIMA;
delete process.env.VERTICE_ACESSO_MIN;
delete process.env.VERTICE_REFRESH_DIAS;
delete process.env.VERTICE_CONVIDADO_HORAS;

const folder = mkdtempSync(join(tmpdir(), "vertice-apps-server-"));
const clientDir = join(folder, "client");
mkdirSync(join(clientDir, "apps", "quiz"), { recursive: true });
writeFileSync(
  join(clientDir, "apps", "quiz", "index.html"),
  "<!doctype html><title>Quiz test</title>",
);
process.env.VERTICE_CHAT_DADOS = join(folder, "data");
process.env.VERTICE_CLIENT_DIR = clientDir;
process.env.VERTICE_AUTH = "servidor";
process.env.VERTICE_JWT_SEGREDO = "segredo-de-teste-com-mais-de-32-caracteres";
process.env.VERTICE_DEVELOPER_PORT = "0";
const { startVerticeServer } = await import("./server.js");

let server;
const abertos = [];

before(async () => {
  server = await startVerticeServer({ port: 0, chat: { dataDir: join(folder, "data") } });
});

after(async () => {
  for (const ws of abertos) ws.terminate();
  await server.close();
  delete process.env.VERTICE_AUTH;
  delete process.env.VERTICE_JWT_SEGREDO;
  delete process.env.VERTICE_CLIENT_DIR;
  delete process.env.VERTICE_DEVELOPER_PORT;
  rmSync(folder, { recursive: true, force: true });
});

async function client() {
  const ws = new WebSocket(`ws://localhost:${server.port}`);
  const received = [];
  ws.on("message", (raw) => received.push(JSON.parse(String(raw))));
  abertos.push(ws);
  await new Promise((resolve) => ws.once("open", resolve));
  const speak = (message) => ws.send(JSON.stringify(message));
  const wait = async (predicate, from = 0, timeout = 4000) => {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const found = received.slice(from).find(predicate);
      if (found) return found;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error("message did not arrive");
  };
  const mark = () => received.length;
  speak({ type: "client", protocol: 2, version: "2.17.1" });
  await wait((message) => message.type === "auth-config");
  return { ws, speak, wait, mark, received };
}

async function register(name) {
  const clientWs = await client();
  clientWs.speak({
    type: "register",
    username: name,
    password: "senha-boa-123",
  });
  const auth = await clientWs.wait((message) => message.type === "auth");
  await clientWs.wait((message) => message.type === "authenticated");
  return { ...clientWs, auth };
}

async function joinPatio(c) {
  c.speak({ type: "join-room", code: "PATIO" });
  return c.wait(
    (message) => message.type === "room-joined" && message.room?.code === "PATIO",
  );
}

describe("visual apps over the real server", () => {
  it("supports several concurrent games, permission checks, relay, snapshots and switching", async () => {
    const owner = await register("dono-apps");
    const member = await register("marina-apps");
    assert.equal(owner.auth.profile.owner, true);

    const ownerRoom = await joinPatio(owner);
    const memberRoom = await joinPatio(member);
    assert.equal(ownerRoom.room.canUseApps, true);
    assert.equal(memberRoom.room.canUseApps, true);

    // Deny apps for @all: the owner still gets through; the member does not.
    owner.speak({
      type: "room:permission",
      code: "PATIO",
      target: "@all",
      key: "usar_apps",
      value: "negar",
    });
    await member.wait(
      (message) =>
        message.type === "rooms" &&
        message.rooms.some(
          (room) => room.code === "PATIO" && room.canUseApps === false,
        ),
    );
    const deniedMark = member.mark();
    member.speak({ type: "app:start", appId: "quiz" });
    const denied = await member.wait(
      (message) => message.type === "app:error",
      deniedMark,
    );
    assert.equal(denied.code, "permission");

    owner.speak({
      type: "room:permission",
      code: "PATIO",
      target: "@all",
      key: "usar_apps",
      value: null,
    });
    await member.wait(
      (message) =>
        message.type === "rooms" &&
        message.rooms.some(
          (room) => room.code === "PATIO" && room.canUseApps === true,
        ),
    );

    // Owner starts Quiz.
    owner.speak({ type: "app:start", appId: "quiz" });
    const ownerQuiz = await owner.wait((message) => message.type === "app:joined");
    const quizId = ownerQuiz.session.id;
    assert.equal(ownerQuiz.session.appId, "quiz");
    assert.equal(ownerQuiz.session.hostId, ownerQuiz.you);
    await member.wait(
      (message) =>
        message.type === "app:sessions" &&
        message.sessions.some((session) => session.id === quizId),
    );

    // Member starts a second Quiz session: two sessions of the same app coexist.
    const ownerSecondQuizMark = owner.mark();
    member.speak({ type: "app:start", appId: "quiz" });
    const memberQuiz2 = await member.wait(
      (message) =>
        message.type === "app:joined" &&
        message.session?.appId === "quiz" &&
        message.session?.id !== quizId,
    );
    const quiz2Id = memberQuiz2.session.id;
    assert.notEqual(quiz2Id, quizId);
    const twoQuizSessions = await owner.wait(
      (message) =>
        message.type === "app:sessions" &&
        message.sessions.filter((session) => session.appId === "quiz").length === 2,
      ownerSecondQuizMark,
    );
    assert.deepEqual(
      twoQuizSessions.sessions
        .filter((session) => session.appId === "quiz")
        .map((session) => session.hostId)
        .sort(),
      [ownerQuiz.you, memberQuiz2.you].sort(),
    );

    // Member joins the owner's Quiz: leaves the second Quiz, which had only
    // the member and therefore ends.
    const ownerAfterJoin = owner.mark();
    member.speak({ type: "app:join", sessionId: quizId });
    const memberQuiz = await member.wait(
      (message) => message.type === "app:joined" && message.session?.id === quizId,
    );
    assert.equal(memberQuiz.you, memberQuiz.session.participants.find((p) => p.name === "marina-apps")?.id);
    await owner.wait(
      (message) =>
        message.type === "app:sessions" &&
        message.sessions.length === 1 &&
        message.sessions[0].id === quizId &&
        message.sessions[0].participants.length === 2,
      ownerAfterJoin,
    );

    // Relay and snapshot stay in their own session.
    const ownerEventMark = owner.mark();
    member.speak({
      type: "app:message",
      sessionId: quizId,
      data: { kind: "answer", question: 0, option: 2 },
    });
    const relayed = await owner.wait(
      (message) => message.type === "app:event" && message.sessionId === quizId,
      ownerEventMark,
    );
    assert.equal(relayed.from, memberQuiz.you);
    assert.deepEqual(relayed.data, { kind: "answer", question: 0, option: 2 });

    const memberSnapMark = member.mark();
    owner.speak({
      type: "app:snapshot",
      sessionId: quizId,
      data: { phase: "question", index: 0 },
    });
    const snapshot = await member.wait(
      (message) =>
        message.type === "app:snapshot" && message.sessionId === quizId,
      memberSnapMark,
    );
    assert.deepEqual(snapshot.snapshot, { phase: "question", index: 0 });

    // Member starts Tic-Tac-Toe in the same room: Quiz keeps running with the owner.
    const ownerTwoMark = owner.mark();
    member.speak({ type: "app:start", appId: "tictactoe" });
    const memberTtt = await member.wait(
      (message) => message.type === "app:joined" && message.session?.appId === "tictactoe",
    );
    const tttId = memberTtt.session.id;
    const twoSessions = await owner.wait(
      (message) =>
        message.type === "app:sessions" &&
        message.sessions.length === 2 &&
        message.sessions.every((session) => session.participants.length === 1),
      ownerTwoMark,
    );
    const quizSession = twoSessions.sessions.find((session) => session.id === quizId);
    const tttSession = twoSessions.sessions.find((session) => session.id === tttId);
    assert.deepEqual(quizSession.participants.map((p) => p.name), ["dono-apps"]);
    assert.deepEqual(tttSession.participants.map((p) => p.name), ["marina-apps"]);

    // Owner joins Tic-Tac-Toe, leaving Quiz (which had only the owner and ends).
    const memberOneMark = member.mark();
    owner.speak({ type: "app:join", sessionId: tttId });
    const ownerTtt = await owner.wait(
      (message) => message.type === "app:joined" && message.session?.id === tttId,
    );
    assert.equal(ownerTtt.session.hostId, memberTtt.you);
    const onlyTtt = await member.wait(
      (message) =>
        message.type === "app:sessions" &&
        message.sessions.length === 1 &&
        message.sessions[0].id === tttId,
      memberOneMark,
    );
    assert.equal(onlyTtt.sessions[0].participants.length, 2);

    // Host ends Tic-Tac-Toe: the room has no active games again.
    const memberEndMark = member.mark();
    const ownerEndMark = owner.mark();
    member.speak({ type: "app:end", sessionId: tttId });
    const emptyForMember = await member.wait(
      (message) => message.type === "app:sessions" && message.sessions.length === 0,
      memberEndMark,
    );
    const emptyForOwner = await owner.wait(
      (message) => message.type === "app:sessions" && message.sessions.length === 0,
      ownerEndMark,
    );
    assert.deepEqual(emptyForMember.sessions, []);
    assert.deepEqual(emptyForOwner.sessions, []);
  });

  it("persists per-account app storage across requests and isolates accounts", async () => {
    const ana = await register("storage-ana");
    const bia = await register("storage-bia");
    const base = `http://localhost:${server.port}`;
    const headers = (token) => ({
      Authorization: `Bearer ${token}`,
      "content-type": "application/json",
    });
    const put = await fetch(`${base}/api/apps/storage/ourtuber/playlist`, {
      method: "PUT",
      headers: headers(ana.auth.access),
      body: JSON.stringify({
        value: {
          playlist: [{ id: "dQw4w9WgXcQ" }],
          currentId: "dQw4w9WgXcQ",
        },
      }),
    });
    assert.equal(put.status, 200);
    assert.equal((await put.json()).saved, true);
    const anaGet = await fetch(`${base}/api/apps/storage/ourtuber/playlist`, {
      headers: headers(ana.auth.access),
    });
    assert.equal(anaGet.status, 200);
    assert.deepEqual((await anaGet.json()).value, {
      playlist: [{ id: "dQw4w9WgXcQ" }],
      currentId: "dQw4w9WgXcQ",
    });
    const biaGet = await fetch(`${base}/api/apps/storage/ourtuber/playlist`, {
      headers: headers(bia.auth.access),
    });
    assert.equal(biaGet.status, 200);
    assert.equal((await biaGet.json()).value, null);
    assert.equal(
      (await fetch(`${base}/api/apps/storage/ourtuber/playlist`)).status,
      401,
    );
    const removed = await fetch(`${base}/api/apps/storage/ourtuber/playlist`, {
      method: "DELETE",
      headers: headers(ana.auth.access),
    });
    assert.equal(removed.status, 200);
    const after = await fetch(`${base}/api/apps/storage/ourtuber/playlist`, {
      headers: headers(ana.auth.access),
    });
    assert.equal((await after.json()).value, null);
  });

  it("serves built-in app files with the sandbox CSP header", async () => {
    const response = await fetch(
      `http://localhost:${server.port}/apps/quiz/index.html`,
    );
    assert.equal(response.status, 200);
    const csp = response.headers.get("content-security-policy") ?? "";
    assert.match(csp, /connect-src 'none'/);
    assert.match(csp, /script-src 'unsafe-inline'/);
    assert.match(csp, /frame-ancestors 'self'/);
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.match(response.headers.get("permissions-policy") ?? "", /microphone=\(\)/);
    assert.match(await response.text(), /Quiz test/);
  });

  it("publishes, approves and removes a community app through the real developer panel", async () => {
    assert.ok(server.developer?.port, "developer panel started on port 0");
    const panelBase = `http://127.0.0.1:${server.developer.port}`;
    const base = `http://localhost:${server.port}`;

    async function panelLogin(username) {
      const response = await fetch(`${panelBase}/api/login`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-vertice-developer": "1",
        },
        body: JSON.stringify({ username, password: "senha-boa-123" }),
      });
      assert.equal(response.status, 200, `panel login ${username}`);
      return {
        cookie: (response.headers.get("set-cookie") ?? "").split(";")[0],
        body: await response.json(),
      };
    }
    async function panel(cookie, path, options = {}) {
      const headers = { "x-vertice-developer": "1", ...(options.headers ?? {}) };
      if (cookie) headers.cookie = cookie;
      if (options.json !== undefined) headers["content-type"] = "application/json";
      return fetch(`${panelBase}${path}`, {
        method: options.method ?? "GET",
        headers,
        body:
          options.json !== undefined
            ? JSON.stringify(options.json)
            : options.body,
      });
    }

    const devAccount = await register("community-dev");
    const member = await register("community-member");
    const devLogin = await panelLogin("community-dev");
    assert.equal(devLogin.body.canSubmit, false);

    const requestAccess = await panel(devLogin.cookie, "/api/developer/request", {
      method: "POST",
      json: {
        fullName: "Desenvolvedora Comunidade",
        email: "dev@community.test",
        address: {
          country: "BR",
          postalCode: "01000-000",
          street: "Rua Teste",
          number: "10",
          complement: "",
          neighborhood: "Centro",
          city: "São Paulo",
          region: "SP",
        },
      },
    });
    assert.equal(requestAccess.status, 200);
    assert.equal((await requestAccess.json()).developer.status, "pending");

    // The first test registered the Owner; log in on the panel too.
    const ownerLogin = await panelLogin("dono-apps");
    assert.equal(ownerLogin.body.account.isAdmin, true);
    const developers = await (await panel(ownerLogin.cookie, "/api/admin/developers")).json();
    assert.equal(
      developers.developers.find((item) => item.username === "community-dev")?.email,
      "dev@community.test",
    );
    const approveDev = await panel(
      ownerLogin.cookie,
      `/api/admin/developers/${encodeURIComponent(devAccount.auth.profile.id)}/approve`,
      { method: "POST" },
    );
    assert.equal(approveDev.status, 200);
    assert.equal((await panel(devLogin.cookie, "/api/session").then((r) => r.json())).canSubmit, true);

    const pkg = Buffer.from(
      createZip([
        {
          name: "vertice-app.json",
          data: Buffer.from(
            JSON.stringify({
              format: "vertice-app",
              id: "trivia-community",
              name: "Trivia Comunidade",
              description: "Perguntas da comunidade",
              version: "1.0.0",
              entry: "index.html",
              icon: "🎯",
              color: "#f0c674",
              maxPlayers: 2,
            }),
          ),
        },
        {
          name: "index.html",
          data: Buffer.from(
            '<!doctype html><link rel="stylesheet" href="style.css"><h1>Trivia Comunidade</h1>',
          ),
        },
        { name: "style.css", data: Buffer.from("h1 { color: lime; }") },
      ]),
    );

    const upload = await panel(devLogin.cookie, "/api/apps", {
      method: "POST",
      headers: { "content-type": "application/zip" },
      body: pkg,
    });
    assert.equal(upload.status, 202);
    const uploaded = await upload.json();
    assert.equal(uploaded.request.scope, "community");

    // Pending app is not public yet.
    const before = await (await fetch(`${base}/api/apps`)).json();
    assert.equal(before.apps.some((app) => app.id === "trivia-community"), false);

    // The admin sees the developer contact data, can download the ZIP and
    // preview the sandbox before approving.
    const queue = await (await panel(ownerLogin.cookie, "/api/admin/requests")).json();
    const queued = queue.requests.find((item) => item.id === uploaded.request.id);
    assert.equal(queued.developer.fullName, "Desenvolvedora Comunidade");
    assert.match(queued.developer.address, /Rua Teste/);
    const zipDownload = await panel(
      ownerLogin.cookie,
      `/api/requests/${uploaded.request.id}/download`,
    );
    assert.equal(zipDownload.status, 200);
    assert.deepEqual(Buffer.from(await zipDownload.arrayBuffer()), pkg);
    const preview = await fetch(
      `${panelBase}/preview/${uploaded.request.id}/${queued.previewToken}/index.html`,
    );
    assert.equal(preview.status, 200);
    assert.match(await preview.text(), /Trivia Comunidade/);

    const memberMark = member.mark();
    const approval = await panel(
      ownerLogin.cookie,
      `/api/admin/requests/${uploaded.request.id}/approve`,
      { method: "POST", json: { note: "ok" } },
    );
    assert.equal(approval.status, 200);
    const approved = await approval.json();
    assert.equal(approved.action, "published");
    assert.equal(approved.app.scope, "community");

    // Signed-in users rate (stars + comment) and report the published app.
    const reviewResponse = await fetch(
      `${base}/api/apps/trivia-community/reviews`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${member.auth.access}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ rating: 5, comment: "Muito bom" }),
      },
    );
    assert.equal(reviewResponse.status, 200);
    assert.deepEqual((await reviewResponse.json()).rating, {
      average: 5,
      count: 1,
    });
    const reportResponse = await fetch(
      `${base}/api/apps/trivia-community/reports`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${member.auth.access}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ reason: "Teste de denúncia" }),
      },
    );
    assert.equal(reportResponse.status, 201);
    assert.equal((await reportResponse.json()).report.status, "open");
    const catalogWithRating = await (await fetch(`${base}/api/apps`)).json();
    assert.deepEqual(
      catalogWithRating.apps.find((app) => app.id === "trivia-community").rating,
      { average: 5, count: 1 },
    );

    const pushed = await member.wait(
      (message) =>
        message.type === "app:catalog" &&
        message.apps.some((app) => app.id === "trivia-community"),
      memberMark,
    );
    const item = pushed.apps.find((app) => app.id === "trivia-community");
    assert.equal(item.source, "community");
    assert.equal(item.scope, "community");

    const page = await fetch(`${base}${item.entry}`);
    assert.equal(page.status, 200);
    assert.match(page.headers.get("content-security-policy") ?? "", /connect-src 'none'/);

    const owner = await client();
    owner.speak({ type: "login", username: "dono-apps", password: "senha-boa-123" });
    owner.auth = await owner.wait((message) => message.type === "auth");
    await owner.wait((message) => message.type === "authenticated");
    await joinPatio(owner);
    await joinPatio(member);
    owner.speak({ type: "app:start", appId: "trivia-community" });
    const started = await owner.wait(
      (message) =>
        message.type === "app:joined" &&
        message.session?.appId === "trivia-community",
    );
    const sessionId = started.session.id;
    const recentResponse = await (
      await fetch(`${base}/api/apps/recent`)
    ).json();
    assert.equal(recentResponse.apps[0].id, "trivia-community");
    assert.equal(recentResponse.apps[0].source, "community");
    assert.equal(recentResponse.apps[0].scope, "community");
    member.speak({ type: "app:join", sessionId });
    await member.wait(
      (message) => message.type === "app:joined" && message.session?.id === sessionId,
    );

    // Removal request disables immediately; approval removes permanently.
    const ownerBeforeRemoval = owner.mark();
    const removal = await panel(devLogin.cookie, "/api/apps/trivia-community/remove", {
      method: "POST",
    });
    assert.equal(removal.status, 202);
    const removalRequest = (await removal.json()).request;
    await owner.wait(
      (message) => message.type === "app:sessions" && message.sessions.length === 0,
      ownerBeforeRemoval,
    );
    assert.equal((await fetch(`${base}${item.entry}`)).status, 404);
    const removed = await panel(
      ownerLogin.cookie,
      `/api/admin/requests/${removalRequest.id}/approve`,
      { method: "POST", json: {} },
    );
    assert.equal(removed.status, 200);
    assert.equal((await removed.json()).action, "removed");
    const after = await (await fetch(`${base}/api/apps`)).json();
    assert.equal(after.apps.some((app) => app.id === "trivia-community"), false);
  });
});
