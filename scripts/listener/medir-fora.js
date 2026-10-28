// Ouvinte: fora de qualquer sala, abre o chat do Pátio e ESCREVE.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const esperar = async (c, n = 160) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  const q = (id) => document.querySelector(`[data-testid="${id}"]`);
  const r = {};
  try {
    ui.definir("entrada-nome", "ouvinte"); ui.clicar("botao-visitante");
    await esperar(() => state.authenticated);
    await esperar(() => q("participantes-PATIO"));
    const colors = {};
    for (const c of ["PATIO", "ESTUDIO", "VARANDA"]) colors[c] = getComputedStyle(q(`sala-${c}`).querySelector(".room-glyph")).color;
    r.coresDosIcones = colors;
    q("chat-da-sala-PATIO").click();
    await esperar(() => q("campo-do-chat"), 40);
    r.temCampoDeEscrever = Boolean(q("campo-do-chat"));
    r.aviso = q("chat-fora-da-chamada")?.innerText.replace(/\s+/g, " ");
    ui.definir("campo-do-chat", "oi, escrevendo de fora");
    q("campo-do-chat").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    r.apareceParaMim = await esperar(() => [...document.querySelectorAll(".chat-item .chat-text")].some((t) => /escrevendo de fora/.test(t.innerText)), 40);
    r.continuaForaDaSala = !state.room;
    await wait(800);
  } catch (e) { r.erro = String(e?.message || e); }
  return r;
})();
