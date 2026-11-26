// Listener: does not enter any room; reads the Patio chat via the list icon.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (c, n = 160) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  const q = (id) => document.querySelector(`[data-testid="${id}"]`);
  const r = {};
  try {
    ui.definir("name-input", "ouvinte"); ui.clicar("guest-button");
    await waitFor(() => state.authenticated);
    await waitFor(() => q("participants-PATIO"));
    r.participantesNaLista = [...q("participants-PATIO").querySelectorAll("li")].map((li) => li.innerText.replace(/\s+/g, " ").trim());
    r.cadeadoEmSalaComSenha = Boolean(q("lock-PATIO"));
    q("room-chat-PATIO").click();
    r.leu = await waitFor(() => document.querySelectorAll(".chat-item").length >= 2, 60);
    r.mensagens = [...document.querySelectorAll(".chat-item .chat-text")].map((t) => t.innerText.trim());
    r.semCampoDeEscrever = !q("chat-field");
    r.avisoDeLeitura = q("chat-somente-leitura")?.innerText.replace(/\s+/g, " ");
    r.semFixarNemApagar = !document.querySelector('[data-testid^="fixar-"], [data-testid^="apagar-"]');
    r.naoEntrouNaSala = !state.room;
    r.aoVivo = await waitFor(() => [...document.querySelectorAll(".chat-item .chat-text")].some((t) => /AO VIVO/.test(t.innerText)), 80);
    window.__foto = true;
    r.antesDeEntrar = { naSala: Boolean(state.room), participantes: q("participants-PATIO")?.querySelectorAll("li").length };
    await wait(600);
    [...document.querySelectorAll("button")].find((b) => /Entrar para conversar/.test(b.innerText))?.click();
    await waitFor(() => state.room, 40);
    await wait(800);
    r.depoisDeEntrar = { naSala: Boolean(state.room), temCampoDeEscrever: Boolean(q("chat-field")), semAvisoDeLeitura: !q("chat-somente-leitura"), mensagensCarregadas: document.querySelectorAll(".chat-item").length };
  } catch (e) { r.erro = String(e?.message || e); }
  return r;
})();
