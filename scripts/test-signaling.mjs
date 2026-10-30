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
            JSON.stringify({ type: "cliente", protocolo: 1, versao: "teste" }),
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
  user.send({ type: "guest", name });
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
    aliceAsPeer?.name === "alice",
    `name=${aliceAsPeer?.name}`,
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

  // 6. Relay bloqueado entre sockets fora de sala.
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
  const comSenha = await alice.expect("room-created");
  check("a password-protected room is created", comSenha?.protegida === true);
  await alice.expect("room-joined");

  const listaComCofre = await (async () => {
    const espiao = client(url);
    await espiao.ready();
    const listValue = await espiao.expect("rooms");
    espiao.close();
    return listValue;
  })();
  check(
    "the list shows that the room requires a password, without revealing it",
    listaComCofre?.rooms.some((room) => room.code === "COFRE" && room.protegida) &&
      !JSON.stringify(listaComCofre).includes("segredo"),
  );

  const intruso = await login(url, "intruso");
  intruso.drain();
  intruso.send({ type: "join-room", code: "COFRE" });
  const request = await intruso.expect("senha-necessaria");
  check("joining without a password is blocked", request?.code === "COFRE");
  check("and the server knows no one has tried yet", request?.tentativaErrada === false);

  intruso.drain();
  intruso.send({ type: "join-room", code: "COFRE", password: "chute" });
  const recusa = await intruso.expect("senha-necessaria");
  check("a wrong password does not join", recusa?.tentativaErrada === true);

  intruso.drain();
  intruso.send({ type: "join-room", code: "COFRE", password: "segredo" });
  const joinedRoom = await intruso.expect("room-joined");
  check("the right password joins", joinedRoom?.room?.code === "COFRE");
  check("and the room announces itself as protected", joinedRoom?.room?.protegida === true);

  intruso.drain();
  intruso.send({ type: "leave-room" });
  await wait(200);
  intruso.close();

  // 8b. The latency meter starts with the handshake, before the person choose a name: the echo
  // has to come back, and without error — the error becomes the warning "Enter a name before
  // using the rooms." every time you open the app.
  const recemChegado = client(url);
  await recemChegado.ready();
  recemChegado.send({ type: "eco", t: 1234 });
  const ecoAntesDoNome = await recemChegado.expect("eco");
  check("echo responds before login", ecoAntesDoNome?.t === 1234);
  check(
    "and does not send an error to those who have not logged in",
    !recemChegado.inbox.some((message) => message.type === "error"),
  );
  recemChegado.close();

  // 8c. Integrated chat: the module receives messages from the right room, and only from it.
  const escritor = await login(url, "escritor");
  const leitor = await login(url, "leitor");
  const vizinho = await login(url, "vizinho");
  escritor.send({ type: "join-room", code: "VARANDA" });
  leitor.send({ type: "join-room", code: "VARANDA" });
  vizinho.send({ type: "join-room", code: "ESTUDIO" });
  await escritor.expect("room-joined");
  await leitor.expect("room-joined");
  await vizinho.expect("room-joined");
  escritor.send({ type: "chat:enviar", texto: "olá, varanda", idLocal: "x1" });
  const noChat = await leitor.expect("chat:mensagem");
  check("chat delivers the message to those in the room", noChat?.mensagem?.texto === "olá, varanda");
  check("e diz quem escreveu", noChat?.mensagem?.autor === "escritor");
  await wait(150);
  check(
    "chat does not leak to another room",
    !vizinho.inbox.some((message) => message.type === "chat:mensagem"),
  );
  // WebSocket now only accepts small messages; file goes by HTTP.
  const fechou = new Promise((resolve) => vizinho.socket.once("close", (code) => resolve(code)));
  vizinho.socket.send("x".repeat(2 * 1024 * 1024));
  check("a giant message on the WebSocket is rejected", (await fechou) === 1009);
  escritor.close();
  leitor.close();

  // 9. Handshake: the server identifies themselves and checks who has arrived.
  const cru = client(url);
  await new Promise((resolve, reject) => {
    cru.socket.once("open", resolve);
    cru.socket.once("error", reject);
  });
  const apresentacao = await cru.expect("vertice");
  check("the server identifies itself in the first message", apresentacao?.protocolo === 1);
  check("and says which version it is", typeof apresentacao?.versao === "string");
  // Without presenting yourself, nothing is released.
  cru.send({ type: "join-room", code: "PATIO" });
  const semApresentar = await cru.expect("incompativel");
  check("those who do not introduce themselves are rejected", Boolean(semApresentar?.message));
  cru.close();

  const doFuturo = client(url);
  await new Promise((resolve) => doFuturo.socket.once("open", resolve));
  doFuturo.send({ type: "cliente", protocolo: 99, versao: "9.9.9" });
  const recusaDeVersao = await doFuturo.expect("incompativel");
  check(
    "a different protocol is rejected, stating both versions",
    recusaDeVersao?.message?.includes("9.9.9") &&
      recusaDeVersao?.message?.includes("protocolo"),
  );
  doFuturo.close();

  // 10. Sair da sala avisa os outros participantes.
  bob.drain();
  const dave = await login(url, "dave");
  dave.send({ type: "join-room", code: "PATIO" });
  await dave.expect("room-joined");
  bob.drain();
  dave.send({ type: "leave-room" });
  const left = await bob.expect("peer-left");
  check("quem fica recebe peer-left", Boolean(left));

  // 11. "Get attention": goes to the target, or to the entire room except the person who called it, and
  // never crosses rooms; there is a minimum interval between calls.
  const ana = await login(url, "ana");
  const beto = await login(url, "beto");
  const caio = await login(url, "caio");
  const fora = await login(url, "fora");
  ana.send({ type: "create-room", code: "SHAKE" });
  await ana.expect("room-joined"); // creating the room is already in it
  for (const u of [beto, caio]) {
    u.send({ type: "join-room", code: "SHAKE" });
    await u.expect("room-joined");
  }
  fora.send({ type: "create-room", code: "OUTRA" });
  await fora.expect("room-joined");
  await wait(200);
  [ana, beto, caio, fora].forEach((u) => u.drain());
  ana.send({ type: "shake" });
  const paraBeto = await beto.expect("shake");
  const paraCaio = await caio.expect("shake");
  await wait(200);
  check(
    "a shake without a target reaches the whole room except the sender",
    Boolean(paraBeto && paraCaio) &&
      !ana.inbox.some((m) => m.type === "shake") &&
      !fora.inbox.some((m) => m.type === "shake"),
  );
  check("shake informa quem chamou", Boolean(paraBeto?.from));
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
  fora.drain();
  ana.send({ type: "shake", to: socketId(fora) });
  await wait(300);
  check(
    "shake does not cross rooms",
    !fora.inbox.some((m) => m.type === "shake"),
  );

  [alice, bob, carol, dave, ana, beto, caio, fora, anon, outsider, target].forEach((user) =>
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
