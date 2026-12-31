// Persistent visual app catalog and request workflow.
//
// Local mode publishes directly from the App Center; deploy mode uses requests
// (publish / update / remove) that a server administrator approves or rejects
// in the developer panel. Files and the original ZIP of each version stay under
// <data>/apps/files/<token>/.
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative } from "node:path";
import { createSerial } from "../../shared/serial.js";
import { BUILTIN_APPS, findBuiltinApp } from "../../shared/apps.js";
import { appFileMime, safeAppPath } from "./package.js";

export class AppStoreError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "AppStoreError";
    this.code = code;
  }
}

const emptyCatalog = () => ({
  version: 2,
  revision: 0,
  apps: [],
  requests: [],
  reviews: [],
  reports: [],
  reviewReports: [],
  moderation: {},
  recent: [],
});

const REVIEW_COMMENT_MAX = 500;
const REPORT_REASON_MAX = 800;
const MODERATION_REASON_MAX = 500;

function cleanMessage(value, max) {
  return String(value ?? "")
    .replace(/\r\n/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .trim()
    .slice(0, max);
}

function normalizeLoadedState(parsed) {
  const state = emptyCatalog();
  state.revision = Number(parsed?.revision) || 0;
  state.apps = Array.isArray(parsed?.apps) ? parsed.apps : [];
  state.requests = Array.isArray(parsed?.requests) ? parsed.requests : [];
  state.reviews = Array.isArray(parsed?.reviews) ? parsed.reviews : [];
  state.reports = Array.isArray(parsed?.reports) ? parsed.reports : [];
  state.reviewReports = Array.isArray(parsed?.reviewReports)
    ? parsed.reviewReports
    : [];
  state.recent = Array.isArray(parsed?.recent)
    ? parsed.recent.filter(
        (item) =>
          item &&
          typeof item.appId === "string" &&
          item.appId.trim() &&
          Number.isFinite(Number(item.at)),
      )
    : [];
  state.moderation =
    parsed?.moderation &&
    typeof parsed.moderation === "object" &&
    !Array.isArray(parsed.moderation)
      ? parsed.moderation
      : {};
  return state;
}

function migrateApp(record) {
  return {
    id: String(record.id),
    scope: record.scope === "server" ? "server" : "community",
    ownerAccountId:
      record.ownerAccountId ?? record.published?.author?.id ?? null,
    ownerName:
      record.ownerName ?? record.published?.author?.name ?? "",
    disabled: Boolean(record.disabled),
    createdAt: Number(record.createdAt) || Number(record.published?.submittedAt) || 0,
    updatedAt: Number(record.updatedAt) || Number(record.published?.submittedAt) || 0,
    published: record.published ?? null,
  };
}

function readCatalog(file) {
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8"));
    if (
      parsed?.version === 2 &&
      Array.isArray(parsed.apps) &&
      Array.isArray(parsed.requests)
    ) {
      return normalizeLoadedState(parsed);
    }
    const state = emptyCatalog();
    state.revision = Number(parsed?.revision) || 0;
    if (!Array.isArray(parsed?.apps)) return state;
    for (const old of parsed.apps) {
      if (!old?.id) continue;
      const app = migrateApp(old);
      if (old.published) state.apps.push(app);
      if (old.pending) {
        const pkg = old.pending;
        state.requests.push({
          id: `legacy-${old.id}-${pkg.token ?? randomUUID()}`,
          appId: old.id,
          kind: old.published ? "update" : "publish",
          scope: app.scope,
          status: "pending",
          package: pkg,
          appSnapshot: null,
          author: {
            id: String(pkg.author?.id ?? ""),
            name: String(pkg.author?.name ?? "Comunidade"),
            username: "",
          },
          createdAt: Number(pkg.submittedAt) || 0,
          decidedAt: null,
          decidedBy: null,
          reason: "",
        });
      }
    }
    return state;
  } catch {
    return emptyCatalog();
  }
}

