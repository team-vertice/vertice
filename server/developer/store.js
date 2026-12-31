// Developer access requests and approvals. Linked to the server accounts by
// accountId; the extra contact fields (full name, e-mail, physical address) are
// only exposed to administrators in the developer panel.
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { createSerial } from "../../shared/serial.js";
import {
  AddressError,
  addressDataOf,
  cleanAddress,
  formatAddress,
} from "./address.js";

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
  if (fullName.length < 2)
    throw new DeveloperStoreError(
      "invalid",
      "Informe seu nome completo (2 a 120 caracteres).",
    );
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new DeveloperStoreError("invalid", "Informe um e-mail válido.");
  let address;
  try {
    address = cleanAddress(input.address);
  } catch (error) {
    if (error instanceof AddressError)
      throw new DeveloperStoreError("invalid", error.message);
    throw error;
  }
  return { fullName, email, address };
}

function cleanReason(value, fallback) {
  return cleanLine(value, 300) || fallback;
}

function adminRef(admin) {
  return {
    id: String(admin?.id ?? ""),
    name: String(admin?.name ?? admin?.username ?? "").trim(),
  };
}

function emptyModeration() {
  return {
    bannedAt: null,
    bannedBy: null,
    banReason: "",
    banPreviousStatus: null,
    timeoutUntil: null,
    timeoutAt: null,
    timeoutBy: null,
    timeoutReason: "",
  };
}

function present(record, current) {
  if (!record) return null;
  const status = String(record.status ?? "");
  const banned = status === "banned";
  const timeoutUntil = Number(record.timeoutUntil) || null;
  const timeoutActive =
    status === "approved" && timeoutUntil !== null && timeoutUntil > current;
  const effectiveStatus = banned
    ? "banned"
    : timeoutActive
      ? "timeout"
      : status;
  const addressData = addressDataOf(record.address);
  return {
    ...record,
    address: formatAddress(record.address, "pt"),
    addressData,
    banned,
    timeoutUntil,
    timeoutAt: Number(record.timeoutAt) || null,
    timeoutActive,
    effectiveStatus,
    canSubmit: status === "approved" && !timeoutActive,
  };
}

