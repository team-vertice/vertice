// Painel de efeitos: criar (HTTP), listar, tocar na sala, remover e sobreviver
// a reiniciar o servidor. Cliente real contra o servidor real.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WebSocket } from "ws";
import { startVerticeServer } from "../server/server.js";

const results = [];
function check(name, ok, detail = "") {
  results.push(ok);
  console.log(`${ok ? "  ok  " : " FALHA"} ${name}${detail ? ` — ${detail}` : ""}`);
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
      const fim = Date.now() + timeout;
      while (Date.now() < fim) {
        const achada = inbox.find((m) => m.type === type);
        if (achada) return achada;
        await wait(20);
      }
      return null;
    },
    close: () => socket.close(),
  };
  await new Promise((r) => socket.once("open", r));
  user.send({ type: "cliente", protocolo: 1, versao: "teste" });
  user.session = await user.expect("session");
  user.send({ type: "guest", name });
  await user.expect("authenticated");
  inbox.length = 0;
  return user;
}

const criar = (base, token, text, icon, corpo = Buffer.from("audio-falso"), tipo = "audio/webm") =>
  fetch(`${base}/efeitos`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ texto: text, icone: icon, mime: tipo, audio: corpo.toString("base64") }),
  });

const dados = mkdtempSync(join(tmpdir(), "vertice-efeitos-"));
let server = await startVerticeServer({ port: 0, chat: { dados } });
try {
  let base = server.url;
  let url = base.replace("http", "ws");
  const ana = await login(url, "anaefeito");
  const beto = await login(url, "betoefeito");
  const fora = await login(url, "foraefeito");
  ana.send({ type: "create-room", code: "EFEITO" });
  await ana.expect("room-joined");
  beto.send({ type: "join-room", code: "EFEITO" });
  await beto.expect("room-joined");
  fora.send({ type: "create-room", code: "OUTRAEF" });
  await fora.expect("room-joined");
  await wait(150);
  [ana, beto, fora].forEach((u) => (u.inbox.length = 0));

  const semToken = await criar(base, "invalido", "x", "🔊");
  check("criar sem sessão válida é recusado", semToken.status === 401);
  const semTexto = await criar(base, ana.session.token, "", "🔊");
  check("criar sem texto é recusado", semTexto.status === 400);
  const naoAudio = await criar(base, ana.session.token, "x", "🔊", Buffer.from("a"), "text/html");
  check("criar com tipo que não é áudio é recusado", naoAudio.status === 415);
  const large = await criar(base, ana.session.token, "x", "🔊", Buffer.alloc(1024 * 1024 + 1));
  check("áudio acima do limite é recusado", large.status === 413);

  const PNG = "data:image/png;base64,iVBORw0KGgo=";
  const imagemPropria = await criar(base, ana.session.token, "Com imagem", PNG);
  check("ícone pode ser uma imagem", imagemPropria.status === 201 && (await imagemPropria.json()).efeito.icone === PNG);
  const svg = await criar(base, ana.session.token, "x", "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=");
  check("ícone SVG é recusado", svg.status === 400);
  const imagemGrande = await criar(base, ana.session.token, "x", `data:image/png;base64,${"A".repeat(40000)}`);
  check("imagem grande demais como ícone é recusada", imagemGrande.status === 400);
  [ana, beto, fora].forEach((u) => (u.inbox.length = 0));
  const resposta = await criar(base, ana.session.token, "Aplausos", "👏");
  const { efeito } = await resposta.json();
  check("criar devolve o efeito", resposta.status === 201 && efeito?.texto === "Aplausos" && efeito?.autor === "anaefeito");
  const novoParaTodos = await Promise.all([ana, beto, fora].map((u) => u.expect("efeito:novo")));
  check("a lista é global: todos são avisados, até de outra sala", novoParaTodos.every(Boolean));

  const audio = await fetch(`${base}/efeitos/${efeito.id}`);
  check(
    "o áudio é servido de volta",
    audio.status === 200 && (await audio.text()) === "audio-falso" && audio.headers.get("content-type") === "audio/webm",
  );

  beto.send({ type: "efeito:listar" });
  const list = await beto.expect("efeito:lista");
  check("listar traz o efeito, sem o áudio embutido", list?.efeitos?.length === 2 && !("audio" in list.efeitos[0]));

  [ana, beto, fora].forEach((u) => (u.inbox.length = 0));
  ana.send({ type: "efeito:tocar", id: efeito.id });
  const tocouAna = await ana.expect("efeito:tocou");
  const tocouBeto = await beto.expect("efeito:tocou");
  await wait(200);
  check("tocar chega à sala toda, inclusive a quem apertou", Boolean(tocouAna && tocouBeto));
  check("tocar diz quem apertou e o ícone", tocouBeto?.from === ana.session.id && tocouBeto?.icone === "👏");
  check("tocar não atravessa salas", !fora.inbox.some((m) => m.type === "efeito:tocou"));

  beto.inbox.length = 0;
  ana.send({ type: "efeito:tocar", id: efeito.id });
  await wait(300);
  check("tocar em sequência rápida é ignorado", !beto.inbox.some((m) => m.type === "efeito:tocou"));

  // Quem está surdo não toca efeitos.
  await wait(1100);
  beto.send({ type: "presence", muted: true, screenSharing: false, deafened: true });
  await wait(150);
  [ana, beto].forEach((u) => (u.inbox.length = 0));
  beto.send({ type: "efeito:tocar", id: efeito.id });
  await wait(300);
  check("surdo não consegue tocar efeitos", !ana.inbox.some((m) => m.type === "efeito:tocou"));
  beto.send({ type: "presence", muted: true, screenSharing: false, deafened: false });
  await wait(150);
  beto.send({ type: "efeito:tocar", id: efeito.id });
  check("e volta a conseguir depois de ouvir de novo", Boolean(await ana.expect("efeito:tocou")));

  // Persistência: reinicia o servidor e o efeito continua lá.
  [ana, beto, fora].forEach((u) => u.close());
  await server.close();
  server = await startVerticeServer({ port: 0, chat: { dados } });
  base = server.url;
  url = base.replace("http", "ws");
  const carla = await login(url, "carlaefeito");
  carla.send({ type: "efeito:listar" });
  const after = await carla.expect("efeito:lista");
  check("os efeitos sobrevivem a reiniciar o servidor", after?.efeitos?.some((e) => e.id === efeito.id));
  const audioDepois = await fetch(`${base}/efeitos/${efeito.id}`);
  check("e o áudio também", (await audioDepois.text()) === "audio-falso");

  const dani = await login(url, "daniefeito");
  carla.inbox.length = 0;
  dani.send({ type: "efeito:remover", id: efeito.id });
  const removido = await carla.expect("efeito:removido");
  check("qualquer pessoa remove, e todos são avisados", removido?.id === efeito.id);
  check("removido some do áudio", (await fetch(`${base}/efeitos/${efeito.id}`)).status === 404);
  [carla, dani].forEach((u) => u.close());
} finally {
  await server.close();
  rmSync(dados, { recursive: true, force: true });
}

const falhas = results.filter((ok) => !ok).length;
console.log(`\n${results.length - falhas}/${results.length} verificações passaram.`);
process.exit(falhas ? 1 : 0);
