// Every field that comes from the client goes through here.
export function text(value, max = 64) {
  return String(value ?? "")
    .trim()
    .slice(0, max);
}
