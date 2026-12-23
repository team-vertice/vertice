"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const repo = require("../repository");
const rules = require("../lib/rules");

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9, 9]);
const MP3 = Buffer.from([0x49, 0x44, 0x33, 9, 9, 9]);

function defaultSounds() {
  return rules.SOUND_SLOTS.map((slot) => ({
    slot,
    kind: "default",
    name: `${slot}.mp3`,
    mime: "audio/mpeg",
    size: MP3.length,
    dataBase64: MP3.toString("base64"),
  }));
}

function setupTheme() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vertice-themes-mcp-"));
  repo.ensureRepo(dir);
  const snapshot = {
    themeId: "theme-mcp-1234",
    name: "Tema MCP",
    motion: "fade",
    revision: 1,
    css: ".sidebar { background-image: url([0]); }",
    images: [
      {
        index: 0,
        assetId: "asset-1",
        name: "a.png",
        mime: "image/png",
        dataBase64: PNG.toString("base64"),
      },
    ],
    sounds: defaultSounds(),
    soundDefaults: defaultSounds(),
  };
  const { dir: themeDir, index } = repo.createThemeFolder(dir, snapshot);
  const defaultsDir = path.join(dir, ".vertice-editor", "defaults", snapshot.themeId);
  fs.mkdirSync(defaultsDir, { recursive: true });
  for (const slot of rules.SOUND_SLOTS)
    fs.writeFileSync(path.join(defaultsDir, `${slot}.mp3`), MP3);
  return { dir, themeDir, themeId: snapshot.themeId, index };
}

class McpClient {
  constructor(repoDir) {
    this.child = spawn(
      process.execPath,
      [path.resolve(__dirname, "..", "mcp", "server.js"), "--repo", repoDir],
      { stdio: ["pipe", "pipe", "pipe"] },
    );
    this.buffer = "";
    this.pending = new Map();
    this.nextId = 1;
    this.child.stdout.setEncoding("utf8");
    this.child.stdout.on("data", (chunk) => {
      this.buffer += chunk;
      let newline;
      while ((newline = this.buffer.indexOf("\n")) >= 0) {
        const line = this.buffer.slice(0, newline).trim();
        this.buffer = this.buffer.slice(newline + 1);
        if (!line) continue;
        const message = JSON.parse(line);
        const waiter = this.pending.get(message.id);
        if (waiter) {
          this.pending.delete(message.id);
          waiter(message);
        }
      }
    });
  }

  request(method, params) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`MCP timeout on ${method}`));
      }, 5000);
      this.pending.set(id, (message) => {
        clearTimeout(timer);
        resolve(message);
      });
      this.child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    });
  }

  async tool(name, args) {
    const message = await this.request("tools/call", { name, arguments: args });
    assert.ok(message.result, `missing result for ${name}: ${JSON.stringify(message)}`);
    const payload = JSON.parse(message.result.content[0].text);
    return { result: message.result, payload };
  }

  close() {
    this.child.kill();
  }
}

async function withClient(fn) {
  const setup = setupTheme();
  const client = new McpClient(setup.dir);
  try {
    const init = await client.request("initialize", {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "test", version: "1" },
    });
    assert.equal(init.result.serverInfo.name, "vertice-themes");
    const listed = await client.request("tools/list", {});
    const names = listed.result.tools.map((tool) => tool.name);
    assert.ok(names.includes("vertice_update_css"));
    assert.ok(names.includes("vertice_add_image"));
    assert.ok(names.includes("vertice_set_sound"));
    await fn({ ...setup, client });
  } finally {
    client.close();
    fs.rmSync(setup.dir, { recursive: true, force: true });
  }
}

test("MCP lists, reads, validates and updates CSS with revision checks", async () => {
  await withClient(async ({ client, themeId, themeDir, dir }) => {
    const list = await client.tool("vertice_list_themes", {});
    assert.equal(list.payload.themes.length, 1);
    assert.equal(list.payload.themes[0].themeId, themeId);

    const read = await client.tool("vertice_read_theme", { themeId });
    assert.equal(read.payload.revision, 1);
    assert.equal(read.payload.css, ".sidebar { background-image: url([0]); }");

    const invalid = await client.tool("vertice_validate_theme", {
      themeId,
      css: ".sidebar { background: url([5]); }",
    });
    assert.equal(invalid.payload.ok, false);

    const updated = await client.tool("vertice_update_css", {
      themeId,
      css: ".sidebar { color: red; }",
      expectedRevision: 1,
    });
    assert.equal(updated.result.isError, undefined);
    assert.equal(updated.payload.ok, true);
    assert.equal(updated.payload.revision, 2);
    assert.equal(
      fs.readFileSync(path.join(themeDir, "styles.vertice-theme"), "utf8"),
      ".sidebar { color: red; }",
    );
    const marker = JSON.parse(
      fs.readFileSync(path.join(dir, ".vertice-editor", "mcp-apply.json"), "utf8"),
    );
    assert.equal(marker.action, "update_css");
    assert.equal(marker.themeId, themeId);
    assert.equal(marker.revision, 2);

    const conflict = await client.tool("vertice_update_css", {
      themeId,
      css: ".sidebar { color: blue; }",
      expectedRevision: 1,
    });
    assert.equal(conflict.result.isError, true);
    assert.equal(conflict.payload.code, "conflict");
    assert.equal(conflict.payload.currentRevision, 2);

    const badCss = await client.tool("vertice_update_css", {
      themeId,
      css: ".sidebar { color: red !important; }",
      expectedRevision: 2,
    });
    assert.equal(badCss.result.isError, true);
    assert.equal(badCss.payload.code, "invalid");
    assert.equal(
      fs.readFileSync(path.join(themeDir, "styles.vertice-theme"), "utf8"),
      ".sidebar { color: red; }",
    );
  });
});

