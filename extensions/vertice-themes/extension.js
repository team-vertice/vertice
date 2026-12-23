// Vértice Temas: VS Code extension for the local themes repository.
// It owns the right secondary-sidebar panel, file watchers, repository index
// maintenance, live preview sync with the Vértice app and the embedded MCP.
"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { randomBytes, randomUUID } = require("node:crypto");
const vscode = require("vscode");
const repo = require("./repository");
const rules = require("./lib/rules");
const { createCompletionProvider } = require("./completion");
const {
  BridgeClient,
  normalizeBase,
  resolveServerUrl,
  createBridgeSession,
} = require("./bridge");

const PENDING_KEY = "vertice.pendingSession";
const SERVER_KEY = "vertice.serverUrl";
const ACTIVE_KEY = "vertice.activeTheme";
const SESSION_KEY = "vertice.activeSession";
const MCP_MARKER_REL = ".vertice-editor/mcp-apply.json";

const PREDEFINED_THEMES = [
  { id: "preset-vertice", label: "Vértice" },
  { id: "preset-nuuvia", label: "Nuuvia" },
  { id: "preset-aurora", label: "Aurora" },
  { id: "preset-midnight", label: "Midnight" },
  { id: "preset-nebula", label: "Nebula" },
  { id: "preset-aero7", label: "Aero 7 · Azul" },
  { id: "preset-aero7--pink", label: "Aero 7 · Rosa" },
  { id: "preset-aero7--white", label: "Aero 7 · Branco" },
  { id: "preset-aero7--graphite", label: "Aero 7 · Grafite" },
  { id: "preset-vista", label: "Aurora Vista" },
  { id: "preset-retro95", label: "Retrô 95 · Verde-petróleo" },
  { id: "preset-retro95--pink", label: "Retrô 95 · Rosa" },
  { id: "preset-retro95--white", label: "Retrô 95 · Branco" },
  { id: "preset-retro95--graphite", label: "Retrô 95 · Grafite" },
  { id: "preset-xp", label: "Luna XP · Azul" },
  { id: "preset-xp--metal", label: "Luna XP · Metálico" },
  { id: "preset-xp--black", label: "Luna XP · Preto" },
  { id: "preset-aeroglass", label: "AeroGlass · Azul-violeta" },
  { id: "preset-aeroglass--pink", label: "AeroGlass · Rosa" },
  { id: "preset-aeroglass--white", label: "AeroGlass · Branco" },
  { id: "preset-aeroglass--graphite", label: "AeroGlass · Grafite" },
  { id: "preset-snow", label: "Snow Leopard" },
  { id: "preset-mac-classic", label: "Macintosh Clássico" },
];

function normalizeRel(value) {
  return String(value ?? "").replace(/\\/g, "/").replace(/^\.\//, "");
}

function relFromRoot(root, target) {
  const relative = path.relative(root, target);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative))
    return null;
  return normalizeRel(relative);
}

function isStylesFile(fsPath) {
  return path.basename(fsPath) === "styles.vertice-theme";
}

function settingsHasMcp(folder) {
  try {
    const parsed = JSON.parse(
      fs.readFileSync(path.join(folder, ".vscode", "mcp.json"), "utf8"),
    );
    return Boolean(parsed?.servers?.["vertice-themes"]);
  } catch {
    return false;
  }
}

function panelState(file) {
  try {
    return fs.statSync(file).mtimeMs;
  } catch {
    return 0;
  }
}

class ThemeController {
  constructor(context, output) {
    this.context = context;
    this.output = output;
    this.repoDir = this.resolveRepoDir();
    this.mcpScriptPath = path.join(__dirname, "mcp", "server.js");
    this.themes = new Map();
    this.activeThemeId = null;
    this.panelProvider = null;
    this.diagnostics = vscode.languages.createDiagnosticCollection("vertice-themes");
    this.internalSaves = new Set();
    this.internalEdits = new Set();
    this.skipNextSave = new Set();
    this.disposables = [];
    this.mcpBusy = false;
    this.mcpMarkerMtime = 0;
    this.lastMcpAt = 0;
    this.presetCache = new Map();
  }

  resolveRepoDir() {
    const configuredRaw =
      vscode.workspace.getConfiguration("vertice").get("themesRepoPath") ||
      "~/VerticeThemes";
    let configured = repo.resolveRepoPath(configuredRaw, os.homedir());
    const defaultDir = repo.resolveRepoPath("~/VerticeThemes", os.homedir());
    if (
      path.resolve(configured) === path.resolve(defaultDir) &&
      !fs.existsSync(defaultDir)
    ) {
      const legacyDir = repo.resolveRepoPath("~/VerticeTemas", os.homedir());
      if (legacyDir !== defaultDir && fs.existsSync(legacyDir)) {
        try {
          fs.renameSync(legacyDir, defaultDir);
          this.output.appendLine(
            `[repo] pasta antiga movida: ${legacyDir} -> ${defaultDir}`,
          );
        } catch (error) {
          this.output.appendLine(
            `[repo] não foi possível mover ${legacyDir} para ${defaultDir}: ${error?.message || error}`,
          );
          configured = legacyDir;
        }
      }
    }
    const folders = vscode.workspace.workspaceFolders ?? [];
    for (const folder of folders) {
      const candidate = folder.uri.fsPath;
      if (path.resolve(candidate) === path.resolve(configured))
        return candidate;
      try {
        if (
          repo.listThemes(candidate).length > 0 ||
          fs.existsSync(path.join(candidate, ".vertice-editor")) ||
          settingsHasMcp(candidate)
        )
          return candidate;
      } catch {
        /* keep looking */
      }
    }
    return configured;
  }

  ensureRepo() {
    repo.ensureRepo(this.repoDir, {
      mcpScriptPath: this.mcpScriptPath,
      nodePath: "node",
    });
  }

  isThemesWorkspace() {
    const resolvedRepo = path.resolve(this.repoDir);
    return (vscode.workspace.workspaceFolders ?? []).some((folder) => {
      const candidate = path.resolve(folder.uri.fsPath);
      return (
        candidate === resolvedRepo ||
        resolvedRepo.startsWith(`${candidate}${path.sep}`) ||
        candidate.startsWith(`${resolvedRepo}${path.sep}`) ||
        fs.existsSync(path.join(candidate, ".vertice-editor", "repo.json"))
      );
    });
  }

  updateWorkspaceContext() {
    void vscode.commands.executeCommand(
      "setContext",
      "vertice.themesWorkspace",
      this.isThemesWorkspace(),
    );
  }

  async openThemesFolderCommand() {
    this.ensureRepo();
    try {
      await vscode.commands.executeCommand(
        "vscode.openFolder",
        vscode.Uri.file(this.repoDir),
        { forceNewWindow: true },
      );
    } catch (error) {
      void vscode.window.showErrorMessage(
        `Vértice Temas: não foi possível abrir a pasta de temas: ${error?.message || error}`,
      );
    }
  }

  async initialize() {
    this.ensureRepo();
    this.loadThemes();
    this.setupWatchers();
    this.writeBufferState();
    this.startMcpPoll();
    await this.processPendingSession();
    await this.resumeActiveSession();
    this.refreshPanel();
  }

  themeState(themeId) {
    return this.themes.get(themeId) ?? null;
  }

  activeState() {
    return this.activeThemeId
      ? this.themes.get(this.activeThemeId) ?? null
      : null;
  }

  stateByFolder(folder) {
    for (const state of this.themes.values())
      if (state.folder === folder) return state;
    return null;
  }

  stateForStylesPath(fsPath) {
    const target = path.resolve(fsPath);
    for (const state of this.themes.values())
      if (path.resolve(repo.stylesPath(state.dir)) === target) return state;
    return null;
  }

  findStylesDoc(state) {
    const target = path.resolve(repo.stylesPath(state.dir));
    return (
      vscode.workspace.textDocuments.find(
        (doc) => !doc.isClosed && path.resolve(doc.uri.fsPath) === target,
      ) ?? null
    );
  }

  readCurrentCss(state) {
    const doc = this.findStylesDoc(state);
    if (doc) return doc.getText();
    return repo.readThemeCss(state.dir);
  }

  markIgnored(state, relative) {
    state.ignoredChanges ??= new Map();
    state.ignoredChanges.set(normalizeRel(relative), Date.now());
  }

  consumeIgnored(state, relative) {
    const key = normalizeRel(relative);
    const ignored = state.ignoredChanges;
    if (!ignored || !ignored.has(key)) return false;
    const at = ignored.get(key);
    ignored.delete(key);
    return Date.now() - at < 8000;
  }

