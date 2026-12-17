// Curated catalog shipped by the build provider.
//
// It is deliberately read-only: official themes are not edited by the chat
// server admin nor by users. A deployment can point the client at another
// official catalog later, but the server always has this small baseline so the
// feature works offline and in local mode.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const DEFAULT_FILE = fileURLToPath(new URL("./official.json", import.meta.url));

function normalizeTheme(theme) {
  if (!theme?.id || !theme?.name) return null;
  return {
    id: String(theme.id),
    name: String(theme.name).slice(0, 64),
    origin: "official",
    revision: Number(theme.revision) || 1,
    background: theme.background ?? { kind: "solid", color: "#101312" },
    overlay: Math.max(0, Math.min(80, Number(theme.overlay) || 0)),
    blur: Math.max(0, Math.min(24, Number(theme.blur) || 0)),
    fit: theme.fit === "contain" ? "contain" : "cover",
    position: String(theme.position ?? "center").slice(0, 24),
    palette: theme.palette ?? {},
    soundPackId: theme.soundPackId ?? null,
    soundOverrides: theme.soundOverrides ?? {},
  };
}

function normalizePack(pack) {
  if (!pack?.id || !pack?.name) return null;
  return {
    id: String(pack.id),
    name: String(pack.name).slice(0, 64),
    origin: "official",
    revision: Number(pack.revision) || 1,
    slots: pack.slots ?? {},
  };
}

export function createOfficialThemes({ file = DEFAULT_FILE } = {}) {
  let data;
  try {
    data = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    data = { revision: 0, themes: [], packs: [] };
  }
  const themes = (Array.isArray(data.themes) ? data.themes : [])
    .map(normalizeTheme)
    .filter(Boolean);
  const packs = (Array.isArray(data.packs) ? data.packs : [])
    .map(normalizePack)
    .filter(Boolean);
  const revision = Number(data.revision) || 1;

  return {
    revision,
    catalog() {
      return JSON.parse(JSON.stringify({ version: 1, revision, themes, packs }));
    },
    /** No binary assets in the baseline catalog. */
    async openAsset() {
      return null;
    },
  };
}
