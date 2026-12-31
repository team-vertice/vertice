import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { createZip } from "../../shared/zip.js";
import { parseAppPackage } from "./package.js";
import {
  AppStoreError,
  buildAppCatalog,
  createAppStore,
} from "./store.js";

async function parsedPackage(id = "trivia", version = "1.0.0", extra = {}) {
  return parseAppPackage(
    Buffer.from(
      createZip([
        {
          name: "vertice-app.json",
          data: Buffer.from(
            JSON.stringify({
              format: "vertice-app",
              id,
              name: id === "trivia" ? "Trivia" : id,
              description: "Teste",
              version,
              entry: "index.html",
              icon: "🎯",
              maxPlayers: 4,
              ...extra,
            }),
          ),
        },
        { name: "index.html", data: Buffer.from("<h1>Trivia</h1>") },
        { name: "app.js", data: Buffer.from("console.log(1)") },
      ]),
    ),
  );
}

describe("community app store", () => {
  let folder;
  let store;
  const member = { id: "acc-member", name: "Marina" };
  const owner = { id: "acc-owner", name: "Dono" };

  before(() => {
    folder = mkdtempSync(join(tmpdir(), "vertice-app-store-"));
    store = createAppStore({ folder });
  });

  after(() => rmSync(folder, { recursive: true, force: true }));

  it("stores pending submissions and only lists approved apps", async () => {
    const before = store.publicCatalog().apps.length;
    const submitted = await store.submit(await parsedPackage(), member, {
      autoApprove: false,
    });
    assert.equal(submitted.status, "pending");
    assert.equal(store.publicCatalog().apps.length, before);
    assert.equal(store.findPublic("trivia"), null);

    const submissions = store.submissionsFor(member, false);
    assert.equal(submissions.pending.length, 1);
    assert.equal(submissions.pending[0].id, "trivia");
    assert.equal(submissions.pending[0].author, "Marina");
    assert.deepEqual(submissions.managed, []);

    // Another account cannot replace a pending submission.
    await assert.rejects(
      store.submit(await parsedPackage("trivia", "1.0.1"), owner, {
        autoApprove: false,
      }),
      (error) =>
        error instanceof AppStoreError && error.code === "pending",
    );
    assert.equal(store.submissionsFor(owner, true).pending.length, 1);
  });

  it("approves, serves package files and replaces versions cleanly", async () => {
    await assert.rejects(store.approve("missing", owner), /not found|Nenhum/i);
    const approved = await store.approve("trivia", owner);
    assert.equal(approved.app.version, "1.0.0");
    const first = store.findPublic("trivia");
    assert.ok(first);
    assert.equal(first.source, "community");
    assert.equal(first.author, "Marina");
    assert.match(first.entry, /^\/community-apps\/trivia\/[0-9a-f-]+\/index\.html$/);
    const match = /^\/community-apps\/trivia\/([0-9a-f-]+)\/index\.html$/.exec(
      first.entry,
    );
    const token = match[1];
    const file = await store.openFile("trivia", token, "index.html");
    assert.equal(file.mime, "text/html");
    assert.equal(Buffer.from(file.bytes).toString(), "<h1>Trivia</h1>");
    assert.equal(
      await store.openFile("trivia", token, "../catalog.json"),
      null,
    );
    assert.equal(await store.openFile("trivia", "bad-token", "index.html"), null);

    // New pending version keeps the approved one public until moderation.
    await store.submit(await parsedPackage("trivia", "1.1.0"), member, {
      autoApprove: false,
    });
    assert.equal(store.findPublic("trivia").version, "1.0.0");
    await store.approve("trivia", owner);
    const second = store.findPublic("trivia");
    assert.equal(second.version, "1.1.0");
    const secondToken = /^\/community-apps\/trivia\/([0-9a-f-]+)\//.exec(
      second.entry,
    )[1];
    assert.notEqual(secondToken, token);
    assert.equal(await store.openFile("trivia", token, "index.html"), null);
  });

  it("auto-approves manager uploads and can disable, enable and remove", async () => {
    const direct = await store.submit(
      await parsedPackage("manager-game", "1.0.0", { name: "Manager Game" }),
      owner,
      { autoApprove: true },
    );
    assert.equal(direct.status, "approved");
    assert.equal(direct.app.version, "1.0.0");
    assert.ok(buildAppCatalog(store).apps.some((app) => app.id === "manager-game"));
    assert.ok(buildAppCatalog(store).apps.some((app) => app.id === "quiz" && app.source === "builtin"));

    await store.setDisabled("manager-game", true);
    assert.equal(store.findPublic("manager-game"), null);
    const token = /^\/community-apps\/manager-game\/([0-9a-f-]+)\//.exec(
      direct.app.entry,
    )[1];
    assert.equal(await store.openFile("manager-game", token, "index.html"), null);
    const managed = store.submissionsFor(owner, true).managed;
    assert.equal(
      managed.find((item) => item.id === "manager-game").status,
      "disabled",
    );

    await store.setDisabled("manager-game", false);
    assert.equal(store.findPublic("manager-game").version, "1.0.0");
    await store.remove("manager-game");
    assert.equal(store.findPublic("manager-game"), null);
    assert.equal(await store.openFile("manager-game", token, "index.html"), null);
    await assert.rejects(store.remove("manager-game"), /não encontrado/i);
  });

  it("rejects a pending-only app without leaving a record", async () => {
    const submitted = await store.submit(
      await parsedPackage("temp-app", "1.0.0", { name: "Temp App" }),
      member,
      { autoApprove: false },
    );
    assert.equal(submitted.status, "pending");
    const rejected = await store.reject("temp-app");
    assert.equal(rejected.removed, true);
    assert.equal(store.findPublic("temp-app"), null);
    assert.equal(
      store.submissionsFor(owner, true).managed.some((item) => item.id === "temp-app"),
      false,
    );
  });

  it("reloads the catalog from disk", async () => {
    const reloaded = createAppStore({ folder });
    const app = reloaded.findPublic("trivia");
    assert.ok(app);
    assert.equal(app.version, "1.1.0");
    assert.equal(reloaded.publicCatalog().apps.length, 1);
  });
});
