import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createZip, readZip } from "../../shared/zip.js";
import {
  AppPackageError,
  appFileMime,
  parseAppPackage,
  safeAppPath,
} from "./package.js";

function packageZip(manifest = {}, files = {}) {
  const base = {
    format: "vertice-app",
    id: "trivia",
    name: "Trivia",
    description: "Perguntas rápidas",
    version: "1.2.3",
    entry: "index.html",
    icon: "🎯",
    color: "#f0c674",
    minPlayers: 1,
    maxPlayers: 6,
    permissions: ["room.participants", "session.sync"],
    ...manifest,
  };
  return Buffer.from(
    createZip([
      {
        name: "vertice-app.json",
        data: Buffer.from(JSON.stringify(base)),
      },
      {
        name: "index.html",
        data: Buffer.from(
          files["index.html"] ??
            "<!doctype html><title>Trivia</title><script src=\"./app.js\"></script>",
        ),
      },
      { name: "app.js", data: Buffer.from(files["app.js"] ?? "console.log('ok')") },
      { name: "style.css", data: Buffer.from("body { color: white; }") },
    ]),
  );
}

describe("community app package", () => {
  it("parses a valid ZIP with manifest, entry and assets", async () => {
    const parsed = await parseAppPackage(packageZip());
    assert.deepEqual(parsed.manifest, {
      id: "trivia",
      name: "Trivia",
      description: "Perguntas rápidas",
      version: "1.2.3",
      entry: "index.html",
      icon: "🎯",
      color: "#f0c674",
      minPlayers: 1,
      maxPlayers: 6,
      permissions: ["room.participants", "session.sync"],
    });
    assert.ok(parsed.files.has("index.html"));
    assert.ok(parsed.files.has("app.js"));
    assert.equal(appFileMime("app.js"), "text/javascript");
    assert.equal(appFileMime("style.css"), "text/css");
    assert.equal(appFileMime("bad.exe"), null);
  });

  it("rejects non-ZIPs, missing manifests and built-in app ids", async () => {
    await assert.rejects(
      parseAppPackage(Buffer.from("not a zip")),
      (error) => error instanceof AppPackageError && error.code === "invalid",
    );
    const noManifest = Buffer.from(
      createZip([{ name: "index.html", data: Buffer.from("<h1>x</h1>") }]),
    );
    await assert.rejects(
      parseAppPackage(noManifest),
      /vertice-app\.json/,
    );
    await assert.rejects(
      parseAppPackage(packageZip({ id: "quiz" })),
      /embutido/,
    );
    await assert.rejects(
      parseAppPackage(packageZip({ format: "other" })),
      /format/,
    );
    await assert.rejects(
      parseAppPackage(packageZip({ entry: "missing.html" })),
      /entrada/,
    );
    await assert.rejects(
      parseAppPackage(packageZip({ minPlayers: 5, maxPlayers: 2 })),
      /jogadores/,
    );
    await assert.rejects(
      parseAppPackage(packageZip({ permissions: ["network"] })),
      /Permissão desconhecida/,
    );
  });

  it("rejects dangerous paths and unsupported files", async () => {
    const traversal = Buffer.from(
      createZip([
        {
          name: "vertice-app.json",
          data: Buffer.from(
            JSON.stringify({
              format: "vertice-app",
              id: "trivia",
              name: "Trivia",
              version: "1.0.0",
              entry: "index.html",
            }),
          ),
        },
        { name: "index.html", data: Buffer.from("<h1>x</h1>") },
        { name: "../secret.txt", data: Buffer.from("x") },
      ]),
    );
    await assert.rejects(parseAppPackage(traversal), /Caminho inválido/);
    const executable = Buffer.from(
      createZip([
        {
          name: "vertice-app.json",
          data: Buffer.from(
            JSON.stringify({
              format: "vertice-app",
              id: "trivia",
              name: "Trivia",
              version: "1.0.0",
              entry: "index.html",
            }),
          ),
        },
        { name: "index.html", data: Buffer.from("<h1>x</h1>") },
        { name: "payload.exe", data: Buffer.from("MZ") },
      ]),
    );
    await assert.rejects(parseAppPackage(executable), /não permitido/);
    assert.equal(safeAppPath("../x"), null);
    assert.equal(safeAppPath("a//b"), null);
    assert.equal(safeAppPath("assets/icon.svg"), "assets/icon.svg");
  });

  it("enforces ZIP entry and decompressed limits", async () => {
    const zip = createZip([
      { name: "a.txt", data: Buffer.from("1234") },
      { name: "b.txt", data: Buffer.from("5678") },
      { name: "c.txt", data: Buffer.from("90") },
    ]);
    await assert.rejects(readZip(zip, { maxFiles: 2 }), /arquivos demais/);
    await assert.rejects(readZip(zip, { maxTotalBytes: 8 }), /grande demais/);
    await assert.rejects(readZip(zip, { maxFileBytes: 2 }), /grande demais/);
  });
});
