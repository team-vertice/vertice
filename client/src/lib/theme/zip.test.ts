import { describe, expect, it } from "vitest";
import { createZip, isZipData, readZip } from "@shared/zip";

function fromBase64(data: string): Uint8Array {
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1)
    bytes[index] = binary.charCodeAt(index);
  return bytes;
}

describe("zip package helper", () => {
  it("writes and reads stored entries", async () => {
    const zip = createZip([
      { name: "theme.json", data: new TextEncoder().encode('{"ok":true}') },
      { name: "assets/a.bin", data: new Uint8Array([1, 2, 3, 4]) },
    ]);
    expect(isZipData(zip)).toBe(true);
    const entries = await readZip(zip);
    expect(new TextDecoder().decode(entries.get("theme.json"))).toBe(
      '{"ok":true}',
    );
    expect(Array.from(entries.get("assets/a.bin") ?? [])).toEqual([1, 2, 3, 4]);
  });

  it("reads DEFLATE entries created by regular ZIP tools", async () => {
    const deflated =
      "UEsDBBQAAAAIADOGl13SOtEfGwAAAJABAAAJAAAAaGVsbG8udHh0y885vFChKrNAITk/t6AoMzczJV8hf1RswMQAUEsBAhQDFAAAAAgAM4aXXdI60R8bAAAAkAEAAAkAAAAAAAAAAAAAAIABAAAAAGhlbGxvLnR4dFBLBQYAAAAAAQABADcAAABCAAAAAAA=";
    const entries = await readZip(fromBase64(deflated));
    expect(new TextDecoder().decode(entries.get("hello.txt"))).toBe(
      "olá zip comprimido ".repeat(20),
    );
  });
});
