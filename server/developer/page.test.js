import assert from "node:assert/strict";
import vm from "node:vm";
import { describe, it } from "node:test";
import { PAGE } from "./page.js";

describe("developer panel page", () => {
  it("has login, developer request, tabs, sandbox and audit views", () => {
    const page = PAGE;
    assert.match(page, /Painel do desenvolvedor/);
    assert.match(page, /req-fullname/);
    assert.match(page, /req-email/);
    assert.match(page, /request-address-fields/);
    assert.match(page, /profile-address-fields/);
    assert.match(page, /id="language-select"/);
    assert.match(page, /data-tab="profile"/);
    assert.match(page, /\/api\/developer\/profile/);
    assert.match(page, /data-tab="apps"/);
    assert.match(page, /data-tab="review"/);
    assert.match(page, /data-tab="developers"/);
    assert.match(page, /data-tab="audit"/);
    assert.match(page, /sandbox-frame/);
    assert.match(page, /sandbox="allow-scripts allow-pointer-lock"/);
    assert.match(page, /x-vertice-developer/);
    assert.match(page, /Solicitar acesso/);
    assert.match(page, /Entrar com Vértice/);
    assert.match(page, /id="login-central"/);
    assert.match(page, /id="central-handle-form"/);
    assert.match(page, /\/api\/central\/start/);
    assert.match(page, /\/api\/central\/handle/);
    assert.match(page, /vertice-central-link/);
    assert.match(page, /Dar timeout/);
    assert.match(page, /Remover timeout/);
    assert.match(page, /Banir/);
    assert.match(page, /Desbanir/);
    assert.match(page, /effectiveStatus/);
    assert.match(page, /data-tab="catalog"/);
    assert.match(page, /id="panel-catalog"/);
    assert.match(page, /id="catalog-search"/);
    assert.match(page, /id="catalog-sort"/);
    assert.match(page, /data-tab="reports"/);
    assert.match(page, /id="panel-reports"/);
    assert.match(page, /id="reports-list"/);
    assert.match(page, /id="reports-status"/);
    assert.match(page, /id="reports-type"/);
    assert.match(page, /Solicitar alteração/);
    assert.match(page, /Suspensão permanente/);
    assert.match(page, /Denunciar avaliação/);
    assert.match(page, /Ocultar avaliação/);
    assert.match(page, /\/review-reports\//);
  });

  it("has unique element ids", () => {
    const ids = [...PAGE.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
    assert.equal(new Set(ids).size, ids.length, `duplicate ids: ${ids.filter((id, i) => ids.indexOf(id) !== i)}`);
  });

  it("has valid inline JavaScript", () => {
    const scripts = [...PAGE.matchAll(/<script>([\s\S]*?)<\/script>/g)];
    assert.equal(scripts.length, 1);
    assert.doesNotThrow(() => new vm.Script(scripts[0][1]));
  });
});
