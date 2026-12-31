import { BUILTIN_APPS, type BuiltinApp } from "@shared/apps.js";
import type { AppCatalogItem } from "@/types/signaling";

export type AppSource =
  | "builtin"
  | "server"
  | "community"
  | "official-server"
  | "official-community";

export interface AppCatalogEntry extends BuiltinApp {
  accent: string;
  source: AppSource;
  scope?: "server" | "community";
  titleKey?: string;
  descriptionKey?: string;
  playersKey?: string;
  description?: string;
  author?: string;
  rating?: { average: number; count: number };
}

type Translate = (key: string, options?: Record<string, unknown>) => string;

function tr(t: unknown): Translate {
  return t as Translate;
}

const VISUALS: Record<string, { accent: string }> = {
  quiz: { accent: "#c7f277" },
  tictactoe: { accent: "#f0c674" },
  ourtuber: { accent: "#ff6b6b" },
};

export const APP_CATALOG: AppCatalogEntry[] = BUILTIN_APPS.map((app) => ({
  ...app,
  accent: VISUALS[app.id]?.accent ?? "var(--lime)",
  source: "builtin",
  scope: "server",
  titleKey: `apps.catalog.${app.id}.name`,
  descriptionKey: `apps.catalog.${app.id}.description`,
  playersKey: `apps.catalog.${app.id}.players`,
}));

function entryFromItem(
  item: AppCatalogItem,
  source: AppSource,
): AppCatalogEntry | null {
  if (!item || typeof item.id !== "string" || !item.id.trim()) return null;
  if (source === "builtin" || source === "server") {
    if (APP_CATALOG.some((builtin) => builtin.id === item.id)) return null;
  }
  if (typeof item.entry !== "string" || !item.entry.trim()) return null;
  return {
    id: item.id,
    name: String(item.name ?? item.id),
    description: String(item.description ?? ""),
    version: String(item.version ?? "1.0.0"),
    entry: item.entry,
    icon: String(item.icon || "🧩"),
    minPlayers: Number(item.minPlayers) || 1,
    maxPlayers: Number(item.maxPlayers) || 16,
    permissions: Array.isArray(item.permissions) ? item.permissions : [],
    accent: String(item.color || "var(--lime)"),
    source,
    scope:
      item.scope ??
      (source === "server" ||
      source === "builtin" ||
      source === "official-server"
        ? "server"
        : "community"),
    author: item.author ? String(item.author) : "",
    ...(item.rating
      ? {
          rating: {
            average: Number(item.rating.average) || 0,
            count: Number(item.rating.count) || 0,
          },
        }
      : {}),
  };
}

/** Built-in apps plus the server's own approved apps (both scopes). */
export function buildCatalog(
  items: AppCatalogItem[] = [],
  hiddenBuiltins: string[] = [],
): AppCatalogEntry[] {
  const remoteBuiltins = items.filter((item) => item?.source === "builtin");
  const hidden = new Set(hiddenBuiltins.map(String));
  const local = items
    .filter((item) => item?.source !== "builtin")
    .map((item) => {
      const source: AppSource =
        item.source === "server" || item.scope === "server"
          ? "server"
          : "community";
      return entryFromItem(item, source);
    })
    .filter((entry): entry is AppCatalogEntry => Boolean(entry))
    .sort((a, b) => a.name.localeCompare(b.name));
  const builtins = APP_CATALOG.filter((app) => !hidden.has(app.id)).map(
    (app) => {
      const remote = remoteBuiltins.find((item) => item.id === app.id);
      if (!remote?.rating) return app;
      return {
        ...app,
        rating: {
          average: Number(remote.rating.average) || 0,
          count: Number(remote.rating.count) || 0,
        },
      };
    },
  );
  return [...builtins, ...local];
}

/** Recently used apps returned by the server, in usage order. */
export function buildRecentCatalog(
  items: AppCatalogItem[] = [],
): AppCatalogEntry[] {
  const entries: AppCatalogEntry[] = [];
  for (const item of items) {
    if (!item || typeof item.id !== "string" || !item.id.trim()) continue;
    const source: AppSource =
      item.source === "builtin"
        ? "builtin"
        : item.source === "server"
          ? "server"
          : item.source === "community"
            ? "community"
            : item.source === "official-server"
              ? "official-server"
              : item.source === "official-community"
                ? "official-community"
                : item.scope === "server"
                  ? "server"
                  : "community";
    if (source === "builtin") {
      const base = APP_CATALOG.find((app) => app.id === item.id);
      if (base) {
        entries.push({
          ...base,
          ...(item.rating
            ? {
                rating: {
                  average: Number(item.rating.average) || 0,
                  count: Number(item.rating.count) || 0,
                },
              }
            : {}),
        });
        continue;
      }
    }
    const entry = entryFromItem(item, source);
    if (entry) entries.push(entry);
  }
  return entries;
}

/** Official provider catalogs: two read-only sections, hidden on the official server. */
export function buildOfficialCatalog(
  serverItems: AppCatalogItem[] = [],
  communityItems: AppCatalogItem[] = [],
): AppCatalogEntry[] {
  const server = serverItems
    .map((item) => entryFromItem(item, "official-server"))
    .filter((entry): entry is AppCatalogEntry => Boolean(entry));
  const community = communityItems
    .map((item) => entryFromItem(item, "official-community"))
    .filter((entry): entry is AppCatalogEntry => Boolean(entry));
  return [...server, ...community];
}

export function appById(
  id: string,
  catalog: AppCatalogEntry[] = APP_CATALOG,
): AppCatalogEntry | null {
  return catalog.find((app) => app.id === id) ?? null;
}

export function findCatalogApp(
  id: string,
  catalog: AppCatalogEntry[] = APP_CATALOG,
  officialCatalog: AppCatalogEntry[] = [],
): AppCatalogEntry | null {
  return appById(id, catalog) ?? appById(id, officialCatalog);
}

export function appTitle(app: AppCatalogEntry, translate: unknown): string {
  const t = tr(translate);
  return app.source === "builtin" && app.titleKey ? t(app.titleKey) : app.name;
}

export function appDescription(
  app: AppCatalogEntry,
  translate: unknown,
): string {
  const t = tr(translate);
  if (app.source === "builtin" && app.descriptionKey)
    return t(app.descriptionKey);
  return app.description ?? "";
}

export function appPlayers(app: AppCatalogEntry, translate: unknown): string {
  const t = tr(translate);
  if (app.source === "builtin" && app.playersKey) return t(app.playersKey);
  return t("apps.catalog.playersRange", {
    min: app.minPlayers,
    max: app.maxPlayers,
  });
}

export function appEntryUrl(app: Pick<BuiltinApp, "entry">): string {
  try {
    return new URL(app.entry, document.baseURI).href;
  } catch {
    return `./${app.entry}`;
  }
}
