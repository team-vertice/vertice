// Desktop app installers hosted by the server itself. The panel
// administrative sends and deletes; anyone downloads by / downloader/<id>/<name>.
//
// Two swappable pieces: the `armazenamento` (where the file lives: disk or
// MinIO — the same chat interface) and `catalogo` (the list of what exists:
// database or archive JSON). Only with `pasta`, use disk and JSON.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { Transform } from "node:stream";
import { FileTooLarge, createDiskStorage } from "../chat/storage.js";

const SYSTEMS = ["windows", "linux", "macos", "android"];
const ORDER = new Map(SYSTEMS.map((s, i) => [s, i]));
const EXTENSION = /\.(exe|msi|deb|rpm|appimage|dmg|pkg|zip|tar\.gz|blockmap|apk)$/i;
const VERSION = /^\d+\.\d+\.\d+(?:[-+][\w.]+)?$/;

export class InstallerError extends Error {
  constructor(code, message) {
    super(message);
    this.codigo = code;
  }
}
const invalid = (message) => new InstallerError("invalido", message);

function parts(version) {
  return /^(\d+)\.(\d+)\.(\d+)/.exec(version)?.slice(1).map(Number) ?? [0, 0, 0];
}
export const compareVersions = (a, b) => {
  const x = parts(a);
  const y = parts(b);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
};

/**
 * Just the file name: the browser sends entire paths (C:\folder\x.exe).
 */
function cleanName(raw) {
  const name = basename(String(raw ?? "").replace(/\\/g, "/")).trim();
  if (!name || name.startsWith(".") || !/^[\w .()+@-]+$/.test(name) || !EXTENSION.test(name))
    throw invalid("Nome de arquivo inválido: use .exe, .msi, .deb, .rpm, .AppImage, .dmg, .pkg, .zip, .tar.gz, .blockmap ou .apk.");
  return name;
}

/**
 * Catalog in a file JSON, written by exchange: it is never half done.
 */
function catalogInFile(file) {
  const read = () => {
    try {
      return JSON.parse(readFileSync(file, "utf8"));
    } catch {
      return [];
    }
  };
  const write = (list) => {
    writeFileSync(`${file}.tmp`, JSON.stringify(list, null, 2));
    renameSync(`${file}.tmp`, file);
  };
  return {
    list: async () => read(),
    insert: async (e) => write([...read(), e]),
    remove: async (ids) => write(read().filter((e) => !ids.includes(e.id))),
    update: async (id, fields) =>
      write(read().map((e) => (e.id === id ? { ...e, ...fields } : e))),
  };
}

/**
 * @param {object} options
 * @param {string} [opcoes.pasta] disk + JSON, when the pieces below do not come
 * @param {object} [opcoes.armazenamento] save/open/delete, like chat
 * @param {object} [opcoes.catalogo] list/insert/remove
 * @param {number} [options.maxBytes] maximum size of an installer
 */
