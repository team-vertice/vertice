// Todo campo que vem do cliente passa por aqui.
export function text(value, max = 64) {
  return String(value ?? "")
    .trim()
    .slice(0, max);
}
