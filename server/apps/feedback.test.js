import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { createZip } from "../../shared/zip.js";
import { parseAppPackage } from "./package.js";
import { buildAppCatalog, createAppStore } from "./store.js";

async function parsedPackage(id = "rated-app", version = "1.0.0") {
  return parseAppPackage(
    Buffer.from(
      createZip([
        {
          name: "vertice-app.json",
          data: Buffer.from(
            JSON.stringify({
              format: "vertice-app",
              id,
              name: "App Avaliado",
              description: "Teste",
              version,
              entry: "index.html",
              icon: "⭐",
              maxPlayers: 4,
            }),
          ),
        },
        { name: "index.html", data: Buffer.from("<h1>App Avaliado</h1>") },
      ]),
    ),
  );
}

describe("app reviews, reports and moderation", () => {
  it("stores one review per account, aggregates scores and resolves reports", async () => {
    const folder = mkdtempSync(join(tmpdir(), "vertice-app-feedback-"));
    let clock = 1_000_000;
    const events = [];
    const store = createAppStore({
      folder,
      now: () => clock,
      audit: { append: async (event) => events.push(event) },
    });
    const owner = { id: "acc-owner", name: "Dono", username: "dono" };
    const ana = { id: "acc-ana", name: "Ana", username: "ana" };
    const bia = { id: "acc-bia", name: "Bia", username: "bia" };
    const admin = { id: "acc-admin", name: "Admin", username: "admin" };
    try {
      await store.submit(await parsedPackage(), owner, {
        autoApprove: true,
        scope: "community",
      });
      await store.submitReview("rated-app", ana, {
        rating: 5,
        comment: "Muito bom",
      });
      clock += 1000;
      await store.submitReview("rated-app", bia, {
        rating: 3,
        comment: "Mais ou menos",
      });
      assert.deepEqual(store.ratingSummary("rated-app"), {
        average: 4,
        count: 2,
      });
      const reviews = store.reviewsFor("rated-app", "acc-bia");
      assert.equal(reviews.myReview.rating, 3);
      assert.equal(reviews.myReview.mine, true);
      assert.equal(reviews.reviews.length, 2);

      clock += 1000;
      const updated = await store.submitReview("rated-app", ana, {
        rating: 4,
        comment: "Bom depois do ajuste",
      });
      assert.equal(updated.updated, true);
      assert.deepEqual(store.ratingSummary("rated-app"), {
        average: 3.5,
        count: 2,
      });
      await assert.rejects(
        () => store.submitReview("rated-app", ana, { rating: 0 }),
        (error) => error.code === "invalid",
      );

      const catalogApp = buildAppCatalog(store).apps.find(
        (app) => app.id === "rated-app",
      );
      assert.deepEqual(catalogApp.rating, { average: 3.5, count: 2 });

      // Built-in apps also collect reviews and use the same moderation.
      await store.submitReview("quiz", ana, { rating: 5, comment: "Quiz bom" });
      assert.deepEqual(
        buildAppCatalog(store).apps.find((app) => app.id === "quiz").rating,
        { average: 5, count: 1 },
      );

      const firstReport = await store.reportApp("rated-app", ana, {
        reason: "Tem um bug",
      });
      assert.equal(firstReport.updated, false);
      const repeated = await store.reportApp("rated-app", ana, {
        reason: "Tem um bug grave",
      });
      assert.equal(repeated.updated, true);
      assert.equal(repeated.report.id, firstReport.report.id);
      const secondReport = await store.reportApp("rated-app", bia, {
        reason: "Spam",
      });
      assert.notEqual(secondReport.report.id, firstReport.report.id);
      await assert.rejects(
        () => store.reportApp("rated-app", ana, { reason: "" }),
        (error) => error.code === "invalid",
      );

      const entry = store.adminApps().find((app) => app.id === "rated-app");
      assert.ok(entry);
      assert.equal(entry.rating.count, 2);
      assert.equal(entry.reviews.length, 2);
      assert.equal(entry.reports.length, 2);
      assert.equal(entry.reports.every((report) => report.status === "open"), true);

      const resolved = await store.resolveReport(
        "rated-app",
        firstReport.report.id,
        admin,
        "resolved",
      );
      assert.equal(resolved.report.status, "resolved");
      await assert.rejects(
        () => store.resolveReport("rated-app", firstReport.report.id, admin),
        (error) => error.code === "conflict",
      );
      await store.resolveReport("rated-app", secondReport.report.id, admin, "dismissed");
      const updatedEntry = store.adminApps().find((app) => app.id === "rated-app");
      assert.equal(
        updatedEntry.reports.find((report) => report.id === firstReport.report.id).status,
        "resolved",
      );
      assert.equal(
        updatedEntry.reports.find((report) => report.id === secondReport.report.id).status,
        "dismissed",
      );

      const actions = events.map((event) => event.action);
      assert.ok(actions.includes("app_reviewed"));
      assert.ok(actions.includes("app_review_updated"));
      assert.ok(actions.includes("app_reported"));
      assert.ok(actions.includes("app_report_updated"));
      assert.ok(actions.includes("app_report_resolved"));
      assert.ok(actions.includes("app_report_dismissed"));
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });

  it("lets the developer report a review and lets an admin hide it", async () => {
    const folder = mkdtempSync(join(tmpdir(), "vertice-app-review-report-"));
    const events = [];
    const store = createAppStore({
      folder,
      audit: { append: async (event) => events.push(event) },
    });
    const owner = { id: "acc-owner", name: "Dono", username: "dono" };
    const ana = { id: "acc-ana", name: "Ana", username: "ana" };
    const admin = { id: "acc-admin", name: "Admin", username: "admin" };
    try {
      await store.submit(await parsedPackage(), owner, {
        autoApprove: true,
        scope: "community",
      });
      await store.submitReview("rated-app", ana, {
        rating: 2,
        comment: "Comentário ofensivo",
      });
      const review = store.reviewsFor("rated-app").reviews[0];
      await assert.rejects(
        () => store.reportReview("rated-app", review.id, owner, { reason: "" }),
        (error) => error.code === "invalid",
      );
      const first = await store.reportReview("rated-app", review.id, owner, {
        reason: "Ofensivo",
      });
      assert.equal(first.updated, false);
      assert.equal(first.report.status, "open");
      const repeated = await store.reportReview("rated-app", review.id, owner, {
        reason: "Muito ofensivo",
      });
      assert.equal(repeated.updated, true);
      assert.equal(repeated.report.id, first.report.id);
      assert.equal(
        store.adminApps().find((app) => app.id === "rated-app").reviewReports
          .length,
        1,
      );
      const resolved = await store.resolveReviewReport(
        "rated-app",
        first.report.id,
        admin,
        { status: "resolved", hideReview: true },
      );
      assert.equal(resolved.hidden, true);
      assert.equal(resolved.review.hidden, true);
      assert.deepEqual(store.ratingSummary("rated-app"), {
        average: 0,
        count: 0,
      });
      assert.equal(store.reviewsFor("rated-app").reviews.length, 0);
      assert.equal(
        store.reviewsFor("rated-app", "acc-ana").myReview,
        null,
      );
      const adminEntry = store.adminApps().find(
        (app) => app.id === "rated-app",
      );
      assert.equal(adminEntry.reviews[0].hidden, true);
      assert.equal(adminEntry.reviewReports[0].status, "resolved");
      await assert.rejects(
        () =>
          store.resolveReviewReport("rated-app", first.report.id, admin, {
            hideReview: true,
          }),
        (error) => error.code === "conflict",
      );
      const actions = events.map((event) => event.action);
      assert.ok(actions.includes("app_review_reported"));
      assert.ok(actions.includes("app_review_report_updated"));
      assert.ok(actions.includes("app_review_hidden"));
      assert.ok(actions.includes("app_review_report_resolved"));

      const reloaded = createAppStore({ folder });
      assert.equal(reloaded.ratingSummary("rated-app").count, 0);
      assert.equal(
        reloaded.adminApps().find((app) => app.id === "rated-app").reviews[0]
          .hidden,
        true,
      );
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });


  it("records recently used apps in order, deduplicated and persisted", async () => {
    const folder = mkdtempSync(join(tmpdir(), "vertice-app-recent-"));
    let clock = 2_000_000;
    try {
      const store = createAppStore({
        folder,
        now: () => clock,
        maxRecentApps: 3,
      });
      await store.recordAppUsage("quiz");
      clock += 1000;
      await store.recordAppUsage("tictactoe");
      clock += 1000;
      await store.recordAppUsage("quiz");
      clock += 1000;
      await store.recordAppUsage("community-app");
      clock += 1000;
      await store.recordAppUsage("official-app");
      assert.deepEqual(
        store.recentUsage().map((item) => item.appId),
        ["official-app", "community-app", "quiz"],
      );
      const reloaded = createAppStore({ folder });
      assert.deepEqual(
        reloaded.recentUsage().map((item) => item.appId),
        ["official-app", "community-app", "quiz"],
      );
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
  it("suspends with change request or permanently, hides the app and reactivates", async () => {
    const folder = mkdtempSync(join(tmpdir(), "vertice-app-moderation-"));
    const events = [];
    const store = createAppStore({
      folder,
      audit: { append: async (event) => events.push(event) },
    });
    const owner = { id: "acc-owner", name: "Dono", username: "dono" };
    const admin = { id: "acc-admin", name: "Admin", username: "admin" };
    try {
      const created = await store.submit(await parsedPackage(), owner, {
        autoApprove: true,
        scope: "community",
      });
      const token = /^\/community-apps\/rated-app\/([0-9a-f-]+)\//.exec(
        created.app.entry,
      )[1];
      await store.submitReview("rated-app", owner, { rating: 4, comment: "Ok" });

      await assert.rejects(
        () =>
          store.suspendApp("missing", admin, {
            kind: "change_request",
            reason: "Corrigir",
          }),
        (error) => error.code === "not-found",
      );
      await assert.rejects(
        () =>
          store.suspendApp("rated-app", admin, {
            kind: "change_request",
            reason: "",
          }),
        (error) => error.code === "invalid",
      );

      const suspended = await store.suspendApp("rated-app", admin, {
        kind: "change_request",
        reason: "Corrigir o botão de iniciar",
      });
      assert.equal(suspended.moderation.kind, "change_request");
      assert.equal(suspended.moderation.reason, "Corrigir o botão de iniciar");
      assert.equal(store.findPublic("rated-app"), null);
      assert.equal(store.isSuspended("rated-app"), true);
      assert.equal(store.isAppActive("rated-app"), false);
      assert.equal(await store.openFile("rated-app", token, "index.html"), null);
      const hidden = store.adminApps().find((app) => app.id === "rated-app");
      assert.equal(hidden.status, "suspended");
      assert.equal(hidden.changeRequested, true);
      assert.equal(hidden.rating.count, 1);
      assert.equal(
        buildAppCatalog(store).apps.some((app) => app.id === "rated-app"),
        false,
      );

      // A change request lets the developer submit a fixed version; approving
      // it clears the suspension and publishes the update.
      const update = await store.submitRequest(
        await parsedPackage("rated-app", "2.0.0"),
        owner,
        { kind: "update", scope: "community" },
      );
      assert.equal(update.kind, "update");
      const approved = await store.approveRequest(update.id, admin, "Corrigido");
      assert.equal(approved.reactivated, true);
      assert.equal(approved.app.version, "2.0.0");
      assert.ok(store.findPublic("rated-app"));
      assert.equal(store.isSuspended("rated-app"), false);
      assert.equal(
        store.adminApps().find((app) => app.id === "rated-app").rating.count,
        1,
      );

      // Permanent suspension blocks new updates even from the owner.
      const permanent = await store.suspendApp("rated-app", admin, {
        kind: "permanent",
        reason: "Conteúdo malicioso",
      });
      assert.equal(permanent.moderation.kind, "permanent");
      assert.equal(store.findPublic("rated-app"), null);
      const blockedPackage = await parsedPackage("rated-app", "2.1.0");
      await assert.rejects(
        () =>
          store.submitRequest(blockedPackage, owner, {
            kind: "update",
            scope: "community",
          }),
        (error) => error.code === "forbidden",
      );

      // Built-in apps can be hidden too.
      await store.suspendApp("quiz", admin, {
        kind: "permanent",
        reason: "Temporariamente indisponível",
      });
      assert.equal(buildAppCatalog(store).apps.some((app) => app.id === "quiz"), false);
      assert.deepEqual(buildAppCatalog(store).hidden, ["quiz"]);

      await assert.rejects(
        () => store.reactivateApp("missing", admin),
        (error) => error.code === "not-suspended",
      );
      const reactivated = await store.reactivateApp("rated-app", admin, "Revisado");
      assert.equal(reactivated.reactivated, true);
      assert.equal(store.findPublic("rated-app").version, "2.0.0");

      // Persisted data survives a restart.
      const reloaded = createAppStore({ folder });
      assert.equal(reloaded.isSuspended("quiz"), true);
      assert.equal(reloaded.isSuspended("rated-app"), false);
      assert.deepEqual(reloaded.ratingSummary("rated-app"), {
        average: 4,
        count: 1,
      });
      assert.equal(
        reloaded.reviewsFor("rated-app").reviews[0].comment,
        "Ok",
      );
      const actions = events.map((event) => event.action);
      assert.ok(actions.includes("app_suspended"));
      assert.ok(actions.includes("app_reactivated"));
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
});
