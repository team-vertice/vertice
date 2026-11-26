import { beforeEach, describe, expect, it } from "vitest";
import { forgetName, rememberName, rememberedName } from "./rememberedName";

describe("name remembered in cookie", () => {
  beforeEach(() => forgetName());

  it("no cookie, no name", () => {
    expect(rememberedName()).toBeNull();
  });

  it("save and return, with accent and space", () => {
    rememberName("joão silva");
    expect(rememberedName()).toBe("joão silva");
  });

  it("forgetting clears it", () => {
    rememberName("ana");
    forgetName();
    expect(rememberedName()).toBeNull();
  });

  it("ignores the other cookies", () => {
    document.cookie = "outro=valor; path=/";
    rememberName("bia");
    expect(rememberedName()).toBe("bia");
  });
});
