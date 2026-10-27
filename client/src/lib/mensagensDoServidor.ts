// O servidor fala português no protocolo por compatibilidade com clientes
// antigos. Aqui os textos conhecidos ganham a tradução da interface; o que não
// for reconhecido continua aparecendo como veio (fallback legado).
import pt from "@shared/i18n/locales/pt/common.json";
import { i18n } from "@/i18n";

const t = i18n.t as unknown as (
  chave: string,
  valores?: Record<string, string>,
) => string;

const EXATAS: Record<string, string> = {};
for (const [chave, valor] of Object.entries(pt.server)) {
  if (typeof valor === "string" && !valor.includes("{{"))
    EXATAS[valor] = `server.${chave}`;
}

const MODELOS: {
  padrao: RegExp;
  chave: string;
  nomes: string[];
}[] = [
  {
    padrao: /^A senha precisa de (\d+) caracteres ou mais\.$/,
    chave: "server.passwordMin",
    nomes: ["min"],
  },
  {
    padrao:
      /^O nome de usuário muda a cada (\d+) dias\. Faltam (\d+) dia\(s\) — a próxima troca é em (.+)\.$/,
    chave: "server.usernameChangeWait",
    nomes: ["dias", "restam", "data"],
  },
  {
    padrao: /^Permissão desconhecida: (.+)\.$/,
    chave: "server.unknownPermission",
    nomes: ["chave"],
  },
  {
    padrao: /^Entre com uma conta para (.+)\.$/,
    chave: "server.accountNeeded",
    nomes: ["motivo"],
  },
  {
    padrao: /^Arquivo maior que (\d+) MB\.$/,
    chave: "server.fileTooLargeMax",
    nomes: ["max"],
  },
  {
    padrao:
      /^Cliente na versão (.+?) \(protocolo (.+?)\) e servidor na (.+?) \(protocolo (.+?)\)\. Atualize o aplicativo\.$/,
    chave: "server.incompatibleVersion",
    nomes: ["versao", "protocolo", "versaoServidor", "protocoloServidor"],
  },
];

/** Traduz uma mensagem do protocolo; desconhecida volta intacta. */
export function traduzirMensagemDoServidor(
  texto: string | null | undefined,
): string {
  const original = String(texto ?? "");
  if (!original) return original;

  const exata = EXATAS[original];
  if (exata) return t(exata);

  for (const modelo of MODELOS) {
    const achado = original.match(modelo.padrao);
    if (!achado) continue;
    const valores = Object.fromEntries(
      modelo.nomes.map((nome, indice) => [nome, achado[indice + 1] ?? ""]),
    );
    return t(modelo.chave, valores);
  }

  return original;
}
