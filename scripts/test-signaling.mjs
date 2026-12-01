// Signaling tests with real clients against the real server. Each case reproduces a defect
// found in the audit.
import { WebSocket } from "ws";
import { startVerticeServer } from "../server/server.js";

const results = [];
function check(name, ok, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "  ok  " : " FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function client(url) {
  const socket = new WebSocket(url);
  const inbox = [];
  socket.on("message", (raw) => inbox.push(JSON.parse(raw.toString())));
  const api = {
    socket,
    inbox,
    send: (message) => socket.send(JSON.stringify(message)),
    // The server only talks after the handshake; whoever does not present themselves is
    // declined, so every test client introduces itself when opening.
    ready: () =>
      new Promise((resolve, reject) => {
        socket.once("open", () => {
          socket.send(
            JSON.stringify({ type: "client", protocol: 2, version: "1.10.1" }),
          );
          resolve();
        });
        socket.once("error", reject);
      }),
    // Wait for a request type message, also looking at what has already arrived.
    expect: async (type, timeout = 1500) => {
      const deadline = Date.now() + timeout;
      while (Date.now() < deadline) {
        const found = inbox.find((message) => message.type === type);
        if (found) return found;
        await wait(20);
      }
      return null;
    },
    // Same as `expect`, but the message itself has to match. Used when an
    // older list may already be in the inbox: waiting for the first message of
    // the type would read the stale one and fail on a timing race.
    expectWhere: async (predicate, timeout = 1500) => {
      const deadline = Date.now() + timeout;
      while (Date.now() < deadline) {
        const found = inbox.find(predicate);
        if (found) return found;
        await wait(20);
      }
      return null;
    },
    drain: () => inbox.splice(0, inbox.length),
    close: () => socket.close(),
  };
  return api;
}

// The session id arrives right when connecting, but logging in empties the inbox.
const ids = new WeakMap();
const socketId = (user) => ids.get(user);

async function login(url, name) {
  const user = client(url);
  await user.ready();
  user.send({ type: "guest", guestName: name });
  await user.expect("authenticated");
  ids.set(user, user.inbox.find((m) => m.type === "session")?.id);
  user.drain();
  return user;
}

const server = await startVerticeServer({ port: 0 });
const url = server.url.replace("http", "ws");
console.log(`test server at ${server.url}\n`);

