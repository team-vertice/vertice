// Persistent community app catalog. Packages are validated by package.js and
// stored outside the client bundle: catalog.json plus the files of each
// package version under files/<token>/.
import { randomUUID } from "node:crypto";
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

const emptyCatalog = () => ({ version: 1, revision: 0, apps: [] });

function readCatalog(file) {
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8"));
    return {
      version: 1,
      revision: Number(parsed?.revision) || 0,
      apps: Array.isArray(parsed?.apps) ? parsed.apps : [],
    };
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

function pendingView(record) {
  const pkg = record?.pending;
  if (!pkg) return null;
  return {
    id: record.id,
    name: pkg.manifest.name,
    description: pkg.manifest.description,
    version: pkg.manifest.version,
    icon: pkg.manifest.icon,
    color: pkg.manifest.color,
    minPlayers: pkg.manifest.minPlayers,
    maxPlayers: pkg.manifest.maxPlayers,
    permissions: pkg.manifest.permissions,
    author: pkg.author?.name ?? "",
    submittedAt: pkg.submittedAt ?? null,
    publishedVersion: record.published?.manifest?.version ?? null,
    disabled: Boolean(record.disabled),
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
    source: "community",
    author: pkg.author?.name ?? "",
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
      })),
      ...(publicList.apps ?? []),
    ],
  };
}

