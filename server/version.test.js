import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { compareVersions, versionAtLeast } from "../shared/version.js";

describe("shared version comparison", () => {
  it("compares numeric parts instead of strings", () => {
    assert.ok(compareVersions("2.10.0", "2.9.2") > 0);
    assert.ok(compareVersions("2.9.2", "2.10.0") < 0);
    assert.equal(compareVersions("2.10.0", "2.10.0"), 0);
    assert.ok(compareVersions("10.0.0", "9.9.9") > 0);
  });

  it("treats prereleases as older than the final release", () => {
    assert.ok(compareVersions("2.10.0-beta.1", "2.10.0") < 0);
    assert.ok(compareVersions("2.10.0", "2.10.0-beta.1") > 0);
    assert.ok(compareVersions("2.10.0-beta.2", "2.10.0-beta.1") > 0);
  });

  it("rejects malformed versions", () => {
    assert.equal(compareVersions("teste", "2.10.0"), null);
    assert.equal(versionAtLeast("teste", "2.10.0"), false);
    assert.equal(versionAtLeast("2.9.2", "2.10.0"), false);
    assert.equal(versionAtLeast("2.10.0", "2.10.0"), true);
    assert.equal(versionAtLeast("2.11.0", "2.10.0"), true);
  });
});
