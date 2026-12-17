// Server package for hosting: ships server/ and the client build, which is
// all it needs. The desktop app is left out on purpose.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const versao = JSON.parse(
  readFileSync(join(projectRoot, "package.json"), "utf8"),
).version;
// The server serves client/dist; packaging without building would leave the
// package without a front-end (or with a stale build).
execFileSync("npm", ["run", "build:client"], { cwd: projectRoot, stdio: "inherit" });

const destination = join(projectRoot, "dist");
mkdirSync(destination, { recursive: true });

const file = join(destination, `vertice-server-${versao}.tar.gz`);
execFileSync(
  "tar",
  [
    "--exclude=node_modules",
    "--exclude=*.test.js",
    "-czf",
    file,
    "-C",
    projectRoot,
    // Only what the running server uses: entrypoint, live modules and the
    // client build. The Dockerfile is also left out: it builds the client from
    // source, which does not exist in this package.
    "server/server.js",
    // Root modules imported by server.js or by the feature modules.
    "server/byte-range.js",
    "server/identity.js",
    "server/host-identity.js",
    "server/central-links.js",
    "server/central-authorize.js",
    "server/central-flow.js",
    "server/central-page.js",
    "server/central-page.html",
    "server/http-json.js",
    "server/logger.js",
    "server/repository-utils.js",
    "server/releases.js",
    "server/package.json",
    // Live modules imported by server.js (chat, effects, admin, bots,
    // accounts, config and rooms). Missing one makes the package fail on
    // startup with ERR_MODULE_NOT_FOUND.
    "server/chat",
    "server/effects",
    "server/admin",
    "server/bots",
    "server/accounts",
    "server/config",
    "server/home",
    "server/rooms",
    "server/themes",
    "server/uploads",
    "server/vpn",
    "shared",
    "client/dist",
  ],
  { stdio: "inherit" },
);

console.log(`\nServer packaged at ${file}`);
console.log("To publish:");
console.log(`  scp ${file} user@host:/opt/`);
console.log("  ssh user@host");
console.log(`  cd /opt && tar xzf vertice-server-${versao}.tar.gz`);
console.log("  cd server && npm install --omit=dev && node server.js");
