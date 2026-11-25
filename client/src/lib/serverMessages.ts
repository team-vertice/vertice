// The server speaks Portuguese in the protocol for compatibility with clients
// old ones. Here known texts are translated by the interface; what not
// is recognized continues to appear as it came (legacy fallback).
import pt from "@shared/i18n/locales/pt/common.json";
import { i18n } from "@/i18n";

const translate = i18n.t as unknown as (
  key: string,
  values?: Record<string, string>,
) => string;

const EXACT: Record<string, string> = {};
for (const [key, value] of Object.entries(pt.server)) {
  if (typeof value === "string" && !value.includes("{{"))
    EXACT[value] = `server.${key}`;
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

  const exact = EXACT[original];
  if (exact) return translate(exact);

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
