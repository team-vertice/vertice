// Argumentos extras do Chromium para os testes de ponta a ponta.
//
// Em contêiner e em CI o sandbox do Chromium não funciona: o auxiliar
// `chrome-sandbox` não é setuid de root e o usuário não tem user namespaces.
// Rodar como root cai no mesmo lugar. Sem `--no-sandbox` o app nem abre.
//
// `/dev/shm` pequeno (contêiner, runner) derruba o processo de renderização no
// meio de um teste longo; o Chromium passa a usar /tmp para a memória
// compartilhada.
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