  loadDefaults(themeId) {
    const folder = path.join(
      this.repoDir,
      ".vertice-editor",
      "defaults",
      repo.defaultsFolderName(themeId),
    );
    const defaults = new Map();
    let entries;
    try {
      entries = fs.readdirSync(folder, { withFileTypes: true });
    } catch {
      return defaults;
    }
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const ext = rules.extensionOf(entry.name);
      const mime = rules.AUDIO_MIME_BY_EXT[ext];
      const base = ext
        ? entry.name.slice(0, -(ext.length + 1))
        : entry.name;
      const slot = rules.SOUND_SLOTS.find(
        (name) => name.toLowerCase() === base.toLowerCase(),
      );
      if (!slot || !mime) continue;
      try {
        defaults.set(slot, {
          slot,
          bytes: fs.readFileSync(path.join(folder, entry.name)),
          mime,
          name: entry.name,
        });
      } catch {
        /* ignore unreadable default */
      }
    }
    return defaults;
  }

  writeDefaults(themeId, entries) {
    const folder = path.join(
      this.repoDir,
      ".vertice-editor",
      "defaults",
      repo.defaultsFolderName(themeId),
    );
    fs.mkdirSync(folder, { recursive: true });
    try {
      for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
        if (entry.isFile())
          fs.rmSync(path.join(folder, entry.name), { force: true });
      }
    } catch {
      /* new folder */
    }
    const defaults = new Map();
    for (const entry of entries ?? []) {
      if (!entry?.slot || !rules.SOUND_SLOTS.includes(entry.slot)) continue;
      const bytes =
        entry.bytes instanceof Uint8Array
          ? Buffer.from(entry.bytes)
          : repo.decodeBase64(entry.dataBase64);
      if (!bytes || !bytes.length) continue;
      const mime =
        rules.audioMimeFromName(entry.name || `${entry.slot}.mp3`, entry.mime) ||
        "audio/mpeg";
      const extension = rules.audioExtFor(mime, entry.name);
      const fileName = `${entry.slot}.${extension}`;
      repo.writeFileAtomic(path.join(folder, fileName), bytes);
      defaults.set(entry.slot, {
        slot: entry.slot,
        bytes,
        mime,
        name: fileName,
      });
    }
    return defaults;
  }

  loadThemes() {
    this.themes.clear();
    const items = repo.listThemes(this.repoDir);
    for (const item of items) {
      const state = this.makeState(item.index.themeId, item.dir, item.index);
      this.themes.set(state.themeId, state);
    }
    const remembered =
      this.context.workspaceState.get(ACTIVE_KEY) ??
      this.context.globalState.get(ACTIVE_KEY);
    if (remembered && this.themes.has(remembered))
      this.activeThemeId = remembered;
    else if (this.themes.size)
      this.activeThemeId = [...this.themes.keys()][0];
    else this.activeThemeId = null;
  }

  makeState(themeId, dir, index, options = {}) {
    const state = {
      themeId,
      dir,
      folder: path.basename(dir),
      index: repo.normalizeIndex(index, themeId),
      client: options.client ?? null,
      server: options.server ?? null,
      knownAssets: new Set(options.knownAssets ?? []),
      defaults: this.loadDefaults(themeId),
      errors: [],
      dirty: false,
      pendingStage: false,
      reconciling: false,
      queuedChanges: null,
      queuedStage: false,
      reconcileTimer: null,
      draftTimer: null,
      syncChain: Promise.resolve(),
      suppressedUntil: 0,
      ignoredChanges: new Map(),
      lastErrorKey: "",
    };
    return state;
  }

  rememberActive() {
    if (!this.activeThemeId) return;
    void this.context.workspaceState.update(ACTIVE_KEY, this.activeThemeId);
    void this.context.globalState.update(ACTIVE_KEY, this.activeThemeId);
  }

  async setActiveTheme(themeId, { open = true } = {}) {
    const state = this.themes.get(themeId);
    if (!state) return;
    this.activeThemeId = themeId;
    this.rememberActive();
    this.writeBufferState();
    if (open) await this.openStylesDoc(state);
    this.refreshPanel();
  }

  async openStylesDoc(state, { preserveFocus = false } = {}) {
    try {
      const uri = vscode.Uri.file(repo.stylesPath(state.dir));
      const doc = await vscode.workspace.openTextDocument(uri);
      const editor = await vscode.window.showTextDocument(doc, {
        preview: false,
        preserveFocus,
      });
      const validation = rules.validateAdvancedCss(
        doc.getText(),
        state.index.images.length,
      );
      this.applyDiagnostics(state, validation.diagnostics);
      return { doc, editor };
    } catch (error) {
      this.output.appendLine(`[open] ${error?.message || error}`);
      return null;
    }
  }

  writeBufferState() {
    try {
      const dirty = {};
      for (const state of this.themes.values()) {
        const doc = this.findStylesDoc(state);
        if (doc?.isDirty)
          dirty[`${state.folder}/styles.vertice-theme`] = true;
      }
      repo.writeJsonAtomic(
        path.join(this.repoDir, ".vertice-editor", "buffer-state.json"),
        {
          dirty,
          activeThemeId: this.activeThemeId,
          updatedAt: Date.now(),
        },
      );
    } catch {
      /* buffer state is advisory for the MCP */
    }
  }

  applyDiagnostics(state, diagnostics) {
    const uri = vscode.Uri.file(repo.stylesPath(state.dir));
    const list = (diagnostics ?? []).map((item) => {
      const line = Math.max(0, (Number(item.line) || 1) - 1);
      const column = Math.max(0, (Number(item.column) || 1) - 1);
      const diagnostic = new vscode.Diagnostic(
        new vscode.Range(line, column, line, column + 1),
        item.message || "CSS inválido.",
        item.severity === "warning"
          ? vscode.DiagnosticSeverity.Warning
          : vscode.DiagnosticSeverity.Error,
      );
      diagnostic.source = "Vértice Temas";
      if (item.code) diagnostic.code = item.code;
      return diagnostic;
    });
    this.diagnostics.set(uri, list);
  }

  async replaceDocumentClean(state, doc, content) {
    if (!doc || doc.isClosed) return;
    if (doc.getText() === content) return;
    const key = doc.uri.toString();
    this.internalEdits.add(key);
    this.internalSaves.add(key);
    try {
      const edit = new vscode.WorkspaceEdit();
      const range = new vscode.Range(
        doc.positionAt(0),
        doc.positionAt(doc.getText().length),
      );
      edit.replace(doc.uri, range, content);
      await vscode.workspace.applyEdit(edit);
      if (doc.isDirty) await doc.save();
    } finally {
      this.internalEdits.delete(key);
      this.internalSaves.delete(key);
    }
  }

  async applyCssRewrite(state, css) {
    const doc = this.findStylesDoc(state);
    if (doc?.isDirty) {
      const key = doc.uri.toString();
      this.internalEdits.add(key);
      try {
        const edit = new vscode.WorkspaceEdit();
        const range = new vscode.Range(
          doc.positionAt(0),
          doc.positionAt(doc.getText().length),
        );
        edit.replace(doc.uri, range, css);
        await vscode.workspace.applyEdit(edit);
      } finally {
        this.internalEdits.delete(key);
      }
      this.scheduleDraft(state);
      return;
    }
    repo.writeFileAtomic(repo.stylesPath(state.dir), css);
    if (doc) await this.replaceDocumentClean(state, doc, css);
  }

  setupWatchers() {
    const root = vscode.Uri.file(this.repoDir);
    const addWatcher = (pattern) => {
      const watcher = vscode.workspace.createFileSystemWatcher(
        new vscode.RelativePattern(root, pattern),
      );
      const handle = (uri) => void this.onRepoFileEvent(uri);
      watcher.onDidCreate(handle);
      watcher.onDidChange(handle);
      watcher.onDidDelete(handle);
      this.disposables.push(watcher);
    };
    addWatcher("*/styles.vertice-theme");
    addWatcher("*/images/*");
    addWatcher("*/sounds/*");
    addWatcher(".vertice-editor/*");

    this.disposables.push(
      vscode.workspace.onDidChangeTextDocument((event) =>
        this.onDocumentChange(event),
      ),
      vscode.workspace.onDidSaveTextDocument((doc) =>
        this.onDocumentSave(doc),
      ),
      vscode.workspace.onDidCloseTextDocument((doc) =>
        this.onDocumentClose(doc),
      ),
      vscode.workspace.onDidRenameFiles((event) =>
        this.onDidRenameFiles(event),
      ),
      vscode.workspace.onDidChangeWorkspaceFolders(() =>
        this.updateWorkspaceContext(),
      ),
      vscode.window.onDidChangeActiveTextEditor((editor) => {
        if (!editor) return;
        const state = this.stateForStylesPath(editor.document.uri.fsPath);
        if (state && state.themeId !== this.activeThemeId) {
          this.activeThemeId = state.themeId;
          this.rememberActive();
          this.refreshPanel();
        }
      }),
    );
  }

  startMcpPoll() {
    const timer = setInterval(() => {
      void this.handleMcpMarker();
    }, 1200);
    timer.unref?.();
    this.disposables.push({ dispose: () => clearInterval(timer) });
  }

  onRepoFileEvent(uri) {
    if (!uri || uri.scheme !== "file") return;
    const relative = relFromRoot(this.repoDir, uri.fsPath);
    if (!relative) return;
    if (relative === MCP_MARKER_REL || relative.startsWith(".vertice-editor/")) {
      if (relative === MCP_MARKER_REL) void this.handleMcpMarker();
      return;
    }
    if (relative.startsWith(".vscode/") || relative.startsWith(".git/")) return;
    const base = path.basename(relative);
    if (base.startsWith(".") || base.endsWith(".tmp") || base.endsWith("~"))
      return;
    const parts = relative.split("/");
    if (parts.length < 2) return;
    const folder = parts[0];
    const inner = parts.slice(1).join("/");
    const state = this.stateByFolder(folder);
    if (!state) return;
    if (Date.now() < (state.suppressedUntil || 0)) return;
    if (inner === "styles.vertice-theme") {
      void this.onExternalStylesChange(state);
      return;
    }
    if (inner.startsWith("images/") || inner.startsWith("sounds/")) {
      this.scheduleReconcile(state, inner);
    }
  }

  async onExternalStylesChange(state) {
    if (this.hasPendingMcpMarker(state.themeId)) return;
    const doc = this.findStylesDoc(state);
    if (doc?.isDirty) return;
    const css = repo.readThemeCss(state.dir);
    if (doc) await this.replaceDocumentClean(state, doc, css);
    const validation = rules.validateAdvancedCss(
      css,
      state.index.images.length,
    );
    this.applyDiagnostics(state, validation.diagnostics);
    if (validation.ok && state.client && !state.client.stopped) {
      try {
        await state.client.postEvent({ type: "draft", css });
      } catch {
        /* session closed */
      }
    }
    this.refreshPanel();
  }

  scheduleReconcile(state, relative) {
    state.pendingChanges ??= new Set();
    state.pendingChanges.add(normalizeRel(relative));
    clearTimeout(state.reconcileTimer);
    state.reconcileTimer = setTimeout(() => {
      if (this.hasPendingMcpMarker(state.themeId)) return;
      const changes = state.pendingChanges ?? new Set();
      state.pendingChanges = null;
      void this.reconcileTheme(state, { changedFiles: changes });
    }, 170);
  }

  hasPendingMcpMarker(themeId) {
    const marker = repo.readJson(
      path.join(this.repoDir, ".vertice-editor", "mcp-apply.json"),
      null,
    );
    return Boolean(
      marker &&
        themeId &&
        marker.themeId === themeId &&
        Number(marker.at) > this.lastMcpAt,
    );
  }

  async reconcileTheme(state, options = {}) {
    if (state.reconciling) {
      state.queuedChanges ??= new Set();
      for (const file of options.changedFiles ?? [])
        state.queuedChanges.add(normalizeRel(file));
      state.queuedStage = state.queuedStage || !options.skipStage;
      return;
    }
    state.reconciling = true;
    try {
      const changedFiles = new Set();
      for (const file of options.changedFiles ?? []) {
        if (!this.consumeIgnored(state, file)) changedFiles.add(file);
      }
      const imageChanges = new Set(
        [...changedFiles].filter((file) => file.startsWith("images/")),
      );
      const soundChanges = new Set(
        [...changedFiles].filter((file) => file.startsWith("sounds/")),
      );
      const doc = this.findStylesDoc(state);
      const openCss = doc ? doc.getText() : undefined;
      const imageResult = repo.reconcileImages(state.dir, state.index, {
        changedFiles: imageChanges,
        cssText: openCss,
        writeCss: false,
        writeIndex: false,
      });
      const soundResult = repo.reconcileSounds(state.dir, imageResult.index, {
        changedFiles: soundChanges,
        defaults: state.defaults,
        writeIndex: false,
      });
      for (const restored of soundResult.restored ?? [])
        this.markIgnored(state, restored.file);
      const errors = [...imageResult.errors, ...soundResult.errors];
      const nextIndex = repo.normalizeIndex(
        soundResult.index,
        state.themeId,
      );
      const indexChanged =
        JSON.stringify(nextIndex) !== JSON.stringify(state.index);
      if (indexChanged) state.index = repo.writeIndex(state.dir, nextIndex);
      else state.index = nextIndex;
      if (imageResult.cssChanged) await this.applyCssRewrite(state, imageResult.css);
      const changed = imageResult.changed || soundResult.changed;
      if (changed) state.pendingStage = true;
      state.errors = errors;
      const errorKey = errors
        .map((item) => `${item.code}:${item.file || item.slot || ""}`)
        .join("|");
      if (errorKey !== state.lastErrorKey) {
        state.lastErrorKey = errorKey;
        if (errors.length)
          void vscode.window.showWarningMessage(
            `Vértice Temas: ${errors[0].message || errors[0].code}`,
          );
      }
      if (changed && !options.skipStage) await this.syncStage(state);
      this.refreshPanel();
    } catch (error) {
      this.output.appendLine(
        `[reconcile] ${error?.stack || error?.message || error}`,
      );
      state.errors = [
        { code: "error", message: String(error?.message || error) },
      ];
      this.refreshPanel();
    } finally {
      state.reconciling = false;
      if (state.queuedChanges || state.queuedStage) {
        const changes = state.queuedChanges ?? new Set();
        const stage = state.queuedStage;
        state.queuedChanges = null;
        state.queuedStage = false;
        void this.reconcileTheme(state, {
          changedFiles: changes,
          skipStage: !stage,
        });
      }
    }
  }

  enqueueSync(state, task) {
    const run = () => task();
    state.syncChain = state.syncChain.then(run, run);
    return state.syncChain;
  }

  buildPayload(state) {
    const css = this.readCurrentCss(state);
    const images = [];
    for (const entry of state.index.images) {
      const file = path.join(state.dir, entry.file);
      let dataBase64;
      if (!entry.assetId || !state.knownAssets.has(entry.assetId)) {
        if (!fs.existsSync(file))
          throw new Error(`Imagem ausente: ${entry.file}`);
        dataBase64 = fs.readFileSync(file).toString("base64");
      }
      images.push({
        index: entry.index,
        assetId: entry.assetId || undefined,
        name: entry.name,
        mime: entry.mime,
        size: entry.size,
        ...(dataBase64 ? { dataBase64 } : {}),
      });
    }
    const sounds = [];
    for (const entry of state.index.sounds) {
      let dataBase64;
      if (
        entry.kind === "custom" &&
        (!entry.assetId || !state.knownAssets.has(entry.assetId))
      ) {
        const file = path.join(state.dir, entry.file);
        if (!fs.existsSync(file))
          throw new Error(`Som ausente: ${entry.file}`);
        dataBase64 = fs.readFileSync(file).toString("base64");
      }
      sounds.push({
        slot: entry.slot,
        kind: entry.kind,
        ...(entry.kind === "custom" && entry.assetId
          ? { assetId: entry.assetId }
          : {}),
        name: entry.name,
        mime: entry.mime,
        size: entry.size,
        ...(dataBase64 ? { dataBase64 } : {}),
      });
    }
    return { css, images, sounds, revision: state.index.revision };
  }

  applySyncResult(state, result) {
    if (!result?.ok) return;
    let changed = false;
    if (Array.isArray(result.imageAssetIds)) {
      for (const [index, assetId] of result.imageAssetIds.entries()) {
        const entry = state.index.images[index];
        if (!entry || !assetId) continue;
        state.knownAssets.add(assetId);
        if (entry.assetId !== assetId) {
          entry.assetId = assetId;
          changed = true;
        }
      }
    }
    if (result.soundAssetIds && typeof result.soundAssetIds === "object") {
      for (const [slot, assetId] of Object.entries(result.soundAssetIds)) {
        if (!assetId) continue;
        const entry = state.index.sounds.find((item) => item.slot === slot);
        if (!entry) continue;
        state.knownAssets.add(assetId);
        if (entry.kind === "custom" && entry.assetId !== assetId) {
          entry.assetId = assetId;
          changed = true;
        }
      }
    }
    if (changed) state.index = repo.writeIndex(state.dir, state.index);
  }

  syncStage(state) {
    if (!state.client || state.client.stopped) {
      state.pendingStage = true;
      this.refreshPanel();
      return Promise.resolve(null);
    }
    return this.enqueueSync(state, async () => {
      try {
        const payload = this.buildPayload(state);
        const result = await state.client.request("stage", payload, 25000);
        this.applySyncResult(state, result);
        if (!result.ok) {
          if (
            result.code === "invalid-css" &&
            Array.isArray(result.diagnostics) &&
            result.diagnostics.length
          ) {
            this.applyDiagnostics(state, result.diagnostics);
          }
          const message = result.error || result.code || "Falha na prévia.";
          state.errors = [
            ...(state.errors ?? []).filter((item) => item.code !== "stage"),
            { code: result.code || "stage", message },
          ];
          this.output.appendLine(`[stage] ${message}`);
        } else {
          state.pendingStage = true;
          state.errors = (state.errors ?? []).filter(
            (item) => item.code !== "stage",
          );
        }
        this.refreshPanel();
        return result;
      } catch (error) {
        this.output.appendLine(`[stage] ${error?.message || error}`);
        return {
          ok: false,
          code: "network",
          error: String(error?.message || error),
        };
      }
    });
  }

  syncCommit(state, { bumpRevision = false } = {}) {
    if (!state.client || state.client.stopped)
      return Promise.resolve({
        ok: false,
        code: "not-connected",
        error: "Sem sessão ativa com o Vértice.",
      });
    return this.enqueueSync(state, async () => {
      try {
        const payload = this.buildPayload(state);
        const result = await state.client.request("commit", payload, 60000);
        if (result.ok) {
          this.applySyncResult(state, result);
          if (bumpRevision) {
            state.index.revision = (Number(state.index.revision) || 1) + 1;
            state.index = repo.writeIndex(state.dir, state.index);
          }
          state.pendingStage = false;
          state.dirty = Boolean(this.findStylesDoc(state)?.isDirty);
          state.errors = (state.errors ?? []).filter(
            (item) => item.code !== "commit",
          );
          const doc = this.findStylesDoc(state);
          const validation = rules.validateAdvancedCss(
            doc ? doc.getText() : repo.readThemeCss(state.dir),
            state.index.images.length,
          );
          this.applyDiagnostics(state, validation.diagnostics);
        } else {
          if (
            result.code === "invalid-css" &&
            Array.isArray(result.diagnostics) &&
            result.diagnostics.length
          ) {
            this.applyDiagnostics(state, result.diagnostics);
          }
          const message = result.error || result.code || "Falha ao salvar.";
          state.errors = [
            ...(state.errors ?? []).filter((item) => item.code !== "commit"),
            { code: result.code || "commit", message },
          ];
          this.output.appendLine(`[commit] ${message}`);
        }
        this.writeBufferState();
        this.refreshPanel();
        return result;
      } catch (error) {
        const message = String(error?.message || error);
        this.output.appendLine(`[commit] ${message}`);
        return { ok: false, code: "network", error: message };
      }
    });
  }

  scheduleDraft(state) {
    clearTimeout(state.draftTimer);
    state.draftTimer = setTimeout(() => void this.pushDraft(state), 230);
  }

  async pushDraft(state) {
    const doc = this.findStylesDoc(state);
    if (!doc) return;
    state.dirty = doc.isDirty;
    const css = doc.getText();
    const validation = rules.validateAdvancedCss(
      css,
      state.index.images.length,
    );
    this.applyDiagnostics(state, validation.diagnostics);
    this.writeBufferState();
    if (!validation.ok) {
      this.refreshPanel();
      return;
    }
    const revision = state.index.revision;
    const sendDraft = async () => {
      if (!state.client || state.client.stopped) {
        const connected = await this.connectThemeSession(state);
        if (!connected) return null;
      }
      const result = await state.client.request(
        "draft",
        { css, revision },
        3000,
      );
      if (result?.ok === false) {
        this.output.appendLine(
          `[draft] ${result.error || result.code || "CSS rejeitado"}`,
        );
      }
      return result;
    };
    try {
      await sendDraft();
    } catch (error) {
      // The app or server may have restarted since the session was opened.
      this.output.appendLine(
        `[draft] sessão antiga (${error?.message || error}), reconectando…`,
      );
      try {
        state.client?.stop();
      } catch {
        /* already stopped */
      }
      state.client = null;
      await this.clearRememberedSession(state.themeId);
      try {
        await sendDraft();
      } catch (retryError) {
        this.output.appendLine(
          `[draft] ${retryError?.message || retryError}`,
        );
      }
    }
    this.refreshPanel();
  }

  onDocumentChange(event) {
    const doc = event.document;
    const state = this.stateForStylesPath(doc.uri.fsPath);
    if (!state) return;
    if (this.internalEdits.has(doc.uri.toString())) return;
    state.dirty = doc.isDirty;
    this.writeBufferState();
    if (doc.isDirty) this.scheduleDraft(state);
    else {
      clearTimeout(state.draftTimer);
      this.refreshPanel();
    }
  }

  async onDocumentSave(doc) {
    const key = doc.uri.toString();
    if (this.internalSaves.has(key) || this.skipNextSave.has(key)) {
      this.skipNextSave.delete(key);
      return;
    }
    const state = this.stateForStylesPath(doc.uri.fsPath);
    if (!state) return;
    state.dirty = false;
    this.writeBufferState();
    const validation = rules.validateAdvancedCss(
      doc.getText(),
      state.index.images.length,
    );
    this.applyDiagnostics(state, validation.diagnostics);
    if (!validation.ok) {
      void vscode.window.showErrorMessage(
        "Vértice Temas: corrija os erros de CSS antes de salvar no Vértice.",
      );
      this.refreshPanel();
      return;
    }
    await this.commitState(state, { bumpRevision: true });
  }

  onDocumentClose(doc) {
    const state = this.stateForStylesPath(doc.uri.fsPath);
    if (!state) return;
    const wasDirty = state.dirty || doc.isDirty;
    state.dirty = false;
    this.writeBufferState();
    if (wasDirty && state.client && !state.client.stopped) {
      void this.enqueueSync(state, async () => {
        try {
          await state.client.request("discard", {}, 8000);
        } catch {
          /* session closed */
        }
        state.pendingStage = false;
        this.applyDiagnostics(state, []);
        this.refreshPanel();
      });
    }
  }

  async onDidRenameFiles(event) {
    for (const file of event.files ?? []) {
      const oldRel = relFromRoot(this.repoDir, file.oldUri.fsPath);
      const newRel = relFromRoot(this.repoDir, file.newUri.fsPath);
      if (!oldRel || !newRel) continue;
      const oldParts = oldRel.split("/");
      const newParts = newRel.split("/");
      if (oldParts[0] !== newParts[0]) continue;
      const state = this.stateByFolder(oldParts[0]);
      if (!state) continue;
      const oldInner = oldParts.slice(1).join("/");
      const newInner = newParts.slice(1).join("/");
      try {
        if (
          oldInner.startsWith("images/") &&
          newInner.startsWith("images/")
        ) {
          const result = repo.renameImage(
            state.dir,
            state.index,
            oldInner,
            newInner,
          );
          if (result.changed) {
            state.index = result.index;
            this.markIgnored(state, newInner);
            state.pendingStage = true;
            await this.syncStage(state);
            this.refreshPanel();
          } else if (result.error) {
            void vscode.window.showWarningMessage(
              `Vértice Temas: ${result.error}`,
            );
          }
        } else if (
          oldInner.startsWith("sounds/") &&
          newInner.startsWith("sounds/")
        ) {
          const result = repo.renameSound(
            state.dir,
            state.index,
            oldInner,
            newInner,
          );
          if (result.changed) {
            state.index = result.index;
            this.markIgnored(state, newInner);
            state.pendingStage = true;
            await this.syncStage(state);
            this.refreshPanel();
          } else if (result.error) {
            void vscode.window.showWarningMessage(
              `Vértice Temas: ${result.error}`,
            );
          }
        }
      } catch (error) {
        this.output.appendLine(`[rename] ${error?.message || error}`);
      }
    }
  }

  async saveActive() {
    const state = this.activeState();
    if (!state) return;
    const doc = this.findStylesDoc(state);
    if (doc?.isDirty) {
      await doc.save();
      this.refreshPanel();
      return;
    }
    state.dirty = false;
    await this.commitState(state, { bumpRevision: true });
  }

  async commitState(state, { bumpRevision = true } = {}) {
    const doc = this.findStylesDoc(state);
    const css = doc ? doc.getText() : repo.readThemeCss(state.dir);
    const validation = rules.validateAdvancedCss(
      css,
      state.index.images.length,
    );
    this.applyDiagnostics(state, validation.diagnostics);
    if (!validation.ok) {
      void vscode.window.showErrorMessage(
        "Vértice Temas: CSS inválido. Corrija os erros antes de salvar.",
      );
      this.refreshPanel();
      return { ok: false, code: "invalid-css", error: "CSS inválido." };
    }
    if (!state.client || state.client.stopped)
      await this.connectThemeSession(state);
    await this.reconcileTheme(state, { skipStage: true });
    const result = await this.syncCommit(state, { bumpRevision });
    if (result?.ok) {
      void vscode.window.setStatusBarMessage(
        "Tema salvo no Vértice.",
        3000,
      );
    } else if (result && result.code !== "not-connected") {
      void vscode.window.showErrorMessage(
        `Vértice Temas: não foi possível salvar: ${result.error || result.code}`,
      );
    } else if (result?.code === "not-connected") {
      void vscode.window.showWarningMessage(
        "Vértice Temas: alterações mantidas no repositório; abra o tema pelo Vértice para sincronizar.",
      );
    }
    this.refreshPanel();
    return result;
  }

  async insertImageReference(themeId, index) {
    const state = this.themes.get(themeId ?? this.activeThemeId);
    if (!state) return;
    if (
      !state.index.images.some((image) => image.index === Number(index))
    ) {
      void vscode.window.showWarningMessage("Imagem não encontrada no índice.");
      return;
    }
    let editor = vscode.window.activeTextEditor;
    const expected = path.resolve(repo.stylesPath(state.dir));
    if (!editor || path.resolve(editor.document.uri.fsPath) !== expected) {
      const opened = await this.openStylesDoc(state);
      editor = opened?.editor;
    }
    if (!editor) return;
    const token = `url([${Number(index)}])`;
    await editor.edit((builder) => {
      for (const selection of editor.selections)
        builder.insert(selection.active, token);
    });
    await vscode.window.showTextDocument(editor.document, {
      preview: false,
      viewColumn: editor.viewColumn,
    });
  }

  async replaceSoundFromPicker(themeId, slot) {
    const state = this.themes.get(themeId ?? this.activeThemeId);
    if (!state || !rules.SOUND_SLOTS.includes(slot)) return;
    const picked = await vscode.window.showOpenDialog({
      canSelectMany: false,
      title: `Substituir som ${slot}`,
      filters: {
        Áudio: ["mp3", "ogg", "wav", "webm", "m4a"],
      },
    });
    if (!picked?.length) return;
    const fsPath = picked[0].fsPath;
    const name = path.basename(fsPath);
    const bytes = fs.readFileSync(fsPath);
    const mime = rules.audioMimeFromName(name);
    if (
      !mime ||
      !rules.AUDIO_MIME.has(mime) ||
      !bytes.length ||
      bytes.length > rules.MAX_SOUND_BYTES
    ) {
      void vscode.window.showErrorMessage(
        "Som inválido. Use MP3, OGG, WAV, WebM ou M4A de até 2 MB.",
      );
      return;
    }
    try {
      const result = repo.setSoundFile(state.dir, state.index, slot, {
        bytes,
        mime,
        name,
      });
      state.index = result.index;
      this.markIgnored(state, result.file);
      state.pendingStage = true;
      await this.syncStage(state);
      this.refreshPanel();
      void vscode.window.setStatusBarMessage(
        "Som atualizado na prévia. Salve (Ctrl+S) para confirmar no Vértice.",
        3000,
      );
    } catch (error) {
      void vscode.window.showErrorMessage(
        `Vértice Temas: ${error?.message || error}`,
      );
    }
  }

  async useDefaultSound(themeId, slot) {
    const state = this.themes.get(themeId ?? this.activeThemeId);
    if (!state || !rules.SOUND_SLOTS.includes(slot)) return;
    let fallback = state.defaults?.get(slot);
    if (!fallback) {
      const loaded = this.loadDefaults(state.themeId);
      state.defaults = loaded;
      fallback = loaded.get(slot);
    }
    if (!fallback) {
      void vscode.window.showErrorMessage(
        `Som padrão indisponível para ${slot}. Abra o tema pelo Vértice novamente.`,
      );
      return;
    }
    try {
      const result = repo.resetSound(
        state.dir,
        state.index,
        slot,
        fallback,
      );
      state.index = result.index;
      this.markIgnored(state, result.file);
      state.pendingStage = true;
      await this.syncStage(state);
      this.refreshPanel();
      void vscode.window.setStatusBarMessage(
        "Som padrão restaurado na prévia. Salve (Ctrl+S) para confirmar.",
        3000,
      );
    } catch (error) {
      void vscode.window.showErrorMessage(
        `Vértice Temas: ${error?.message || error}`,
      );
    }
  }

  async handleMcpMarker() {
    if (this.mcpBusy) return;
    const markerFile = path.join(this.repoDir, ".vertice-editor", "mcp-apply.json");
    let marker;
    try {
      marker = JSON.parse(fs.readFileSync(markerFile, "utf8"));
    } catch {
      return;
    }
    const markerMtime = panelState(markerFile);
    if (!marker || !marker.themeId) return;
    if (
      Number(marker.at) <= this.lastMcpAt &&
      markerMtime <= this.mcpMarkerMtime
    )
      return;
    this.mcpBusy = true;
    this.lastMcpAt = Math.max(this.lastMcpAt, Number(marker.at) || 0);
    this.mcpMarkerMtime = Math.max(this.mcpMarkerMtime, markerMtime);
    try {
      const state = this.themes.get(marker.themeId) ??
        (marker.folder ? this.stateByFolder(marker.folder) : null);
      if (!state) {
        this.loadThemes();
        this.refreshPanel();
        return;
      }
      if (marker.action === "open") {
        await this.setActiveTheme(state.themeId, { open: true });
        this.refreshPanel();
        return;
      }
      const doc = this.findStylesDoc(state);
      if (
        (marker.action === "update_css" ||
          marker.action === "remove_image") &&
        doc?.isDirty
      ) {
        void vscode.window.showWarningMessage(
          "Conflito: o MCP tentou alterar o tema enquanto há mudanças não salvas em styles.vertice-theme. Salve ou descarte no VS Code.",
        );
        return;
      }
      clearTimeout(state.reconcileTimer);
      state.pendingChanges = null;
      state.index = repo.readIndex(state.dir);
      // Files written by the MCP must not be misinterpreted as manual
      // replacements by the file watchers.
      for (const image of state.index.images) this.markIgnored(state, image.file);
      for (const sound of state.index.sounds) this.markIgnored(state, sound.file);
      if (
        marker.action === "update_css" ||
        marker.action === "remove_image"
      ) {
        const css = repo.readThemeCss(state.dir);
        if (doc) await this.replaceDocumentClean(state, doc, css);
        const validation = rules.validateAdvancedCss(
          css,
          state.index.images.length,
        );
        this.applyDiagnostics(state, validation.diagnostics);
      }
      state.pendingStage = true;
      const result = await this.syncCommit(state, { bumpRevision: false });
      if (result?.ok) {
        void vscode.window.setStatusBarMessage(
          "Alteração do MCP aplicada e salva no Vértice.",
          3000,
        );
      } else if (result && result.code !== "not-connected") {
        void vscode.window.showErrorMessage(
          `Vértice Temas (MCP): ${result.error || result.code}`,
        );
      }
      this.refreshPanel();
    } catch (error) {
      this.output.appendLine(`[mcp] ${error?.stack || error?.message || error}`);
    } finally {
      this.mcpBusy = false;
    }
  }

  async rememberSession(server, client, themeId) {
    if (!client?.sessionId || !client?.token || !themeId) return;
    await this.context.workspaceState.update(SESSION_KEY, {
      server: normalizeBase(server),
      sessionId: client.sessionId,
      token: client.token,
      themeId,
    });
  }

  async clearRememberedSession(themeId) {
    const saved = this.context.workspaceState.get(SESSION_KEY);
    if (!saved) return;
    if (themeId && saved.themeId !== themeId) return;
    await this.context.workspaceState.update(SESSION_KEY, undefined);
  }

  async resumeActiveSession() {
    const saved = this.context.workspaceState.get(SESSION_KEY);
    if (!saved?.sessionId || !saved?.token || !saved?.server) return;
    const state = this.themes.get(saved.themeId);
    if (!state) {
      await this.clearRememberedSession();
      return;
    }
    if (state.client && !state.client.stopped) return;
    const client = new BridgeClient({
      server: normalizeBase(saved.server),
      sessionId: saved.sessionId,
      token: saved.token,
    });
    try {
      const info = await client.snapshot();
      if (info.appActive === false)
        throw new Error("O app não está mais conectado a esta sessão.");
      state.client = client;
      state.server = normalizeBase(saved.server);
      const snapshot = info.snapshot;
      if (snapshot) {
        for (const image of snapshot.images ?? [])
          if (image.assetId) state.knownAssets.add(image.assetId);
        for (const sound of snapshot.sounds ?? [])
          if (sound.kind === "custom" && sound.assetId)
            state.knownAssets.add(sound.assetId);
        state.defaults = this.writeDefaults(
          state.themeId,
          snapshot.soundDefaults ?? [],
        );
      }
      client.onEvent((event) => this.onClientEvent(state, event));
      client.start();
      this.activeThemeId = state.themeId;
      this.rememberActive();
      void client
        .postEvent({
          type: "attached",
          themeId: state.themeId,
          revision: state.index.revision,
        })
        .catch(() => undefined);
      this.refreshPanel();
    } catch (error) {
      client.stop();
      await this.clearRememberedSession(state.themeId);
      this.output.appendLine(
        `[resume] ${error?.code || error?.message || error}`,
      );
    }
  }

  async connectThemeSession(state) {
    if (state.client && !state.client.stopped) return true;
    if (state.connecting) return state.connecting;
    state.connecting = (async () => {
      const server = await this.resolveServer(true);
      if (!server) return false;
      const { event, client } = await this.requestExtensionSession(
        server,
        { kind: "open", themeId: state.themeId },
        { keepClient: true, timeout: 6000 },
      );
      if (event.type !== "created" || !event.snapshot) {
        client.stop();
        throw new Error(
          event.error || event.code || "Não foi possível abrir a sessão do tema.",
        );
      }
      state.client = client;
      state.server = server;
      for (const image of event.snapshot.images ?? [])
        if (image.assetId) state.knownAssets.add(image.assetId);
      for (const sound of event.snapshot.sounds ?? [])
        if (sound.kind === "custom" && sound.assetId)
          state.knownAssets.add(sound.assetId);
      state.defaults = this.writeDefaults(
        state.themeId,
        event.snapshot.soundDefaults ?? [],
      );
      client.onEvent((ev) => this.onClientEvent(state, ev));
      await this.rememberSession(server, client, state.themeId);
      void client
        .postEvent({
          type: "attached",
          themeId: state.themeId,
          revision: state.index.revision,
        })
        .catch(() => undefined);
      state.errors = (state.errors ?? []).filter(
        (item) => item.code !== "connection",
      );
      this.refreshPanel();
      return true;
    })()
      .catch((error) => {
        this.output.appendLine(
          `[connect] ${error?.message || error}`,
        );
        return false;
      })
      .finally(() => {
        state.connecting = null;
      });
    return state.connecting;
  }

  async processPendingSession({ force = false } = {}) {
    const pending = this.context.globalState.get(PENDING_KEY);
    if (!pending || !pending.sessionId || !pending.token) return;
    if (Date.now() - Number(pending.at || 0) > 15 * 60 * 1000) {
      await this.context.globalState.update(PENDING_KEY, undefined);
      return;
    }
    const folders = vscode.workspace.workspaceFolders ?? [];
    const inRepoWindow = folders.some((folder) => {
      const candidate = path.resolve(folder.uri.fsPath);
      const expected = path.resolve(pending.repoDir || this.repoDir);
      return (
        candidate === expected ||
        expected.startsWith(`${candidate}${path.sep}`) ||
        candidate.startsWith(`${expected}${path.sep}`)
      );
    });
    if (!force && !inRepoWindow) return;
    await this.context.globalState.update(PENDING_KEY, undefined);
    const server = normalizeBase(pending.server);
    if (!server) return;
    const client = new BridgeClient({
      server,
      sessionId: pending.sessionId,
      token: pending.token,
    });
    try {
      const info = await client.snapshot();
      const snapshot = info?.snapshot;
      if (!snapshot || !snapshot.themeId)
        throw new Error("Snapshot do tema indisponível.");
      this.ensureRepo();
      const defaults = this.writeDefaults(
        snapshot.themeId,
        snapshot.soundDefaults ?? [],
      );
      let state = this.themes.get(snapshot.themeId);
      let existing = Boolean(state);
      if (!state) {
        const found = repo.findTheme(this.repoDir, snapshot.themeId);
        if (found) {
          existing = true;
          state = this.makeState(
            snapshot.themeId,
            found.dir,
            repo.readIndex(found.dir),
          );
        }
      }
      if (existing && state) {
        state.dir = repo.findTheme(this.repoDir, snapshot.themeId)?.dir ?? state.dir;
        state.folder = path.basename(state.dir);
        state.index = repo.readIndex(state.dir);
        state.defaults = defaults;
        // If a file was changed in the repository while VS Code was closed,
        // give it a fresh asset id so the app stores the current bytes instead
        // of reusing the old library asset.
        let indexChanged = false;
        const snapshotImages = Array.isArray(snapshot.images)
          ? snapshot.images
          : [];
        for (const [position, entry] of state.index.images.entries()) {
          const snap = snapshotImages[position];
          if (!snap || !snap.assetId || snap.assetId !== entry.assetId)
            continue;
          const bytes = fs.existsSync(path.join(state.dir, entry.file))
            ? fs.readFileSync(path.join(state.dir, entry.file))
            : null;
          const snapBytes = snap.dataBase64
            ? repo.decodeBase64(snap.dataBase64)
            : null;
          if (!bytes || (snapBytes && !bytes.equals(snapBytes))) {
            entry.assetId = randomUUID();
            indexChanged = true;
          }
        }
        for (const entry of state.index.sounds) {
          if (entry.kind !== "custom" || !entry.file) continue;
          const snap = (snapshot.sounds ?? []).find(
            (sound) => sound.slot === entry.slot,
          );
          if (!snap || snap.kind !== "custom" || snap.assetId !== entry.assetId)
            continue;
          const bytes = fs.existsSync(path.join(state.dir, entry.file))
            ? fs.readFileSync(path.join(state.dir, entry.file))
            : null;
          const snapBytes = snap.dataBase64
            ? repo.decodeBase64(snap.dataBase64)
            : null;
          if (!bytes || (snapBytes && !bytes.equals(snapBytes))) {
            entry.assetId = randomUUID();
            indexChanged = true;
          }
        }
        if (indexChanged)
          state.index = repo.writeIndex(state.dir, state.index);
        this.themes.set(state.themeId, state);
      } else {
        const created = repo.createThemeFolder(this.repoDir, snapshot);
        state = this.makeState(snapshot.themeId, created.dir, created.index);
        this.themes.set(state.themeId, state);
      }
      for (const image of snapshot.images ?? [])
        if (image.assetId) state.knownAssets.add(image.assetId);
      for (const sound of snapshot.sounds ?? [])
        if (sound.kind === "custom" && sound.assetId)
          state.knownAssets.add(sound.assetId);
      state.client = client;
      state.server = server;
      state.errors = [];
      state.dirty = false;
      state.pendingStage = false;
      state.suppressedUntil = Date.now() + 700;
      client.onEvent((event) => this.onClientEvent(state, event));
      client.start();
      void this.context.globalState.update(SERVER_KEY, server);
      this.activeThemeId = state.themeId;
      this.rememberActive();
      await this.openStylesDoc(state);
      await client.postEvent({
        type: "attached",
        themeId: state.themeId,
        revision: state.index.revision,
      });
      await this.rememberSession(server, client, state.themeId);
      if (existing) {
        await this.reconcileTheme(state, { skipStage: true, changedFiles: new Set() });
        await this.syncStage(state);
      }
      this.writeBufferState();
      this.refreshPanel();
      void vscode.window.setStatusBarMessage(
        "Tema sincronizado com o Vértice.",
        3000,
      );
      try {
        await vscode.commands.executeCommand("verticeThemes.panel.focus");
      } catch {
        /* panel may not be contributed in older VS Code */
      }
      await this.context.globalState.update("vertice.lastOpenedTheme", {
        themeId: state.themeId,
        at: Date.now(),
      });
    } catch (error) {
      client.stop();
      this.output.appendLine(
        `[open] ${error?.stack || error?.message || error}`,
      );
      void vscode.window.showErrorMessage(
        `Vértice Temas: não foi possível abrir o tema: ${error?.message || error}`,
      );
    }
  }

  onClientEvent(state, event) {
    if (!event || typeof event !== "object") return;
    if (event.type === "draft:result" && event.ok === false) {
      if (Array.isArray(event.diagnostics) && event.diagnostics.length) {
        this.applyDiagnostics(state, event.diagnostics);
      }
      this.output.appendLine(
        `[draft] ${event.error || event.code || "CSS rejeitado"}`,
      );
    }
  }

  async handleUri(uri) {
    let params;
    try {
      params = new URLSearchParams(uri.query || "");
    } catch {
      return;
    }
    const sessionId = params.get("session");
    const token = params.get("token");
    const server = normalizeBase(params.get("server"));
    if (!sessionId || !token || !server) {
      void vscode.window.showErrorMessage(
        "Link do Vértice Temas inválido (sessão, token ou servidor ausente).",
      );
      return;
    }
    this.ensureRepo();
    await this.context.globalState.update(SERVER_KEY, server);
    await this.context.globalState.update(PENDING_KEY, {
      sessionId,
      token,
      server,
      repoDir: this.repoDir,
      at: Date.now(),
    });
    const expectedRepo = path.resolve(this.repoDir);
    const repoAlreadyOpen = (vscode.workspace.workspaceFolders ?? []).some(
      (folder) => path.resolve(folder.uri.fsPath) === expectedRepo,
    );
    if (repoAlreadyOpen) {
      await this.processPendingSession();
      try {
        await vscode.commands.executeCommand("verticeThemes.panel.focus");
      } catch {
        /* optional */
      }
      return;
    }
    try {
      const result = await vscode.commands.executeCommand(
        "vscode.openFolder",
        vscode.Uri.file(this.repoDir),
        { forceNewWindow: true },
      );
      if (result === false) {
        await this.processPendingSession({ force: true });
        return;
      }
      const remaining = this.context.globalState.get(PENDING_KEY);
      if (remaining?.sessionId === sessionId) {
        await new Promise((resolve) => setTimeout(resolve, 1200));
        const still = this.context.globalState.get(PENDING_KEY);
        if (still?.sessionId === sessionId)
          await this.processPendingSession({ force: true });
      }
    } catch {
      await this.processPendingSession({ force: true });
    }
  }

  async resolveServer(silent = false) {
    const configured = vscode.workspace
      .getConfiguration("vertice")
      .get("serverUrl");
    const remembered = this.context.globalState.get(SERVER_KEY);
    const server = await resolveServerUrl({ configured, remembered });
    if (!server) {
      if (!silent)
        void vscode.window.showErrorMessage(
          "Vértice Temas: ponte local de temas não encontrada. Abra o app Vértice desktop (Electron) ou configure vertice.serverUrl.",
        );
      return null;
    }
    await this.context.globalState.update(SERVER_KEY, server);
    return server;
  }

  async requestExtensionSession(
    server,
    request,
    { keepClient = false, timeout = 35000 } = {},
  ) {
    const session = await createBridgeSession(server, {
      initiator: "extension",
      request,
    });
    const client = new BridgeClient({
      server,
      sessionId: session.id,
      token: session.token,
    });
    client.start();
    let event;
    try {
      event = await client.waitForEvent(
        (item) =>
          item.type === "created" ||
          item.type === "error" ||
          item.type === "response",
        timeout,
      );
    } catch (error) {
      client.stop();
      throw error;
    }
    if (event.type === "error")
      throw new Error(event.error || event.code || "O Vértice recusou o pedido.");
    if (!keepClient) client.stop();
    return { event, client, session };
  }

  async requestAppAction(state, type, payload, kind) {
    if (state.client && !state.client.stopped) {
      const result = await state.client.request(type, payload, 25000);
      if (result?.ok === false || result?.error)
        throw new Error(result.error || result.code || "O Vértice recusou a ação.");
      return result;
    }
    const server = await this.resolveServer();
    if (!server) throw new Error("Servidor local do Vértice não encontrado.");
    const { event } = await this.requestExtensionSession(server, {
      kind,
      themeId: state.themeId,
      ...payload,
    });
    if (event?.ok === false || event?.error)
      throw new Error(event.error || event.code || "O Vértice recusou a ação.");
    return event;
  }

  async renameThemeCommand() {
    const state = this.activeState();
    if (!state) {
      void vscode.window.showWarningMessage(
        "Vértice Temas: selecione um tema no painel para renomear.",
      );
      return;
    }
    const name = await vscode.window.showInputBox({
      title: "Renomear tema",
      prompt: "Novo nome do tema",
      value: state.index.name,
      validateInput: (value) =>
        value.trim().length > 48 ? "Use no máximo 48 caracteres." : null,
    });
    if (name === undefined) return;
    const title = name.trim();
    if (!title) {
      void vscode.window.showErrorMessage(
        "Vértice Temas: o nome do tema não pode ficar vazio.",
      );
      return;
    }
    if (title === state.index.name) return;
    try {
      const result = await this.requestAppAction(
        state,
        "rename",
        { name: title },
        "rename",
      );
      state.index.name = String(result?.name || title).slice(0, 48);
      repo.bumpRevision(state.index);
      state.index = repo.writeIndex(state.dir, state.index);
      this.refreshPanel();
      void vscode.window.showInformationMessage(
        `Tema renomeado para "${state.index.name}".`,
      );
    } catch (error) {
      void vscode.window.showErrorMessage(
        `Vértice Temas: não foi possível renomear: ${error?.message || error}`,
      );
    }
  }

  async deleteThemeCommand() {
    const state = this.activeState();
    if (!state) {
      void vscode.window.showWarningMessage(
        "Vértice Temas: selecione um tema no painel para excluir.",
      );
      return;
    }
    const choice = await vscode.window.showWarningMessage(
      `Excluir o tema "${state.index.name}"?`,
      {
        modal: true,
        detail:
          "O tema será removido da biblioteca local do Vértice e a pasta dele no repositório será apagada. Não dá para desfazer.",
      },
      "Excluir",
    );
    if (choice !== "Excluir") return;
    const doc = this.findStylesDoc(state);
    let appError = "";
    try {
      await this.requestAppAction(state, "delete", {}, "delete");
    } catch (error) {
      appError = String(error?.message || error);
    }
    try {
      clearTimeout(state.reconcileTimer);
      clearTimeout(state.draftTimer);
      state.client?.stop();
      fs.rmSync(state.dir, { recursive: true, force: true });
      fs.rmSync(
        path.join(
          this.repoDir,
          ".vertice-editor",
          "defaults",
          repo.defaultsFolderName(state.themeId),
        ),
        { recursive: true, force: true },
      );
    } catch (error) {
      void vscode.window.showErrorMessage(
        `Vértice Temas: não foi possível apagar a pasta do tema: ${error?.message || error}`,
      );
      this.refreshPanel();
      return;
    }
    this.diagnostics.delete(vscode.Uri.file(repo.stylesPath(state.dir)));
    await this.clearRememberedSession(state.themeId);
    this.themes.delete(state.themeId);
    if (this.activeThemeId === state.themeId) {
      this.activeThemeId = this.themes.size
        ? [...this.themes.keys()][0]
        : null;
      this.rememberActive();
    }
    if (doc) {
      try {
        if (vscode.window.activeTextEditor?.document.uri.fsPath === doc.uri.fsPath)
          await vscode.commands.executeCommand("workbench.action.closeActiveEditor");
      } catch {
        /* tab may already be closed */
      }
    }
    this.writeBufferState();
    this.refreshPanel();
    if (appError) {
      void vscode.window.showWarningMessage(
        `Pasta removida do repositório, mas o Vértice não confirmou a exclusão na biblioteca local: ${appError}`,
      );
    } else {
      void vscode.window.showInformationMessage(
        `Tema "${state.index.name}" excluído do Vértice e do repositório.`,
      );
    }
  }

  async createFromSnapshot(server, client, snapshot) {
    this.ensureRepo();
    const themeId = snapshot.themeId;
    const defaults = this.writeDefaults(themeId, snapshot.soundDefaults ?? []);
    let state = this.themes.get(themeId);
    let dir;
    let index;
    const found = repo.findTheme(this.repoDir, themeId);
    if (found) {
      dir = found.dir;
      index = repo.readIndex(dir);
    } else {
      const created = repo.createThemeFolder(this.repoDir, snapshot);
      dir = created.dir;
      index = created.index;
    }
    if (state) {
      state.dir = dir;
      state.folder = path.basename(dir);
      state.index = index;
      state.client = client;
      state.server = server;
      state.defaults = defaults;
    } else {
      state = this.makeState(themeId, dir, index, { client, server });
      state.defaults = defaults;
      this.themes.set(themeId, state);
    }
    for (const image of snapshot.images ?? [])
      if (image.assetId) state.knownAssets.add(image.assetId);
    for (const sound of snapshot.sounds ?? [])
      if (sound.kind === "custom" && sound.assetId)
        state.knownAssets.add(sound.assetId);
    state.errors = [];
    state.dirty = false;
    state.pendingStage = false;
    state.suppressedUntil = Date.now() + 700;
    client.onEvent((event) => this.onClientEvent(state, event));
    this.activeThemeId = themeId;
    this.rememberActive();
    await this.openStylesDoc(state);
    await client.postEvent({
      type: "attached",
      themeId,
      revision: state.index.revision,
    });
    await this.rememberSession(server, client, themeId);
    this.writeBufferState();
    this.refreshPanel();
    try {
      await vscode.commands.executeCommand("verticeThemes.panel.focus");
    } catch {
      /* optional */
    }
    return state;
  }

  async newThemeCommand() {
    const server = await this.resolveServer();
    if (!server) return;
    let localThemes = [];
    try {
      const listed = await this.requestExtensionSession(server, {
        kind: "list",
      });
      localThemes = Array.isArray(listed.event.themes)
        ? listed.event.themes
        : [];
    } catch (error) {
      void vscode.window.showErrorMessage(
        `Vértice Temas: ${error?.message || error}`,
      );
      return;
    }
    const baseChoices = [
      {
        label: "Em branco",
        description: "Padrão do Vértice, sem CSS personalizado",
        baseId: "",
      },
      ...localThemes.map((theme) => ({
        label: theme.name,
        description: "Tema local — usar como base",
        baseId: theme.id,
      })),
      ...PREDEFINED_THEMES.map((item) => ({
        label: item.label,
        description: "Predefinido interno — usar como base",
        baseId: item.id,
      })),
    ];
    const picked = await vscode.window.showQuickPick(baseChoices, {
      title: "Novo tema — escolha o tema base",
      placeHolder: "Em branco, um tema local ou um predefinido interno",
      matchOnDescription: true,
      matchOnDetail: true,
    });
    if (!picked) return;
    const suggested =
      picked.baseId && picked.label !== "Em branco"
        ? `${picked.label} copy`.slice(0, 48)
        : "Meu tema";
    const name = await vscode.window.showInputBox({
      title: "Novo tema no repositório Vértice",
      prompt:
        picked.baseId && picked.label !== "Em branco"
          ? `Nome do novo tema (base: ${picked.label})`
          : "Nome do novo tema",
      placeHolder: "Meu tema",
      value: suggested,
      validateInput: (value) =>
        value.trim().length > 48 ? "Use no máximo 48 caracteres." : null,
    });
    if (name === undefined) return;
    const finalName = name.trim() || "Meu tema";
    await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: "Criando tema no Vértice…",
      },
      async () => {
        try {
          const { event, client } = await this.requestExtensionSession(
            server,
            {
              kind: "new",
              name: finalName,
              ...(picked.baseId ? { baseThemeId: picked.baseId } : {}),
            },
            { keepClient: true },
          );
          await this.createFromSnapshot(server, client, event.snapshot);
          void vscode.window.showInformationMessage(
            `Tema "${event.name || finalName}" criado e salvo no Vértice.`,
          );
        } catch (error) {
          void vscode.window.showErrorMessage(
            `Vértice Temas: ${error?.message || error}`,
          );
        }
      },
    );
  }

  async predefinedThemeCommand() {
    const picked = await vscode.window.showQuickPick(
      PREDEFINED_THEMES.map((item) => ({
        label: item.label,
        description: "Predefinido interno do Vértice",
        id: item.id,
      })),
      {
        title: "Baixar tema predefinido",
        placeHolder: "Escolha um tema ou variante interna do app",
        matchOnDescription: true,
      },
    );
    if (!picked) return;
    const server = await this.resolveServer();
    if (!server) return;
    await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: `Baixando ${picked.label}…`,
      },
      async () => {
        try {
          const { event, client } = await this.requestExtensionSession(
            server,
            { kind: "predefined", presetId: picked.id },
            { keepClient: true },
          );
          await this.createFromSnapshot(server, client, event.snapshot);
          void vscode.window.showInformationMessage(
            `Tema "${event.name}" criado a partir de ${picked.label}.`,
          );
        } catch (error) {
          void vscode.window.showErrorMessage(
            `Vértice Temas: ${error?.message || error}`,
          );
        }
      },
    );
  }

  async duplicateThemeCommand() {
    const server = await this.resolveServer();
    if (!server) return;
    let themes;
    try {
      const listed = await this.requestExtensionSession(server, {
        kind: "list",
      });
      themes = Array.isArray(listed.event.themes) ? listed.event.themes : [];
    } catch (error) {
      void vscode.window.showErrorMessage(
        `Vértice Temas: ${error?.message || error}`,
      );
      return;
    }
    if (!themes.length) {
      void vscode.window.showInformationMessage(
        "Nenhum tema local no Vértice para duplicar.",
      );
      return;
    }
    const picked = await vscode.window.showQuickPick(
      themes.map((theme) => ({ label: theme.name, id: theme.id })),
      {
        title: "Duplicar tema local",
        placeHolder: "Escolha um tema local do Vértice",
      },
    );
    if (!picked) return;
    await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: `Duplicando ${picked.label}…`,
      },
      async () => {
        try {
          const { event, client } = await this.requestExtensionSession(
            server,
            { kind: "duplicate", sourceThemeId: picked.id },
            { keepClient: true },
          );
          await this.createFromSnapshot(server, client, event.snapshot);
          void vscode.window.showInformationMessage(
            `Cópia "${event.name}" criada e salva no Vértice.`,
          );
        } catch (error) {
          void vscode.window.showErrorMessage(
            `Vértice Temas: ${error?.message || error}`,
          );
        }
      },
    );
  }

  async refreshRepository() {
    this.loadThemes();
    for (const state of this.themes.values()) {
      state.suppressedUntil = 0;
      await this.reconcileTheme(state, { changedFiles: new Set() });
    }
    this.writeBufferState();
    this.refreshPanel();
  }

  async extractInlineImagesCommand() {
    const state = this.activeState();
    if (!state) {
      void vscode.window.showWarningMessage(
        "Vértice Temas: selecione um tema no painel para converter imagens Base64.",
      );
      return;
    }
    const css = this.readCurrentCss(state);
    let result;
    const previousSuppressed = state.suppressedUntil || 0;
    state.suppressedUntil = Date.now() + 900;
    try {
      result = repo.extractInlineImages(state.dir, state.index, css);
    } catch (error) {
      state.suppressedUntil = previousSuppressed;
      void vscode.window.showErrorMessage(
        `Vértice Temas: não foi possível converter imagens Base64: ${error?.message || error}`,
      );
      return;
    }
    if (!result.ok) {
      state.suppressedUntil = previousSuppressed;
      void vscode.window.showErrorMessage(
        `Vértice Temas: ${result.errors?.[0]?.message || "Não foi possível converter imagens Base64."}`,
      );
      this.refreshPanel();
      return;
    }
    if (!result.changed) {
      state.suppressedUntil = previousSuppressed;
      void vscode.window.showInformationMessage(
        "Nenhuma imagem Base64 encontrada no CSS deste tema.",
      );
      return;
    }
    try {
      state.index = result.index;
      for (const entry of result.entries ?? [])
        this.markIgnored(state, entry.file);
      await this.applyCssRewrite(state, result.css);
      clearTimeout(state.draftTimer);
      state.draftTimer = null;
      state.dirty = Boolean(this.findStylesDoc(state)?.isDirty);
      state.pendingStage = true;
      state.errors = (state.errors ?? []).filter(
        (item) => item.code !== "extract-base64" && item.code !== "stage",
      );
      const validation = rules.validateAdvancedCss(
        result.css,
        state.index.images.length,
      );
      this.applyDiagnostics(state, validation.diagnostics);
      this.writeBufferState();
      await this.syncStage(state);
      this.refreshPanel();
      const count = Number(result.extracted) || 0;
      void vscode.window.showInformationMessage(
        count === 1
          ? "1 imagem Base64 convertida em images/ e referenciada como url([n]). Salve (Ctrl+S) para confirmar no Vértice."
          : `${count} imagens Base64 convertidas em images/ e referenciadas como url([n]). Salve (Ctrl+S) para confirmar no Vértice.`,
      );
      void vscode.window.setStatusBarMessage(
        "Imagens Base64 convertidas em arquivos do tema.",
        3000,
      );
    } catch (error) {
      void vscode.window.showErrorMessage(
        `Vértice Temas: ${error?.message || error}`,
      );
      this.refreshPanel();
    }
  }

  async insertImageCommand() {
    const state = this.activeState();
    if (!state || !state.index.images.length) {
      void vscode.window.showInformationMessage(
        "Nenhuma imagem indexada no tema ativo.",
      );
      return;
    }
    const picked = await vscode.window.showQuickPick(
      state.index.images.map((image) => ({
        label: `[${image.index}] ${image.name}`,
        description: `${image.mime} · ${image.size} bytes`,
        index: image.index,
      })),
      { title: "Inserir imagem no CSS" },
    );
    if (!picked) return;
    await this.insertImageReference(state.themeId, picked.index);
  }

  async onPanelMessage(message) {
    if (!message || typeof message !== "object") return;
    switch (message.type) {
      case "ready":
      case "refresh":
        this.refreshPanel();
        break;
      case "new":
        void vscode.commands.executeCommand("verticeThemes.new");
        break;
      case "predefined":
        void vscode.commands.executeCommand("verticeThemes.predefined");
        break;
      case "duplicate":
        void vscode.commands.executeCommand("verticeThemes.duplicate");
        break;
      case "save":
        await this.saveActive();
        break;
      case "renameTheme":
        await this.renameThemeCommand();
        break;
      case "deleteTheme":
        await this.deleteThemeCommand();
        break;
      case "openThemesFolder":
        await this.openThemesFolderCommand();
        break;
      case "selectTheme":
        await this.setActiveTheme(String(message.themeId ?? ""), {
          open: true,
        });
        break;
      case "insertImage":
        await this.insertImageReference(
          this.activeThemeId,
          Number(message.index),
        );
        break;
      case "extractBase64":
        await this.extractInlineImagesCommand();
        break;
      case "replaceSound":
        await this.replaceSoundFromPicker(
          this.activeThemeId,
          String(message.slot ?? ""),
        );
        break;
      case "defaultSound":
        await this.useDefaultSound(
          this.activeThemeId,
          String(message.slot ?? ""),
        );
        break;
      default:
        break;
    }
  }

  panelHtml(webview) {
    const nonce = randomBytes(16).toString("hex");
    const css = fs.readFileSync(
      path.join(__dirname, "webview", "panel.css"),
      "utf8",
    );
    const js = fs.readFileSync(
      path.join(__dirname, "webview", "panel.js"),
      "utf8",
    );
    const brandMark = `<svg viewBox="150 250 740 540" aria-hidden="true"><path fill="currentColor" d="M173 262H304C334 262 357 275 372 302L500 512C475 567 447 620 404 621 386 621 370 615 358 600Z"/><path fill="currentColor" d="M358 600C370 615 386 621 404 621 447 620 475 567 500 512L652 302C667 275 690 262 720 262H851L600 720C581 754 549 774 512 774 475 774 443 754 424 720Z"/></svg>`;
    return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${webview.cspSource} data:; media-src ${webview.cspSource}; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<style>${css}</style>
</head>
<body>
<header>
  <div class="brand">
    <div class="brand-mark">${brandMark}</div>
    <div class="brand-text">
      <h1>Vértice Temas</h1>
      <span id="repo-path" class="repo"></span>
    </div>
  </div>
  <button id="btn-open-repo" class="btn wide" hidden title="Abrir a pasta de temas em uma nova janela do VS Code">↗ Abrir temas em outra janela</button>
  <section class="panel-section">
    <div class="section-label">Criar tema</div>
    <div class="action-grid">
      <button id="btn-new" class="btn primary" title="Criar um tema novo escolhendo a base (em branco, local ou predefinida)">＋ Novo tema</button>
      <button id="btn-predefined" class="btn" title="Baixar uma cópia de um tema predefinido interno do Vértice">⬇ Predefinido</button>
      <button id="btn-duplicate" class="btn" title="Criar uma cópia de um tema local existente">⧉ Duplicar</button>
      <button id="btn-refresh" class="btn" title="Recarregar os temas e arquivos do repositório">↻ Atualizar</button>
    </div>
  </section>
  <select id="theme-select" aria-label="Tema ativo"></select>
  <section id="theme-actions" class="panel-section" hidden>
    <div class="section-label">Tema selecionado</div>
    <div class="action-grid action-grid--three">
      <button id="btn-rename" class="btn" title="Escolher outro nome para este tema">✎ Renomear</button>
      <button id="btn-save" class="btn accent" title="Confirmar as alterações no Vértice (Ctrl+S)">Salvar no Vértice</button>
      <button id="btn-delete" class="btn danger" title="Excluir este tema do Vértice e apagar a pasta do repositório">🗑 Excluir</button>
    </div>
  </section>
</header>
<div class="tabs">
  <button class="tab active" data-tab="images">Imagens</button>
  <button class="tab" data-tab="sounds">Sons</button>
</div>
<div id="empty-state" class="empty">Abra um tema pelo Vértice ("Abrir no VS Code") ou crie um novo.</div>
<div id="theme-body" hidden>
  <div id="theme-title" class="theme-title"></div>
  <div id="status" class="status"></div>
  <div id="errors" class="errors"></div>
  <div id="tab-content"></div>
</div>
<script nonce="${nonce}">${js}</script>
</body>
</html>`;
  }

  refreshPanel() {
    const view = this.panelProvider?.view;
    if (!view) return;
    const webview = view.webview;
    const themes = [...this.themes.values()].map((state) => ({
      themeId: state.themeId,
      name: state.index.name,
      folder: state.folder,
      revision: state.index.revision,
    }));
    const active = this.activeState();
    let theme = null;
    let errors = [];
    let connected = false;
    if (active) {
      connected = Boolean(active.client && !active.client.stopped);
      errors = active.errors ?? [];
      const uriFor = (relative) => {
        try {
          return webview
            .asWebviewUri(vscode.Uri.file(path.join(active.dir, relative)))
            .toString();
        } catch {
          return "";
        }
      };
      theme = {
        themeId: active.themeId,
        name: active.index.name,
        folder: active.folder,
        revision: active.index.revision,
        dirty: Boolean(active.dirty || this.findStylesDoc(active)?.isDirty),
        pending: Boolean(active.pendingStage),
        images: active.index.images.map((image) => ({
          ...image,
          uri: uriFor(image.file),
        })),
        sounds: active.index.sounds.map((sound) => ({
          ...sound,
          uri: uriFor(sound.file),
        })),
      };
    }
    void webview.postMessage({
      type: "state",
      state: {
        repoDir: this.repoDir,
        activeThemeId: this.activeThemeId,
        inThemesWorkspace: this.isThemesWorkspace(),
        themes,
        theme,
        errors,
        connected,
      },
    });
  }

  dispose() {
    for (const disposable of this.disposables) {
      try {
        disposable.dispose();
      } catch {
        /* ignore */
      }
    }
    this.disposables = [];
    for (const state of this.themes.values()) {
      clearTimeout(state.reconcileTimer);
      clearTimeout(state.draftTimer);
      state.client?.stop();
    }
    this.diagnostics.dispose();
  }
}

class ThemesPanelProvider {
  constructor(controller) {
    this.controller = controller;
    this.view = null;
  }

  resolveWebviewView(webviewView) {
    this.view = webviewView;
    const root = vscode.Uri.file(this.controller.repoDir);
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [root],
    };
    webviewView.webview.html = this.controller.panelHtml(webviewView.webview);
    webviewView.webview.onDidReceiveMessage((message) => {
      void this.controller.onPanelMessage(message);
    });
    webviewView.onDidChangeVisibility(() => {
      if (webviewView.visible) this.controller.refreshPanel();
    });
    webviewView.onDidDispose(() => {
      this.view = null;
    });
    this.controller.refreshPanel();
  }
}

async function activate(context) {
  const output = vscode.window.createOutputChannel("Vértice Temas");
  const controller = new ThemeController(context, output);
  const provider = new ThemesPanelProvider(controller);
  controller.panelProvider = provider;
  context.subscriptions.push(
    output,
    vscode.window.registerWebviewViewProvider(
      "verticeThemes.panel",
      provider,
      { webviewOptions: { retainContextWhenHidden: true } },
    ),
    vscode.commands.registerCommand("verticeThemes.new", () =>
      controller.newThemeCommand(),
    ),
    vscode.commands.registerCommand("verticeThemes.predefined", () =>
      controller.predefinedThemeCommand(),
    ),
    vscode.commands.registerCommand("verticeThemes.duplicate", () =>
      controller.duplicateThemeCommand(),
    ),
    vscode.commands.registerCommand("verticeThemes.refresh", () =>
      controller.refreshRepository(),
    ),
    vscode.commands.registerCommand("verticeThemes.insertImage", () =>
      controller.insertImageCommand(),
    ),
    vscode.commands.registerCommand("verticeThemes.extractBase64Images", () =>
      controller.extractInlineImagesCommand(),
    ),
    vscode.commands.registerCommand("verticeThemes.rename", () =>
      controller.renameThemeCommand(),
    ),
    vscode.commands.registerCommand("verticeThemes.delete", () =>
      controller.deleteThemeCommand(),
    ),
    vscode.commands.registerCommand("verticeThemes.openThemesFolder", () =>
      controller.openThemesFolderCommand(),
    ),
    vscode.commands.registerCommand("verticeThemes.openPanel", async () => {
      try {
        await vscode.commands.executeCommand("verticeThemes.panel.focus");
      } catch {
        try {
          await vscode.commands.executeCommand(
            "workbench.view.extension.verticeThemesSidebar",
          );
        } catch {
          /* view not available in this VS Code version */
        }
      }
    }),
    vscode.window.registerUriHandler({
      handleUri: (uri) => {
        void controller.handleUri(uri);
      },
    }),
    vscode.languages.registerCompletionItemProvider(
      { scheme: "file", pattern: "**/*.vertice-theme" },
      createCompletionProvider(vscode, {
        getStateForDocument: (document) =>
          controller.stateForStylesPath(document.uri.fsPath),
      }),
      ".",
      "-",
      "(",
      "[",
      ":",
      "@",
      '"',
      "'",
      ">",
    ),
    { dispose: () => controller.dispose() },
  );

  if (
    vscode.lm?.registerMcpServerDefinitionProvider &&
    typeof vscode.McpStdioServerDefinition === "function"
  ) {
    try {
      context.subscriptions.push(
        vscode.lm.registerMcpServerDefinitionProvider(
          "vertice-themes.mcp",
          {
            provideMcpServerDefinitions: () => [
              new vscode.McpStdioServerDefinition(
                "Vértice Temas",
                "node",
                [controller.mcpScriptPath, "--repo", controller.repoDir],
              ),
            ],
          },
        ),
      );
    } catch {
      /* .vscode/mcp.json in the repository remains as fallback */
    }
  }

  await controller.initialize();
  controller.updateWorkspaceContext();
}

function deactivate() {
  /* controller is disposed through subscriptions */
}

module.exports = { activate, deactivate, PREDEFINED_THEMES };
