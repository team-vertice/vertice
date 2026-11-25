import { describe, expect, it } from "vitest";
import { absoluteThemeUrl, isAbsoluteUrl } from "./url";

describe("theme media urls", () => {
  it("resolves the server-relative theme paths", () => {
    expect(absoluteThemeUrl("/themes/a/b", "http://srv:8080")).toBe(
      "http://srv:8080/themes/a/b",
    );
    expect(absoluteThemeUrl("themes/a/b", "http://srv:8080/")).toBe(
      "http://srv:8080/themes/a/b",
    );
  });

  it("leaves absolute and inline urls untouched", () => {
    for (const url of [
      "https://cdn.example/a.png",
      "http://srv:8080/themes/a/b",
      "blob:http://localhost/123",
      "data:image/png;base64,abc",
    ]) {
      expect(isAbsoluteUrl(url)).toBe(true);
      expect(absoluteThemeUrl(url, "http://other")).toBe(url);
    }
  });
});
