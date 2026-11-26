// Chat test host: writes, attaches an image and pins the message —
// all through the interface, as a person would.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (c, n = 120) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  await waitFor(() => ui.existe("name-input"), 80);
  ui.definir("name-input", "host");
  ui.clicar("guest-button");
  await waitFor(() => state.authenticated);
  await waitFor(() => ui.elemento("room-PATIO"));
  ui.clicar("room-PATIO");
  await waitFor(() => state.room);
  if (!(await waitFor(() => state.peers.size > 0, 240))) return { error: "nobody joined" };
  await wait(1500);

  ui.clicar("chat-button");
  ui.definir("chat-field", "olá do anfitrião");
  ui.elemento("chat-field").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  await waitFor(() => document.querySelectorAll(".chat-item").length >= 1);

  // A real image, drawn here, goes in through the file picker.
  const screen = Object.assign(document.createElement("canvas"), { width: 64, height: 48 });
  const brush = screen.getContext("2d");
  brush.fillStyle = "#c7f277";
  brush.fillRect(0, 0, 64, 48);
  const png = await new Promise((r) => screen.toBlob(r, "image/png"));
  const input = ui.elemento("attach-file");
  const list = new DataTransfer();
  list.items.add(new File([png], "quadro.png", { type: "image/png" }));
  input.files = list.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
  await waitFor(() => document.querySelectorAll(".chat-item").length >= 2);

  const text = [...document.querySelectorAll(".chat-item")].find((i) => i.textContent.includes("olá do anfitrião"));
  text?.querySelector(".chat-pin")?.click();
  await waitFor(() => document.querySelector(".chat-item.is-pinned"));
  return {
    items: document.querySelectorAll(".chat-item").length,
    pinned: Boolean(document.querySelector(".chat-item.is-pinned")),
  };
})();
