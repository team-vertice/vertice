// Mede o encaixe da interface numa tela de telefone: o que some, o que
// transborda e o que fica fora do alcance do polegar.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const esperar = async (c, n = 80) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  try {
    ui.definir("entrada-nome", "celular");
    ui.clicar("botao-visitante");
    await esperar(() => state.authenticated);
    await esperar(() => ui.elemento("sala-PATIO"));
    ui.clicar("sala-PATIO");
    await esperar(() => state.room);
    await wait(800);

    const cabe = (elemento) => {
      if (!elemento) return null;
      const r = elemento.getBoundingClientRect();
      return {
        visivel: r.width > 0 && r.height > 0,
        dentro:
          r.left >= -1 &&
          r.top >= -1 &&
          r.right <= window.innerWidth + 1 &&
          r.bottom <= window.innerHeight + 1,
        caixa: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
      };
    };

    const alvos = {
      microfone: ui.elemento("botao-microfone"),
      surdez: ui.elemento("botao-surdez"),
      ajustesDeAudio: ui.elemento("botao-ajustes-de-audio"),
      tela: ui.elemento("botao-tela"),
      sair: ui.elemento("botao-sair"),
      conta: ui.elemento("abrir-conta"),
      ping: ui.elemento("ping"),
      criarSala: ui.elemento("criar-sala"),
      participantes: ui.elemento("grade-de-participantes"),
      tituloDaSala: ui.elemento("titulo-da-sala"),
      marca: document.querySelector(".brand-lockup"),
      listaDeSalas: document.querySelector(".room-list"),
      barraLateral: document.querySelector(".sidebar"),
    };
    const medidas = {};
    for (const [nome, elemento] of Object.entries(alvos)) medidas[nome] = cabe(elemento);

    // Painéis flutuantes precisam caber na tela do telefone.
    ui.clicar("botao-ajustes-de-audio");
    await wait(600);
    medidas.painelDeAudio = cabe(ui.elemento("painel-de-audio"));
    ui.clicar("botao-ajustes-de-audio");
    await wait(300);

    return {
      janela: [window.innerWidth, window.innerHeight],
      rolagemHorizontal:
        document.documentElement.scrollWidth > window.innerWidth + 1,
      larguraDoDocumento: document.documentElement.scrollWidth,
      alturaDoDocumento: document.documentElement.scrollHeight,
      barraLateralRola: (() => {
        const s = document.querySelector(".sidebar");
        return s ? s.scrollHeight > s.clientHeight + 1 : null;
      })(),
      medidas,
    };
  } catch (erro) {
    return { erro: String(erro?.message || erro) };
  }
})();
