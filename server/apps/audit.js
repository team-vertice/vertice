// Append-only audit trail for community apps and developer approvals.
import { randomUUID } from "node:crypto";
import { appendFile, mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { createSerial } from "../../shared/serial.js";

export function createAppAudit({
  folder,
  now = Date.now,
  ids = () => randomUUID(),
} = {}) {
  if (!folder) throw new Error("createAppAudit needs a folder.");
  const file = join(folder, "audit.jsonl");
  const serial = createSerial();

  return {
    append(event = {}) {
      const entry = {
        id: ids(),
        at: now(),
        ...event,
      };
      return serial(async () => {
        await mkdir(folder, { recursive: true });
        await appendFile(file, `${JSON.stringify(entry)}\n`);
        return entry;
      });
    },

    async list(limit = 500) {
      try {
        const text = await readFile(file, "utf8");
        const lines = text.split("\n").filter(Boolean).slice(-limit);
        return lines
          .map((line) => {
            try {
              return JSON.parse(line);
            } catch {
              return null;
            }
          })
          .filter(Boolean)
          .reverse();
      } catch {
        return [];
      }
    },
  };
}
