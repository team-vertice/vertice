// Chat test listener: receives through the room what the host has sent.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const esperar = async (c, n = 160) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  try {
    ui.definir("entrada-nome", "ouvinte");
    ui.clicar("botao-visitante");
    await esperar(() => state.authenticated);
    await esperar(() => ui.elemento("sala-PATIO"));
    ui.clicar("sala-PATIO");
    if (!(await esperar(() => state.room))) return { erro: "não entrou" };

    // With the drawer closed, what arrives becomes a counter on the button.
    await esperar(() => Number(ui.texto("nao-lidas")) >= 2);
    const naoLidas = Number(ui.texto("nao-lidas") ?? 0);
    ui.clicar("botao-chat");
    await esperar(() => document.querySelectorAll(".chat-item").length >= 2);
    const imagem = document.querySelector(".chat-image img");
    await esperar(() => imagem?.complete && imagem.naturalWidth > 0, 40);
    await esperar(() => document.querySelector(".chat-item.is-pinned"), 40);
    const out = {
      naoLidas,
      texto: document.querySelector(".chat-text")?.textContent ?? null,
      imagemCarregou: Boolean(imagem && imagem.naturalWidth === 64),
      fixadoVisto: Boolean(document.querySelector(".chat-item.is-pinned")),
    };
    ui.clicar("aba-fixados");
    await wait(300);
    out.abaDeFixados = [...document.querySelectorAll('[data-testid="lista-de-fixados"] .chat-item')].map((i) => i.querySelector(".chat-text")?.textContent);
    ui.clicar("aba-mensagens");
    await wait(500);
    return out;
  } catch (erro) {
    return { erro: String(erro?.message || erro) };
  }
})();
