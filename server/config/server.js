export const defaultPort = Number(process.env.PORT || 8080);

export const clientRoot = process.env.VERTICE_CLIENT_DIR
  ? new URL(
      `file://${process.env.VERTICE_CLIENT_DIR.replace(/\/?$/, "/")}`,
    ).pathname
  : new URL("../../client/", import.meta.url).pathname;
