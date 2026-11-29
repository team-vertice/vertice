// Reopens the app (possibly in another server origin) and checks that the
// device theme and its asset are still available.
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

  const findCard = () =>
    [...document.querySelectorAll(".theme-card")].find((item) =>
      item.textContent?.includes("Shared Theme"),
    );
  await waitFor(() => Boolean(findCard()), 80);
  const card = findCard();
  await waitFor(() => Boolean(card?.querySelector(".theme-preview__image")), 40);
  const background = card?.querySelector(".theme-preview__image");
  const image = background?.style.backgroundImage || "";
  const assetUrl = /url\(["']?([^"')]+)/.exec(image)?.[1] || null;
  let assetOk = false;
  if (assetUrl) {
    const response = await fetch(assetUrl);
    assetOk = response.ok && (await response.arrayBuffer()).byteLength > 0;
  }
  return {
    found: Boolean(card),
    assetUrl,
    assetOk,
    names: [...document.querySelectorAll(".theme-card__title strong")].map(
      (node) => node.textContent,
    ),
  };
})();
