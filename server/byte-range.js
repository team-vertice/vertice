/** Byte range used by HTTP media and theme asset downloads. */
export function parseByteRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(String(header ?? "").trim());
  if (!match) return null;
  let start = match[1] ? Number(match[1]) : null;
  let end = match[2] ? Number(match[2]) : null;
  if (start === null && end === null) return null;
  if (start === null) {
    start = Math.max(0, size - end);
    end = size - 1;
  } else {
    start = Math.max(0, start);
    end = end === null ? size - 1 : Math.min(end, size - 1);
  }
  if (start > end || start >= size) return null;
  return { start, end };
}
