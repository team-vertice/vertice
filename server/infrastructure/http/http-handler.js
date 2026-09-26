import { serveStaticFile } from "./static-files.js";

export const requestHandler = async (request, response) => {
  const requestPath = new URL(
    request.url,
    `http://${request.headers.host || "localhost"}`,
  ).pathname;

  await serveStaticFile(requestPath, response);
};
