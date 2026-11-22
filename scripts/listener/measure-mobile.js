// Measures how the interface fits on a phone screen: what disappears, what
// overflows and what ends up out of thumb reach.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (c, n = 80) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  try {
    ui.definir("entrada-nome", "celular");
    ui.clicar("botao-visitante");
    await waitFor(() => state.authenticated);
    await waitFor(() => ui.elemento("sala-PATIO"));
    ui.clicar("sala-PATIO");
    await waitFor(() => state.room);
    await wait(800);

    const cabe = (element) => {
      if (!element) return null;
      const r = element.getBoundingClientRect();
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

    const medidas = {};
    const alvos = {
      menu: ui.elemento("abrir-menu"),
      microfone: ui.elemento("botao-microfone"),
      surdez: ui.elemento("botao-surdez"),
      ajustesDeAudio: ui.elemento("abrir-ajustes-de-audio"),
      camera: ui.elemento("botao-camera"),
      sair: ui.elemento("botao-sair"),
      participantes: ui.elemento("grade-de-participantes"),
      tituloDaSala: ui.elemento("titulo-da-sala"),
      acaoMobile: document.querySelector(".mobile-action"),
    };
    for (const [name, elemento] of Object.entries(alvos)) medidas[name] = cabe(elemento);

    // Floating panels need to fit the phone screen.
    ui.clicar("abrir-ajustes-de-audio");
    await wait(600);
    medidas.painelDeAudio = cabe(ui.elemento("painel-de-audio"));
    ui.clicar("fechar-painel-de-audio");
    await wait(300);

    // Rooms, account and creation live in the drawer now.
    ui.clicar("abrir-menu");
    await waitFor(() =>
      document.querySelector(".sidebar")?.classList.contains("is-mobile-open"),
    );
    await wait(300);
    const naGaveta = {
      conta: ui.elemento("abrir-conta"),
      criarSala: ui.elemento("criar-sala"),
      marca: document.querySelector(".brand-lockup"),
      listaDeSalas: document.querySelector(".room-list"),
      barraLateral: document.querySelector(".sidebar"),
      participantesDaSala: document.querySelector(".sidebar .room-members"),
    };
    for (const [name, elemento] of Object.entries(naGaveta))
      medidas[name] = cabe(elemento);

    return {
      telaEscondida: !ui.elemento("botao-tela"),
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
  } catch (failure) {
    return { erro: String(failure?.message || failure) };
  }
})();