function assertNotSelf(admin, accountId) {
  if (admin?.id && String(admin.id) === String(accountId))
    throw new DeveloperStoreError(
      "forbidden",
      "Você não pode moderar a própria conta.",
    );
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
      return present(find(accountId), now());
    },

    isApproved(accountId) {
      const item = present(find(accountId), now());
      return Boolean(item?.canSubmit);
    },

    listAll() {
      const current = now();
      return [...state.developers]
        .sort((a, b) => {
          const order = { pending: 0, approved: 1, banned: 2, rejected: 3 };
          return (
            (order[a.status] ?? 9) - (order[b.status] ?? 9) ||
            Number(b.requestedAt || 0) - Number(a.requestedAt || 0)
          );
        })
        .map((item) => present(item, current));
    },

    listPending() {
      const current = now();
      return state.developers
        .filter((item) => item.status === "pending")
        .sort(
          (a, b) => Number(b.requestedAt || 0) - Number(a.requestedAt || 0),
        )
        .map((item) => present(item, current));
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
        if (existing?.status === "banned")
          throw new DeveloperStoreError(
            "banned",
            "Sua conta de desenvolvedor está banida. Fale com um administrador.",
          );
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
          ...emptyModeration(),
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
        return present(record, now());
      });
    },

    async updateProfile(accountId, actor = {}, input = {}) {
      const id = String(accountId ?? "").trim();
      if (!id)
        throw new DeveloperStoreError(
          "forbidden",
          "Entre com uma conta para editar seus dados.",
        );
      const fields = cleanDeveloperRequest(input);
      return serial(async () => {
        const record = find(id);
        if (!record)
          throw new DeveloperStoreError(
            "not-found",
            "Cadastro de desenvolvedor não encontrado.",
          );
        if (record.status === "banned")
          throw new DeveloperStoreError(
            "banned",
            "Sua conta de desenvolvedor está banida. Fale com um administrador.",
          );
        const at = now();
        record.fullName = fields.fullName;
        record.email = fields.email;
        record.address = fields.address;
        if (actor?.username) record.username = String(actor.username).trim();
        if (actor?.displayName || actor?.name)
          record.displayName = String(actor.displayName ?? actor.name).trim();
        record.updatedAt = at;
        bump();
        await persist();
        await recordAudit({
          action: "developer_profile_updated",
          accountId: id,
          username: record.username,
          fullName: fields.fullName,
          email: fields.email,
        });
        return present(record, at);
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
        const actor = adminRef(admin);
        record.status = "approved";
        record.decidedAt = at;
        record.decidedBy = actor;
        record.reason = "";
        Object.assign(record, emptyModeration());
        bump();
        await persist();
        await recordAudit({
          action: "developer_approved",
          accountId: id,
          username: record.username,
          actorId: actor.id,
          actorName: actor.name,
        });
        return present(record, at);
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
        const actor = adminRef(admin);
        record.status = "rejected";
        record.decidedAt = at;
        record.decidedBy = actor;
        record.reason = cleanReason(reason, "Solicitação recusada.");
        bump();
        await persist();
        await recordAudit({
          action: "developer_rejected",
          accountId: id,
          username: record.username,
          actorId: actor.id,
          actorName: actor.name,
          reason: record.reason,
        });
        return present(record, at);
      });
    },

    async ban(accountId, admin = {}, reason = "") {
      const id = String(accountId ?? "").trim();
      return serial(async () => {
        const record = find(id);
        if (!record)
          throw new DeveloperStoreError(
            "not-found",
            "Desenvolvedor não encontrado.",
          );
        if (record.status === "banned")
          throw new DeveloperStoreError(
            "conflict",
            "Este desenvolvedor já está banido.",
          );
        assertNotSelf(admin, id);
        const at = now();
        const actor = adminRef(admin);
        const textReason = cleanReason(reason, "Desenvolvedor banido.");
        record.banPreviousStatus = record.status;
        record.status = "banned";
        record.bannedAt = at;
        record.bannedBy = actor;
        record.banReason = textReason;
        record.timeoutUntil = null;
        record.timeoutAt = null;
        record.timeoutBy = null;
        record.timeoutReason = "";
        bump();
        await persist();
        await recordAudit({
          action: "developer_banned",
          accountId: id,
          username: record.username,
          actorId: actor.id,
          actorName: actor.name,
          reason: textReason,
        });
        return present(record, at);
      });
    },

    async unban(accountId, admin = {}) {
      const id = String(accountId ?? "").trim();
      return serial(async () => {
        const record = find(id);
        if (!record || record.status !== "banned")
          throw new DeveloperStoreError(
            "not-found",
            "Desenvolvedor banido não encontrado.",
          );
        const at = now();
        const actor = adminRef(admin);
        const previous = ["approved", "pending", "rejected"].includes(
          record.banPreviousStatus,
        )
          ? record.banPreviousStatus
          : "rejected";
        const previousReason = record.banReason ?? "";
        record.status = previous;
        record.decidedAt = at;
        record.decidedBy = actor;
        if (previous === "approved") record.reason = "";
        record.bannedAt = null;
        record.bannedBy = null;
        record.banReason = "";
        record.banPreviousStatus = null;
        bump();
        await persist();
        await recordAudit({
          action: "developer_unbanned",
          accountId: id,
          username: record.username,
          actorId: actor.id,
          actorName: actor.name,
          reason: previousReason,
        });
        return present(record, at);
      });
    },

    async timeout(
      accountId,
      admin = {},
      { durationMs = 0, reason = "" } = {},
    ) {
      const id = String(accountId ?? "").trim();
      if (
        !Number.isFinite(Number(durationMs)) ||
        Number(durationMs) <= 0 ||
        Number(durationMs) > 365 * 24 * 60 * 60 * 1000
      )
        throw new DeveloperStoreError(
          "invalid",
          "Informe um tempo de timeout entre 1 hora e 365 dias.",
        );
      return serial(async () => {
        const record = find(id);
        if (!record || record.status !== "approved")
          throw new DeveloperStoreError(
            "not-approved",
            "Só é possível dar timeout em desenvolvedores aprovados.",
          );
        assertNotSelf(admin, id);
        const at = now();
        const actor = adminRef(admin);
        const until = at + Math.round(Number(durationMs));
        const textReason = cleanReason(reason, "Timeout aplicado.");
        record.timeoutUntil = until;
        record.timeoutAt = at;
        record.timeoutBy = actor;
        record.timeoutReason = textReason;
        bump();
        await persist();
        await recordAudit({
          action: "developer_timed_out",
          accountId: id,
          username: record.username,
          actorId: actor.id,
          actorName: actor.name,
          until,
          reason: textReason,
        });
        return present(record, at);
      });
    },

    async untimeout(accountId, admin = {}) {
      const id = String(accountId ?? "").trim();
      return serial(async () => {
        const record = find(id);
        if (
          !record ||
          record.status !== "approved" ||
          !Number(record.timeoutUntil)
        )
          throw new DeveloperStoreError(
            "not-found",
            "Este desenvolvedor não está com timeout ativo.",
          );
        const at = now();
        const actor = adminRef(admin);
        const previousUntil = Number(record.timeoutUntil);
        const previousReason = record.timeoutReason ?? "";
        record.timeoutUntil = null;
        record.timeoutAt = null;
        record.timeoutBy = null;
        record.timeoutReason = "";
        bump();
        await persist();
        await recordAudit({
          action: "developer_timeout_removed",
          accountId: id,
          username: record.username,
          actorId: actor.id,
          actorName: actor.name,
          until: previousUntil,
          reason: previousReason,
        });
        return present(record, at);
      });
    },
  };
}
