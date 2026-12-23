import assert from "node:assert/strict";
import vm from "node:vm";
import { describe, it } from "node:test";
import { PAGE } from "./page.js";

const inlineScript = () => {
  const match = /<script>([\s\S]*?)<\/script>/.exec(PAGE);
  assert.ok(match, "admin page has an inline script");
  return match[1];
};

describe("admin page", () => {
  it("has a Server tab with a manual container update button", () => {
    assert.match(PAGE, /id="tab-server"/);
    assert.match(PAGE, /id="server-tab"/);
    assert.match(PAGE, /id="server-update"/);
    assert.match(PAGE, /id="server-version"/);
    assert.match(PAGE, /id="server-update-available"/);
    assert.match(PAGE, /\/api\/server\/update/);
    assert.match(PAGE, /serverUpdate\.available/);
    assert.match(PAGE, /serverUpdate\.confirm/);
  });

  it("configures the server name and image in the Server tab", () => {
    assert.match(PAGE, /id="identity-name"/);
    assert.match(PAGE, /id="identity-file"/);
    assert.match(PAGE, /id="identity-save"/);
    assert.match(PAGE, /id="identity-remove"/);
    assert.match(PAGE, /\/api\/server\/identity/);
    assert.match(PAGE, /function renderIdentity\(/);
  });

  it("has a Users tab to edit names and reset passwords in a modal", () => {
    assert.match(PAGE, /id="tab-users"/);
    assert.match(PAGE, /id="users-list"/);
    assert.match(PAGE, /id="user-editor-background"/);
    assert.match(PAGE, /id="user-editor-close"/);
    assert.match(PAGE, /id="u-username"/);
    assert.match(PAGE, /id="u-display"/);
    assert.match(PAGE, /id="u-password"/);
    assert.match(PAGE, /function openUser\(id\)/);
    assert.match(PAGE, /\/api\/usuarios/);
    assert.doesNotMatch(PAGE, /scrollIntoView/);
  });

  it("updates the theme preview while colors or wallpaper change", () => {
    assert.match(PAGE, /id="te-preview-bg"/);
    assert.match(PAGE, /id="te-preview-light"/);
    assert.match(PAGE, /id="te-ink-light"/);
    assert.match(PAGE, /function updateThemePreview\(\)/);
    assert.match(PAGE, /te-canvas"\)\.value/);
    assert.match(PAGE, /URL\.createObjectURL\(file\)/);
  });

  it("offers the wallpaper picker inside the theme editor", () => {
    assert.match(PAGE, /id="te-wallpaper"/);
    assert.match(PAGE, /id="te-wallpaper-file" type="file"/);
    assert.match(PAGE, /accept="image\/png,image\/jpeg,image\/webp,image\/avif,image\/gif"/);
    assert.match(PAGE, /te-wallpaper"\)\.onclick = \(\) => \$\("te-wallpaper-file"\)\.click\(\)/);
  });

  it("opens theme file pickers from an explicit button click", () => {
    assert.match(PAGE, /sendButton\.onclick = \(\) => filePicker\.click\(\)/);
    assert.match(PAGE, /filePicker\.value = ""/);
  });

  it("duplicates a theme and explains the schedule window", () => {
    assert.match(PAGE, /themes\.duplicate/);
    assert.match(PAGE, /\/duplicate/);
    assert.match(PAGE, /themes\.windowAlways/);
    assert.match(PAGE, /themes\.windowInvalid/);
  });

  it("has the full theme editor with background, palette, adjustments and sounds", () => {
    assert.match(PAGE, /id="theme-editor-background"/);
    assert.match(PAGE, /id="te-bg-kind"/);
    assert.match(PAGE, /id="te-sounds"/);
    assert.match(PAGE, /function openEditor\(item\)/);
    assert.match(PAGE, /function saveEditor\(\)/);
    assert.match(PAGE, /\/api\/themes\/.*\/asset/);
  });

  it("edits advanced themes with CSS, motion and optional presets without a CSS limit", () => {
    assert.match(PAGE, /id="te-advanced-css"/);
    const textarea = /<textarea id="te-advanced-css"[^>]*>/.exec(PAGE)?.[0] ?? "";
    assert.ok(textarea, "advanced CSS textarea exists");
    assert.doesNotMatch(textarea, /maxlength/i);
    assert.match(PAGE, /id="te-advanced-motion"/);
    assert.match(PAGE, /id="te-advanced-profile"/);
    assert.match(PAGE, /id="te-advanced-colorway"/);
    assert.match(PAGE, /function validateAdvancedCss\(input\)/);
    assert.match(PAGE, /validateAdvancedCss\(advancedCss\)/);
    assert.match(PAGE, /theme\.advanced = advanced/);
    assert.match(PAGE, /delete theme\.advanced/);
    assert.match(PAGE, /themes\.advancedInvalid/);
    for (const key of [
      "themes.advanced",
      "themes.advancedHint",
      "themes.advancedMotion",
      "themes.advancedProfile",
      "themes.advancedColorway",
    ])
      assert.ok(
        PAGE.split(`"${key}"`).length - 1 >= 3,
        `${key} translated in pt, en and es`,
      );
  });

  it("separates simple and advanced theme creation into modal tabs", () => {
    assert.match(PAGE, /class="theme-editor__tabs" role="tablist"/);
    assert.match(
      PAGE,
      /id="te-tab-simple"[^>]*role="tab"[^>]*aria-controls="te-panel-simple"/,
    );
    assert.match(
      PAGE,
      /id="te-tab-advanced"[^>]*role="tab"[^>]*aria-controls="te-panel-advanced"/,
    );
    assert.match(PAGE, /id="te-panel-simple"[^>]*role="tabpanel"/);
    assert.match(
      PAGE,
      /id="te-panel-advanced"[^>]*role="tabpanel"[^>]*hidden/,
    );
    assert.match(PAGE, /function setThemeEditorTab\(tab\)/);
    assert.match(
      PAGE,
      /setThemeEditorTab\(hasAdvanced \? "advanced" : "simple"\)/,
    );
    assert.match(PAGE, /button\.onkeydown = \(event\) =>/);

    const contentStart = PAGE.indexOf('<div class="theme-editor__content">');
    const simpleStart = PAGE.indexOf('id="te-panel-simple"');
    const advancedStart = PAGE.indexOf('id="te-panel-advanced"');
    const footerStart = PAGE.indexOf('<footer class="theme-editor__footer">');
    assert.ok(
      contentStart > 0 &&
        simpleStart > contentStart &&
        advancedStart > simpleStart &&
        footerStart > advancedStart,
      "modal has common info then simple and advanced panels",
    );
    const commonInfo = PAGE.slice(contentStart, simpleStart);
    assert.match(commonInfo, /id="te-name"/);
    assert.doesNotMatch(commonInfo, /id="te-bg-kind"/);
    const simpleHtml = PAGE.slice(simpleStart, advancedStart);
    assert.match(simpleHtml, /id="te-bg-kind"/);
    assert.match(simpleHtml, /id="te-sounds"/);
    assert.doesNotMatch(simpleHtml, /id="te-advanced-css"/);
    assert.doesNotMatch(simpleHtml, /id="te-images"/);
    const advancedHtml = PAGE.slice(advancedStart, footerStart);
    assert.match(advancedHtml, /id="te-advanced-css"/);
    assert.match(advancedHtml, /id="te-advanced-motion"/);
    assert.match(advancedHtml, /id="te-advanced-profile"/);
    assert.match(advancedHtml, /id="te-advanced-colorway"/);
    assert.match(advancedHtml, /class="theme-editor__images"/);
    assert.match(advancedHtml, /id="te-image-add"/);
    assert.match(advancedHtml, /id="te-image-file"/);
    assert.match(advancedHtml, /id="te-base64-convert"/);
    assert.match(advancedHtml, /id="te-images"/);
    assert.doesNotMatch(advancedHtml, /id="te-bg-kind"/);
    assert.doesNotMatch(advancedHtml, /id="te-sounds"/);
    assert.match(PAGE, /id="theme-import"/);
    assert.match(PAGE, /accept="\.zip,\.vertice-theme,application\/zip/);
    assert.match(PAGE, /function renderThemeImages\(\)/);
    assert.match(PAGE, /function convertBase64ToImages\(\)/);
    assert.match(PAGE, /function removeThemeImage\(index\)/);
    assert.match(PAGE, /\/api\/themes\/import/);
    for (const key of [
      "themes.tabSimple",
      "themes.tabAdvanced",
      "themes.simpleTabHint",
      "themes.advancedTabHint",
      "themes.import",
      "themes.images",
      "themes.addImages",
      "themes.base64ToImages",
      "themes.useImage",
    ])
      assert.ok(
        PAGE.split(`"${key}"`).length - 1 >= 3,
        `${key} translated in pt, en and es`,
      );
  });

  it("edits bots in a modal with switches and a compact actions menu", () => {
    assert.match(PAGE, /id="bots-new"/);
    assert.match(PAGE, /id="bot-editor-background"/);
    assert.match(PAGE, /id="bot-editor-title"/);
    assert.match(PAGE, /class="bot-switch b-intent"/);
    assert.match(PAGE, /id="b-text-all"/);
    assert.match(PAGE, /id="b-voice-all"/);
    assert.match(PAGE, /function openBotEditor\(bot = null\)/);
    assert.match(PAGE, /function botFormBody\(\)/);
    assert.match(PAGE, /editing \? "PATCH" : "POST"/);
    assert.match(PAGE, /className = "bot-menu"/);
    assert.match(PAGE, /editButton\.textContent = T\("bots\.edit"\)/);
  });

  it("sends network bans using the server field names", () => {
    assert.match(PAGE, /alvoTipo: targetType/);
    assert.match(PAGE, /motivo: reason/);
    assert.match(PAGE, /tipo: kind/);
    assert.match(PAGE, /minutos: minutes/);
  });

  it("deduplicates events that arrive from both load and the live stream", () => {
    assert.match(PAGE, /const seen = new Set\(\)/);
    assert.match(PAGE, /if \(seen.has\(e\.id\)\) return;/);
  });

  it("parses the inline script as real JavaScript", () => {
    assert.doesNotThrow(() => new vm.Script(inlineScript()));
  });

  it("starts the initial log load and the live stream before newer tabs", () => {
    assert.match(PAGE, /\n  load\(\);\n  connectLive\(\);/);
    assert.match(PAGE, /new EventSource\("\/api\/logs\/ao-vivo"\)/);
    assert.match(PAGE, /startPolling/);
    assert.match(PAGE, /status\.polling/);
    assert.ok(
      PAGE.indexOf("\n  load();\n  connectLive();") <
        PAGE.indexOf("// ---- themes"),
    );
  });

  it("keeps the templating regex escaped inside the generated page", () => {
    // The page is one big template literal: single backslashes would be eaten
    // before the browser sees the regular expression.
    assert.ok(PAGE.includes("/\\{\\{(\\w+)\\}\\}/g"));
  });
});
