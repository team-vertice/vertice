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
import { BUILTIN_APPS } from "../../shared/apps.js";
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
});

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
      return {
        version: 2,
        revision: Number(parsed.revision) || 0,
        apps: parsed.apps,
        requests: parsed.requests,
      };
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

export function publicApp(record) {
  if (!record || record.disabled || !record.published) return null;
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
    apps: [
      ...BUILTIN_APPS.map((app) => ({
        ...app,
        description: "",
        source: "builtin",
        scope: "server",
      })),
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
    };
  }

  function viewApp(record) {
    const pending = pendingRequestFor(record.id);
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
      app: publicApp(target),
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
    request.status = "approved";
    request.decidedAt = at;
    request.decidedBy = { id: actorId(admin), name: actorName(admin) };
    request.reason = String(note ?? "").trim().slice(0, 300);
    bump();
    await persist();
    for (const token of cleanup) await removePackageFiles(token);
    resultApp = publicApp(target);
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
    });
    return { action, app: resultApp, removed: false, request: viewRequest(request) };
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
      app: publicApp(record),
    };
  }

  return {
    get revision() {
      return revision();
    },

    publicCatalog() {
      const apps = state.apps
        .map(publicApp)
        .filter(Boolean)
        .sort((a, b) => a.name.localeCompare(b.name));
      return { revision: revision(), apps };
    },

    findPublic(id) {
      return publicApp(findRecord(id));
    },

    findPublished(id) {
      const record = findRecord(id);
      return record?.published?.manifest ?? null;
    },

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
          app: publicApp(record),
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
            status: record.disabled ? "disabled" : "approved",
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
        return { app: publicApp(record), disabled: record.disabled };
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
          app: publicApp(record),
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

    appsForAccount(accountId) {
      const id = String(accountId ?? "").trim();
      return state.apps
        .filter((record) => record.ownerAccountId === id)
        .map(viewApp)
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
      if (!record || record.disabled || !pkg) return null;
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
