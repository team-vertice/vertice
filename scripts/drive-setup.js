// Walks through the first-run screen: rejects a meaningless address, an empty field, a site
// that is not Vértice and an address where nobody is — and only then accept the real one.
(async () => {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const campo = document.querySelector("#endereco");
  const error = document.querySelector("#erro");
  const connect = document.querySelector("#conectar");

  // Each attempt talks to the network and disables the button meanwhile;
  // clicking on top of it would do nothing.
  const tentar = async (value, tentativas = 100) => {
    for (let i = 0; i < 40 && connect.disabled; i += 1) await wait(250);
    error.textContent = "";
    campo.value = value;
    connect.click();
    for (let i = 0; i < tentativas; i += 1) {
      if (error.textContent) return error.textContent;
      await wait(250);
    }
    return "";
  };

  const recusouInvalido = await tentar("does not even look like an address", 20);
  const recusouVazio = await tentar("", 20);
  const recusouImpostor = await tentar(window.VERTICE_IMPOSTOR || "http://localhost:8412");
  const recusouEnderecoMorto = await tentar("http://localhost:9");
  const telaContinuaAberta = Boolean(document.querySelector("#conectar"));

  for (let i = 0; i < 40 && connect.disabled; i += 1) await wait(250);
  const enviado = window.VERTICE_SETUP_URL;
  campo.value = enviado;
  // The click destroys this window, and with it this script's promise: that is why
  // the report goes out first and the click is left for the next tick.
  setTimeout(() => connect.click(), 300);
  return {
    recusouInvalido: Boolean(recusouInvalido),
    recusouVazio: Boolean(recusouVazio),
    recusouImpostor,
    recusouEnderecoMorto,
    telaContinuaAberta,
    enviado,
  };
})();
