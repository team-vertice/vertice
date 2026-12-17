// Whether a cached server view must navigate again. Reusing a loaded view is
// only safe when it is still on the same origin as the resolved server (for a
// VPN server the mesh IP/port is resolved again after reconnecting).
export function shouldReloadContentView({
  reload = false,
  failed = false,
  loadedUrl = "",
  targetUrl = "",
} = {}) {
  if (reload || failed) return true;
  if (!loadedUrl || loadedUrl === "about:blank") return true;
  try {
    return new URL(loadedUrl).origin !== new URL(targetUrl).origin;
  } catch {
    return true;
  }
}