export function createAppStore({
  folder,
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

  async function removePackageFiles(token) {
    if (!token) return;
    try {
      await rm(join(filesRoot, String(token)), { recursive: true, force: true });
    } catch {
      /* cleanup is best effort; the catalog already stopped referencing it */
    }
  }

  async function writePackageFiles(token, files) {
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
    } catch (error) {
      await removePackageFiles(token);
      throw error;
    }
  }

  const findRecord = (id) => state.apps.find((record) => record.id === id) ?? null;

  function bump() {
    state.revision = (Number(state.revision) || 0) + 1;
  }

  const revision = () => Number(state.revision) || 0;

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
      return publicApp(findRecord(String(id ?? "").trim()));
    },

    async submit(parsed, actor, { autoApprove = false } = {}) {
      const manifest = parsed?.manifest;
      const files = parsed?.files;
      if (!manifest || !files || !files.size)
        throw new AppStoreError("invalid", "Pacote do app inválido.");
      return serial(async () => {
        const record = findRecord(manifest.id);
        if (!autoApprove) {
          if (
            record?.pending &&
            record.pending.author?.id !== String(actor?.id ?? "")
          )
            throw new AppStoreError(
              "pending",
              "Já existe um envio aguardando aprovação para este aplicativo.",
            );
          const waiting = state.apps.filter(
            (item) =>
              item.id !== manifest.id &&
              item.pending &&
              item.pending.author?.id === String(actor?.id ?? ""),
          ).length;
          if (waiting >= maxPendingPerAccount)
            throw new AppStoreError(
              "limit",
              "Você atingiu o limite de aplicativos aguardando aprovação.",
            );
        }
        if (!record && state.apps.length >= maxApps)
          throw new AppStoreError(
            "limit",
            "Este servidor atingiu o limite de aplicativos.",
          );

        const token = ids();
        await writePackageFiles(token, files);
        const at = now();
        const pkg = {
          token,
          manifest,
          files: [...files.keys()],
          author: {
            id: String(actor?.id ?? ""),
            name: String(actor?.name ?? "").trim() || "Comunidade",
          },
          submittedAt: at,
          ...(autoApprove
            ? {
                approvedAt: at,
                approvedBy: {
                  id: String(actor?.id ?? ""),
                  name: String(actor?.name ?? "").trim() || "Moderação",
                },
              }
            : {}),
        };

        const cleanup = [];
        let target = record;
        try {
          if (autoApprove) {
            if (target) {
              if (target.published) cleanup.push(target.published.token);
              if (target.pending) cleanup.push(target.pending.token);
              target.published = pkg;
              target.pending = null;
              target.disabled = false;
              target.updatedAt = at;
            } else {
              target = {
                id: manifest.id,
                disabled: false,
                createdAt: at,
                updatedAt: at,
                published: pkg,
                pending: null,
              };
              state.apps.push(target);
            }
          } else if (target) {
            if (target.pending) cleanup.push(target.pending.token);
            target.pending = pkg;
            target.updatedAt = at;
          } else {
            target = {
              id: manifest.id,
              disabled: false,
              createdAt: at,
              updatedAt: at,
              published: null,
              pending: pkg,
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
        return {
          status: autoApprove ? "approved" : "pending",
          app: publicApp(target),
          pending: pendingView(target),
        };
      });
    },

    submissionsFor(actor, canManage = false) {
      const actorId = String(actor?.id ?? "");
      const pending = state.apps
        .filter(
          (record) =>
            record.pending &&
            (canManage || record.pending.author?.id === actorId),
        )
        .map(pendingView)
        .sort((a, b) => Number(b.submittedAt ?? 0) - Number(a.submittedAt ?? 0));
      if (!canManage) return { pending, managed: [] };
      const managed = [...state.apps]
        .map((record) => {
          const source = record.published ?? record.pending;
          return {
            id: record.id,
            name: source?.manifest?.name ?? record.id,
            version: source?.manifest?.version ?? null,
            icon: source?.manifest?.icon ?? "🧩",
            color: source?.manifest?.color ?? "#c7f277",
            author:
              record.published?.author?.name ??
              record.pending?.author?.name ??
              "",
            disabled: Boolean(record.disabled),
            status: record.published
              ? record.disabled
                ? "disabled"
                : "approved"
              : "pending",
            publishedVersion: record.published?.manifest?.version ?? null,
            pendingVersion: record.pending?.manifest?.version ?? null,
            updatedAt: record.updatedAt ?? record.createdAt ?? null,
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name));
      return { pending, managed };
    },

    async approve(id, actor) {
      return serial(async () => {
        const record = findRecord(String(id ?? "").trim());
        if (!record?.pending)
          throw new AppStoreError(
            "not-found",
            "Nenhum envio pendente para este aplicativo.",
          );
        const oldToken = record.published?.token ?? null;
        const pkg = record.pending;
        const at = now();
        pkg.approvedAt = at;
        pkg.approvedBy = {
          id: String(actor?.id ?? ""),
          name: String(actor?.name ?? "").trim() || "Moderação",
        };
        record.published = pkg;
        record.pending = null;
        record.disabled = false;
        record.updatedAt = at;
        bump();
        await persist();
        await removePackageFiles(oldToken);
        return { app: publicApp(record) };
      });
    },

    async reject(id) {
      return serial(async () => {
        const record = findRecord(String(id ?? "").trim());
        if (!record?.pending)
          throw new AppStoreError(
            "not-found",
            "Nenhum envio pendente para este aplicativo.",
          );
        const token = record.pending.token;
        record.pending = null;
        let removed = false;
        if (!record.published) {
          state.apps = state.apps.filter((item) => item !== record);
          removed = true;
        } else {
          record.updatedAt = now();
        }
        bump();
        await persist();
        await removePackageFiles(token);
        return { removed };
      });
    },

    async setDisabled(id, disabled) {
      return serial(async () => {
        const record = findRecord(String(id ?? "").trim());
        if (!record?.published)
          throw new AppStoreError("not-found", "Aplicativo não encontrado.");
        record.disabled = Boolean(disabled);
        record.updatedAt = now();
        bump();
        await persist();
        return { app: publicApp(record), disabled: record.disabled };
      });
    },

    async remove(id) {
      return serial(async () => {
        const record = findRecord(String(id ?? "").trim());
        if (!record)
          throw new AppStoreError("not-found", "Aplicativo não encontrado.");
        const tokens = [record.published?.token, record.pending?.token].filter(
          Boolean,
        );
        state.apps = state.apps.filter((item) => item !== record);
        bump();
        await persist();
        for (const token of tokens) await removePackageFiles(token);
        return { ok: true };
      });
    },

    async openFile(id, token, rawPath) {
      const record = findRecord(String(id ?? "").trim());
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
