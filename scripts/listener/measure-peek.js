// Listener: does not enter any room; reads the Patio chat via the list icon.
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
    r.participantsInList = [...q("participants-PATIO").querySelectorAll("li")].map((li) => li.innerText.replace(/\s+/g, " ").trim());
    r.lockInPasswordRoom = Boolean(q("lock-PATIO"));
    q("room-chat-PATIO").click();
    r.leu = await waitFor(() => document.querySelectorAll(".chat-item").length >= 2, 60);
    r.messages = [...document.querySelectorAll(".chat-item .chat-text")].map((t) => t.innerText.trim());
    r.noWritingField = !q("chat-field");
    r.readingNotice = q("chat-somente-leitura")?.innerText.replace(/\s+/g, " ");
    r.noPinOrDelete = !document.querySelector('[data-testid^="fixar-"], [data-testid^="apagar-"]');
    r.didNotJoinRoom = !state.room;
    r.liveNow = await waitFor(() => [...document.querySelectorAll(".chat-item .chat-text")].some((t) => /AO VIVO/.test(t.innerText)), 80);
    window.__foto = true;
    r.beforeJoining = { inRoom: Boolean(state.room), participantes: q("participants-PATIO")?.querySelectorAll("li").length };
    await wait(600);
    [...document.querySelectorAll("button")].find((b) => /Entrar para conversar/.test(b.innerText))?.click();
    await waitFor(() => state.room, 40);
    await wait(800);
    r.afterJoining = { inRoom: Boolean(state.room), hasWritingField: Boolean(q("chat-field")), noReadingNotice: !q("chat-somente-leitura"), loadedMessages: document.querySelectorAll(".chat-item").length };
  } catch (e) { r.error = String(e?.message || e); }
  return r;
})();
