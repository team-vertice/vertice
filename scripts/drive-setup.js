// Percorre a tela de primeira execução: recusa endereço sem sentido, campo
// vazio, um site que não é Vértice e um endereço onde não há ninguém — e só
// então aceita o de verdade.
(async () => {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const campo = document.querySelector("#endereco");
  const erro = document.querySelector("#erro");
  const conectar = document.querySelector("#conectar");

  // Cada tentativa conversa com a rede e desabilita o botão enquanto isso;
  // clicar por cima não faria nada.
  const tentar = async (valor, tentativas = 100) => {
    for (let i = 0; i < 40 && conectar.disabled; i += 1) await wait(250);
    erro.textContent = "";
    campo.value = valor;
    conectar.click();
    for (let i = 0; i < tentativas; i += 1) {
      if (erro.textContent) return erro.textContent;
      await wait(250);
    }
    return "";
  };

  const recusouInvalido = await tentar("nem parece endereço", 20);
  const recusouVazio = await tentar("", 20);
  const recusouImpostor = await tentar(window.VERTICE_IMPOSTOR || "http://localhost:8412");
  const recusouEnderecoMorto = await tentar("http://localhost:9");
  const telaContinuaAberta = Boolean(document.querySelector("#conectar"));

  for (let i = 0; i < 40 && conectar.disabled; i += 1) await wait(250);
  const enviado = window.VERTICE_SETUP_URL;
  campo.value = enviado;
  // O clique destrói esta janela, e com ela a promessa deste roteiro: por isso
  // o relatório sai antes e o clique fica para o tique seguinte.
  setTimeout(() => conectar.click(), 300);
  return {
    recusouInvalido: Boolean(recusouInvalido),
    recusouVazio: Boolean(recusouVazio),
    recusouImpostor,
    recusouEnderecoMorto,
    telaContinuaAberta,
    enviado,
  };
})();
