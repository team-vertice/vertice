// Renders the notification. All text goes in through textContent: nothing becomes HTML.
const DURATION_MS = 6000;
const $ = (id) => document.getElementById(id);

window.notification.onData((data) => {
  $("title").textContent = data.titulo;
  $("body").textContent = data.corpo;
  $("room").textContent = data.sala;
  $("initial").textContent = (data.titulo || "?").trim().charAt(0).toUpperCase();
  const bar = $("bar");
  bar.animate([{ width: "100%" }, { width: "0%" }], { duration: DURATION_MS, fill: "forwards" });
  const timer = setTimeout(() => window.notification.close(), DURATION_MS);
  // Hovering holds the notification: whoever is reading does not lose it.
  const card = $("card");
  card.addEventListener("mouseenter", () => { clearTimeout(timer); bar.getAnimations().forEach((a) => a.pause()); });
  card.addEventListener("mouseleave", () => window.notification.close());
  card.addEventListener("click", (e) => { if (e.target.id !== "close") window.notification.click(); });
  $("close").addEventListener("click", (e) => { e.stopPropagation(); window.notification.close(); });
});
