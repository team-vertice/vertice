// Static page served by the official server for the central-link window.
// It contains no user data: everything is read from the query string in the
// browser and rendered with textContent.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const FILE = fileURLToPath(new URL("./central-page.html", import.meta.url));
let cached = null;

export function centralPageHtml() {
  cached ??= readFileSync(FILE, "utf8");
  return cached;
}
