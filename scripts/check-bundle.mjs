// Bundle budget. The warning threshold alone is not a plan: the initial
// entry has a tighter budget, and every async chunk must stay under 500 KB.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const root = new URL("..", import.meta.url).pathname;
const dist = join(root, "client", "dist");
const bundle = join(dist, "bundle");
const entryLimit = 350 * 1024;
const entryGzipLimit = 250 * 1024;
const chunkLimit = 500 * 1024;

const html = readFileSync(join(dist, "index.html"), "utf8");
const entryName = /bundle\/(index-[^"']+\.js)/.exec(html)?.[1];
if (!entryName) {
  console.error("check-bundle: could not find the entry script in client/dist/index.html");
  process.exit(1);
}

const files = readdirSync(bundle)
  .filter((name) => name.endsWith(".js"))
  .map((name) => {
    const file = join(bundle, name);
    const bytes = readFileSync(file);
    return {
      name: `bundle/${name}`,
      size: statSync(file).size,
      gzip: gzipSync(bytes).length,
    };
  })
  .sort((a, b) => b.size - a.size);

const entry = files.find((file) => file.name === `bundle/${entryName}`);
if (!entry) {
  console.error(`check-bundle: entry ${entryName} was not emitted`);
  process.exit(1);
}

const failures = [];
if (entry.size > entryLimit)
  failures.push(
    `initial entry ${entry.name} is ${(entry.size / 1024).toFixed(1)} KB (limit ${entryLimit / 1024} KB)`,
  );
if (entry.gzip > entryGzipLimit)
  failures.push(
    `initial entry gzip is ${(entry.gzip / 1024).toFixed(1)} KB (limit ${entryGzipLimit / 1024} KB)`,
  );
for (const file of files) {
  if (file.name === entry.name) continue;
  if (file.size > chunkLimit)
    failures.push(
      `${file.name} is ${(file.size / 1024).toFixed(1)} KB (limit ${chunkLimit / 1024} KB)`,
    );
}

console.log("Bundle budget");
for (const file of files) {
  const marker = file.name === entry.name ? " (initial)" : "";
  console.log(
    `  ${file.name.padEnd(42)} ${(file.size / 1024).toFixed(1).padStart(8)} KB` +
      `  gzip ${(file.gzip / 1024).toFixed(1).padStart(7)} KB${marker}`,
  );
}

if (failures.length) {
  console.error("\nBundle budget failed:");
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log("\nBundle budget OK.");
