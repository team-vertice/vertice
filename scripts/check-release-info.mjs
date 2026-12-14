// Validates the human-friendly info-release.yml attached to a release.
// Usage: node scripts/check-release-info.mjs [expected-version-or-tag]
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseReleaseInfo, releaseInfoItems } from "../shared/release-info.js";
import { compareVersions } from "../shared/version.js";

const root = process.cwd();
const file = join(root, "info-release.yml");
let text;
try {
  text = readFileSync(file, "utf8");
} catch {
  console.error("info-release.yml não encontrado na raiz do repositório.");
  process.exit(1);
}

let expected = process.argv[2];
if (!expected) {
  try {
    expected = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version;
  } catch {
    expected = "";
  }
}
expected = String(expected ?? "").replace(/^v/i, "").trim();

const info = parseReleaseInfo(text);
if (!info.version) {
  console.error("info-release.yml precisa da linha `version: X.Y.Z`.");
  process.exit(1);
}
if (!expected) {
  console.error("Não foi possível determinar a versão esperada (package.json).");
  process.exit(1);
}
if (compareVersions(info.version, expected) !== 0) {
  console.error(
    `Versão do info-release.yml (${info.version}) diferente da esperada (${expected}).`,
  );
  process.exit(1);
}

const items = ["pt", "en", "es"].filter(
  (language) => releaseInfoItems(info, language).length > 0,
);
if (!items.length) {
  console.error(
    "info-release.yml precisa de pelo menos um item em pt, en ou es.",
  );
  process.exit(1);
}

console.log(
  `info-release.yml OK: versão ${info.version}, idiomas com texto: ${items.join(", ")}`,
);
