import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

import { clientRoot } from "../../config/server.js";

const publicFiles = new Map([
  ["/", "index.html"],
  ["/index.html", "index.html"],
  ["/app.js", "app.js"],
  ["/styles.css", "styles.css"],
  ["/fonts.css", "fonts.css"],
  ["/mix-minus.js", "mix-minus.js"],
]);

const mimeTypes = {
  ".woff2": "font/woff2",
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
};

function fontFile(requestPath) {
  return /^\/fonts\/[A-Za-z0-9._-]+\.woff2$/.test(requestPath)
    ? requestPath.slice(1)
    : null;
}

export async function serveStaticFile(requestPath, response) {
  const relativePath =
    publicFiles.get(requestPath) || fontFile(requestPath);

  if (!relativePath) {
    response.writeHead(404).end("Not found");
    return;
  }

  const filePath = normalize(join(clientRoot, relativePath));

  if (!filePath.startsWith(clientRoot)) {
    response.writeHead(403).end("Forbidden");
    return;
  }

  try {
    const data = await readFile(filePath);
    const type =
      mimeTypes[extname(filePath)] || "application/octet-stream";

    response.writeHead(200, {
      "Content-Type":
        type.startsWith("text/") || type.endsWith("javascript")
          ? `${type}; charset=utf-8`
          : type,
    });

    response.end(data);
  } catch {
    response.writeHead(404).end("Not found");
  }
}
