// Listener: outside any room, open the Patio chat and ESCREVE.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (c, n = 160) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  const q = (id) => document.querySelector(`[data-testid="${id}"]`);
  const r = {};
  try {
    await waitFor(() => ui.existe("name-input"), 80);
    ui.definir("name-input", "listener"); ui.clicar("guest-button");
    await waitFor(() => state.authenticated);
    await waitFor(() => q("participants-PATIO"));
    const colors = {};
    for (const c of ["PATIO", "ESTUDIO", "VARANDA"]) colors[c] = getComputedStyle(q(`room-${c}`).querySelector(".room-glyph")).color;
    r.iconColors = colors;
    q("room-chat-PATIO").click();
    await waitFor(() => q("chat-field"), 40);
    r.hasWritingField = Boolean(q("chat-field"));
    r.notice = q("chat-outside-call")?.innerText.replace(/\s+/g, " ");
    ui.definir("chat-field", "hi, writing from outside");
    q("chat-field").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    r.apareceParaMim = await waitFor(() => [...document.querySelectorAll(".chat-item .chat-text")].some((t) => /escrevendo de fora/.test(t.innerText)), 40);
    r.stillOutsideRoom = !state.room;
    await wait(800);
  } catch (e) { r.error = String(e?.message || e); }
  return r;
})();
