// Developer access requests and approvals. Linked to the server accounts by
// accountId; the extra contact fields (full name, e-mail, physical address) are
// only exposed to administrators in the developer panel.
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { createSerial } from "../../shared/serial.js";

export class DeveloperStoreError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "DeveloperStoreError";
    this.code = code;
  }
}

const emptyState = () => ({ version: 1, revision: 0, developers: [] });

function readState(file) {
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8"));
    return {
      version: 1,
      revision: Number(parsed?.revision) || 0,
      developers: Array.isArray(parsed?.developers) ? parsed.developers : [],
    };
  } catch {
    return emptyState();
  }
}

function cleanLine(value, max) {
  return String(value ?? "")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .trim()
    .slice(0, max);
}

export function cleanDeveloperRequest(input = {}) {
  const fullName = cleanLine(input.fullName, 120).replace(/\s+/g, " ");
  const email = cleanLine(input.email, 160).toLowerCase();
  const address = String(input.address ?? "")
    .replace(/\r\n/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .trim()
    .slice(0, 400);
  if (fullName.length < 2)
    throw new DeveloperStoreError(
      "invalid",
      "Informe seu nome completo (2 a 120 caracteres).",
    );
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new DeveloperStoreError("invalid", "Informe um e-mail válido.");
  if (address.length < 5)
    throw new DeveloperStoreError(
      "invalid",
      "Informe o endereço físico completo.",
    );
  return { fullName, email, address };
}

function cleanReason(value, fallback) {
  return cleanLine(value, 300) || fallback;
}

export function createDeveloperStore({
  folder,
  audit = null,
  now = Date.now,
} = {}) {
  if (!folder) throw new Error("createDeveloperStore needs a folder.");
  const file = join(folder, "developers.json");
  mkdirSync(folder, { recursive: true });
  const serial = createSerial();
  let state = readState(file);

  async function persist() {
    await mkdir(dirname(file), { recursive: true });
    const temporary = `${file}.tmp`;
    await writeFile(temporary, JSON.stringify(state, null, 2));
    await rename(temporary, file);
  }

  async function recordAudit(event) {
    if (!audit?.append) return;
    try {
      await audit.append(event);
    } catch {
      /* audit failure must not fail the request */
    }
  }

  const find = (accountId) =>
    state.developers.find(
      (item) => item.accountId === String(accountId ?? "").trim(),
    ) ?? null;

  function bump() {
    state.revision = (Number(state.revision) || 0) + 1;
  }

  return {
    get(accountId) {
      const item = find(accountId);
      return item ? { ...item } : null;
    },

    isApproved(accountId) {
      return find(accountId)?.status === "approved";
    },

    listAll() {
      return [...state.developers].sort((a, b) => {
        const order = { pending: 0, approved: 1, rejected: 2 };
        return (
          (order[a.status] ?? 9) - (order[b.status] ?? 9) ||
          Number(b.requestedAt || 0) - Number(a.requestedAt || 0)
        );
      });
    },

    listPending() {
      return state.developers
        .filter((item) => item.status === "pending")
        .sort(
          (a, b) => Number(b.requestedAt || 0) - Number(a.requestedAt || 0),
        );
    },

    async request(actor, input = {}) {
      const accountId = String(actor?.id ?? "").trim();
      if (!accountId)
        throw new DeveloperStoreError(
          "forbidden",
          "Entre com uma conta para pedir acesso de desenvolvedor.",
        );
      const fields = cleanDeveloperRequest(input);
      return serial(async () => {
        const existing = find(accountId);
        if (existing?.status === "pending")
          throw new DeveloperStoreError(
            "pending",
            "Sua solicitação de desenvolvedor já está aguardando aprovação.",
          );
        if (existing?.status === "approved")
          throw new DeveloperStoreError(
            "approved",
            "Sua conta já tem permissão de desenvolvedor.",
          );
        const at = now();
        const username = String(
          actor?.username ?? existing?.username ?? "",
        ).trim();
        const displayName = String(
          actor?.displayName ?? actor?.name ?? existing?.displayName ?? "",
        ).trim();
        const record = {
          accountId,
          username,
          displayName,
          fullName: fields.fullName,
          email: fields.email,
          address: fields.address,
          status: "pending",
          requestedAt: at,
          decidedAt: null,
          decidedBy: null,
          reason: "",
        };
        if (existing) Object.assign(existing, record);
        else state.developers.push(record);
        bump();
        await persist();
        await recordAudit({
          action: existing ? "developer_request_updated" : "developer_requested",
          accountId,
          username,
          fullName: fields.fullName,
          email: fields.email,
        });
        return { ...record };
      });
    },

    async approve(accountId, admin = {}) {
      const id = String(accountId ?? "").trim();
      return serial(async () => {
        const record = find(id);
        if (!record || record.status !== "pending")
          throw new DeveloperStoreError(
            "not-found",
            "Solicitação de desenvolvedor pendente não encontrada.",
          );
        const at = now();
        record.status = "approved";
        record.decidedAt = at;
        record.decidedBy = {
          id: String(admin?.id ?? ""),
          name: String(admin?.name ?? admin?.username ?? "").trim(),
        };
        record.reason = "";
        bump();
        await persist();
        await recordAudit({
          action: "developer_approved",
          accountId: id,
          username: record.username,
          actorId: String(admin?.id ?? ""),
          actorName: record.decidedBy.name,
        });
        return { ...record };
      });
    },

    async reject(accountId, admin = {}, reason = "") {
      const id = String(accountId ?? "").trim();
      return serial(async () => {
        const record = find(id);
        if (!record || record.status !== "pending")
          throw new DeveloperStoreError(
            "not-found",
            "Solicitação de desenvolvedor pendente não encontrada.",
          );
        const at = now();
        record.status = "rejected";
        record.decidedAt = at;
        record.decidedBy = {
          id: String(admin?.id ?? ""),
          name: String(admin?.name ?? admin?.username ?? "").trim(),
        };
        record.reason = cleanReason(reason, "Solicitação recusada.");
        bump();
        await persist();
        await recordAudit({
          action: "developer_rejected",
          accountId: id,
          username: record.username,
          actorId: String(admin?.id ?? ""),
          actorName: record.decidedBy.name,
          reason: record.reason,
        });
        return { ...record };
      });
    },
  };
}