export function createInstallers({ folder, storage, catalog, maxBytes = 1024 ** 3, now = Date.now }) {
  if (folder) {
    mkdirSync(folder, { recursive: true });
    storage ??= createDiskStorage(folder);
    catalog ??= catalogInFile(join(folder, "catalogo.json"));
  }
  if (!storage || !catalog) throw new Error("createInstallers needs `folder`, or storage and catalog.");
  // One writing at a time: two submissions together cannot run over each other when changing the same label.
  let queue = Promise.resolve();
  const serial = (task) => {
    const result = queue.then(task, task);
    queue = result.catch(() => {});
    return result;
  };

  return {
    list: () => catalog.list(),

    /**
 * What the app warning shows: links related to the server and the newest version.
 */
    async publicList() {
      const list = (await catalog.list()).sort((a, b) => ORDER.get(a.sistema) - ORDER.get(b.sistema) || a.rotulo.localeCompare(b.rotulo));
      const version = list.map((i) => i.versao).sort(compareVersions).at(-1) ?? null;
      return {
        versao: version,
        links: list.map((i) => ({
          id: i.id,
          sistema: i.sistema,
          rotulo: i.rotulo,
          versao: i.versao,
          tamanho: i.tamanho,
          sha512: i.sha512,
          url: `/baixar/${i.id}/${encodeURIComponent(i.nome)}`,
        })),
      };
    },

    /**
 * `tamanhoDeclarado` (the Content-Length) lets MinIO send in small chunks.
 */
    async save(stream, { sistema: system, rotulo: label, versao: version, nome: name, tamanhoDeclarado: declaredSize }) {
      if (!SYSTEMS.includes(system)) throw invalid(`Sistema inválido (use ${SYSTEMS.join(", ")}).`);
      const cleanLabel = String(label ?? "").trim().slice(0, 40);
      if (!cleanLabel) throw invalid("Informe o rótulo (ex.: Linux (.deb)).");
      if (!VERSION.test(String(version ?? ""))) throw invalid("Versão inválida (ex.: 1.4.3).");
      const cleanFilename = cleanName(name);

      return serial(async () => {
        // The hashes pass through the stream as it heads to storage: the
        // file never stays in memory in its entirety. sha512 is what
        // electron-updater expects in latest*.yml.
        const hash256 = createHash("sha256");
        const hash512 = createHash("sha512");
        const measure = new Transform({
          transform(chunk, _encoding, next) {
            hash256.update(chunk);
            hash512.update(chunk);
            next(null, chunk);
          },
        });
        stream.once?.("error", (error) => measure.destroy(error));
        let saved;
        try {
          saved = await storage.save(stream.pipe(measure), maxBytes, declaredSize);
        } catch (cause) {
          if (cause instanceof FileTooLarge) throw new InstallerError("grande-demais", "Arquivo maior que o limite.");
          throw cause;
        }
        const input = {
          id: saved.id,
          sistema: system,
          rotulo: cleanLabel,
          versao: version,
          nome: cleanFilename,
          tamanho: saved.tamanho,
          sha256: hash256.digest("hex"),
          sha512: hash512.digest("base64"),
          enviadoEm: now(),
        };
        // The same label is the same seat: the new replaces the old.
        const oldItems = (await catalog.list()).filter((i) => i.sistema === system && i.rotulo === cleanLabel);
        await catalog.insert(input);
        await catalog.remove(oldItems.map((i) => i.id).filter((id) => id !== input.id));
        for (const oldItem of oldItems) if (oldItem.id !== input.id) await storage.delete(oldItem.id);
        return input;
      });
    },

    delete(id) {
      return serial(async () => {
        if (!(await catalog.list()).some((i) => i.id === id)) return false;
        await catalog.remove([id]);
        await storage.delete(id);
        return true;
      });
    },

    /** Catalogue entry without opening the file. */
    async get(id) {
      return (await catalog.list()).find((i) => i.id === id) ?? null;
    },

    /**
 * The reading stream, or null if the id does not exist. `range` is passed to
 * the storage, which supports byte slices for both disk and MinIO.
 */
    async open(id, range) {
      const input = (await catalog.list()).find((i) => i.id === id);
      if (!input) return null;
      try {
        const { fluxo: stream, tamanho } = await storage.open(id, range);
        return { entrada: input, fluxo: stream, tamanho };
      } catch {
        return null;
      }
    },

    /**
 * Older catalog entries only have sha256. electron-updater requires sha512
 * in latest*.yml, so it is computed once from the stored file and remembered.
 */
    async ensureSha512(entry) {
      if (entry.sha512) return entry;
      const { fluxo } = (await storage.open(entry.id)) ?? {};
      if (!fluxo) throw new Error(`Instalador ${entry.nome} não encontrado no armazenamento.`);
      const hash = createHash("sha512");
      for await (const chunk of fluxo) hash.update(chunk);
      const sha512 = hash.digest("base64");
      await catalog.update(entry.id, { sha512 });
      return { ...entry, sha512 };
    },
  };
}
