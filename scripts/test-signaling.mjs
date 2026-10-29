// Signaling tests with real clients against the real server. Each case reproduces a defect
// found in the audit.
import { WebSocket } from "ws";
import { startVerticeServer } from "../server/server.js";

const results = [];
function check(name, ok, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "  ok  " : " FALHA"} ${name}${detail ? ` — ${detail}` : ""}`);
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
console.log(`servidor de teste em ${server.url}\n`);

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
  check("create-room com código numérico não derruba o servidor", stillUp);
  alive.close();

  // 2. presence does not return as a peer to the sender.
  const bob = await login(url, "bob");
  alice.send({ type: "join-room", code: "PATIO" });
  await alice.expect("room-joined");
  alice.drain();
  alice.send({ type: "presence", muted: false, screenSharing: false });
  const echo = await alice.expect("peer-updated", 500);
  check("presence não é ecoado de volta ao autor", echo === null);

  // 3. Room list is resent to those already inside when someone enters.
  alice.drain();
  bob.send({ type: "join-room", code: "PATIO" });
  await bob.expect("room-joined");
  const roomsUpdate = await alice.expect("rooms");
  const patio = roomsUpdate?.rooms.find((room) => room.code === "PATIO");
  check(
    "contagem de participantes chega a quem já estava na sala",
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
    "quem troca de sala com microfone aberto continua aberto para os novos",
    aliceAsPeer?.muted === false,
    `muted=${aliceAsPeer?.muted}`,
  );
  check(
    "peer trocado de sala mantém o nome",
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
    "socket sem nome não entra em sala",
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
  check("signal não passa entre sockets fora de sala", leaked === null);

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
    "sala criada e esvaziada sai da lista",
    !list?.rooms.some((room) => room.code === created.code),
    `salas=${list?.rooms.map((room) => room.code).join(",")}`,
  );
  fresh.close();

  // 8. Room with password: the code alone does not open the door.
  alice.drain();
  alice.send({ type: "create-room", code: "COFRE", password: "segredo" });
  const comSenha = await alice.expect("room-created");
  check("sala com senha é criada", comSenha?.protegida === true);
  await alice.expect("room-joined");

  const listaComCofre = await (async () => {
    const espiao = client(url);
    await espiao.ready();
    const lista = await espiao.expect("rooms");
    espiao.close();
    return lista;
  })();
  check(
    "a lista mostra que a sala pede senha, sem revelar a senha",
    listaComCofre?.rooms.some((room) => room.code === "COFRE" && room.protegida) &&
      !JSON.stringify(listaComCofre).includes("segredo"),
  );

  const intruso = await login(url, "intruso");
  intruso.drain();
  intruso.send({ type: "join-room", code: "COFRE" });
  const pedido = await intruso.expect("senha-necessaria");
  check("entrar sem senha é barrado", pedido?.code === "COFRE");
  check("e o servidor sabe que ninguém tentou ainda", pedido?.tentativaErrada === false);

  intruso.drain();
  intruso.send({ type: "join-room", code: "COFRE", password: "chute" });
  const recusa = await intruso.expect("senha-necessaria");
  check("senha errada não entra", recusa?.tentativaErrada === true);

  intruso.drain();
  intruso.send({ type: "join-room", code: "COFRE", password: "segredo" });
  const entrou = await intruso.expect("room-joined");
  check("senha certa entra", entrou?.room?.code === "COFRE");
  check("e a sala se anuncia como protegida", entrou?.room?.protegida === true);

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
  check("eco responde antes do login", ecoAntesDoNome?.t === 1234);
  check(
    "e não manda erro para quem ainda não entrou",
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
  check("chat entrega a mensagem a quem está na sala", noChat?.mensagem?.texto === "olá, varanda");
  check("e diz quem escreveu", noChat?.mensagem?.autor === "escritor");
  await wait(150);
  check(
    "chat não vaza para outra sala",
    !vizinho.inbox.some((message) => message.type === "chat:mensagem"),
  );
  // WebSocket now only accepts small messages; file goes by HTTP.
  const fechou = new Promise((resolve) => vizinho.socket.once("close", (codigo) => resolve(codigo)));
  vizinho.socket.send("x".repeat(2 * 1024 * 1024));
  check("mensagem gigante no WebSocket é recusada", (await fechou) === 1009);
  escritor.close();
  leitor.close();

  // 9. Handshake: the server identifies themselves and checks who has arrived.
  const cru = client(url);
  await new Promise((resolve, reject) => {
    cru.socket.once("open", resolve);
    cru.socket.once("error", reject);
  });
  const apresentacao = await cru.expect("vertice");
  check("o servidor se identifica na primeira mensagem", apresentacao?.protocolo === 1);
  check("e diz em que versão está", typeof apresentacao?.versao === "string");
  // Without presenting yourself, nothing is released.
  cru.send({ type: "join-room", code: "PATIO" });
  const semApresentar = await cru.expect("incompativel");
  check("quem não se apresenta é recusado", Boolean(semApresentar?.message));
  cru.close();

  const doFuturo = client(url);
  await new Promise((resolve) => doFuturo.socket.once("open", resolve));
  doFuturo.send({ type: "cliente", protocolo: 99, versao: "9.9.9" });
  const recusaDeVersao = await doFuturo.expect("incompativel");
  check(
    "protocolo diferente é recusado dizendo as duas versões",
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
    "shake sem destino chega a toda a sala, menos a quem chamou",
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
    "shake repetido dentro do intervalo é ignorado",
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
    "shake com destino chega só ao alvo",
    Boolean(soCaio) && !beto.inbox.some((m) => m.type === "shake"),
  );
  await wait(3100);
  fora.drain();
  ana.send({ type: "shake", to: socketId(fora) });
  await wait(300);
  check(
    "shake não atravessa salas",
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
  `\n${results.length - failed.length}/${results.length} verificações passaram.`,
);
process.exit(failed.length ? 1 : 0);
