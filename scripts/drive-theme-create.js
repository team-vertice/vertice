// Creates a local theme with a real image and proves that the asset is served
// by the device protocol, not by the page origin.
(async () => {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const waitFor = async (condition, tries = 120) => {
    for (let i = 0; i < tries; i += 1) {
      if (condition()) return true;
      await wait(250);
    }
    return false;
  };
  await waitFor(() => ui.existe("name-input"), 80);
  ui.definir("name-input", "theme-host");
  ui.clicar("guest-button");
  if (!(await waitFor(() => state.authenticated, 80)))
    return { error: "did not authenticate" };
  if (!(await waitFor(() => ui.existe("open-themes"), 80)))
    return { error: "theme button did not appear" };
  ui.clicar("open-themes");
  if (!(await waitFor(() => ui.existe("theme-store"), 80)))
    return { error: "theme store did not open" };
  ui.clicar("theme-new");
  if (!(await waitFor(() => ui.existe("theme-name"), 80)))
    return { error: "theme editor did not open" };
  ui.definir("theme-name", "Shared Theme");
  ui.clicar("theme-background-media");
  if (!(await waitFor(() => ui.existe("theme-background-file"), 80)))
    return { error: "image field did not appear" };

  const png = Uint8Array.from(
    atob(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z8ZkAAAAASUVORK5CYII=",
    ),
    (char) => char.charCodeAt(0),
  );
  const input = ui.elemento("theme-background-file");
  const transfer = new DataTransfer();
  transfer.items.add(new File([png], "pixel.png", { type: "image/png" }));
  input.files = transfer.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));

  ui.clicar("theme-save");
  if (!(await waitFor(() => !ui.existe("theme-editor"), 80)))
    return { error: "theme editor did not close" };

  const card = [...document.querySelectorAll(".theme-card")].find((item) =>
    item.textContent?.includes("Shared Theme"),
  );
  const background = card?.querySelector(".theme-preview__image");
  const image = background?.style.backgroundImage || "";
  const assetUrl = /url\(["']?([^"')]+)/.exec(image)?.[1] || null;
  let assetOk = false;
  if (assetUrl) {
    const response = await fetch(assetUrl);
    assetOk = response.ok && (await response.arrayBuffer()).byteLength > 0;
  }
  return {
    created: Boolean(card),
    assetUrl,
    assetOk,
    names: [...document.querySelectorAll(".theme-card__title strong")].map(
      (node) => node.textContent,
    ),
  };
})();
