// Argumentos extras do Chromium para os testes de ponta a ponta.
//
// In containers and in CI, the Chromium sandbox does not work: the helper `chrome-sandbox` is
// not root setuid and the user has no user namespaces. Running as root falls into the same
// place. Without `--no-sandbox` the app won't even open.
//
// `/dev/shm` small (container, runner) crashes the rendering process in middle of a long test;
// Chromium now uses /tmp for memory shared.
export function electronArgs(args) {
  const semSandbox =
    process.env.VERTICE_TEST_NO_SANDBOX === "1" ||
    (process.platform === "linux" && process.getuid?.() === 0);
  const extras = [];
  if (semSandbox) extras.push("--no-sandbox");
  if (process.platform === "linux" && (process.env.CI || semSandbox))
    extras.push("--disable-dev-shm-usage");
  return [...extras, ...args];
}
