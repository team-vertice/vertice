// The server speaks Portuguese in the protocol for compatibility with clients
// old ones. Here known texts are translated by the interface; what not
// is recognized continues to appear as it came (legacy fallback).
//
// The Portuguese bundle is loaded as its own chunk by the i18n boot (it is the
// protocol language), so this module reads it from i18next instead of importing
// the JSON: a static import here would pull the whole locale into the entry.
import { i18n } from "@/i18n";
import { DEFAULT_LANGUAGE } from "@/i18n/languages";

const translate = i18n.t as unknown as (
  key: string,
  values?: Record<string, string>,
) => string;

let exact: Record<string, string> | null = null;

function exactMessages(): Record<string, string> {
  if (exact) return exact;
  const bundle = i18n.getResourceBundle(DEFAULT_LANGUAGE, "translation") as
    | { server?: Record<string, unknown> }
    | undefined;
  const server = bundle?.server;
  if (!server) return {};
  const map: Record<string, string> = {};
  for (const [key, value] of Object.entries(server)) {
    if (typeof value === "string" && !value.includes("{{"))
      map[value] = `server.${key}`;
  }
  exact = map;
  return exact;
}

const TEMPLATES: {
  pattern: RegExp;
  key: string;
  names: string[];
}[] = [
  {
    pattern: /^A senha precisa de (\d+) caracteres ou mais\.$/,
    key: "server.passwordMin",
    names: ["min"],
  },
  {
    pattern:
      /^O nome de usuário muda a cada (\d+) dias\. Faltam (\d+) dia\(s\) — a próxima troca é em (.+)\.$/,
    key: "server.usernameChangeWait",
    names: ["dias", "restam", "data"],
  },
  {
    pattern: /^Permissão desconhecida: (.+)\.$/,
    key: "server.unknownPermission",
    names: ["chave"],
  },
  {
    pattern: /^Entre com uma conta para (.+)\.$/,
    key: "server.accountNeeded",
    names: ["motivo"],
  },
  {
    pattern: /^Arquivo maior que (\d+) MB\.$/,
    key: "server.fileTooLargeMax",
    names: ["max"],
  },
  {
    pattern:
      /^Cliente na versão (.+?) \(protocolo (.+?)\) e servidor na (.+?) \(protocolo (.+?)\)\. Atualize o aplicativo\.$/,
    key: "server.incompatibleVersion",
    names: ["versao", "protocolo", "versaoServidor", "protocoloServidor"],
  },
];

/**
 * Translates a protocol message; unknown returns intact.
 */
export function translateServerMessage(
  text: string | null | undefined,
): string {
  const original = String(text ?? "");
  if (!original) return original;

  const key = exactMessages()[original];
  if (key) return translate(key);

  for (const template of TEMPLATES) {
    const match = original.match(template.pattern);
    if (!match) continue;
    const values = Object.fromEntries(
      template.names.map((name, index) => [name, match[index + 1] ?? ""]),
    );
    return translate(template.key, values);
  }

  return original;
}
