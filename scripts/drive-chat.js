// Anfitrião do teste do chat: escreve, anexa uma imagem e fixa a mensagem —
// tudo pela interface, como uma pessoa faria.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const esperar = async (c, n = 120) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  ui.definir("entrada-nome", "anfitriao");
  ui.clicar("botao-visitante");
  await esperar(() => state.authenticated);
  await esperar(() => ui.elemento("sala-PATIO"));
  ui.clicar("sala-PATIO");
  await esperar(() => state.room);
  if (!(await esperar(() => state.peers.size > 0, 240))) return { erro: "ninguém entrou" };
  await wait(1500);

  ui.clicar("botao-chat");
  ui.definir("campo-do-chat", "olá do anfitrião");
  ui.elemento("campo-do-chat").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  await esperar(() => document.querySelectorAll(".chat-item").length >= 1);

  // Uma imagem de verdade, desenhada aqui, entra pelo seletor de arquivo.
  const tela = Object.assign(document.createElement("canvas"), { width: 64, height: 48 });
  const pincel = tela.getContext("2d");
  pincel.fillStyle = "#c7f277";
  pincel.fillRect(0, 0, 64, 48);
  const png = await new Promise((r) => tela.toBlob(r, "image/png"));
  const entrada = ui.elemento("anexar-arquivo");
  const lista = new DataTransfer();
  lista.items.add(new File([png], "quadro.png", { type: "image/png" }));
  entrada.files = lista.files;
  entrada.dispatchEvent(new Event("change", { bubbles: true }));
  await esperar(() => document.querySelectorAll(".chat-item").length >= 2);

  const texto = [...document.querySelectorAll(".chat-item")].find((i) => i.textContent.includes("olá do anfitrião"));
  texto?.querySelector(".chat-pin")?.click();
  await esperar(() => document.querySelector(".chat-item.is-pinned"));
  return {
    itens: document.querySelectorAll(".chat-item").length,
    fixou: Boolean(document.querySelector(".chat-item.is-pinned")),
  };
})();
