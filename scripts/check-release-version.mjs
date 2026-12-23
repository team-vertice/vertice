// Checks the workspace version before running the test suite.
// Usage: node scripts/check-release-version.mjs [tag]
// Without a tag (main/PR), compares against the latest existing v* tag:
// the version may be equal (right after a release) but never lower.
// With a tag (vX.Y.Z), requires the tag to match package.json and the version
// to be strictly greater than every previous v* tag.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { compareVersions } from "../shared/version.js";

const fail = (message) => {
  console.error(`::error::${message}`);
  process.exit(1);
};

const root = JSON.parse(readFileSync("package.json", "utf8")).version;
const server = JSON.parse(readFileSync("server/package.json", "utf8")).version;
if (root !== server)
  fail(
    `package.json (${root}) e server/package.json (${server}) têm versões diferentes.`,
  );

const tag = process.argv[2];
if (tag && tag !== `v${root}`)
  fail(
    `A tag ${tag} não corresponde à versão v${root} do package.json.`,
  );

const tags = execFileSync("git", ["tag", "--list", "v*"], {
  encoding: "utf8",
})
  .split(/\r?\n/)
  .filter(Boolean)
  .filter((item) => item !== tag)
  .map((item) => item.slice(1))
  .filter((item) => compareVersions(item, item) !== null);

let previous = null;
for (const version of tags) {
  if (previous === null || compareVersions(version, previous) > 0)
    previous = version;
}

if (previous !== null) {
  const order = compareVersions(root, previous);
  if (tag) {
    if (order !== null && order <= 0)
      fail(
        `A versão ${root} precisa ser maior que a última tag (${previous}); ` +
          "não é permitido repetir ou regredir a versão.",
      );
  } else if (order !== null && order < 0) {
    fail(
      `A versão ${root} do package.json é menor que a última tag (${previous}).`,
    );
  }
}

console.log(
  tag
    ? `Versão ${root} ok: tag ${tag} é maior que a anterior (${previous ?? "nenhuma"}).`
    : `Versão ${root} ok (última tag: ${previous ?? "nenhuma"}).`,
);
