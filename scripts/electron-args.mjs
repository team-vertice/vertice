export function electronArgs(args) {
  return process.env.VERTICE_TEST_NO_SANDBOX === "1"
    ? ["--no-sandbox", ...args]
    : args;
}
