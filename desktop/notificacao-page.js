// Renders the notification. All text goes in through textContent: nothing becomes HTML.
const DURACAO_MS = 6000;
const $ = (id) => document.getElementById(id);

window.notificacao.aoDados((dados) => {
  $("titulo").textContent = dados.titulo;
  $("corpo").textContent = dados.corpo;
  $("sala").textContent = dados.sala;
  $("inicial").textContent = (dados.titulo || "?").trim().charAt(0).toUpperCase();
  const barra = $("barra");
  barra.animate([{ width: "100%" }, { width: "0%" }], { duration: DURACAO_MS, fill: "forwards" });
  const relogio = setTimeout(() => window.notificacao.fechar(), DURACAO_MS);
  // Hovering holds the notification: whoever is reading does not lose it.
  const cartao = $("cartao");
  cartao.addEventListener("mouseenter", () => { clearTimeout(relogio); barra.getAnimations().forEach((a) => a.pause()); });
  cartao.addEventListener("mouseleave", () => window.notificacao.fechar());
  cartao.addEventListener("click", (e) => { if (e.target.id !== "fechar") window.notificacao.clicar(); });
  $("fechar").addEventListener("click", (e) => { e.stopPropagation(); window.notificacao.fechar(); });
});
