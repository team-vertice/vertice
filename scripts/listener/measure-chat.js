// Chat test listener: receives through the room what the host has sent.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (c, n = 160) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  try {
    await waitFor(() => ui.existe("name-input"), 80);
    ui.definir("name-input", "listener");
    ui.clicar("guest-button");
    await waitFor(() => state.authenticated);
    await waitFor(() => ui.elemento("room-PATIO"));
    ui.clicar("room-PATIO");
    if (!(await waitFor(() => state.room))) return { error: "did not join" };

    // With the drawer closed, what arrives becomes a counter on the button.
    await waitFor(() => Number(ui.texto("unread")) >= 2);
    const unread = Number(ui.texto("unread") ?? 0);
    ui.clicar("chat-button");
    await waitFor(() => document.querySelectorAll(".chat-item").length >= 2);
    const image = document.querySelector(".chat-image img");
    await waitFor(() => image?.complete && image.naturalWidth > 0, 40);
    await waitFor(() => document.querySelector(".chat-item.is-pinned"), 40);
    const out = {
      unread,
      text: document.querySelector(".chat-text")?.textContent ?? null,
      imageLoaded: Boolean(image && image.naturalWidth === 64),
      pinnedSeen: Boolean(document.querySelector(".chat-item.is-pinned")),
    };
    ui.clicar("tab-pinned");
    await wait(300);
    out.pinnedTab = [...document.querySelectorAll('[data-testid="pinned-list"] .chat-item')].map((i) => i.querySelector(".chat-text")?.textContent);
    ui.clicar("tab-messages");
    await wait(500);
    return out;
  } catch (failure) {
    return { error: String(failure?.message || failure) };
  }
})();