try {
  // 1. Invalid payload does not kill the process.
  const alice = await login(url, "alice");
  alice.send({ type: "create-room", code: 12345 });
  await wait(300);
  const alive = client(url);
  const stillUp = await alive.ready().then(
    () => true,
    () => false,
  );
  check("create-room with a numeric code does not crash the server", stillUp);
  alive.close();

  // 2. presence does not return as a peer to the sender.
  const bob = await login(url, "bob");
  alice.send({ type: "join-room", code: "PATIO" });
  await alice.expect("room-joined");
  alice.drain();
  alice.send({ type: "presence", muted: false, screenSharing: false });
  const echo = await alice.expect("peer-updated", 500);
  check("presence is not echoed back to the sender", echo === null);

  // 3. Room list is resent to those already inside when someone enters.
  alice.drain();
  bob.send({ type: "join-room", code: "PATIO" });
  await bob.expect("room-joined");
  const roomsUpdate = await alice.expect("rooms");
  const patio = roomsUpdate?.rooms.find((room) => room.code === "PATIO");
  check(
    "participant count reaches those already in the room",
    patio?.count === 2,
    `count=${patio?.count}`,
  );

  // 4. Presence is preserved when changing rooms.
  bob.drain();
  alice.send({ type: "join-room", code: "ESTUDIO" });
  await alice.expect("room-joined");
  const carol = await login(url, "carol");
  carol.send({ type: "join-room", code: "ESTUDIO" });
  const carolRoom = await carol.expect("room-joined");
  const aliceAsPeer = carolRoom?.peers?.[0];
  check(
    "switching rooms with an open microphone stays open to newcomers",
    aliceAsPeer?.muted === false,
    `muted=${aliceAsPeer?.muted}`,
  );
  check(
    "a peer that switched rooms keeps its name",
    aliceAsPeer?.displayName === "alice",
    `name=${aliceAsPeer?.displayName}`,
  );

  // 5. Without authentication, you cannot enter the room.
  const anon = client(url);
  await anon.ready();
  anon.drain();
  anon.send({ type: "join-room", code: "PATIO" });
  const denied = await anon.expect("error");
  const joined = await anon.expect("room-joined", 300);
  check(
    "a socket without a name cannot join a room",
    Boolean(denied) && joined === null,
    denied?.message,
  );

  // 6. Relay blocked between sockets outside a room.
  const outsider = await login(url, "outsider");
  outsider.drain();
  const target = await login(url, "target");
  target.drain();
  outsider.send({
    type: "signal",
    to: (await target.expect("session"))?.id,
    signal: { type: "offer" },
  });
  const leaked = await target.expect("signal", 400);
  check("signal does not pass between sockets outside a room", leaked === null);

  // 7. Room created and emptied disappears from the list.
  alice.drain();
  alice.send({ type: "create-room", code: "TEMPORARIA" });
  const created = await alice.expect("room-created");
  alice.send({ type: "join-room", code: created.code });
  await alice.expect("room-joined");
  alice.drain();
  alice.send({ type: "leave-room" });
  await wait(200);
  const fresh = client(url);
  await fresh.ready();
  const list = await fresh.expect("rooms");
  check(
    "a created room that becomes empty leaves the list",
    !list?.rooms.some((room) => room.code === created.code),
    `rooms=${list?.rooms.map((room) => room.code).join(",")}`,
  );
  fresh.close();

  // 8. Room with password: the code alone does not open the door.
  alice.drain();
  alice.send({ type: "create-room", code: "COFRE", password: "segredo" });
  const withPassword = await alice.expect("room-created");
  check("a password-protected room is created", withPassword?.protected === true);
  await alice.expect("room-joined");

  const listWithVault = await (async () => {
    const spy = await login(url, "spy");
    spy.drain();
    spy.send({ type: "status", status: "online" });
    const listValue = await spy.expectWhere(
      (message) =>
        message.type === "rooms" &&
        message.rooms?.some((room) => room.code === "COFRE"),
    );
    spy.close();
    return listValue;
  })();
  check(
    "the list shows that the room requires a password, without revealing it",
    listWithVault?.rooms.some((room) => room.code === "COFRE" && room.protected) &&
      !JSON.stringify(listWithVault).includes("segredo"),
    listWithVault
      ? `rooms=${listWithVault.rooms.map((room) => `${room.code}:${Boolean(room.protected)}`).join(",")}`
      : "no rooms message with COFRE",
  );

  const intruder = await login(url, "intruder");
  intruder.drain();
  intruder.send({ type: "join-room", code: "COFRE" });
  const request = await intruder.expect("password-required");
  check("joining without a password is blocked", request?.code === "COFRE");
  check("and the server knows no one has tried yet", request?.wrongAttempt === false);

  intruder.drain();
  intruder.send({ type: "join-room", code: "COFRE", password: "chute" });
  const refusal = await intruder.expect("password-required");
  check("a wrong password does not join", refusal?.wrongAttempt === true);

  intruder.drain();
  intruder.send({ type: "join-room", code: "COFRE", password: "segredo" });
  const joinedRoom = await intruder.expect("room-joined");
  check("the right password joins", joinedRoom?.room?.code === "COFRE");
  check("and the room announces itself as protected", joinedRoom?.room?.protected === true);

  intruder.drain();
  intruder.send({ type: "leave-room" });
  await wait(200);
  intruder.close();

  // 8b. The latency meter starts with the handshake, before the person choose a name: the echo
  // has to come back, and without error — the error becomes the warning "Enter a name before
  // using the rooms." every time you open the app.
  const newcomer = client(url);
  await newcomer.ready();
  newcomer.send({ type: "echo", t: 1234 });
  const echoBeforeName = await newcomer.expect("echo");
  check("echo responds before login", echoBeforeName?.t === 1234);
  check(
    "and does not send an error to those who have not logged in",
    !newcomer.inbox.some((message) => message.type === "error"),
  );
  newcomer.close();

  // 8c. Integrated chat: the module receives messages from the right room, and only from it.
  const writer = await login(url, "writer");
  const reader = await login(url, "reader");
  const neighbor = await login(url, "neighbor");
  writer.send({ type: "join-room", code: "VARANDA" });
  reader.send({ type: "join-room", code: "VARANDA" });
  neighbor.send({ type: "join-room", code: "ESTUDIO" });
  await writer.expect("room-joined");
  await reader.expect("room-joined");
  await neighbor.expect("room-joined");
  writer.send({ type: "chat:send", messageText: "olá, varanda", idLocal: "x1" });
  const chatMessage = await reader.expect("chat:message");
  check("chat delivers the message to those in the room", chatMessage?.message?.messageText === "olá, varanda");
  check("and says who wrote it", chatMessage?.message?.author === "writer");
  await wait(150);
  check(
    "chat does not leak to another room",
    !neighbor.inbox.some((message) => message.type === "chat:message"),
  );
  // WebSocket now only accepts small messages; file goes by HTTP.
  const closedPromise = new Promise((resolve) => neighbor.socket.once("close", (code) => resolve(code)));
  neighbor.socket.send("x".repeat(2 * 1024 * 1024));
  check("a giant message on the WebSocket is rejected", (await closedPromise) === 1009);
  writer.close();
  reader.close();

  // 9. Handshake: the server identifies themselves and checks who has arrived.
  const rawClient = client(url);
  await new Promise((resolve, reject) => {
    rawClient.socket.once("open", resolve);
    rawClient.socket.once("error", reject);
  });
  const presentation = await rawClient.expect("vertice");
  check("the server identifies itself in the first message", presentation?.protocol === 2);
  check("and says which version it is", typeof presentation?.version === "string");
  check(
    "and which minimum client version it accepts",
    presentation?.minimumVersion === "1.10.1",
  );
  // Without presenting yourself, nothing is released.
  rawClient.send({ type: "join-room", code: "PATIO" });
  const withoutHello = await rawClient.expect("incompatible");
  check("those who do not introduce themselves are rejected", Boolean(withoutHello?.message));
  rawClient.close();

  const legacy = client(`${url}?wire=en`);
  await new Promise((resolve) => legacy.socket.once("open", resolve));
  const legacyHello = await legacy.expect("vertice");
  check(
    "the legacy wire receives protocol 1 and the English marker",
    legacyHello?.protocol === 1 && legacyHello?.wire === "en",
  );
  legacy.send({ type: "cliente", protocolo: 1, versao: "2.9.2" });
  const legacySession = await legacy.expect("session");
  const legacyRefusal = await legacy.expect("incompatible", 300);
  check(
    "a legacy client can still introduce itself and receive a seat",
    Boolean(legacySession) && legacyRefusal === null,
  );
  legacy.close();

  // The pre-2.10 desktop pre-check connects without the `wire` query and reads
  // the Portuguese aliases before the renderer asks for the legacy wire.
  const legacyPrecheck = client(url);
  await new Promise((resolve) => legacyPrecheck.socket.once("open", resolve));
  const precheckHello = await legacyPrecheck.expect("vertice");
  check(
    "the legacy desktop pre-check can read the protocol aliases",
    precheckHello?.protocolo === 1 && typeof precheckHello?.versao === "string",
  );
  legacyPrecheck.send({ type: "cliente", protocolo: 1, versao: "2.9.2" });
  const precheckSession = await legacyPrecheck.expect("session");
  const precheckRefusal = await legacyPrecheck.expect("incompatible", 300);
  check(
    "the legacy pre-check introduction is accepted too",
    Boolean(precheckSession) && precheckRefusal === null,
  );
  legacyPrecheck.close();

  const fromFuture = client(url);
  await new Promise((resolve) => fromFuture.socket.once("open", resolve));
  fromFuture.send({ type: "client", protocol: 99, version: "9.9.9" });
  const versionRefusal = await fromFuture.expect("incompatible");
  check(
    "a different protocol is rejected, stating both versions",
    versionRefusal?.message?.includes("9.9.9") &&
      versionRefusal?.message?.includes("protocolo"),
  );
  fromFuture.close();

  const oldVersion = client(url);
  await new Promise((resolve) => oldVersion.socket.once("open", resolve));
  oldVersion.send({ type: "client", protocol: 2, version: "1.10.0" });
  const oldRefusal = await oldVersion.expect("incompatible");
  check(
    "a client below the minimum version is rejected",
    oldRefusal?.message?.includes("1.10.1") &&
      oldRefusal?.minimumVersion === "1.10.1",
  );
  oldVersion.close();

  // 10. Leaving the room notifies the other participants.
  bob.drain();
  const dave = await login(url, "dave");
  dave.send({ type: "join-room", code: "PATIO" });
  await dave.expect("room-joined");
  bob.drain();
  dave.send({ type: "leave-room" });
  const left = await bob.expect("peer-left");
  check("whoever stays receives peer-left", Boolean(left));

  // 11. "Get attention": goes to the target, or to the entire room except the person who called it, and
  // never crosses rooms; there is a minimum interval between calls.
  const ana = await login(url, "ana");
  const beto = await login(url, "beto");
  const caio = await login(url, "caio");
  const outside = await login(url, "outside");
  ana.send({ type: "create-room", code: "SHAKE" });
  await ana.expect("room-joined"); // creating the room is already in it
  for (const u of [beto, caio]) {
    u.send({ type: "join-room", code: "SHAKE" });
    await u.expect("room-joined");
  }
  outside.send({ type: "create-room", code: "OUTRA" });
  await outside.expect("room-joined");
  await wait(200);
  [ana, beto, caio, outside].forEach((u) => u.drain());
  ana.send({ type: "shake" });
  const toBeto = await beto.expect("shake");
  const toCaio = await caio.expect("shake");
  await wait(200);
  check(
    "a shake without a target reaches the whole room except the sender",
    Boolean(toBeto && toCaio) &&
      !ana.inbox.some((m) => m.type === "shake") &&
      !outside.inbox.some((m) => m.type === "shake"),
  );
  check("shake tells who called", Boolean(toBeto?.from));
  beto.drain();
  caio.drain();
  ana.send({ type: "shake" });
  await wait(300);
  check(
    "a repeated shake within the interval is ignored",
    !beto.inbox.some((m) => m.type === "shake"),
  );
  await wait(3100);
  const caioId = socketId(caio);
  beto.drain();
  caio.drain();
  ana.send({ type: "shake", to: caioId });
  const soCaio = await caio.expect("shake");
  await wait(200);
  check(
    "a targeted shake reaches only the target",
    Boolean(soCaio) && !beto.inbox.some((m) => m.type === "shake"),
  );
  await wait(3100);
  outside.drain();
  ana.send({ type: "shake", to: socketId(outside) });
  await wait(300);
  check(
    "shake does not cross rooms",
    !outside.inbox.some((m) => m.type === "shake"),
  );

  [alice, bob, carol, dave, ana, beto, caio, outside, anon, outsider, target].forEach((user) =>
    user.close(),
  );
} finally {
  await server.close();
}

const failed = results.filter((result) => !result.ok);
console.log(
  `\n${results.length - failed.length}/${results.length} checks passed.`,
);
process.exit(failed.length ? 1 : 0);
