// Central registry of account links: where the official account was linked,
// with which local handle and when. It is intentionally a small file: the
// official server owns it, links are low-volume and the JSON is easy to back up.
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const FILE = "central-links.json";
const MAX_LINKS = 5000;

function cleanUrl(value) {
  try {
    const url = new URL(String(value ?? ""));
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function createCentralLinks({ folder, now = Date.now } = {}) {
  if (!folder) throw new Error("createCentralLinks needs a data folder.");
  mkdirSync(folder, { recursive: true });
  const file = join(folder, FILE);
  let links = [];
  try {
    if (existsSync(file)) {
      const parsed = JSON.parse(readFileSync(file, "utf8"));
      if (Array.isArray(parsed?.links))
        links = parsed.links.filter(
          (item) => item && typeof item.id === "string",
        );
    }
  } catch {
    links = [];
  }

  function save() {
    writeFileSync(`${file}.tmp`, JSON.stringify({ version: 1, links }, null, 2), {
      mode: 0o600,
    });
    renameSync(`${file}.tmp`, file);
  }

  return {
    list(accountId) {
      return links
        .filter((item) => item.account_id === String(accountId))
        .sort((a, b) => Number(b.linked_at) - Number(a.linked_at));
    },

    add(accountId, { serverId, serverUrl, handle, serverName = null }) {
      const id = String(serverId ?? "").trim();
      const url = cleanUrl(serverUrl);
      if (!id || !url) throw new Error("Invalid server link.");
      const existing = links.find(
        (item) => item.account_id === String(accountId) && item.server_id === id,
      );
      if (existing) {
        existing.server_url = url;
        existing.handle = String(handle ?? "").slice(0, 64);
        existing.server_name = serverName
          ? String(serverName).slice(0, 80)
          : existing.server_name;
        existing.last_seen_at = now();
        existing.unlinked_at = null;
        save();
        return existing;
      }
      if (links.length >= MAX_LINKS) throw new Error("Too many account links.");
      const item = {
        id: randomUUID(),
        account_id: String(accountId),
        server_id: id,
        server_url: url,
        server_name: serverName ? String(serverName).slice(0, 80) : null,
        handle: String(handle ?? "").slice(0, 64),
        linked_at: now(),
        last_seen_at: now(),
        unlinked_at: null,
      };
      links.push(item);
      save();
      return item;
    },

    remove(accountId, id) {
      const index = links.findIndex(
        (item) => item.id === id && item.account_id === String(accountId),
      );
      if (index < 0) return false;
      links.splice(index, 1);
      save();
      return true;
    },
  };
}
