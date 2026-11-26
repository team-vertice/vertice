import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { drawIcon } from "./icon.js";

const pixel = (bitmap, size, x, y) => {
  const i = (y * size + x) * 4;
  return { b: bitmap[i], g: bitmap[i + 1], r: bitmap[i + 2], a: bitmap[i + 3] };
};

describe("app icon", () => {
  it("without background: the lime-green symbol, the rest transparent (tray)", () => {
    const t = 64;
    const bitmap = drawIcon(t);
    assert.equal(bitmap.length, t * t * 4);
    assert.equal(pixel(bitmap, t, 0, 0).a, 0);
    const center = pixel(bitmap, t, 32, 32);
    assert.deepEqual([center.r, center.g, center.b, center.a], [0xc7, 0xf2, 0x77, 255]);
    assert.ok(pixel(bitmap, t, 2, 32).a > 200, "ring at the edge");
    assert.equal(pixel(bitmap, t, 12, 32).a, 0, "empty center");
  });

  it("with background: dark rounded square, symbol in the middle (packages and window)", () => {
    const t = 256;
    const bitmap = drawIcon(t, { background: true });
    assert.equal(pixel(bitmap, t, 0, 0).a, 0, "rounded corner stays transparent");
    const backgroundPixel = pixel(bitmap, t, 30, 128);
    assert.deepEqual([backgroundPixel.r, backgroundPixel.g, backgroundPixel.b, backgroundPixel.a], [0x10, 0x13, 0x12, 255], "app background");
    const center = pixel(bitmap, t, 128, 128);
    assert.deepEqual([center.r, center.g, center.b, center.a], [0xc7, 0xf2, 0x77, 255], "middle bar");
  });
});
