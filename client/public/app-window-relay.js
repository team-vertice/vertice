// Bridge page for a detached visual app window. The app panel is drawn here
// by portal from the main React tree, so calls made directly from that realm
// would carry the main window as the message source. This helper runs in the
// popup realm and posts from the popup window itself, matching window.parent
// for the sandboxed app iframe.
(() => {
  window.__verticePostTo = (target, message, transfer) => {
    if (!target || typeof target.postMessage !== "function") return false;
    try {
      target.postMessage(message, "*", transfer || []);
      return true;
    } catch {
      return false;
    }
  };
})();