test("MCP refuses CSS updates while the VS Code buffer is dirty", async () => {
  await withClient(async ({ client, themeId, themeDir, dir }) => {
    const folder = path.basename(themeDir);
    repo.writeJsonAtomic(path.join(dir, ".vertice-editor", "buffer-state.json"), {
      dirty: { [`${folder}/styles.vertice-theme`]: true },
    });
    const blocked = await client.tool("vertice_update_css", {
      themeId,
      css: ".sidebar { color: green; }",
      expectedRevision: 1,
    });
    assert.equal(blocked.result.isError, true);
    assert.equal(blocked.payload.code, "conflict");
    assert.equal(
      fs.readFileSync(path.join(themeDir, "styles.vertice-theme"), "utf8"),
      ".sidebar { background-image: url([0]); }",
    );
  });
});

test("MCP adds/removes images and rewrites CSS/index", async () => {
  await withClient(async ({ client, themeId, themeDir }) => {
    const added = await client.tool("vertice_add_image", {
      themeId,
      name: "nova.webp",
      mime: "image/webp",
      dataBase64: Buffer.from("webp-data").toString("base64"),
    });
    assert.equal(added.payload.ok, true);
    assert.equal(added.payload.image.index, 1);
    assert.equal(added.payload.reference, "url([1])");
    assert.ok(fs.existsSync(path.join(themeDir, "images", "nova.webp")));
    assert.equal(added.payload.revision, 2);

    const removed = await client.tool("vertice_remove_image", {
      themeId,
      index: 0,
    });
    assert.equal(removed.payload.ok, true);
    assert.equal(removed.payload.images.length, 1);
    assert.equal(removed.payload.images[0].file, "images/nova.webp");
    assert.equal(removed.payload.images[0].index, 0);
    assert.equal(removed.payload.cssChanged, true);
    assert.equal(
      fs.readFileSync(path.join(themeDir, "styles.vertice-theme"), "utf8"),
      ".sidebar { background-image: none; }",
    );
    assert.ok(!fs.existsSync(path.join(themeDir, "images", "a.png")));

    const tooBig = await client.tool("vertice_add_image", {
      themeId,
      name: "grande.png",
      mime: "image/png",
      dataBase64: Buffer.alloc(rules.MAX_IMAGE_BYTES + 1).toString("base64"),
    });
    assert.equal(tooBig.result.isError, true);

    const traversal = await client.tool("vertice_read_theme", {
      themeId: "../../etc",
    });
    assert.equal(traversal.result.isError, true);
  });
});

test("MCP sets and resets sounds with limits", async () => {
  await withClient(async ({ client, themeId, themeDir }) => {
    const set = await client.tool("vertice_set_sound", {
      themeId,
      slot: "join",
      name: "entrada.ogg",
      mime: "audio/ogg",
      dataBase64: Buffer.from("meu-ogg").toString("base64"),
    });
    assert.equal(set.payload.ok, true);
    assert.equal(set.payload.sound.kind, "custom");
    assert.equal(set.payload.sound.file, "sounds/join.ogg");
    assert.ok(fs.existsSync(path.join(themeDir, "sounds", "join.ogg")));
    assert.ok(!fs.existsSync(path.join(themeDir, "sounds", "join.mp3")));

    const reset = await client.tool("vertice_reset_sound", {
      themeId,
      slot: "join",
    });
    assert.equal(reset.payload.ok, true);
    assert.equal(reset.payload.sound.kind, "default");
    assert.equal(reset.payload.sound.file, "sounds/join.mp3");
    assert.ok(!fs.existsSync(path.join(themeDir, "sounds", "join.ogg")));

    const tooBig = await client.tool("vertice_set_sound", {
      themeId,
      slot: "join",
      name: "grande.mp3",
      dataBase64: Buffer.alloc(rules.MAX_SOUND_BYTES + 1).toString("base64"),
    });
    assert.equal(tooBig.result.isError, true);

    const badSlot = await client.tool("vertice_set_sound", {
      themeId,
      slot: "unknown",
      name: "x.mp3",
      dataBase64: MP3.toString("base64"),
    });
    assert.equal(badSlot.result.isError, true);
  });
});

test("MCP open_theme writes an open marker and resources can be read", async () => {
  await withClient(async ({ client, themeId, dir }) => {
    const opened = await client.tool("vertice_open_theme", { themeId });
    assert.equal(opened.payload.ok, true);
    const marker = JSON.parse(
      fs.readFileSync(path.join(dir, ".vertice-editor", "mcp-apply.json"), "utf8"),
    );
    assert.equal(marker.action, "open");
    assert.equal(marker.themeId, themeId);

    const resources = await client.request("resources/list", {});
    assert.ok(resources.result.resources.some((item) => item.uri === "vertice://themes"));
    const read = await client.request("resources/read", {
      uri: `vertice://theme/${encodeURIComponent(themeId)}/styles`,
    });
    assert.match(read.result.contents[0].text, /url\(\[0\]\)/);
  });
});
