import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createTray } from "./tray.js";

describe("tray", () => {
  const setup = () => {
    const calls = [];
    let menu = null;
    let onClick = null;
    class Tray {
      constructor(image) { calls.push(["tray", image]); }
      setToolTip(text) { calls.push(["tooltip", text]); }
      setContextMenu(m) { menu = m; }
      on(event, f) { if (event === "click") onClick = f; }
    }
    const Menu = { buildFromTemplate: (items) => items };
    const nativeImage = { createFromBuffer: (buffer) => ({ buffer }) };
    const tray = createTray({
      Tray, Menu, nativeImage,
      language: "en",
      show: () => calls.push(["show"]),
      quit: () => calls.push(["quit"]),
    });
    return { tray, calls, menu: () => menu, click: () => onClick?.() };
  };

  it("menu with Open and Quit, each doing its part", () => {
    const { calls, menu } = setup();
    assert.deepEqual(menu().map((item) => item.label), ["Open Vértice", "Quit"]);
    menu()[0].click();
    menu()[1].click();
    assert.deepEqual(calls.filter(([c]) => c === "show" || c === "quit"), [["show"], ["quit"]]);
  });

  it("clicking the icon shows the window", () => {
    const { calls, click } = setup();
    click();
    assert.deepEqual(calls.at(-1), ["show"]);
  });

  it("uses the generated icon and the tooltip with the app name", () => {
    const { calls } = setup();
    const [, image] = calls.find(([c]) => c === "tray");
    assert.ok(Buffer.isBuffer(image.buffer), "tray.png is read as bytes");
    assert.equal(image.buffer.subarray(1, 4).toString(), "PNG");
    assert.ok(calls.some(([c, t]) => c === "tooltip" && t === "Vértice"));
  });
});