function encodeAppPath(path) {
  return String(path ?? "")
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

function entryUrl(id, token, entry) {
  return `/community-apps/${encodeURIComponent(id)}/${encodeURIComponent(token)}/${encodeAppPath(entry)}`;
}

function actorName(actor) {
  return (
    String(actor?.name ?? actor?.displayName ?? actor?.username ?? "").trim() ||
    "Comunidade"
  );
}

function actorId(actor) {
  return String(actor?.id ?? actor?.accountId ?? "").trim();
}

function manifestSnapshot(manifest) {
  if (!manifest) return null;
  return {
    name: manifest.name ?? "",
    description: manifest.description ?? "",
    version: manifest.version ?? "",
    icon: manifest.icon ?? "🧩",
    color: manifest.color ?? "#c7f277",
    minPlayers: manifest.minPlayers ?? 1,
    maxPlayers: manifest.maxPlayers ?? 16,
    permissions: Array.isArray(manifest.permissions)
      ? [...manifest.permissions]
      : [],
  };
}

export function publicApp(record, moderation = null) {
  if (!record || record.disabled || moderation || !record.published)
    return null;
  const pkg = record.published;
  const manifest = pkg.manifest;
  return {
    id: record.id,
    name: manifest.name,
    description: manifest.description,
    version: manifest.version,
    entry: entryUrl(record.id, pkg.token, manifest.entry),
    icon: manifest.icon,
    color: manifest.color,
    minPlayers: manifest.minPlayers,
    maxPlayers: manifest.maxPlayers,
    permissions: manifest.permissions,
    source: record.scope === "server" ? "server" : "community",
    scope: record.scope,
    author: pkg.author?.name ?? record.ownerName ?? "",
    ownerName: record.ownerName ?? pkg.author?.name ?? "",
    submittedAt: pkg.submittedAt ?? null,
    approvedAt: pkg.approvedAt ?? null,
    updatedAt: record.updatedAt ?? pkg.submittedAt ?? null,
  };
}

export function buildAppCatalog(store) {
  const publicList = store
    ? store.publicCatalog()
    : { revision: 0, apps: [] };
  return {
    version: 1,
    revision: publicList.revision ?? 0,
    hidden: BUILTIN_APPS.filter((app) => store?.isSuspended?.(app.id)).map(
      (app) => app.id,
    ),
    apps: [
      ...BUILTIN_APPS.filter((app) => !store?.isSuspended?.(app.id)).map(
        (app) => ({
          ...app,
          description: "",
          source: "builtin",
          scope: "server",
          rating: store?.ratingSummary?.(app.id) ?? { average: 0, count: 0 },
        }),
      ),
      ...(publicList.apps ?? []),
    ],
  };
}

export function createAppStore({
  folder,
  audit = null,
  now = Date.now,
  ids = randomUUID,
  maxApps = 100,
  maxPendingPerAccount = 10,
  maxRecentApps = 20,
} = {}) {
  if (!folder) throw new Error("createAppStore needs a folder.");
  const filesRoot = join(folder, "files");
  mkdirSync(filesRoot, { recursive: true });
  const catalogFile = join(folder, "catalog.json");
  const serial = createSerial();
  let state = readCatalog(catalogFile);

  async function persist() {
    await mkdir(dirname(catalogFile), { recursive: true });
    const temporary = `${catalogFile}.tmp`;
    await writeFile(temporary, JSON.stringify(state, null, 2));
    await rename(temporary, catalogFile);
  }

  async function recordAudit(event) {
    if (!audit?.append) return;
    try {
      await audit.append(event);
    } catch {
      /* audit failure must not fail the catalog operation */
    }
  }

  async function removePackageFiles(token) {
    if (!token) return;
    try {
      await rm(join(filesRoot, String(token)), { recursive: true, force: true });
    } catch {
      /* cleanup is best effort; the catalog already stopped referencing it */
    }
  }

  async function writePackageFiles(token, files, zipBytes = null) {
    const root = join(filesRoot, token);
    await mkdir(root, { recursive: true });
    try {
      for (const [path, data] of files) {
        const safe = safeAppPath(path);
        if (!safe || safe !== path)
          throw new AppStoreError("invalid", `Caminho inválido no pacote: ${path}`);
        const destination = join(root, ...safe.split("/"));
        await mkdir(dirname(destination), { recursive: true });
        await writeFile(destination, data);
      }
      if (zipBytes) {
        const buffer = Buffer.isBuffer(zipBytes)
          ? zipBytes
          : Buffer.from(zipBytes);
        await writeFile(join(root, "package.zip"), buffer);
      }
    } catch (error) {
      await removePackageFiles(token);
      throw error;
    }
  }

  const findRecord = (id) =>
    state.apps.find((record) => record.id === String(id ?? "").trim()) ?? null;
  const findRequest = (id) =>
    state.requests.find((request) => request.id === String(id ?? "").trim()) ??
    null;
  const pendingRequestFor = (appId) =>
    state.requests
      .filter(
        (request) =>
          request.appId === appId && request.status === "pending",
      )
      .sort((a, b) => Number(b.createdAt) - Number(a.createdAt))[0] ?? null;
  const latestPendingRequestId = (appId) => pendingRequestFor(appId)?.id ?? null;

  function bump() {
    state.revision = (Number(state.revision) || 0) + 1;
  }

  const revision = () => Number(state.revision) || 0;

  const normalizeAppId = (value) => String(value ?? "").trim();
  const isSuspended = (appId) => Boolean(state.moderation[normalizeAppId(appId)]);
  const moderationFor = (appId) => {
    const moderation = state.moderation[normalizeAppId(appId)];
    return moderation ? { ...moderation } : null;
  };
  const ratingSummary = (appId) => {
    const id = normalizeAppId(appId);
    const list = state.reviews.filter(
      (review) => review.appId === id && !review.hidden,
    );
    const count = list.length;
    if (!count) return { average: 0, count: 0 };
    const total = list.reduce((sum, review) => sum + Number(review.rating || 0), 0);
    return { average: Math.round((total / count) * 100) / 100, count };
  };
  const isKnownApp = (appId) => {
    const id = normalizeAppId(appId);
    return Boolean(findBuiltinApp(id) || findRecord(id)?.published);
  };
  const isAppActive = (appId) => {
    const id = normalizeAppId(appId);
    if (state.moderation[id]) return false;
    if (findBuiltinApp(id)) return true;
    return Boolean(publicApp(findRecord(id)));
  };
  const publicView = (record) => {
    if (!record) return null;
    const app = publicApp(record, moderationFor(record.id));
    if (!app) return null;
    return { ...app, rating: ratingSummary(record.id) };
  };
  const clearAppExtras = (appId) => {
    const id = normalizeAppId(appId);
    delete state.moderation[id];
    state.reviews = state.reviews.filter((review) => review.appId !== id);
    state.reports = state.reports.filter((report) => report.appId !== id);
    state.reviewReports = state.reviewReports.filter(
      (report) => report.appId !== id,
    );
    state.recent = state.recent.filter((item) => item.appId !== id);
  };
  const reviewPublic = (review, viewerAccountId = null) => ({
    id: review.id,
    appId: review.appId,
    userName: review.userName ?? "",
    displayName: review.displayName ?? review.userName ?? "",
    rating: Number(review.rating) || 0,
    comment: review.comment ?? "",
    createdAt: review.createdAt ?? null,
    updatedAt: review.updatedAt ?? null,
    ...(review.hidden ? { hidden: true } : {}),
    ...(viewerAccountId ? { mine: review.accountId === viewerAccountId } : {}),
  });
  const reviewReportPublic = (report) => ({
    id: report.id,
    appId: report.appId,
    reviewId: report.reviewId,
    reporterId: report.reporterId ?? "",
    reporterName: report.reporterName ?? "",
    reporterUsername: report.reporterUsername ?? "",
    reason: report.reason ?? "",
    status: report.status ?? "open",
    createdAt: report.createdAt ?? null,
    updatedAt: report.updatedAt ?? null,
    resolvedAt: report.resolvedAt ?? null,
    resolvedBy: report.resolvedBy ?? null,
  });
  const reportPublic = (report) => ({
    id: report.id,
    appId: report.appId,
    userName: report.userName ?? "",
    displayName: report.displayName ?? report.userName ?? "",
    reason: report.reason ?? "",
    status: report.status ?? "open",
    createdAt: report.createdAt ?? null,
    updatedAt: report.updatedAt ?? null,
    resolvedAt: report.resolvedAt ?? null,
    resolvedBy: report.resolvedBy ?? null,
  });
  const reviewsForApp = (appId) =>
    state.reviews
      .filter((review) => review.appId === normalizeAppId(appId))
      .sort(
        (a, b) =>
          Number(b.updatedAt || b.createdAt || 0) -
          Number(a.updatedAt || a.createdAt || 0),
      );
  const reportsForApp = (appId) =>
    state.reports
      .filter((report) => report.appId === normalizeAppId(appId))
      .sort(
        (a, b) =>
          Number(b.createdAt || 0) - Number(a.createdAt || 0) ||
          Number(b.updatedAt || 0) - Number(a.updatedAt || 0),
      );

  function viewRequest(request) {
    if (!request) return null;
    const pkg = request.package;
    const manifest = pkg?.manifest ?? request.appSnapshot ?? {};
    const record = findRecord(request.appId);
    return {
      id: request.id,
      appId: request.appId,
      kind: request.kind,
      scope: request.scope,
      status: request.status,
      name: manifest.name ?? request.appId,
      description: manifest.description ?? "",
      version: manifest.version ?? "",
      entry: manifest.entry ?? "",
      icon: manifest.icon ?? "🧩",
      color: manifest.color ?? "#c7f277",
      minPlayers: manifest.minPlayers ?? 1,
      maxPlayers: manifest.maxPlayers ?? 16,
      permissions: Array.isArray(manifest.permissions)
        ? manifest.permissions
        : [],
      files: pkg?.files ?? [],
      author: request.author ?? { id: "", name: "", username: "" },
      createdAt: request.createdAt ?? null,
      decidedAt: request.decidedAt ?? null,
      decidedBy: request.decidedBy ?? null,
      reason: request.reason ?? "",
      zipHash: pkg?.zipHash ?? null,
      zipSize: pkg?.zipSize ?? null,
      hasPackage: Boolean(pkg),
      appSnapshot: request.appSnapshot ?? null,
      publishedVersion: record?.published?.manifest?.version ?? null,
      appDisabled: Boolean(record?.disabled),
      moderation: record ? moderationFor(record.id) : null,
    };
  }

  function viewApp(record, viewerAccountId = null) {
    const pending = pendingRequestFor(record.id);
    const moderation = moderationFor(record.id);
    const viewer = String(viewerAccountId ?? "").trim() || null;
    return {
      id: record.id,
      name:
        record.published?.manifest?.name ??
        pending?.package?.manifest?.name ??
        record.id,
      description: record.published?.manifest?.description ?? "",
      version: record.published?.manifest?.version ?? null,
      icon:
        record.published?.manifest?.icon ??
        pending?.package?.manifest?.icon ??
        "🧩",
      color:
        record.published?.manifest?.color ??
        pending?.package?.manifest?.color ??
        "#c7f277",
      scope: record.scope,
      disabled: Boolean(record.disabled),
      moderation,
      suspended: Boolean(moderation),
      suspendedPermanently: moderation?.kind === "permanent",
      changeRequested: moderation?.kind === "change_request",
      rating: ratingSummary(record.id),
      reviews: reviewsForApp(record.id)
        .filter((review) => !review.hidden)
        .map((review) => ({
          ...reviewPublic(review, viewer),
          reported: Boolean(
            viewer &&
              state.reviewReports.some(
                (report) =>
                  report.reviewId === review.id &&
                  report.reporterId === viewer &&
                  report.status === "open",
              ),
          ),
        })),
      ownerAccountId: record.ownerAccountId ?? null,
      ownerName: record.ownerName ?? "",
      createdAt: record.createdAt ?? null,
      updatedAt: record.updatedAt ?? null,
      publishedVersion: record.published?.manifest?.version ?? null,
      published: record.published ? manifestSnapshot(record.published.manifest) : null,
      pendingRequest: pending ? viewRequest(pending) : null,
      requests: state.requests
        .filter((request) => request.appId === record.id)
        .sort((a, b) => Number(b.createdAt) - Number(a.createdAt))
        .map(viewRequest),
    };
  }

  function pendingViewLegacy(request, record) {
    const manifest = request.package?.manifest ?? {};
    return {
      id: request.appId,
      name: manifest.name ?? request.appId,
      description: manifest.description ?? "",
      version: manifest.version ?? "",
      icon: manifest.icon ?? "🧩",
      color: manifest.color ?? "#c7f277",
      minPlayers: manifest.minPlayers ?? 1,
      maxPlayers: manifest.maxPlayers ?? 16,
      permissions: manifest.permissions ?? [],
      author: request.author?.name ?? "",
      submittedAt: request.createdAt ?? null,
      publishedVersion: record?.published?.manifest?.version ?? null,
      disabled: Boolean(record?.disabled),
    };
  }

  function packageRecord({ token, manifest, files, actor, submittedAt, zipHash, zipSize }) {
    return {
      token,
      manifest,
      files: [...files.keys()],
      author: {
        id: actorId(actor),
        name: actorName(actor),
        username: String(actor?.username ?? ""),
      },
      submittedAt,
      ...(zipHash ? { zipHash } : {}),
      ...(zipSize ? { zipSize } : {}),
    };
  }

  async function publishDirect(parsed, actor, { scope = "server", zipBytes = null, zipHash = null } = {}) {
    const manifest = parsed.manifest;
    const files = parsed.files;
    const record = findRecord(manifest.id);
    const token = ids();
    const at = now();
    const hash =
      zipHash ||
      (zipBytes
        ? createHash("sha256").update(zipBytes).digest("hex")
        : null);
    await writePackageFiles(token, files, zipBytes);
    const pkg = packageRecord({
      token,
      manifest,
      files,
      actor,
      submittedAt: at,
      zipHash: hash,
      zipSize: zipBytes?.length ?? null,
    });
    pkg.approvedAt = at;
    pkg.approvedBy = { id: actorId(actor), name: actorName(actor) };
    const cleanup = [];
    let target = record;
    try {
      if (target) {
        if (target.published) cleanup.push(target.published.token);
        target.published = pkg;
        target.scope = scope;
        target.ownerAccountId = actorId(actor) || target.ownerAccountId;
        target.ownerName = actorName(actor) || target.ownerName;
        target.disabled = false;
        target.updatedAt = at;
      } else {
        target = {
          id: manifest.id,
          scope,
          ownerAccountId: actorId(actor) || null,
          ownerName: actorName(actor),
          disabled: false,
          createdAt: at,
          updatedAt: at,
          published: pkg,
        };
        state.apps.push(target);
      }
      bump();
      await persist();
    } catch (error) {
      await removePackageFiles(token);
      throw error;
    }
    for (const oldToken of cleanup) await removePackageFiles(oldToken);
    await recordAudit({
      action: record ? "app_updated" : "app_published",
      appId: manifest.id,
      version: manifest.version,
      scope: target.scope,
      actorId: actorId(actor),
      actorName: actorName(actor),
    });
    return {
      status: "approved",
      app: publicView(target),
      pending: null,
    };
  }

  async function createPendingRequest(
    parsed,
    actor,
    { kind, scope, zipBytes = null, zipHash = null, appSnapshot = null },
  ) {
    const manifest = parsed.manifest;
    const files = parsed.files;
    const token = ids();
    const at = now();
    const hash =
      zipHash ||
      (zipBytes
        ? createHash("sha256").update(zipBytes).digest("hex")
        : null);
    await writePackageFiles(token, files, zipBytes);
    const pkg = packageRecord({
      token,
      manifest,
      files,
      actor,
      submittedAt: at,
      zipHash: hash,
      zipSize: zipBytes?.length ?? null,
    });
    const request = {
      id: ids(),
      appId: manifest.id,
      kind,
      scope,
      status: "pending",
      package: pkg,
      appSnapshot,
      author: {
        id: actorId(actor),
        name: actorName(actor),
        username: String(actor?.username ?? ""),
      },
      createdAt: at,
      decidedAt: null,
      decidedBy: null,
      reason: "",
    };
    state.requests.push(request);
    bump();
    try {
      await persist();
    } catch (error) {
      state.requests = state.requests.filter((item) => item !== request);
      await removePackageFiles(token);
      throw error;
    }
    await recordAudit({
      action: "app_requested",
      requestId: request.id,
      appId: manifest.id,
      kind,
      scope,
      version: manifest.version,
      actorId: actorId(actor),
      actorName: actorName(actor),
      username: String(actor?.username ?? ""),
      zipHash: hash,
    });
    return request;
  }

  async function applyApproveRequest(request, admin, note = "") {
    const at = now();
    const record = findRecord(request.appId);
    const cleanup = [];
    let resultApp = null;
    let action = "published";
    if (request.kind === "remove") {
      if (record) {
        if (record.published) cleanup.push(record.published.token);
        state.apps = state.apps.filter((item) => item !== record);
      }
      clearAppExtras(request.appId);
      action = "removed";
      request.status = "approved";
      request.decidedAt = at;
      request.decidedBy = { id: actorId(admin), name: actorName(admin) };
      request.reason = String(note ?? "").trim().slice(0, 300);
      bump();
      await persist();
      for (const token of cleanup) await removePackageFiles(token);
      await recordAudit({
        action: "app_removed",
        requestId: request.id,
        appId: request.appId,
        version: request.appSnapshot?.version ?? null,
        scope: request.scope,
        actorId: actorId(admin),
        actorName: actorName(admin),
        reason: request.reason,
      });
      return {
        action,
        app: null,
        removed: true,
        request: viewRequest(request),
      };
    }
    const pkg = request.package;
    if (!pkg)
      throw new AppStoreError("invalid", "Pacote da solicitação não encontrado.");
    pkg.approvedAt = at;
    pkg.approvedBy = { id: actorId(admin), name: actorName(admin) };
    let target = record;
    if (request.kind === "publish") {
      if (target) {
        if (target.published) cleanup.push(target.published.token);
        target.published = pkg;
        target.scope = request.scope;
        target.ownerAccountId = request.author?.id || target.ownerAccountId;
        target.ownerName = request.author?.name || target.ownerName;
        target.disabled = false;
        target.updatedAt = at;
      } else {
        target = {
          id: request.appId,
          scope: request.scope,
          ownerAccountId: request.author?.id || null,
          ownerName: request.author?.name || "",
          disabled: false,
          createdAt: request.createdAt ?? at,
          updatedAt: at,
          published: pkg,
        };
        state.apps.push(target);
      }
      action = "published";
    } else if (request.kind === "update") {
      if (!target) {
        // The app was removed while the request waited; recreate it with the
        // approved package so an approved update is never lost silently.
        target = {
          id: request.appId,
          scope: request.scope,
          ownerAccountId: request.author?.id || null,
          ownerName: request.author?.name || "",
          disabled: false,
          createdAt: request.createdAt ?? at,
          updatedAt: at,
          published: pkg,
        };
        state.apps.push(target);
      } else {
        if (target.published) cleanup.push(target.published.token);
        target.published = pkg;
        target.disabled = false;
        target.updatedAt = at;
      }
      action = "updated";
    } else {
      throw new AppStoreError("invalid", "Tipo de solicitação desconhecido.");
    }
    let reactivated = false;
    if (
      request.kind === "update" &&
      state.moderation[request.appId]?.kind === "change_request"
    ) {
      delete state.moderation[request.appId];
      reactivated = true;
    }
    request.status = "approved";
    request.decidedAt = at;
    request.decidedBy = { id: actorId(admin), name: actorName(admin) };
    request.reason = String(note ?? "").trim().slice(0, 300);
    bump();
    await persist();
    for (const token of cleanup) await removePackageFiles(token);
    resultApp = publicView(target);
    await recordAudit({
      action: action === "published" ? "app_published" : "app_updated",
      requestId: request.id,
      appId: request.appId,
      version: pkg.manifest.version,
      scope: target.scope,
      actorId: actorId(admin),
      actorName: actorName(admin),
      reason: request.reason,
      zipHash: pkg.zipHash ?? null,
      ...(reactivated ? { reactivated: true } : {}),
    });
    if (reactivated)
      await recordAudit({
        action: "app_reactivated",
        requestId: request.id,
        appId: request.appId,
        version: pkg.manifest.version,
        actorId: actorId(admin),
        actorName: actorName(admin),
        reason: "Alteração aprovada",
      });
    return {
      action,
      app: resultApp,
      removed: false,
      reactivated,
      request: viewRequest(request),
    };
  }

  async function applyRejectRequest(request, admin, reason = "") {
    const at = now();
    const record = findRecord(request.appId);
    let reactivated = false;
    const textReason =
      String(reason ?? "").trim().slice(0, 300) ||
      (request.kind === "remove"
        ? "Remoção recusada."
        : "Solicitação recusada.");
    if (request.kind === "remove") {
      if (record?.disabled) {
        record.disabled = false;
        record.updatedAt = at;
        reactivated = true;
      }
    } else if (request.package?.token) {
      await removePackageFiles(request.package.token);
    }
    request.status = "rejected";
    request.decidedAt = at;
    request.decidedBy = { id: actorId(admin), name: actorName(admin) };
    request.reason = textReason;
    bump();
    await persist();
    await recordAudit({
      action: "app_request_rejected",
      requestId: request.id,
      appId: request.appId,
      kind: request.kind,
      version: request.package?.manifest?.version ?? request.appSnapshot?.version ?? null,
      actorId: actorId(admin),
      actorName: actorName(admin),
      reason: textReason,
    });
    return {
      request: viewRequest(request),
      reactivated,
      app: publicView(record),
    };
  }

  return {
    get revision() {
      return revision();
    },

    publicCatalog() {
      const apps = state.apps
        .map(publicView)
        .filter(Boolean)
        .sort((a, b) => a.name.localeCompare(b.name));
      return { revision: revision(), apps };
    },

    findPublic(id) {
      return publicView(findRecord(id));
    },

    recentUsage() {
      return state.recent.map((item) => ({ ...item }));
    },

    async recordAppUsage(appId) {
      const id = normalizeAppId(appId);
      if (!id) return;
      return serial(async () => {
        const at = now();
        state.recent = [
          { appId: id, at },
          ...state.recent.filter((item) => item.appId !== id),
        ].slice(0, maxRecentApps);
        await persist();
      });
    },

    findPublished(id) {
      const record = findRecord(id);
      if (!record || isSuspended(record.id)) return null;
      return record.published?.manifest ?? null;
    },

    isSuspended,
    moderationFor,
    ratingSummary,
    isKnownApp,
    isAppActive,

    // ---- local mode / legacy phase 2 helpers -----------------------------

    async submit(parsed, actor, { autoApprove = false, scope = "server", zipBytes = null, zipHash = null } = {}) {
      const manifest = parsed?.manifest;
      const files = parsed?.files;
      if (!manifest || !files || !files.size)
        throw new AppStoreError("invalid", "Pacote do app inválido.");
      if (autoApprove)
        return serial(() => publishDirect(parsed, actor, { scope, zipBytes, zipHash }));
      return serial(async () => {
        const record = findRecord(manifest.id);
        const pending = pendingRequestFor(manifest.id);
        if (pending && pending.author?.id !== actorId(actor))
          throw new AppStoreError(
            "pending",
            "Já existe um envio aguardando aprovação para este aplicativo.",
          );
        if (pending) {
          const oldToken = pending.package?.token;
          state.requests = state.requests.filter((item) => item !== pending);
          await removePackageFiles(oldToken);
        }
        const waiting = state.requests.filter(
          (request) =>
            request.appId !== manifest.id &&
            request.status === "pending" &&
            request.author?.id === actorId(actor),
        ).length;
        if (waiting >= maxPendingPerAccount)
          throw new AppStoreError(
            "limit",
            "Você atingiu o limite de aplicativos aguardando aprovação.",
          );
        const active = state.apps.length;
        const pendingNew = state.requests.filter(
          (request) =>
            request.status === "pending" &&
            request.kind === "publish" &&
            !findRecord(request.appId),
        ).length;
        if (!record && active + pendingNew >= maxApps)
          throw new AppStoreError(
            "limit",
            "Este servidor atingiu o limite de aplicativos.",
          );
        const request = await createPendingRequest(parsed, actor, {
          kind: record ? "update" : "publish",
          scope: record?.scope ?? scope,
          zipBytes,
          zipHash,
          appSnapshot: record?.published
            ? manifestSnapshot(record.published.manifest)
            : null,
        });
        return {
          status: "pending",
          app: publicView(record),
          pending: pendingViewLegacy(request, record),
        };
      });
    },

    submissionsFor(actor, canManage = false) {
      const id = actorId(actor);
      const pending = state.requests
        .filter(
          (request) =>
            request.status === "pending" &&
            (canManage || request.author?.id === id),
        )
        .map((request) =>
          pendingViewLegacy(request, findRecord(request.appId)),
        )
        .sort(
          (a, b) => Number(b.submittedAt ?? 0) - Number(a.submittedAt ?? 0),
        );
      if (!canManage) return { pending, managed: [] };
      const managed = state.apps
        .map((record) => {
          const pendingRequest = pendingRequestFor(record.id);
          const source =
            record.published?.manifest ??
            pendingRequest?.package?.manifest ??
            {};
          return {
            id: record.id,
            name: source.name ?? record.id,
            version: source.version ?? null,
            icon: source.icon ?? "🧩",
            color: source.color ?? "#c7f277",
            author:
              record.published?.author?.name ?? record.ownerName ?? "",
            disabled: Boolean(record.disabled),
            moderation: moderationFor(record.id),
            suspended: Boolean(moderationFor(record.id)),
            status: record.disabled
              ? "disabled"
              : moderationFor(record.id)
                ? "suspended"
                : "approved",
            publishedVersion: record.published?.manifest?.version ?? null,
            pendingVersion: pendingRequest?.package?.manifest?.version ?? null,
            updatedAt: record.updatedAt ?? record.createdAt ?? null,
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name));
      return { pending, managed };
    },

    async approve(id, actor) {
      const requestId = latestPendingRequestId(String(id ?? "").trim());
      if (!requestId)
        throw new AppStoreError(
          "not-found",
          "Nenhum envio pendente para este aplicativo.",
        );
      return serial(async () => {
        const request = findRequest(requestId);
        if (!request || request.status !== "pending")
          throw new AppStoreError(
            "not-found",
            "Nenhum envio pendente para este aplicativo.",
          );
        const result = await applyApproveRequest(request, actor, "");
        return { app: result.app, request: result.request };
      });
    },

    async reject(id) {
      const requestId = latestPendingRequestId(String(id ?? "").trim());
      if (!requestId)
        throw new AppStoreError(
          "not-found",
          "Nenhum envio pendente para este aplicativo.",
        );
      return serial(async () => {
        const request = findRequest(requestId);
        if (!request || request.status !== "pending")
          throw new AppStoreError(
            "not-found",
            "Nenhum envio pendente para este aplicativo.",
          );
        const result = await applyRejectRequest(request, null, "");
        return { removed: !findRecord(request.appId), ...result };
      });
    },

    async setDisabled(id, disabled) {
      return serial(async () => {
        const record = findRecord(id);
        if (!record?.published)
          throw new AppStoreError("not-found", "Aplicativo não encontrado.");
        record.disabled = Boolean(disabled);
        record.updatedAt = now();
        bump();
        await persist();
        await recordAudit({
          action: disabled ? "app_disabled" : "app_enabled",
          appId: record.id,
          version: record.published.manifest.version,
        });
        return { app: publicView(record), disabled: record.disabled };
      });
    },

    async remove(id) {
      return serial(async () => {
        const record = findRecord(id);
        if (!record)
          throw new AppStoreError("not-found", "Aplicativo não encontrado.");
        const tokens = [
          record.published?.token,
          ...state.requests
            .filter((request) => request.appId === record.id)
            .map((request) => request.package?.token),
        ].filter(Boolean);
        state.apps = state.apps.filter((item) => item !== record);
        state.requests = state.requests.filter(
          (request) => request.appId !== record.id,
        );
        clearAppExtras(record.id);
        bump();
        await persist();
        for (const token of new Set(tokens)) await removePackageFiles(token);
        await recordAudit({ action: "app_removed", appId: record.id });
        return { ok: true };
      });
    },

    // ---- request workflow (developer panel) ------------------------------

    async submitRequest(parsed, actor, { kind = "publish", scope = "community", zipBytes = null, zipHash = null } = {}) {
      const manifest = parsed?.manifest;
      const files = parsed?.files;
      if (!manifest || !files || !files.size)
        throw new AppStoreError("invalid", "Pacote do app inválido.");
      if (!actorId(actor))
        throw new AppStoreError("forbidden", "Conta de desenvolvedor inválida.");
      return serial(async () => {
        const record = findRecord(manifest.id);
        const pending = pendingRequestFor(manifest.id);
        if (pending)
          throw new AppStoreError(
            "pending",
            "Já existe uma solicitação pendente para este aplicativo.",
          );
        if (kind === "publish") {
          if (record)
            throw new AppStoreError(
              "exists",
              "Já existe um aplicativo com este id. Envie uma atualização.",
            );
          const waiting = state.requests.filter(
            (request) =>
              request.status === "pending" &&
              request.kind === "publish" &&
              !findRecord(request.appId),
          ).length;
          if (state.apps.length + waiting >= maxApps)
            throw new AppStoreError(
              "limit",
              "Este servidor atingiu o limite de aplicativos.",
            );
        } else {
          if (!record || !record.published)
            throw new AppStoreError("not-found", "Aplicativo não encontrado.");
          if (String(record.ownerAccountId ?? "") !== actorId(actor))
            throw new AppStoreError(
              "forbidden",
              "Você só pode atualizar os seus próprios aplicativos.",
            );
          if (record.disabled)
            throw new AppStoreError(
              "disabled",
              "Este aplicativo está desativado ou com remoção pendente.",
            );
          if (state.moderation[record.id]?.kind === "permanent")
            throw new AppStoreError(
              "forbidden",
              "Este aplicativo está suspenso permanentemente.",
            );
        }
        const pendingByActor = state.requests.filter(
          (request) =>
            request.status === "pending" &&
            request.author?.id === actorId(actor),
        ).length;
        if (pendingByActor >= maxPendingPerAccount)
          throw new AppStoreError(
            "limit",
            "Você atingiu o limite de solicitações pendentes.",
          );
        const request = await createPendingRequest(parsed, actor, {
          kind,
          scope: kind === "update" ? record.scope : scope === "server" ? "server" : "community",
          zipBytes,
          zipHash,
          appSnapshot: record?.published
            ? manifestSnapshot(record.published.manifest)
            : null,
        });
        return viewRequest(request);
      });
    },

    async requestRemoval(appId, actor) {
      return serial(async () => {
        const record = findRecord(appId);
        if (!record || !record.published)
          throw new AppStoreError("not-found", "Aplicativo não encontrado.");
        if (!actorId(actor) || String(record.ownerAccountId ?? "") !== actorId(actor))
          throw new AppStoreError(
            "forbidden",
            "Você só pode pedir a remoção dos seus próprios aplicativos.",
          );
        if (pendingRequestFor(record.id))
          throw new AppStoreError(
            "pending",
            "Já existe uma solicitação pendente para este aplicativo.",
          );
        const at = now();
        const request = {
          id: ids(),
          appId: record.id,
          kind: "remove",
          scope: record.scope,
          status: "pending",
          package: null,
          appSnapshot: manifestSnapshot(record.published.manifest),
          author: {
            id: actorId(actor),
            name: actorName(actor),
            username: String(actor?.username ?? ""),
          },
          createdAt: at,
          decidedAt: null,
          decidedBy: null,
          reason: "",
        };
        state.requests.push(request);
        record.disabled = true;
        record.updatedAt = at;
        bump();
        try {
          await persist();
        } catch (error) {
          state.requests = state.requests.filter((item) => item !== request);
          record.disabled = false;
          throw error;
        }
        await recordAudit({
          action: "app_removal_requested",
          requestId: request.id,
          appId: record.id,
          version: record.published.manifest.version,
          actorId: actorId(actor),
          actorName: actorName(actor),
        });
        return { request: viewRequest(request), disabled: true };
      });
    },

    async cancelRequest(requestId, actor, { canManage = false } = {}) {
      return serial(async () => {
        const request = findRequest(requestId);
        if (!request || request.status !== "pending")
          throw new AppStoreError(
            "not-found",
            "Solicitação pendente não encontrada.",
          );
        if (!canManage && request.author?.id !== actorId(actor))
          throw new AppStoreError(
            "forbidden",
            "Você só pode cancelar as suas próprias solicitações.",
          );
        const at = now();
        const record = findRecord(request.appId);
        let reactivated = false;
        if (request.kind === "remove") {
          if (record?.disabled) {
            record.disabled = false;
            record.updatedAt = at;
            reactivated = true;
          }
        } else if (request.package?.token) {
          await removePackageFiles(request.package.token);
        }
        request.status = "cancelled";
        request.decidedAt = at;
        request.decidedBy = { id: actorId(actor), name: actorName(actor) };
        request.reason = "Cancelada pelo autor.";
        bump();
        await persist();
        await recordAudit({
          action: "app_request_cancelled",
          requestId: request.id,
          appId: request.appId,
          kind: request.kind,
          actorId: actorId(actor),
          actorName: actorName(actor),
        });
        return {
          request: viewRequest(request),
          reactivated,
          app: publicView(record),
        };
      });
    },

    async approveRequest(requestId, admin, note = "") {
      return serial(async () => {
        const request = findRequest(requestId);
        if (!request || request.status !== "pending")
          throw new AppStoreError(
            "not-found",
            "Solicitação pendente não encontrada.",
          );
        return applyApproveRequest(request, admin, note);
      });
    },

    async rejectRequest(requestId, admin, reason = "") {
      return serial(async () => {
        const request = findRequest(requestId);
        if (!request || request.status !== "pending")
          throw new AppStoreError(
            "not-found",
            "Solicitação pendente não encontrada.",
          );
        return applyRejectRequest(request, admin, reason);
      });
    },

    // ---- reviews, reports and moderation (developer panel) ----------------

    reviewsFor(appId, accountId = null) {
      const id = normalizeAppId(appId);
      const viewer = String(accountId ?? "").trim() || null;
      const reviews = reviewsForApp(id)
        .filter((review) => !review.hidden)
        .map((review) => reviewPublic(review, viewer));
      return {
        appId: id,
        rating: ratingSummary(id),
        reviews,
        myReview: viewer
          ? reviews.find((review) => review.mine) ?? null
          : null,
      };
    },

    async submitReview(appId, actor, input = {}) {
      const id = normalizeAppId(appId);
      const rating = Number(input.rating);
      if (!Number.isInteger(rating) || rating < 1 || rating > 5)
        throw new AppStoreError(
          "invalid",
          "Escolha uma nota de 1 a 5 estrelas.",
        );
      const comment = cleanMessage(input.comment, REVIEW_COMMENT_MAX);
      const accountId = actorId(actor);
      if (!accountId)
        throw new AppStoreError(
          "forbidden",
          "Entre com uma conta para avaliar.",
        );
      return serial(async () => {
        const at = now();
        let review = state.reviews.find(
          (item) => item.appId === id && item.accountId === accountId,
        );
        const updated = Boolean(review);
        if (!review) {
          review = {
            id: ids(),
            appId: id,
            accountId,
            hidden: false,
            createdAt: at,
          };
          state.reviews.push(review);
        }
        review.userName = String(actor?.username ?? "").slice(0, 64);
        review.displayName = actorName(actor);
        review.rating = rating;
        review.comment = comment;
        review.updatedAt = at;
        await persist();
        await recordAudit({
          action: updated ? "app_review_updated" : "app_reviewed",
          appId: id,
          rating,
          comment: comment ? comment.slice(0, 120) : "",
          actorId: accountId,
          actorName: actorName(actor),
        });
        return {
          review: reviewPublic(review, accountId),
          rating: ratingSummary(id),
          updated,
        };
      });
    },

    async reportApp(appId, actor, input = {}) {
      const id = normalizeAppId(appId);
      const reason = cleanMessage(input.reason, REPORT_REASON_MAX);
      if (reason.length < 2)
        throw new AppStoreError("invalid", "Descreva o motivo da denúncia.");
      const accountId = actorId(actor);
      if (!accountId)
        throw new AppStoreError(
          "forbidden",
          "Entre com uma conta para denunciar.",
        );
      return serial(async () => {
        const at = now();
        let report = state.reports.find(
          (item) =>
            item.appId === id &&
            item.accountId === accountId &&
            item.status === "open",
        );
        const updated = Boolean(report);
        if (!report) {
          report = {
            id: ids(),
            appId: id,
            accountId,
            userName: "",
            displayName: "",
            reason: "",
            status: "open",
            createdAt: at,
            updatedAt: at,
            resolvedAt: null,
            resolvedBy: null,
          };
          state.reports.push(report);
        }
        report.userName = String(actor?.username ?? "").slice(0, 64);
        report.displayName = actorName(actor);
        report.reason = reason;
        report.updatedAt = at;
        await persist();
        await recordAudit({
          action: updated ? "app_report_updated" : "app_reported",
          appId: id,
          reportId: report.id,
          reason,
          actorId: accountId,
          actorName: actorName(actor),
        });
        return { report: reportPublic(report), updated };
      });
    },

    async resolveReport(appId, reportId, admin, status = "resolved") {
      const id = normalizeAppId(appId);
      const cleanStatus = status === "dismissed" ? "dismissed" : "resolved";
      return serial(async () => {
        const report = state.reports.find(
          (item) =>
            item.id === String(reportId ?? "").trim() && item.appId === id,
        );
        if (!report)
          throw new AppStoreError("not-found", "Denúncia não encontrada.");
        if (report.status !== "open")
          throw new AppStoreError(
            "conflict",
            "Esta denúncia já foi analisada.",
          );
        const at = now();
        report.status = cleanStatus;
        report.resolvedAt = at;
        report.resolvedBy = { id: actorId(admin), name: actorName(admin) };
        report.updatedAt = at;
        await persist();
        await recordAudit({
          action:
            cleanStatus === "resolved"
              ? "app_report_resolved"
              : "app_report_dismissed",
          appId: id,
          reportId: report.id,
          actorId: actorId(admin),
          actorName: actorName(admin),
        });
        return { report: reportPublic(report) };
      });
    },

    async reportReview(appId, reviewId, actor, input = {}) {
      const id = normalizeAppId(appId);
      const cleanReviewId = String(reviewId ?? "").trim();
      const reason = cleanMessage(input.reason, MODERATION_REASON_MAX);
      if (reason.length < 2)
        throw new AppStoreError(
          "invalid",
          "Descreva o motivo da denúncia da avaliação.",
        );
      const reporterId = actorId(actor);
      if (!reporterId)
        throw new AppStoreError(
          "forbidden",
          "Entre com uma conta para denunciar uma avaliação.",
        );
      return serial(async () => {
        const review = state.reviews.find(
          (item) => item.id === cleanReviewId && item.appId === id,
        );
        if (!review || review.hidden)
          throw new AppStoreError("not-found", "Avaliação não encontrada.");
        const at = now();
        let report = state.reviewReports.find(
          (item) =>
            item.reviewId === cleanReviewId &&
            item.reporterId === reporterId &&
            item.status === "open",
        );
        const updated = Boolean(report);
        if (!report) {
          report = {
            id: ids(),
            appId: id,
            reviewId: cleanReviewId,
            reporterId,
            reporterName: "",
            reporterUsername: "",
            reason: "",
            status: "open",
            createdAt: at,
            updatedAt: at,
            resolvedAt: null,
            resolvedBy: null,
          };
          state.reviewReports.push(report);
        }
        report.reporterName = actorName(actor);
        report.reporterUsername = String(actor?.username ?? "").slice(0, 64);
        report.reason = reason;
        report.updatedAt = at;
        await persist();
        await recordAudit({
          action: updated
            ? "app_review_report_updated"
            : "app_review_reported",
          appId: id,
          reviewId: cleanReviewId,
          reportId: report.id,
          reason,
          actorId: reporterId,
          actorName: actorName(actor),
        });
        return { report: reviewReportPublic(report), updated };
      });
    },

    async resolveReviewReport(
      appId,
      reportId,
      admin,
      { status = "resolved", hideReview = false } = {},
    ) {
      const id = normalizeAppId(appId);
      const cleanStatus = status === "dismissed" ? "dismissed" : "resolved";
      return serial(async () => {
        const report = state.reviewReports.find(
          (item) =>
            item.id === String(reportId ?? "").trim() && item.appId === id,
        );
        if (!report)
          throw new AppStoreError(
            "not-found",
            "Denúncia de avaliação não encontrada.",
          );
        if (report.status !== "open")
          throw new AppStoreError(
            "conflict",
            "Esta denúncia de avaliação já foi analisada.",
          );
        const at = now();
        const actor = { id: actorId(admin), name: actorName(admin) };
        let review = state.reviews.find(
          (item) => item.id === report.reviewId && item.appId === id,
        );
        if (hideReview) {
          if (!review)
            throw new AppStoreError("not-found", "Avaliação não encontrada.");
          review.hidden = true;
          review.hiddenAt = at;
          review.hiddenBy = actor;
          review.updatedAt = at;
          for (const item of state.reviewReports) {
            if (
              item.appId === id &&
              item.reviewId === review.id &&
              item.status === "open"
            ) {
              item.status = cleanStatus;
              item.resolvedAt = at;
              item.resolvedBy = actor;
              item.updatedAt = at;
            }
          }
        } else {
          report.status = cleanStatus;
          report.resolvedAt = at;
          report.resolvedBy = actor;
          report.updatedAt = at;
        }
        await persist();
        if (hideReview)
          await recordAudit({
            action: "app_review_hidden",
            appId: id,
            reviewId: report.reviewId,
            reportId: report.id,
            actorId: actor.id,
            actorName: actor.name,
          });
        await recordAudit({
          action:
            cleanStatus === "resolved"
              ? "app_review_report_resolved"
              : "app_review_report_dismissed",
          appId: id,
          reviewId: report.reviewId,
          reportId: report.id,
          hidden: Boolean(hideReview),
          actorId: actor.id,
          actorName: actor.name,
        });
        return {
          report: reviewReportPublic(report),
          review: review ? reviewPublic(review) : null,
          hidden: Boolean(hideReview),
        };
      });
    },

    adminApps() {
      const entries = [];
      for (const app of BUILTIN_APPS) {
        const moderation = moderationFor(app.id);
        entries.push({
          id: app.id,
          name: app.name,
          description: "",
          version: app.version,
          icon: app.icon ?? "🧩",
          color: "#c7f277",
          source: "builtin",
          scope: "server",
          author: "Vértice",
          ownerName: "Vértice",
          rating: ratingSummary(app.id),
          reviews: reviewsForApp(app.id).map((review) => reviewPublic(review)),
          reports: reportsForApp(app.id).map(reportPublic),
          reviewReports: state.reviewReports
            .filter((report) => report.appId === app.id)
            .sort(
              (a, b) =>
                Number(b.createdAt || 0) - Number(a.createdAt || 0),
            )
            .map(reviewReportPublic),
          moderation,
          suspended: Boolean(moderation),
          suspendedPermanently: moderation?.kind === "permanent",
          changeRequested: moderation?.kind === "change_request",
          status: moderation ? "suspended" : "active",
          disabled: false,
          createdAt: null,
          updatedAt: null,
        });
      }
      for (const record of state.apps) {
        if (!record.published) continue;
        const manifest = record.published.manifest;
        const moderation = moderationFor(record.id);
        entries.push({
          id: record.id,
          name: manifest.name,
          description: manifest.description ?? "",
          version: manifest.version,
          icon: manifest.icon,
          color: manifest.color,
          source: record.scope === "server" ? "server" : "community",
          scope: record.scope,
          author: record.published.author?.name ?? record.ownerName ?? "",
          ownerName: record.ownerName ?? "",
          rating: ratingSummary(record.id),
          reviews: reviewsForApp(record.id).map((review) => reviewPublic(review)),
          reports: reportsForApp(record.id).map(reportPublic),
          reviewReports: state.reviewReports
            .filter((report) => report.appId === record.id)
            .sort(
              (a, b) =>
                Number(b.createdAt || 0) - Number(a.createdAt || 0),
            )
            .map(reviewReportPublic),
          moderation,
          suspended: Boolean(moderation),
          suspendedPermanently: moderation?.kind === "permanent",
          changeRequested: moderation?.kind === "change_request",
          status: moderation
            ? "suspended"
            : record.disabled
              ? "disabled"
              : "active",
          disabled: Boolean(record.disabled),
          createdAt: record.createdAt ?? null,
          updatedAt: record.updatedAt ?? null,
        });
      }
      return entries.sort((a, b) => a.name.localeCompare(b.name));
    },

    async suspendApp(
      appId,
      admin,
      { kind = "change_request", reason = "" } = {},
    ) {
      const id = normalizeAppId(appId);
      if (!isKnownApp(id))
        throw new AppStoreError("not-found", "Aplicativo não encontrado.");
      if (kind !== "change_request" && kind !== "permanent")
        throw new AppStoreError("invalid", "Tipo de suspensão inválido.");
      const textReason = cleanMessage(reason, MODERATION_REASON_MAX);
      if (kind === "change_request" && textReason.length < 2)
        throw new AppStoreError(
          "invalid",
          "Descreva a alteração solicitada antes de suspender.",
        );
      return serial(async () => {
        const at = now();
        const actor = { id: actorId(admin), name: actorName(admin) };
        const finalReason =
          textReason ||
          (kind === "permanent"
            ? "Suspensão permanente."
            : "Alteração solicitada.");
        const target = findRecord(id);
        const builtin = findBuiltinApp(id);
        const moderation = {
          appId: id,
          kind,
          reason: finalReason,
          at,
          by: actor,
        };
        state.moderation[id] = moderation;
        bump();
        await persist();
        await recordAudit({
          action: "app_suspended",
          appId: id,
          name: target?.published?.manifest?.name ?? builtin?.name ?? id,
          version: target?.published?.manifest?.version ?? builtin?.version ?? null,
          mode: kind,
          reason: finalReason,
          actorId: actor.id,
          actorName: actor.name,
        });
        return { appId: id, moderation: moderationFor(id) };
      });
    },

    async reactivateApp(appId, admin, note = "") {
      const id = normalizeAppId(appId);
      return serial(async () => {
        const previous = state.moderation[id];
        if (!previous)
          throw new AppStoreError(
            "not-suspended",
            "Este aplicativo não está suspenso.",
          );
        const at = now();
        const actor = { id: actorId(admin), name: actorName(admin) };
        delete state.moderation[id];
        bump();
        await persist();
        await recordAudit({
          action: "app_reactivated",
          appId: id,
          reason: cleanMessage(note, 300) || "Aplicativo reativado.",
          previousMode: previous.kind,
          actorId: actor.id,
          actorName: actor.name,
        });
        return { appId: id, moderation: null, reactivated: true };
      });
    },

    appsForAccount(accountId) {
      const id = String(accountId ?? "").trim();
      return state.apps
        .filter((record) => record.ownerAccountId === id)
        .map((record) => viewApp(record, id))
        .sort((a, b) => a.name.localeCompare(b.name));
    },

    allApps() {
      return state.apps
        .map(viewApp)
        .sort((a, b) => a.name.localeCompare(b.name));
    },

    requestsForAccount(accountId) {
      const id = String(accountId ?? "").trim();
      return state.requests
        .filter((request) => request.author?.id === id)
        .sort((a, b) => Number(b.createdAt) - Number(a.createdAt))
        .map(viewRequest);
    },

    allRequests({ status = null } = {}) {
      return state.requests
        .filter((request) => !status || request.status === status)
        .sort((a, b) => Number(b.createdAt) - Number(a.createdAt))
        .map(viewRequest);
    },

    getRequest(requestId) {
      const request = findRequest(requestId);
      if (!request) return null;
      return viewRequest(request);
    },

    async openRequestFile(requestId, rawPath) {
      const request = findRequest(requestId);
      const pkg = request?.package;
      if (!pkg) return null;
      const path = safeAppPath(rawPath);
      if (!path || !pkg.files?.includes(path)) return null;
      const root = join(filesRoot, pkg.token);
      const destination = join(root, ...path.split("/"));
      const inside = relative(root, destination);
      if (!inside || inside.startsWith("..") || isAbsolute(inside)) return null;
      try {
        const bytes = await readFile(destination);
        return {
          bytes,
          mime: appFileMime(path) ?? "application/octet-stream",
          size: bytes.length,
        };
      } catch {
        return null;
      }
    },

    async openRequestZip(requestId) {
      const request = findRequest(requestId);
      const pkg = request?.package;
      if (!pkg) return null;
      try {
        const bytes = await readFile(join(filesRoot, pkg.token, "package.zip"));
        return {
          bytes,
          filename: `${request.appId}-${pkg.manifest.version}.zip`,
          request: viewRequest(request),
        };
      } catch {
        return null;
      }
    },

    openFile: async function openFile(id, token, rawPath) {
      const record = findRecord(id);
      const pkg = record?.published;
      if (!record || record.disabled || isSuspended(record.id) || !pkg)
        return null;
      if (String(token ?? "") !== pkg.token) return null;
      const path = safeAppPath(rawPath);
      if (!path || !pkg.files?.includes(path)) return null;
      const root = join(filesRoot, pkg.token);
      const destination = join(root, ...path.split("/"));
      const inside = relative(root, destination);
      if (!inside || inside.startsWith("..") || isAbsolute(inside)) return null;
      try {
        const bytes = await readFile(destination);
        return {
          bytes,
          mime: appFileMime(path) ?? "application/octet-stream",
          size: bytes.length,
        };
      } catch {
        return null;
      }
    },
  };
}
