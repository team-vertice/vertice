import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MAX_STACK, stackPosition } from "./notifications.js";

const area = { x: 0, y: 0, width: 1920, height: 1080 };
const size = { width: 340, height: 84 };

describe("notification stack", () => {
  it("the first sits in the bottom-right corner, with a margin", () => {
    assert.deepEqual(stackPosition({ index: 0, area, ...size }), { x: 1920 - 340 - 16, y: 1080 - 84 - 16 });
  });

  it("the following ones move up without overlapping", () => {
    const a = stackPosition({ index: 0, area, ...size });
    const b = stackPosition({ index: 1, area, ...size });
    assert.equal(a.x, b.x);
    assert.equal(a.y - b.y, 84 + 10);
  });

  it("respects a work area that does not start at zero (second monitor)", () => {
    const shifted = { x: 1920, y: 0, width: 1920, height: 1080 };
    assert.equal(stackPosition({ index: 0, area: shifted, ...size }).x, 1920 + 1920 - 340 - 16);
  });

  it("there is a limit on how many appear at once", () => {
    assert.equal(MAX_STACK, 4);
  });
});
