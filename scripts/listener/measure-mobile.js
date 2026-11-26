// Measures how the interface fits on a phone screen: what disappears, what
// overflows and what ends up out of thumb reach.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (c, n = 80) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  try {
    await waitFor(() => ui.existe("name-input"), 80);
    ui.definir("name-input", "celular");
    ui.clicar("guest-button");
    await waitFor(() => state.authenticated);
    await waitFor(() => ui.elemento("room-PATIO"));
    ui.clicar("room-PATIO");
    await waitFor(() => state.room);
    await wait(800);

    const fits = (element) => {
      if (!element) return null;
      const r = element.getBoundingClientRect();
      return {
        visible: r.width > 0 && r.height > 0,
        inside:
          r.left >= -1 &&
          r.top >= -1 &&
          r.right <= window.innerWidth + 1 &&
          r.bottom <= window.innerHeight + 1,
        box: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
      };
    };

    const measurements = {};
    const targets = {
      menu: ui.elemento("open-menu"),
      microphone: ui.elemento("microphone-button"),
      deafen: ui.elemento("deafen-button"),
      audioSettings: ui.elemento("open-audio-settings"),
      camera: ui.elemento("camera-button"),
      leave: ui.elemento("leave-button"),
      participants: ui.elemento("participants-grid"),
      roomTitle: ui.elemento("room-title"),
      mobileAction: document.querySelector(".mobile-action"),
    };
    for (const [name, element] of Object.entries(targets)) measurements[name] = fits(element);

    // Floating panels need to fit the phone screen.
    ui.clicar("open-audio-settings");
    await wait(600);
    measurements.audioPanel = fits(ui.elemento("audio-panel"));
    ui.clicar("close-audio-panel");
    await wait(300);

    // Rooms, account and creation live in the drawer now.
    ui.clicar("open-menu");
    await waitFor(() =>
      document.querySelector(".sidebar")?.classList.contains("is-mobile-open"),
    );
    await wait(300);
    const inDrawer = {
      account: ui.elemento("open-account"),
      createRoom: ui.elemento("create-room"),
      brand: document.querySelector(".brand-lockup"),
      roomList: document.querySelector(".room-list"),
      sidebar: document.querySelector(".sidebar"),
      roomMembers: document.querySelector(".sidebar .room-members"),
    };
    for (const [name, element] of Object.entries(inDrawer))
      measurements[name] = fits(element);

    return {
      screenHidden: !ui.elemento("screen-button"),
      viewport: [window.innerWidth, window.innerHeight],
      horizontalScroll:
        document.documentElement.scrollWidth > window.innerWidth + 1,
      documentWidth: document.documentElement.scrollWidth,
      documentHeight: document.documentElement.scrollHeight,
      sidebarScrollable: (() => {
        const s = document.querySelector(".sidebar");
        return s ? s.scrollHeight > s.clientHeight + 1 : null;
      })(),
      measurements,
    };
  } catch (failure) {
    return { error: String(failure?.message || failure) };
  }
})();
