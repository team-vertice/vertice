// Effects panel: create (HTTP), list, touch room, remove and survive restarting the server.
// Real client versus real server.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WebSocket } from "ws";
import { startVerticeServer } from "../server/server.js";

const results = [];
function check(name, ok, detail = "") {
  results.push(ok);
  console.log(`${ok ? "  ok  " : " FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function login(url, name) {
  const socket = new WebSocket(url);
  const inbox = [];
  socket.on("message", (raw) => inbox.push(JSON.parse(raw.toString())));
  const user = {
    socket,
    inbox,
    send: (m) => socket.send(JSON.stringify(m)),
    expect: async (type, timeout = 1500) => {
      const endTime = Date.now() + timeout;
      while (Date.now() < endTime) {
        const achada = inbox.find((m) => m.type === type);
        if (achada) return achada;
        await wait(20);
      }
      return null;
    },
    close: () => socket.close(),
  };
  await new Promise((r) => socket.once("open", r));
  user.send({ type: "client", protocol: 2, version: "1.10.1" });
  user.session = await user.expect("session");
  user.send({ type: "guest", guestName: name });
  await user.expect("authenticated");
  inbox.length = 0;
  return user;
}

const create = (base, token, text, icon, corpo = Buffer.from("audio-falso"), kind = "audio/webm") =>
  fetch(`${base}/efeitos`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ texto: text, icone: icon, mime: kind, audio: corpo.toString("base64") }),
  });

const storageDir = mkdtempSync(join(tmpdir(), "vertice-efeitos-"));
let server = await startVerticeServer({ port: 0, chat: { dados: storageDir } });
try {
  let base = server.url;
  let url = base.replace("http", "ws");
  const ana = await login(url, "anaefeito");
  const beto = await login(url, "betoefeito");
  const outside = await login(url, "foraefeito");
  ana.send({ type: "create-room", code: "EFEITO" });
  await ana.expect("room-joined");
  beto.send({ type: "join-room", code: "EFEITO" });
  await beto.expect("room-joined");
  outside.send({ type: "create-room", code: "OUTRAEF" });
  await outside.expect("room-joined");
  await wait(150);
  [ana, beto, outside].forEach((u) => (u.inbox.length = 0));

  const withoutToken = await create(base, "invalido", "x", "🔊");
  check("creating without a valid session is rejected", withoutToken.status === 401);
  const withoutText = await create(base, ana.session.token, "", "🔊");
  check("creating without text is rejected", withoutText.status === 400);
  const nonAudio = await create(base, ana.session.token, "x", "🔊", Buffer.from("a"), "text/html");
  check("creating with a non-audio type is rejected", nonAudio.status === 415);
  const large = await create(base, ana.session.token, "x", "🔊", Buffer.alloc(1024 * 1024 + 1));
  check("audio above the limit is rejected", large.status === 413);

  const PNG = "data:image/png;base64,iVBORw0KGgo=";
  const ownImage = await create(base, ana.session.token, "Com imagem", PNG);
  check("the icon can be an image", ownImage.status === 201 && (await ownImage.json()).efeito.icone === PNG);
  const svg = await create(base, ana.session.token, "x", "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=");
  check("an SVG icon is rejected", svg.status === 400);
  const largeImage = await create(base, ana.session.token, "x", `data:image/png;base64,${"A".repeat(40000)}`);
  check("an image too large as an icon is rejected", largeImage.status === 400);
  [ana, beto, outside].forEach((u) => (u.inbox.length = 0));
  const response = await create(base, ana.session.token, "Aplausos", "👏");
  const { efeito } = await response.json();
  check("creating returns the effect", response.status === 201 && efeito?.texto === "Aplausos" && efeito?.autor === "anaefeito");
  const newForEveryone = await Promise.all([ana, beto, outside].map((u) => u.expect("effect:new")));
  check("the list is global: everyone is notified, even from another room", newForEveryone.every(Boolean));

  const audio = await fetch(`${base}/efeitos/${efeito.id}`);
  check(
    "the audio is served back",
    audio.status === 200 && (await audio.text()) === "audio-falso" && audio.headers.get("content-type") === "audio/webm",
  );

  beto.send({ type: "effect:list" });
  const list = await beto.expect("effect:listed");
  check(
    "listing returns the effect without embedded audio",
    Boolean(list?.effects?.some((e) => e.id === efeito.id && !("audio" in e))),
  );

  [ana, beto, outside].forEach((u) => (u.inbox.length = 0));
  ana.send({ type: "effect:play", id: efeito.id });
  const playedForAna = await ana.expect("effect:played");
  const playedForBeto = await beto.expect("effect:played");
  await wait(200);
  check("playing reaches the whole room, including the sender", Boolean(playedForAna && playedForBeto));
  check("playing says who pressed it and the icon", playedForBeto?.from === ana.session.id && playedForBeto?.icon === "👏");
  check("playing does not cross rooms", !outside.inbox.some((m) => m.type === "effect:played"));

  beto.inbox.length = 0;
  ana.send({ type: "effect:play", id: efeito.id });
  await wait(300);
  check("playing in quick succession is ignored", !beto.inbox.some((m) => m.type === "effect:played"));

  // Those who are deaf don't play effects.
  await wait(1100);
  beto.send({ type: "presence", muted: true, screenSharing: false, deafened: true });
  await wait(150);
  [ana, beto].forEach((u) => (u.inbox.length = 0));
  beto.send({ type: "effect:play", id: efeito.id });
  await wait(300);
  check("a deafened person cannot play effects", !ana.inbox.some((m) => m.type === "effect:played"));
  beto.send({ type: "presence", muted: true, screenSharing: false, deafened: false });
  await wait(150);
  beto.send({ type: "effect:play", id: efeito.id });
  check("and can do it again after undeafening", Boolean(await ana.expect("effect:played")));

  // Persistence: restarts the server and the effect remains there.
  [ana, beto, outside].forEach((u) => u.close());
  await server.close();
  server = await startVerticeServer({ port: 0, chat: { dados: storageDir } });
  base = server.url;
  url = base.replace("http", "ws");
  const carla = await login(url, "carlaefeito");
  carla.send({ type: "effect:list" });
  const after = await carla.expect("effect:listed");
  check("effects survive restarting the server", after?.effects?.some((e) => e.id === efeito.id));
  const audioAfter = await fetch(`${base}/efeitos/${efeito.id}`);
  check("and the audio too", (await audioAfter.text()) === "audio-falso");

  const dani = await login(url, "daniefeito");
  carla.inbox.length = 0;
  dani.send({ type: "effect:remove", id: efeito.id });
  const removed = await carla.expect("effect:removed");
  check("anyone can remove, and everyone is notified", removed?.id === efeito.id);
  check("removed disappears from the audio", (await fetch(`${base}/efeitos/${efeito.id}`)).status === 404);
  [carla, dani].forEach((u) => u.close());
} finally {
  await server.close();
  rmSync(storageDir, { recursive: true, force: true });
}

const failures = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failures}/${results.length} checks passed.`);
process.exit(failures ? 1 : 0);
