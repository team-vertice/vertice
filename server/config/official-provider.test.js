import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  DEFAULT_OFFICIAL_PROVIDER_URL,
  centralBaseUrl,
  centralIssuerAllowed,
  isOfficialServer,
  officialAppsBaseUrl,
  officialProviderUrl,
  officialThemesBaseUrl,
} from "./official-provider.js";

describe("official provider configuration", () => {
  it("uses the default provider when nothing is configured", () => {
    assert.equal(officialProviderUrl({}), DEFAULT_OFFICIAL_PROVIDER_URL);
    assert.equal(centralBaseUrl({}), DEFAULT_OFFICIAL_PROVIDER_URL);
    assert.equal(officialThemesBaseUrl({}), DEFAULT_OFFICIAL_PROVIDER_URL);
    assert.equal(officialAppsBaseUrl({}), DEFAULT_OFFICIAL_PROVIDER_URL);
  });

  it("derives central account, themes and issuer trust from one URL", () => {
    const env = { VERTICE_OFFICIAL_PROVIDER_URL: "https://provider.test/" };
    assert.equal(centralBaseUrl(env), "https://provider.test");
    assert.equal(officialThemesBaseUrl(env), "https://provider.test");
    assert.equal(
      centralIssuerAllowed("https://provider.test/central", env),
      true,
    );
    assert.equal(centralIssuerAllowed("https://other.test", env), false);
  });

  it("keeps advanced overrides for separate hosts or issuers", () => {
    const env = {
      VERTICE_OFFICIAL_PROVIDER_URL: "https://provider.test",
      VERTICE_CENTRAL_URL: "https://accounts.test/",
      VERTICE_OFFICIAL_THEMES_URL: "https://themes.test/",
      VERTICE_OFFICIAL_APPS_URL: "https://apps.test/",
      VERTICE_CENTRAL_ISSUERS: "https://accounts.test/, https://issuer.test",
    };
    assert.equal(centralBaseUrl(env), "https://accounts.test");
    assert.equal(officialThemesBaseUrl(env), "https://themes.test");
    assert.equal(officialAppsBaseUrl(env), "https://apps.test");
    assert.equal(
      officialAppsBaseUrl({ VERTICE_OFFICIAL_PROVIDER_URL: "https://provider.test" }),
      "https://provider.test",
    );
    assert.equal(centralIssuerAllowed("https://issuer.test", env), true);
    assert.equal(centralIssuerAllowed("https://provider.test", env), false);
  });

  it("derives the official server role from the public URL", () => {
    const env = { VERTICE_OFFICIAL_PROVIDER_URL: "https://provider.test" };
    assert.equal(isOfficialServer("https://provider.test/", env), true);
    assert.equal(isOfficialServer("https://community.test", env), false);
    assert.equal(isOfficialServer(null, env), false);
  });

  it("allows forcing the official server role on or off", () => {
    assert.equal(
      isOfficialServer("https://community.test", {
        VERTICE_IS_OFFICIAL_SERVER: "1",
      }),
      true,
    );
    assert.equal(
      isOfficialServer("https://provider.test", {
        VERTICE_OFFICIAL_PROVIDER_URL: "https://provider.test",
        VERTICE_IS_OFFICIAL_SERVER: "0",
      }),
      false,
    );
  });
});
