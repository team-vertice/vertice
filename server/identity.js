// Identity of this server: the name and image people see before they sign in.
// They live next to the other data (the icon reuses the avatar storage), so a
// container update keeps them. The public endpoint only exposes these two
// fields; the panel is what can change them.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { sanitizeUpload } from "./uploads/sanitize.js";

const FILE = "identidade.json";
const NAME_LIMIT = 48;
const ICON_PATH = /^\/avatar\/[0-9a-f-]{36}\.(png|jpg|jpeg|gif|webp)$/i;
const ICON_EXT = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
};

export class IdentityError extends Error {
  constructor(message, code = "invalid") {
    super(message);
    this.code = code;
  }
}

function cleanName(value) {
  return String(value ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .trim()
    .slice(0, NAME_LIMIT);
}

/**
 * @param {object} options
 * @param {string} options.folder data folder (the same one used by chat/admin)
 * @param {object|null} [options.avatarStorage] disk or S3 storage
 */
export function createServerIdentity({ folder, avatarStorage = null }) {
  const file = join(folder, FILE);
  let current = { name: "", icon: "" };

  try {
    const raw = JSON.parse(readFileSync(file, "utf8"));
    current = {
      name: cleanName(raw?.name),
      icon: ICON_PATH.test(String(raw?.icon ?? "")) ? raw.icon : "",
    };
  } catch {
    /* first run or an unreadable file: start empty */
  }

  const persist = () => {
    mkdirSync(folder, { recursive: true });
    writeFileSync(`${file}.tmp`, `${JSON.stringify(current, null, 2)}\n`);
    renameSync(`${file}.tmp`, file);
  };

  const info = () => ({ name: current.name, icon: current.icon || null });

  const removeFile = async (icon) => {
    const match = /^\/avatar\/([0-9a-f-]{36})\./i.exec(String(icon ?? ""));
    if (match && avatarStorage) await avatarStorage.delete(match[1]).catch(() => undefined);
  };

  return {
    get: info,

    setName(value) {
      current.name = cleanName(value);
      persist();
      return info();
    },

    async saveIcon({ stream, mime, declaredSize = undefined, maxMb = 5 }) {
      if (!avatarStorage)
        throw new IdentityError("Armazenamento de imagens indisponível.", "storage");
      const ext =
        ICON_EXT[
          String(mime ?? "")
            .split(";")[0]
            .trim()
            .toLowerCase()
        ];
      if (!ext)
        throw new IdentityError(
          "Envie uma imagem PNG, JPG, GIF ou WebP.",
          "formato",
        );
      const limit = Math.max(1, Number(maxMb) || 5) * 1024 * 1024;
      let saved;
      try {
        const cleaned = await sanitizeUpload(stream, {
          mime,
          byteLimit: limit,
        });
        saved = await avatarStorage.save(cleaned.stream, limit, cleaned.size);
      } catch (error) {
        if (error?.constructor?.name === "FileTooLarge")
          throw new IdentityError(
            `Imagem maior que ${Math.round(limit / 1024 / 1024)} MB.`,
            "tamanho",
          );
        throw error;
      }
      const previous = current.icon;
      current.icon = `/avatar/${saved.id}.${ext}`;
      persist();
      if (previous) await removeFile(previous);
      return info();
    },

    async removeIcon() {
      const previous = current.icon;
      current.icon = "";
      persist();
      if (previous) await removeFile(previous);
      return info();
    },
  };
}
