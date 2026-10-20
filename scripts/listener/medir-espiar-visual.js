// Ouvinte: não entra em sala nenhuma; lê o chat do Pátio pelo ícone da lista.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const esperar = async (c, n = 160) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  const q = (id) => document.querySelector(`[data-testid="${id}"]`);
  const r = {};
  try {
    ui.definir("entrada-nome", "ouvinte"); ui.clicar("botao-visitante");
    await esperar(() => state.authenticated);
    await esperar(() => q("participantes-PATIO"));
    r.participantesNaLista = [...q("participantes-PATIO").querySelectorAll("li")].map((li) => li.innerText.replace(/\s+/g, " ").trim());
    r.cadeadoEmSalaComSenha = Boolean(q("cadeado-PATIO"));
    q("chat-da-sala-PATIO").click();
    r.leu = await esperar(() => document.querySelectorAll(".chat-item").length >= 2, 60);
    r.mensagens = [...document.querySelectorAll(".chat-item .chat-text")].map((t) => t.innerText.trim());
    r.semCampoDeEscrever = !q("campo-do-chat");
    r.avisoDeLeitura = q("chat-somente-leitura")?.innerText.replace(/\s+/g, " ");
    r.semFixarNemApagar = !document.querySelector('[data-testid^="fixar-"], [data-testid^="apagar-"]');
    r.naoEntrouNaSala = !state.room;
    r.aoVivo = await esperar(() => [...document.querySelectorAll(".chat-item .chat-text")].some((t) => /AO VIVO/.test(t.innerText)), 80);
    await wait(800);
  } catch (e) { r.erro = String(e?.message || e); }
  return r;
})();
