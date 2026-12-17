import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { shouldReloadContentView } from "./content-view.js";

describe("content view reuse", () => {
  it("reuses a loaded view on the same origin", () => {
    assert.equal(
      shouldReloadContentView({
        loadedUrl: "http://10.240.1.2:8081/?sala=PATIO",
        targetUrl: "http://10.240.1.2:8081",
      }),
      false,
    );
  });

  it("reloads when the origin changed, the view failed or a reload was asked", () => {
    assert.equal(
      shouldReloadContentView({
        loadedUrl: "http://10.240.1.2:8081",
        targetUrl: "http://10.240.1.3:8081",
      }),
      true,
    );
    assert.equal(
      shouldReloadContentView({
        loadedUrl: "http://10.240.1.2:8081",
        targetUrl: "http://10.240.1.2:8081",
        failed: true,
      }),
      true,
    );
    assert.equal(
      shouldReloadContentView({
        loadedUrl: "http://10.240.1.2:8081",
        targetUrl: "http://10.240.1.2:8081",
        reload: true,
      }),
      true,
    );
  });

  it("reloads empty or invalid addresses", () => {
    assert.equal(
      shouldReloadContentView({ loadedUrl: "", targetUrl: "http://a.test" }),
      true,
    );
    assert.equal(
      shouldReloadContentView({
        loadedUrl: "about:blank",
        targetUrl: "http://a.test",
      }),
      true,
    );
    assert.equal(
      shouldReloadContentView({ loadedUrl: "http://a.test", targetUrl: "nope" }),
      true,
    );
  });
});
