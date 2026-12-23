// The panel page: a single file, without library or build. Any text that
// comes from the server (names of those who entered, messages) enters by textContent,
// never like HTML. The interface labels follow the language chosen in the
// selector, with the same vocabulary as the client (pt/en/es).
export const PAGE = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title data-i18n="title">Vértice — painel</title>
<link rel="icon" href="data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA2NCA2NCI+CiAgPHJlY3Qgd2lkdGg9IjY0IiBoZWlnaHQ9IjY0IiByeD0iMTUiIGZpbGw9IiMxMDEzMTIiLz4KICA8Y2lyY2xlIGN4PSIzMiIgY3k9IjMyIiByPSIyMS41IiBmaWxsPSJub25lIiBzdHJva2U9IiNjN2YyNzciIHN0cm9rZS13aWR0aD0iNCIvPgogIDxnIGZpbGw9IiNjN2YyNzciIHRyYW5zZm9ybT0icm90YXRlKC0xMiAzMiAzMikiPgogICAgPHJlY3QgeD0iMjMuNSIgeT0iMjUiIHdpZHRoPSI0IiBoZWlnaHQ9IjEyIiByeD0iMiIvPgogICAgPHJlY3QgeD0iMzAiIHk9IjIwLjUiIHdpZHRoPSI0IiBoZWlnaHQ9IjIxIiByeD0iMiIvPgogICAgPHJlY3QgeD0iMzYuNSIgeT0iMjciIHdpZHRoPSI0IiBoZWlnaHQ9IjEwIiByeD0iMiIvPgogIDwvZz4KPC9zdmc+Cg==">
<style>
  :root { --canvas:#101312; --panel:#171a19; --line:#2a2f2d; --ink:#e9e9e2; --muted:#9aa09a; --lime:#c7f277; --erro:#ef806b; --aviso:#f0c674; }
  * { box-sizing: border-box; }
  [hidden] { display: none !important; }
  body { margin:0; font:14px/1.45 system-ui, sans-serif; background:var(--canvas); color:var(--ink); }
  header { display:flex; align-items:center; gap:16px; padding:12px 20px; border-bottom:1px solid var(--line); }
  h1 { margin:0; font-size:16px; } h1 span { color:var(--lime); }
  nav { display:flex; gap:4px; } nav button { padding:6px 14px; border:1px solid transparent; border-radius:8px; color:var(--muted); background:none; cursor:pointer; font:inherit; }
  nav button.active { color:var(--canvas); background:var(--lime); font-weight:600; }
  #status { margin-left:auto; font-size:12px; color:var(--muted); } #status.ok::before { content:"● "; color:var(--lime); } #status.offline::before { content:"● "; color:var(--erro); }
  #language { padding:5px 8px; border:1px solid var(--line); border-radius:7px; color:var(--ink); background:var(--panel); font:inherit; }
  main { padding:16px 20px; } section[hidden] { display:none; }
  .bar { display:flex; flex-wrap:wrap; align-items:center; gap:10px; margin-bottom:12px; }
  input, select, button.action { padding:6px 10px; border:1px solid var(--line); border-radius:7px; color:var(--ink); background:var(--panel); font:inherit; }
  button.action, label.action { cursor:pointer; } button.action:hover, label.action:hover { border-color:var(--lime); } label.action { display:inline-block; } button.danger:hover { border-color:var(--erro); color:var(--erro); }
  #logs { border:1px solid var(--line); border-radius:8px; background:var(--panel); height:calc(100vh - 170px); overflow:auto; font:12px/1.5 ui-monospace, Menlo, monospace; }
  .ev { display:flex; gap:10px; padding:2px 10px; border-bottom:1px solid #1f2321; cursor:default; }
  .ev:hover { background:#1c201e; } .ev .time { color:var(--muted); flex:none; } .ev .level { flex:none; width:44px; text-transform:uppercase; font-size:10px; padding-top:2px; }
  .ev.info .level { color:var(--lime); } .ev.aviso .level { color:var(--aviso); } .ev.erro .level { color:var(--erro); } .ev.erro .message { color:var(--erro); }
  .ev .source { flex:none; width:76px; color:var(--muted); overflow:hidden; text-overflow:ellipsis; } .ev .message { white-space:pre-wrap; overflow-wrap:anywhere; }
  .ev .data { display:none; color:var(--muted); } .ev.open .data { display:block; }
  table { width:100%; border-collapse:collapse; margin-bottom:20px; } th, td { padding:8px 10px; text-align:left; border-bottom:1px solid var(--line); } th { color:var(--muted); font-weight:500; font-size:12px; }
  td.hash { font:12px ui-monospace, monospace; color:var(--muted); }
  .bot-cell { display:flex; align-items:center; gap:8px; min-width:0; }
  .bot-avatar { position:relative; display:grid; flex:none; place-items:center; width:34px; height:34px; margin:0; overflow:hidden; border-radius:50%; color:var(--ink); background:#2a302d; font-size:12px; font-weight:600; cursor:pointer; }
  .bot-avatar img { width:100%; height:100%; object-fit:cover; }
  .bot-avatar-edit { position:absolute; inset:0; display:grid; place-items:center; color:#fff; background:rgba(0,0,0,.56); opacity:0; transition:opacity .15s ease; }
  .bot-avatar:hover .bot-avatar-edit, .bot-avatar:focus-within .bot-avatar-edit { opacity:1; }
  .identity-avatar { position:relative; display:grid; flex:none; place-items:center; width:64px; height:64px; margin:0; overflow:hidden; border:1px solid var(--line); border-radius:16px; color:var(--ink); background:#2a302d; font-size:18px; font-weight:700; cursor:pointer; }
  .identity-avatar img { width:100%; height:100%; object-fit:cover; }
  .identity-avatar-edit { position:absolute; inset:0; display:grid; place-items:center; color:#fff; background:rgba(0,0,0,.56); opacity:0; transition:opacity .15s ease; }
  .identity-avatar:hover .identity-avatar-edit, .identity-avatar:focus-within .identity-avatar-edit { opacity:1; }
  .bot-name { min-width:0; overflow:hidden; text-overflow:ellipsis; }
  fieldset { border:1px solid var(--line); border-radius:10px; padding:14px; } legend { padding:0 6px; color:var(--lime); }
  fieldset label { display:inline-flex; flex-direction:column; gap:4px; margin:0 12px 10px 0; font-size:12px; color:var(--muted); }
  #notice { min-height:20px; margin-top:8px; } #notice.erro { color:var(--erro); } #notice.ok { color:var(--lime); }
  .aviso { min-height:20px; margin:8px 0; } .aviso.erro { color:var(--erro); } .aviso.ok { color:var(--lime); }
  .user-online { color:var(--lime); } .user-offline { color:var(--muted); }
  .empty { padding:20px; color:var(--muted); }
  .theme-preview { position:relative; height:170px; margin:4px 0 14px; border:1px solid var(--line); border-radius:12px; overflow:hidden; background:var(--canvas); }
  .theme-preview__bg, .theme-preview__shade { position:absolute; inset:0; background-size:cover; background-position:center; background-repeat:no-repeat; }
  .theme-preview__shade { background:rgba(0,0,0,.12); }
  .theme-preview__panel { position:absolute; left:18px; bottom:16px; width:min(340px, calc(100% - 36px)); padding:12px 14px; border-radius:10px; box-shadow:0 12px 30px rgba(0,0,0,.28); display:flex; flex-direction:column; gap:8px; }
  .theme-preview__brand { display:flex; align-items:center; gap:7px; font-weight:700; font-size:13px; }
  .theme-preview__dot { width:9px; height:9px; border-radius:50%; }
  .theme-preview__line { font-size:11px; opacity:.72; }
  .theme-preview__button { align-self:flex-start; padding:6px 12px; border:0; border-radius:7px; font:inherit; font-size:11px; font-weight:700; cursor:default; }
  .theme-preview__light { align-self:flex-start; padding:4px 8px; border-radius:6px; background:#f3f4f2; font-size:10px; }
  .theme-preview__row { display:flex; flex-wrap:wrap; align-items:center; gap:6px; }
  .theme-preview__status { width:8px; height:8px; border:1px solid transparent; border-radius:50%; }
  .theme-preview__ping { display:inline-flex; align-items:center; gap:3px; margin-left:auto; font-size:9px; font-variant-numeric:tabular-nums; }
  .theme-preview__ping i { width:5px; height:5px; border-radius:50%; }
  .theme-preview__avatar { display:grid; place-items:center; width:18px; height:18px; border-radius:50%; font-size:8px; font-weight:700; }
  .theme-preview__bot { margin-left:auto; padding:1px 5px; border-radius:4px; font-size:7px; font-weight:700; letter-spacing:.06em; }
  .theme-preview__effect { display:grid; place-items:center; width:24px; height:24px; border-radius:7px; background:rgba(127,127,127,.12); font-size:13px; }
  .theme-preview__mention { padding:1px 5px; border-radius:5px; font-size:9px; font-weight:600; }
  .theme-preview__command { display:inline-flex; gap:1px; margin-left:auto; font-family:ui-monospace,SFMono-Regular,Menlo,monospace; font-size:9px; }
  .theme-preview__link { font-size:9px; text-decoration:underline; overflow-wrap:anywhere; }
  .theme-preview__file { display:inline-flex; align-items:center; gap:3px; margin-left:auto; padding:1px 5px; border:1px solid transparent; border-radius:5px; font-size:8px; }
  .theme-preview__preview { padding:3px 6px; border-left:2px solid transparent; border-radius:0 5px 5px 0; font-size:9px; }
  .theme-preview--editor { height:340px; margin:0; }
  .theme-editor-background { position:fixed; inset:0; z-index:200; display:grid; place-items:center; padding:18px; background:rgba(4,6,5,.76); backdrop-filter:blur(8px); }
  .theme-editor { display:flex; flex-direction:column; width:min(100%, 1060px); max-height:92vh; border:1px solid var(--line); border-radius:16px; background:var(--panel); color:var(--ink-panel); box-shadow:0 30px 100px rgba(0,0,0,.55); overflow:hidden; }
  .theme-editor__header { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; padding:18px 20px 14px; border-bottom:1px solid var(--line); background:linear-gradient(180deg,var(--panel-soft),var(--panel)); }
  .theme-editor__header h2 { margin:4px 0 0; font-size:20px; }
  .theme-editor__close { width:32px; height:32px; border:1px solid var(--line); border-radius:8px; color:var(--muted); background:transparent; font-size:18px; cursor:pointer; }
  .theme-editor__close:hover { color:var(--ink-panel); border-color:var(--lime); }
  .theme-editor__tabs { display:flex; align-items:center; gap:8px; padding:10px 18px; border-bottom:1px solid var(--line); background:var(--panel); }
  .theme-editor__tab { padding:6px 14px; border:1px solid var(--line); border-radius:999px; color:var(--muted); background:transparent; font:inherit; font-size:12px; font-weight:600; cursor:pointer; }
  .theme-editor__tab:hover { color:var(--ink-panel); border-color:color-mix(in srgb,var(--lime) 45%,var(--line)); }
  .theme-editor__tab[aria-selected="true"] { color:var(--canvas); background:var(--lime); border-color:var(--lime); }
  .theme-editor__tab:focus-visible { outline:2px solid var(--lime); outline-offset:2px; }
  .theme-editor__body { display:grid; grid-template-columns:minmax(240px, 280px) minmax(0, 1fr); gap:18px; min-height:0; padding:18px; overflow-y:auto; }
  .theme-editor__preview-col { position:sticky; top:0; align-self:start; }
  .theme-editor__content { display:flex; flex-direction:column; gap:12px; min-width:0; }
  .theme-editor__panel { display:flex; flex-direction:column; gap:12px; min-width:0; }
  .theme-editor__intro { margin:0; color:var(--muted); font-size:11px; }
  .theme-editor__images { display:flex; flex-direction:column; min-width:0; }
  .theme-editor__images fieldset { display:flex; flex-direction:column; gap:8px; min-height:0; }
  .theme-image-actions { display:flex; flex-wrap:wrap; gap:6px; }
  .theme-image-actions .action { flex:1 1 110px; padding:6px 8px; font-size:11px; text-align:center; }
  .theme-images { display:grid; grid-template-columns:repeat(auto-fill,minmax(225px,1fr)); gap:8px; }
  .theme-image { display:grid; grid-template-columns:44px minmax(0,1fr); gap:8px; padding:8px; border:1px solid var(--line); border-radius:8px; background:var(--panel); }
  .theme-image__thumb { width:44px; height:44px; object-fit:contain; display:grid; place-items:center; border:1px solid var(--line); border-radius:6px; background:var(--canvas); color:var(--muted); font-size:11px; }
  .theme-image__body { display:flex; flex-direction:column; gap:3px; min-width:0; }
  .theme-image__head { display:flex; align-items:center; gap:5px; min-width:0; }
  .theme-image__index { flex:none; padding:1px 5px; border:1px solid color-mix(in srgb,var(--lime) 35%,transparent); border-radius:5px; color:var(--lime); font:10px ui-monospace,Menlo,monospace; }
  .theme-image__name { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:11px; color:var(--ink-panel); }
  .theme-image__meta { font-size:10px; color:var(--muted); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .theme-image__actions { display:flex; flex-wrap:wrap; gap:4px; margin-top:2px; }
  .theme-image__actions .action { padding:4px 6px; font-size:10px; }
  .theme-image__empty { grid-column:1 / -1; margin:0; padding:12px 8px; border:1px dashed var(--line); border-radius:8px; color:var(--muted); font-size:11px; text-align:center; }
  .theme-group { margin:0; padding:12px; border:1px solid var(--line); border-radius:10px; background:color-mix(in srgb,var(--panel-soft) 70%,transparent); }
  .theme-group legend { padding:0 6px; color:var(--lime-text); font-size:11px; font-weight:700; }
  .theme-group label { display:flex; flex-direction:column; gap:4px; margin:0 0 8px; color:var(--muted); font-size:11px; }
  .theme-group input:not([type="checkbox"]):not([type="color"]):not([type="range"]), .theme-group select { width:100%; padding:7px 8px; border:1px solid var(--line); border-radius:7px; color:var(--ink-field); background:var(--field); font:inherit; }
  .theme-group textarea { width:100%; min-height:130px; padding:8px; border:1px solid var(--line); border-radius:7px; color:var(--ink-field); background:var(--field); font:11px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace; resize:vertical; }
  .theme-group input[type="color"] { width:100%; height:30px; padding:0; border:1px solid var(--line); border-radius:7px; background:transparent; }
  .theme-group input[type="range"] { width:100%; accent-color:var(--lime); }
  .theme-group__row { display:grid; grid-template-columns:repeat(auto-fit,minmax(120px,1fr)); gap:8px; }
  .theme-group__row label { margin:0; }
  .theme-check { flex-direction:row !important; align-items:center; gap:6px !important; }
  .theme-check input { accent-color:var(--lime); }
  .theme-colors { display:grid; grid-template-columns:repeat(auto-fit,minmax(110px,1fr)); gap:8px; }
  .theme-colors label { margin:0; }
  .theme-sounds { display:flex; flex-direction:column; gap:5px; }
  .theme-sound { display:grid; grid-template-columns:minmax(90px,1fr) minmax(70px,.8fr) auto auto auto; gap:6px; align-items:center; padding:6px 8px; border:1px solid var(--line); border-radius:7px; font-size:10px; }
  .theme-sound__name { font-weight:600; color:var(--ink-panel); }
  .theme-sound__value { color:var(--muted); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .theme-editor__footer { display:flex; align-items:center; gap:8px; padding:12px 18px; border-top:1px solid var(--line); background:var(--panel); }
  .theme-editor__footer .action:last-child { background:var(--lime); color:var(--on-accent); border-color:var(--lime); font-weight:700; }
  @media (max-width: 820px) { .theme-editor__body { grid-template-columns:1fr; } .theme-editor__preview-col { position:static; } }
  @media (max-width: 760px) { .theme-sound { grid-template-columns:1fr 1fr; } .theme-sound__value { grid-column:1 / -1; } }
  @media (max-width: 520px) { .theme-editor__tabs { padding:10px 12px; } .theme-editor__body { padding:12px; } .theme-images { grid-template-columns:1fr; } }
  .action.primary { background:var(--lime); border-color:var(--lime); color:var(--canvas); font-weight:600; }
  .action.primary:hover { filter:brightness(1.06); border-color:var(--lime); }
  .bots-head { display:flex; align-items:flex-start; justify-content:space-between; gap:16px; margin-bottom:12px; }
  .bots-head__copy { min-width:0; }
  .bots-head__copy p { margin:0; color:var(--muted); font-size:12px; max-width:960px; }
  .bots-links { display:flex; flex-wrap:wrap; align-items:center; gap:6px; margin-top:8px; font-size:12px; }
  .bots-links a { color:var(--lime); text-decoration:none; }
  .bots-links a:hover { text-decoration:underline; }
  .bot-output { margin:0 0 14px; padding:12px 14px; border:1px solid var(--line); border-radius:10px; background:var(--panel); }
  .bot-output.ok { border-color:color-mix(in srgb,var(--lime) 45%,var(--line)); }
  .bot-output.erro { border-color:color-mix(in srgb,var(--erro) 45%,var(--line)); }
  .bot-output__title { margin-bottom:6px; font-size:13px; }
  .bot-output code { display:block; margin:6px 0 8px; padding:8px 10px; border:1px solid var(--line); border-radius:7px; background:var(--canvas); overflow-wrap:anywhere; font:12px/1.5 ui-monospace,Menlo,monospace; }
  .bot-output__hint { margin-top:8px; color:var(--muted); font-size:12px; }
  .bots-table-wrap { border:1px solid var(--line); border-radius:12px; background:var(--panel); margin-bottom:20px; }
  .bots-table-wrap table { margin:0; }
  .bots-table-wrap th { padding:10px 12px; }
  .bots-table-wrap td { padding:11px 12px; vertical-align:middle; }
  .bots-table-wrap tbody tr:last-child td { border-bottom:0; }
  .users-table-wrap { border:1px solid var(--line); border-radius:12px; background:var(--panel); margin-bottom:20px; }
  .users-table-wrap table { margin:0; }
  .users-table-wrap th { padding:10px 12px; }
  .users-table-wrap td { padding:11px 12px; vertical-align:middle; }
  .users-table-wrap tbody tr:last-child td { border-bottom:0; }
  .bot-modal.user-modal { width:min(100%, 560px); }
  .bot-hint { margin-top:8px; color:var(--muted); font-size:12px; }
  .bot-cell__copy { display:flex; flex-direction:column; gap:2px; min-width:0; }
  .bot-handle { color:var(--muted); font-size:12px; }
  .bot-badge { display:inline-flex; align-self:flex-start; margin-top:2px; padding:1px 6px; border-radius:999px; color:var(--erro); background:color-mix(in srgb,var(--erro) 14%,transparent); font-size:10px; font-weight:600; }
  .bot-row--off .bot-avatar, .bot-row--off .bot-cell__copy { opacity:.65; }
  .bot-chip-row { display:flex; flex-wrap:wrap; gap:4px; }
  .bot-chip { display:inline-flex; align-items:center; padding:2px 7px; border:1px solid var(--line); border-radius:999px; background:var(--canvas); color:var(--ink); font-size:11px; line-height:1.3; }
  .bot-chip--all { border-color:color-mix(in srgb,var(--lime) 45%,var(--line)); color:var(--lime); }
  .bot-chip--intent { color:var(--muted); }
  .bot-muted { color:var(--muted); }
  .bot-actions { position:relative; display:flex; align-items:center; justify-content:flex-end; gap:6px; white-space:nowrap; }
  .bot-edit, .user-edit { border-color:var(--lime); color:var(--lime); }
  .bot-menu { position:relative; }
  .bot-menu summary { list-style:none; padding:6px 10px; border:1px solid var(--line); border-radius:7px; color:var(--ink); background:var(--panel); cursor:pointer; line-height:1.2; }
  .bot-menu summary::-webkit-details-marker { display:none; }
  .bot-menu summary:hover, .bot-menu[open] summary { border-color:var(--lime); color:var(--lime); }
  .bot-menu__list { position:absolute; right:0; top:calc(100% + 6px); z-index:30; display:flex; flex-direction:column; gap:2px; min-width:190px; padding:6px; border:1px solid var(--line); border-radius:10px; background:var(--panel); box-shadow:0 14px 35px rgba(0,0,0,.35); }
  .bot-menu__item { padding:7px 9px; border:0; border-radius:6px; color:var(--ink); background:transparent; font:inherit; text-align:left; cursor:pointer; }
  .bot-menu__item:hover { background:color-mix(in srgb,var(--lime) 10%,transparent); }
  .bot-menu__item.danger { color:var(--erro); }
  .bot-menu__item.danger:hover { background:color-mix(in srgb,var(--erro) 12%,transparent); }
  .bot-modal-backdrop { position:fixed; inset:0; z-index:200; display:grid; place-items:center; padding:18px; background:rgba(4,6,5,.76); backdrop-filter:blur(8px); overflow-y:auto; }
  .bot-modal { display:flex; flex-direction:column; width:min(100%, 760px); max-height:92vh; border:1px solid var(--line); border-radius:16px; background:var(--panel); color:var(--ink); box-shadow:0 30px 100px rgba(0,0,0,.55); overflow:hidden; }
  .bot-modal__header { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; padding:18px 20px 14px; border-bottom:1px solid var(--line); background:linear-gradient(180deg,#1c201e,var(--panel)); }
  .bot-modal__header h2 { margin:4px 0 0; font-size:20px; }
  .bot-modal__eyebrow { color:var(--lime); font-size:11px; font-weight:700; letter-spacing:.08em; text-transform:uppercase; }
  .bot-modal__close { width:32px; height:32px; border:1px solid var(--line); border-radius:8px; color:var(--muted); background:transparent; font-size:18px; cursor:pointer; }
  .bot-modal__close:hover { color:var(--ink); border-color:var(--lime); }
  .bot-modal__body { display:flex; flex-direction:column; gap:14px; padding:18px; overflow-y:auto; }
  .bot-form-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; }
  .bot-field { display:flex; flex-direction:column; gap:5px; min-width:0; font-size:12px; color:var(--muted); }
  .bot-field input { width:100%; padding:8px 10px; }
  .bot-field--prefix { max-width:180px; }
  .bot-section { margin:0; padding:12px 14px 14px; border:1px solid var(--line); border-radius:10px; background:color-mix(in srgb,var(--canvas) 50%,var(--panel)); }
  .bot-section legend { padding:0 6px; color:var(--lime); font-size:11px; font-weight:700; }
  .bot-switch-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; }
  .bot-channel-list { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; }
  .bot-channel-list.is-disabled { opacity:.5; }
  .bot-switch-card, .bot-channel-row, .bot-switch-row { position:relative; display:flex; align-items:center; gap:10px; padding:9px 10px; border:1px solid var(--line); border-radius:9px; background:var(--panel); cursor:pointer; }
  .bot-switch-card:hover, .bot-channel-row:hover, .bot-switch-row:hover { border-color:color-mix(in srgb,var(--lime) 48%,var(--line)); }
  .bot-switch-row--all { margin-bottom:8px; border-color:color-mix(in srgb,var(--lime) 30%,var(--line)); }
  .bot-switch { position:absolute; width:1px; height:1px; opacity:0; pointer-events:none; }
  .bot-switch__track { position:relative; flex:none; width:34px; height:20px; border:1px solid var(--line); border-radius:999px; background:var(--canvas); transition:background .15s ease, border-color .15s ease; }
  .bot-switch__track::after { content:""; position:absolute; top:2px; left:2px; width:14px; height:14px; border-radius:50%; background:var(--muted); transition:transform .15s ease, background .15s ease; }
  .bot-switch:checked + .bot-switch__track { background:var(--lime); border-color:var(--lime); }
  .bot-switch:checked + .bot-switch__track::after { transform:translateX(14px); background:var(--canvas); }
  .bot-switch:focus-visible + .bot-switch__track { outline:2px solid var(--lime); outline-offset:2px; }
  .bot-switch:disabled + .bot-switch__track { opacity:.45; }
  .bot-switch-card:has(.bot-switch:checked), .bot-channel-row:has(.bot-switch:checked) { border-color:color-mix(in srgb,var(--lime) 45%,var(--line)); background:color-mix(in srgb,var(--lime) 5%,var(--panel)); }
  .bot-switch__text, .bot-channel-row__text { display:flex; flex-direction:column; gap:1px; min-width:0; }
  .bot-switch__text strong { font-size:13px; font-weight:600; color:var(--ink); }
  .bot-switch__text small, .bot-channel-row__text small { color:var(--muted); font-size:11px; }
  .bot-channel-row__text strong { font-size:13px; font-weight:600; color:var(--ink); }
  .bot-empty { grid-column:1 / -1; padding:8px 2px; color:var(--muted); font-size:12px; }
  .bot-modal__footer { display:flex; align-items:center; gap:10px; padding:12px 18px; border-top:1px solid var(--line); background:var(--panel); }
  .bot-modal__footer .aviso { margin:0 auto 0 0; }
  .bot-modal__actions { display:flex; gap:8px; }
  @media (max-width: 640px) { .bots-head { flex-direction:column; } .bot-form-grid, .bot-switch-grid, .bot-channel-list { grid-template-columns:1fr; } .bot-field--prefix { max-width:none; } .bot-modal__footer { flex-wrap:wrap; } }
</style>
</head>
<body data-admin-build="2026-12-14-server3">
<header>
  <h1><span>Vértice</span> · <span data-i18n="brand">painel</span></h1>
  <nav>
    <button id="tab-logs" class="active" data-i18n="tabs.logs">Logs</button>
    <button id="tab-users" data-i18n="tabs.users">Usuários</button>
    <button id="tab-bots" data-i18n="tabs.bots">Bots</button>
    <button id="tab-themes" data-i18n="tabs.themes">Temas</button>
    <button id="tab-network" data-i18n="tabs.network">Rede</button>
    <button id="tab-server" data-i18n="tabs.server">Servidor</button>
  </nav>
  <select id="language" aria-label="Idioma" data-i18n-aria-label="language">
    <option value="pt">Português</option>
    <option value="en">English</option>
    <option value="es">Español</option>
  </select>
  <span id="status" data-i18n="status.connecting">conectando…</span>
</header>
<main>
  <section id="logs-tab">
    <div class="bar">
      <select id="level">
        <option value="info" data-i18n="logs.all">Tudo</option>
        <option value="aviso" data-i18n="logs.warnings">Avisos e erros</option>
        <option value="erro" data-i18n="logs.errors">Só erros</option>
      </select>
      <input id="search" type="search" placeholder="Buscar (nome, sala, mensagem…)" size="34" data-i18n-placeholder="logs.search">
      <label><input id="pause" type="checkbox"> <span data-i18n="logs.pause">pausar</span></label>
      <button class="action" id="clear" data-i18n="logs.clear">Limpar a tela</button>
      <span id="count" style="color:var(--muted)"></span>
    </div>
    <div id="logs"></div>
  </section>
  <section id="server-tab" hidden>
    <fieldset>
      <legend data-i18n="identity.legend">Identidade do servidor</legend>
      <p style="color:var(--muted);font-size:12px;margin-top:0" data-i18n="identity.intro">Nome e imagem que aparecem no rail do aplicativo antes de entrar. A imagem é exibida no lugar das iniciais.</p>
      <div class="bar" style="align-items:flex-end">
        <label class="identity-avatar" id="identity-avatar" tabindex="0" title="Escolher imagem" data-i18n-aria-label="identity.pickImage">
          <img id="identity-icon" alt="" hidden>
          <span id="identity-initials">?</span>
          <span class="identity-avatar-edit">✎</span>
          <input id="identity-file" type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden>
        </label>
        <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--muted)">
          <span data-i18n="identity.name">Nome do servidor</span>
          <input id="identity-name" maxlength="48" size="28" placeholder="Vértice">
        </label>
        <button class="action" type="button" id="identity-save" data-i18n="identity.save">Salvar nome</button>
        <button class="action danger" type="button" id="identity-remove" data-i18n="identity.removeImage">Remover imagem</button>
      </div>
      <p id="identity-status" class="aviso"></p>
    </fieldset>
    <p style="color:var(--muted);font-size:12px;margin-top:0" data-i18n="serverUpdate.intro">Atualize a imagem do container do servidor. O volume de dados e o banco continuam intactos; as pessoas conectadas caem por alguns segundos.</p>
    <div class="bar">
      <span><span data-i18n="serverUpdate.version">Versão atual</span>: <strong id="server-version">—</strong></span>
      <span id="server-update-available" class="aviso" style="margin:0" hidden></span>
      <button class="action" type="button" id="server-update" data-i18n="serverUpdate.update">Atualizar servidor</button>
    </div>
    <p id="server-rooms" class="aviso"></p>
    <p id="server-update-status" class="aviso"></p>
  </section>
  <section id="themes-tab" hidden>
    <p style="color:var(--muted);font-size:12px;margin-top:0" data-i18n="themes.intro">Temas de evento publicados pelo servidor. Eles aparecem na Lojinha dos clientes; marcar “forçar” aplica o tema ao entrar.</p>
    <div class="bar">
      <button class="action" type="button" id="theme-new" data-i18n="themes.newTheme">Novo tema</button>
      <label class="action" title="Importar um pacote .zip ou um .vertice-theme antigo"><span data-i18n="themes.import">Importar tema</span><input id="theme-import" type="file" hidden accept=".zip,.vertice-theme,application/zip,application/vnd.vertice.theme+json"></label>
      <button class="action" type="button" id="themes-reload" data-i18n="themes.refresh">Atualizar</button>
    </div>
    <div id="themes-notice" class="aviso"></div>
    <table>
      <thead><tr>
        <th data-i18n="themes.nameCol">Tema</th>
        <th data-i18n="themes.window">Janela</th>
        <th data-i18n="themes.force">Forçar</th>
        <th data-i18n="themes.disabled">Desativado</th>
        <th data-i18n="themes.assets">Arquivos</th>
        <th></th>
      </tr></thead>
      <tbody id="themes-list"></tbody>
    </table>
    <p style="color:var(--muted);font-size:12px" data-i18n="themes.hint">Use o editor para escolher fundo, wallpaper/GIF, cores, sons e prévia antes de publicar.</p>

    <h3 style="margin-top:24px" data-i18n="themes.packsTitle">Pacotes de som</h3>
    <div class="bar">
      <input id="pack-name" placeholder="Nome do pacote" data-i18n-placeholder="themes.packName">
      <button class="action" id="pack-create" data-i18n="themes.createPack">Criar pacote</button>
    </div>
    <table>
      <thead><tr>
        <th data-i18n="themes.packNameCol">Pacote</th>
        <th data-i18n="themes.packSlots">Sons</th>
        <th></th>
      </tr></thead>
      <tbody id="packs-list"></tbody>
    </table>

    <div id="theme-editor-background" class="theme-editor-background" hidden>
      <section class="theme-editor" role="dialog" aria-modal="true" aria-label="Editor de tema">
        <header class="theme-editor__header">
          <div>
            <span class="eyebrow" data-i18n="themes.editor">Editor de tema</span>
            <h2 id="theme-editor-title" data-i18n="themes.newTheme">Novo tema</h2>
          </div>
          <button type="button" class="theme-editor__close" id="theme-editor-close" aria-label="Fechar">×</button>
        </header>

        <div class="theme-editor__tabs" role="tablist" aria-label="Modo de criação">
          <button type="button" class="theme-editor__tab" id="te-tab-simple" role="tab" aria-selected="true" aria-controls="te-panel-simple" tabindex="0" data-i18n="themes.tabSimple">Simples</button>
          <button type="button" class="theme-editor__tab" id="te-tab-advanced" role="tab" aria-selected="false" aria-controls="te-panel-advanced" tabindex="-1" data-i18n="themes.tabAdvanced">Avançado</button>
        </div>

        <div class="theme-editor__body">
          <div class="theme-editor__preview-col">
            <div class="theme-preview theme-preview--editor" aria-label="Prévia do tema" data-i18n-aria-label="themes.preview">
              <div class="theme-preview__bg" id="te-preview-bg"></div>
              <div class="theme-preview__shade"></div>
              <div class="theme-preview__panel" id="te-preview-panel">
                <div class="theme-preview__brand"><span class="theme-preview__dot" id="te-preview-dot"></span> Vértice</div>
                <div class="theme-preview__line" data-i18n="themes.previewText">Texto de exemplo da interface</div>
                <div class="theme-preview__light" id="te-preview-light" data-i18n="themes.previewLight">Texto em fundo claro</div>
                <div class="theme-preview__row">
                  <span class="theme-preview__status" id="te-preview-online"></span>
                  <span class="theme-preview__status" id="te-preview-away"></span>
                  <span class="theme-preview__status" id="te-preview-busy"></span>
                  <span class="theme-preview__status" id="te-preview-offline"></span>
                  <span class="theme-preview__ping" id="te-preview-ping"><i></i> 12 ms</span>
                </div>
                <div class="theme-preview__row">
                  <span class="theme-preview__avatar" id="te-preview-avatar-a">A</span>
                  <span class="theme-preview__avatar" id="te-preview-avatar-b">B</span>
                  <span class="theme-preview__avatar" id="te-preview-avatar-c">C</span>
                  <span class="theme-preview__avatar" id="te-preview-avatar-d">D</span>
                  <span class="theme-preview__bot" id="te-preview-bot">BOT</span>
                </div>
                <div class="theme-preview__row">
                  <span class="theme-preview__effect">✋</span>
                  <span class="theme-preview__effect">🎧</span>
                  <span class="theme-preview__effect">✳️</span>
                </div>
                <div class="theme-preview__row">
                  <span class="theme-preview__mention" id="te-preview-mention">@nome</span>
                  <span class="theme-preview__command"><b id="te-preview-command-prefix">!</b><b id="te-preview-command-name">play</b></span>
                </div>
                <div class="theme-preview__row">
                  <span class="theme-preview__link" id="te-preview-link">https://…</span>
                  <span class="theme-preview__file" id="te-preview-file">📎 1,1 KB</span>
                </div>
                <div class="theme-preview__preview" id="te-preview-preview"><b>Título do link</b></div>
                <button class="theme-preview__button" id="te-preview-button" type="button" data-i18n="themes.previewAction">Ação</button>
              </div>
            </div>
            <p class="theme-hint" data-i18n="themes.previewHint">A prévia atualiza conforme você escolhe o fundo, as cores e o wallpaper.</p>
          </div>

          <div class="theme-editor__content">
            <fieldset class="theme-group">
              <legend data-i18n="themes.basic">Informações</legend>
              <label><span data-i18n="themes.name">Nome do tema</span> <input id="te-name" maxlength="64"></label>
              <div class="theme-group__row">
                <label><span data-i18n="themes.start">Início</span> <input id="te-start" type="datetime-local"></label>
                <label><span data-i18n="themes.end">Fim</span> <input id="te-end" type="datetime-local"></label>
              </div>
              <div class="theme-group__row">
                <label class="theme-check"><input id="te-force" type="checkbox"> <span data-i18n="themes.force">Forçar</span></label>
                <label class="theme-check"><input id="te-disabled" type="checkbox"> <span data-i18n="themes.disabled">Desativado</span></label>
              </div>
            </fieldset>

            <div id="te-panel-simple" class="theme-editor__panel" role="tabpanel" aria-labelledby="te-tab-simple">
              <p class="theme-editor__intro" data-i18n="themes.simpleTabHint">Monte o tema com fundo, cores, ajustes e sons.</p>

              <fieldset class="theme-group">
                <legend data-i18n="themes.background">Fundo</legend>
                <label><span data-i18n="themes.backgroundType">Tipo</span>
                  <select id="te-bg-kind">
                    <option value="solid" data-i18n="themes.solid">Cor</option>
                    <option value="gradient" data-i18n="themes.gradient">Gradiente</option>
                    <option value="media" data-i18n="themes.media">Imagem ou GIF</option>
                  </select>
                </label>
                <div id="te-group-color" class="theme-group__row">
                  <label><span data-i18n="themes.color">Cor</span> <input id="te-color" type="color" value="#101312"></label>
                </div>
                <div id="te-group-gradient" class="theme-group__row" hidden>
                  <label><span data-i18n="themes.from">De</span> <input id="te-from" type="color" value="#112b36"></label>
                  <label><span data-i18n="themes.to">Até</span> <input id="te-to" type="color" value="#0b1018"></label>
                  <label><span data-i18n="themes.angle">Ângulo</span> <input id="te-angle" type="number" min="0" max="360" value="135"></label>
                </div>
                <div id="te-group-media" class="theme-group__row" hidden>
                  <button class="action" type="button" id="te-wallpaper" data-i18n="themes.wallpaper">Wallpaper</button>
                  <input id="te-wallpaper-file" type="file" hidden accept="image/png,image/jpeg,image/webp,image/avif,image/gif">
                  <span id="te-wallpaper-name" class="theme-hint"></span>
                </div>
              </fieldset>

              <fieldset class="theme-group">
                <legend data-i18n="themes.palette">Cores do app</legend>
                <div class="theme-colors">
                  <label><span data-i18n="themes.accent">Destaque</span> <input id="te-accent" type="color" value="#c7f277"></label>
                  <label><span data-i18n="themes.ink">Texto</span> <input id="te-ink" type="color" value="#e9e9e2"></label>
                  <label><span data-i18n="themes.inkLight">Texto claro</span> <input id="te-ink-light" type="color" value="#101312"></label>
                  <label><span data-i18n="themes.muted">Texto secundário</span> <input id="te-muted" type="color" value="#8e938e"></label>
                  <label><span data-i18n="themes.canvas">Fundo base</span> <input id="te-canvas" type="color" value="#101312"></label>
                  <label><span data-i18n="themes.panel">Painel</span> <input id="te-panel" type="color" value="#171a19"></label>
                  <label><span data-i18n="themes.panelSoft">Painel claro</span> <input id="te-panel-soft" type="color" value="#1c201e"></label>
                  <label><span data-i18n="themes.danger">Perigo</span> <input id="te-danger" type="color" value="#ef806b"></label>
                  <label><span data-i18n="themes.warning">Aviso</span> <input id="te-warning" type="color" value="#f0c674"></label>
                  <label><span data-i18n="themes.online">Disponível</span> <input id="te-online" type="color" value="#22c55e"></label>
                  <label><span data-i18n="themes.away">Ausente</span> <input id="te-away" type="color" value="#f0c674"></label>
                  <label><span data-i18n="themes.busy">Ocupado</span> <input id="te-busy" type="color" value="#ef806b"></label>
                  <label><span data-i18n="themes.offline">Invisível</span> <input id="te-offline" type="color" value="#8e938e"></label>
                  <label><span data-i18n="themes.avatarA">Avatar 1</span> <input id="te-avatar-a" type="color" value="#c7f277"></label>
                  <label><span data-i18n="themes.avatarB">Avatar 2</span> <input id="te-avatar-b" type="color" value="#ef806b"></label>
                  <label><span data-i18n="themes.avatarC">Avatar 3</span> <input id="te-avatar-c" type="color" value="#f0c674"></label>
                  <label><span data-i18n="themes.avatarD">Avatar 4</span> <input id="te-avatar-d" type="color" value="#baa9ee"></label>
                  <label><span data-i18n="themes.bot">Bot</span> <input id="te-bot" type="color" value="#9dc0ff"></label>
                  <label><span data-i18n="themes.mention">Menção</span> <input id="te-mention" type="color" value="#c7f277"></label>
                  <label><span data-i18n="themes.link">Links</span> <input id="te-link" type="color" value="#c7f277"></label>
                  <label><span data-i18n="themes.commandPrefix">Prefixo de comando</span> <input id="te-command-prefix" type="color" value="#c7f277"></label>
                  <label><span data-i18n="themes.commandName">Nome do comando</span> <input id="te-command-name" type="color" value="#f0c674"></label>
                  <label><span data-i18n="themes.attachment">Anexos</span> <input id="te-attachment" type="color" value="#c7f277"></label>
                  <label><span data-i18n="themes.linkPreview">Prévia de link</span> <input id="te-preview" type="color" value="#c7f277"></label>
                </div>
              </fieldset>

              <fieldset class="theme-group">
                <legend data-i18n="themes.adjustments">Ajustes</legend>
                <div class="theme-group__row">
                  <label><span data-i18n="themes.overlay">Escurecer</span> <input id="te-overlay" type="range" min="0" max="80" value="0"></label>
                  <label><span data-i18n="themes.blur">Desfoque</span> <input id="te-blur" type="range" min="0" max="24" value="0"></label>
                </div>
                <div class="theme-group__row">
                  <label><span data-i18n="themes.fit">Enquadramento</span>
                    <select id="te-fit"><option value="cover" data-i18n="themes.cover">Preencher</option><option value="contain" data-i18n="themes.contain">Ajustar</option></select>
                  </label>
                  <label><span data-i18n="themes.position">Posição</span>
                    <select id="te-position">
                      <option value="center" data-i18n="themes.center">Centro</option>
                      <option value="top" data-i18n="themes.top">Topo</option>
                      <option value="bottom" data-i18n="themes.bottom">Base</option>
                      <option value="left" data-i18n="themes.left">Esquerda</option>
                      <option value="right" data-i18n="themes.right">Direita</option>
                    </select>
                  </label>
                </div>
              </fieldset>

              <fieldset class="theme-group">
                <legend data-i18n="themes.sounds">Sons da interface</legend>
                <p class="theme-hint" data-i18n="themes.soundHint">Cada slot pode ter um som próprio. Use “Ouvir” para conferir antes de salvar.</p>
                <div id="te-sounds" class="theme-sounds"></div>
              </fieldset>
            </div>

            <div id="te-panel-advanced" class="theme-editor__panel" role="tabpanel" aria-labelledby="te-tab-advanced" hidden>
              <p class="theme-editor__intro" data-i18n="themes.advancedTabHint">Adicione CSS local, animação, perfil visual e imagens do tema.</p>

              <fieldset class="theme-group">
                <legend data-i18n="themes.advanced">Tema avançado</legend>
                <p class="theme-hint" data-i18n="themes.advancedHint">CSS local dos painéis, botões e ícones. Use .sidebar e .room-glyph; ícones em PNG, WebP ou JPEG no formato Base64. Comece os nomes de @keyframes com vt-theme-.</p>
                <label><span data-i18n="themes.advancedCss">CSS</span>
                  <textarea id="te-advanced-css" rows="8" spellcheck="false" placeholder=".sidebar { border-radius: 12px; }"></textarea>
                </label>
                <div class="theme-group__row">
                  <label><span data-i18n="themes.advancedMotion">Animação</span>
                    <select id="te-advanced-motion">
                      <option value="none" data-i18n="themes.motion.none">Sem animação</option>
                      <option value="fade" data-i18n="themes.motion.fade">Dissolver</option>
                      <option value="lift" data-i18n="themes.motion.lift">Deslizar</option>
                      <option value="snap" data-i18n="themes.motion.snap">Em passos</option>
                      <option value="glide" data-i18n="themes.motion.glide">Deslizar de lado</option>
                      <option value="bloom" data-i18n="themes.motion.bloom">Zoom suave</option>
                      <option value="reveal" data-i18n="themes.motion.reveal">Abrir cortina</option>
                      <option value="glint" data-i18n="themes.motion.glint">Reflexo de luz</option>
                      <option value="default" data-i18n="themes.motion.default">Padrão do app</option>
                    </select>
                  </label>
                  <label><span data-i18n="themes.advancedProfile">Perfil visual</span>
                    <select id="te-advanced-profile">
                      <option value="" data-i18n="themes.profile.none">Nenhum</option>
                      <option value="aero7" data-i18n="themes.profile.aero7">Aero 7</option>
                      <option value="vista" data-i18n="themes.profile.vista">Aurora Vista</option>
                      <option value="retro95" data-i18n="themes.profile.retro95">Retrô 95</option>
                      <option value="xp" data-i18n="themes.profile.xp">XP</option>
                      <option value="aeroglass" data-i18n="themes.profile.aeroglass">Aero Glass</option>
                      <option value="snow" data-i18n="themes.profile.snow">Neve</option>
                      <option value="mac-classic" data-i18n="themes.profile.mac-classic">Mac Classic</option>
                    </select>
                  </label>
                  <label><span data-i18n="themes.advancedColorway">Variante</span>
                    <select id="te-advanced-colorway">
                      <option value="" data-i18n="themes.colorway.none">Padrão</option>
                      <option value="pink" data-i18n="themes.colorway.pink">Rosa</option>
                      <option value="white" data-i18n="themes.colorway.white">Branco</option>
                      <option value="graphite" data-i18n="themes.colorway.graphite">Grafite</option>
                      <option value="metal" data-i18n="themes.colorway.metal">Metal</option>
                      <option value="black" data-i18n="themes.colorway.black">Preto</option>
                    </select>
                  </label>
                </div>
                <p class="theme-hint" data-i18n="themes.advancedMotionHint">Movimento de entrada dos painéis ao aplicar o tema. “Sem animação” desliga as transições.</p>
              </fieldset>

              <div class="theme-editor__images">
                <fieldset class="theme-group">
                  <legend data-i18n="themes.images">Imagens</legend>
                  <p class="theme-hint" data-i18n="themes.imagesHint">Imagens usadas no CSS avançado como url([n]). Envie arquivos ou converta Base64 do CSS.</p>
                  <div class="theme-image-actions">
                    <button type="button" class="action" id="te-image-add" data-i18n="themes.addImages">Adicionar imagens</button>
                    <input id="te-image-file" type="file" multiple hidden accept="image/png,image/jpeg,image/webp,image/avif,image/gif">
                    <button type="button" class="action" id="te-base64-convert" data-i18n="themes.base64ToImages">Base64 em imagens</button>
                  </div>
                  <div id="te-images" class="theme-images"></div>
                </fieldset>
              </div>
            </div>
          </div>
        </div>

        <footer class="theme-editor__footer">
          <span id="theme-editor-notice" class="aviso" style="margin-right:auto"></span>
          <button type="button" class="action" id="theme-editor-cancel" data-i18n="themes.cancel">Cancelar</button>
          <button type="button" class="action" id="theme-editor-save" data-i18n="themes.save">Salvar</button>
        </footer>
      </section>
    </div>
  </section>
  <section id="users-tab" hidden>
    <p style="color:var(--muted);font-size:12px;margin-top:0" data-i18n="users.intro">Contas desta instância. Edite o nome de exibição, o login ou defina uma nova senha. Redefinir a senha encerra as sessões abertas da conta.</p>
    <div id="users-notice" class="aviso"></div>
    <div class="users-table-wrap">
      <table>
        <thead><tr>
          <th data-i18n="users.login">Login</th>
          <th data-i18n="users.display">Nome de exibição</th>
          <th data-i18n="users.email">E-mail</th>
          <th data-i18n="users.role">Cargo</th>
          <th data-i18n="users.password">Senha</th>
          <th data-i18n="users.online">Online</th>
          <th data-i18n="users.created">Criada</th>
          <th></th>
        </tr></thead>
        <tbody id="users-list"></tbody>
      </table>
    </div>

    <div id="user-editor-background" class="bot-modal-backdrop" hidden>
      <section class="bot-modal user-modal" role="dialog" aria-modal="true" aria-labelledby="user-editor-title">
        <header class="bot-modal__header">
          <div>
            <span class="bot-modal__eyebrow" data-i18n="tabs.users">Usuários</span>
            <h2 id="user-editor-title" data-i18n="users.editTitle">Editar usuário</h2>
            <div id="u-title" style="color:var(--lime);font-size:12px;margin-top:4px"></div>
          </div>
          <button type="button" class="bot-modal__close" id="user-editor-close" aria-label="Fechar" data-i18n-aria-label="users.close">×</button>
        </header>
        <div class="bot-modal__body">
          <div class="bot-form-grid">
            <label class="bot-field"><span data-i18n="users.login">Login</span><input id="u-username" size="22" autocomplete="off"></label>
            <label class="bot-field"><span data-i18n="users.display">Nome de exibição</span><input id="u-display" size="22"></label>
          </div>
          <fieldset class="bot-section">
            <legend data-i18n="users.password">Senha</legend>
            <label class="bot-field"><span data-i18n="users.newPassword">Nova senha (deixe em branco para manter)</span><input id="u-password" type="password" size="22" autocomplete="new-password"></label>
            <div class="bot-hint" data-i18n="users.passwordHint">Ao definir uma nova senha, as sessões abertas desta conta serão encerradas.</div>
          </fieldset>
        </div>
        <footer class="bot-modal__footer">
          <span id="u-notice" class="aviso"></span>
          <div class="bot-modal__actions">
            <button type="button" class="action" id="u-cancel" data-i18n="users.cancel">Cancelar</button>
            <button type="button" class="action primary" id="u-save" data-i18n="users.save">Salvar</button>
          </div>
        </footer>
      </section>
    </div>
  </section>
  <section id="network-tab" hidden>
    <p style="color:var(--muted);font-size:12px;margin-top:0" data-i18n="network.intro">Bloqueie um IP ou aplique um timeout temporário. A lista fica no banco e vale para o servidor principal.</p>
    <table>
      <thead><tr>
        <th data-i18n="network.target">Alvo</th>
        <th data-i18n="network.kind">Tipo</th>
        <th data-i18n="network.reason">Motivo</th>
        <th data-i18n="network.expires">Expira</th>
        <th data-i18n="network.created">Criado</th>
        <th></th>
      </tr></thead>
      <tbody id="banned-list"></tbody>
    </table>
    <fieldset>
      <legend data-i18n="network.new">Banir IP ou tag</legend>
      <label><span data-i18n="network.targetType">Tipo de alvo</span>
        <select id="ban-target-type">
          <option value="ip" data-i18n="network.ip">IP</option>
          <option value="tag" data-i18n="network.tag">Tag</option>
        </select>
      </label>
      <label><span data-i18n="network.target">Alvo</span> <input id="ban-target" size="28" placeholder="203.0.113.7 / @usuario"></label>
      <label><span data-i18n="network.reason">Motivo</span> <input id="ban-reason" size="28" data-i18n-placeholder="network.reasonPlaceholder" placeholder="Abuso"></label>
      <label><span data-i18n="network.kind">Tipo</span>
        <select id="ban-type">
          <option value="ban" data-i18n="network.ban">Banimento</option>
          <option value="timeout" data-i18n="network.timeout">Timeout</option>
        </select>
      </label>
      <label><span data-i18n="network.minutes">Minutos (timeout)</span> <input id="ban-minutes" type="number" min="1" value="60"></label>
      <div class="bar">
        <button class="action" id="ban" data-i18n="network.apply">Aplicar</button>
        <span id="ban-notice"></span>
      </div>
    </fieldset>
  </section>
  <section id="bots-tab" hidden>
    <div class="bots-head">
      <div class="bots-head__copy">
        <p data-i18n="bots.intro">Um bot é um programa seu (o SDK @vertice/bot-sdk cuida do gateway). Ele não é uma conta: não entra na gestão de membros, não recebe cargo e só vê os canais marcados aqui. O token aparece uma vez; quem perdeu, gira de novo.</p>
        <div class="bots-links">
          <span data-i18n="bots.contract">Contrato para o SDK:</span>
          <a href="/api/bots/docs" target="_blank" rel="noopener" data-i18n="bots.reference">referência</a> ·
          <a href="/api/bots/openapi.json" download>openapi.json</a> ·
          <a href="/api/bots/asyncapi.json" download>asyncapi.json</a>
        </div>
      </div>
      <button type="button" class="action primary" id="bots-new" data-i18n="bots.newBot">Novo bot</button>
    </div>
    <div id="bots-notice" class="aviso"></div>
    <div id="b-output" class="bot-output" hidden></div>
    <div class="bots-table-wrap">
      <table class="bots-table">
        <thead><tr>
          <th data-i18n="bots.bot">Bot</th>
          <th data-i18n="bots.text">Texto</th>
          <th data-i18n="bots.voice">Voz</th>
          <th data-i18n="bots.intents">Intents</th>
          <th data-i18n="bots.lastUse">Último uso</th>
          <th></th>
        </tr></thead>
        <tbody id="bots-list"></tbody>
      </table>
    </div>

    <div id="bot-editor-background" class="bot-modal-backdrop" hidden>
      <section class="bot-modal" role="dialog" aria-modal="true" aria-labelledby="bot-editor-title">
        <header class="bot-modal__header">
          <div>
            <span class="bot-modal__eyebrow" data-i18n="tabs.bots">Bots</span>
            <h2 id="bot-editor-title" data-i18n="bots.newBot">Novo bot</h2>
          </div>
          <button type="button" class="bot-modal__close" id="bot-editor-close" aria-label="Fechar" data-i18n-aria-label="bots.close">×</button>
        </header>
        <div class="bot-modal__body">
          <div class="bot-form-grid">
            <label class="bot-field"><span data-i18n="bots.name">Nome</span><input id="b-name" size="18" placeholder="Música" data-i18n-placeholder="bots.namePlaceholder"></label>
            <label class="bot-field"><span data-i18n="bots.display">Exibição</span><input id="b-display" size="14" placeholder="(o nome)" data-i18n-placeholder="bots.displayPlaceholder"></label>
            <label class="bot-field"><span data-i18n="bots.login">Login</span><input id="b-username" size="14" placeholder="(do nome)" data-i18n-placeholder="bots.loginPlaceholder"></label>
            <label class="bot-field bot-field--prefix"><span data-i18n="bots.prefix">Prefixo</span><input id="b-prefix" size="4" maxlength="4" placeholder="!"></label>
          </div>
          <fieldset class="bot-section">
            <legend data-i18n="bots.intents">Intents</legend>
            <div class="bot-switch-grid">
              <label class="bot-switch-card"><input type="checkbox" class="bot-switch b-intent" value="MESSAGES" checked><span class="bot-switch__track" aria-hidden="true"></span><span class="bot-switch__text"><strong data-i18n="bots.intentMessages">mensagens</strong><small data-i18n="bots.intentMessagesHint">Ler e responder mensagens</small></span></label>
              <label class="bot-switch-card"><input type="checkbox" class="bot-switch b-intent" value="ROOMS" checked><span class="bot-switch__track" aria-hidden="true"></span><span class="bot-switch__text"><strong data-i18n="bots.intentRooms">salas</strong><small data-i18n="bots.intentRoomsHint">Entrar e acompanhar salas</small></span></label>
              <label class="bot-switch-card"><input type="checkbox" class="bot-switch b-intent" value="MEMBERS"><span class="bot-switch__track" aria-hidden="true"></span><span class="bot-switch__text"><strong data-i18n="bots.intentMembers">membros</strong><small data-i18n="bots.intentMembersHint">Ver membros e cargos</small></span></label>
              <label class="bot-switch-card"><input type="checkbox" class="bot-switch b-intent" value="PRESENCE"><span class="bot-switch__track" aria-hidden="true"></span><span class="bot-switch__text"><strong data-i18n="bots.intentPresence">presença</strong><small data-i18n="bots.intentPresenceHint">Receber presença e status</small></span></label>
            </div>
          </fieldset>
          <fieldset class="bot-section">
            <legend data-i18n="bots.textChannelsTitle">Canais de texto</legend>
            <label class="bot-switch-row bot-switch-row--all"><input type="checkbox" class="bot-switch" id="b-text-all"><span class="bot-switch__track" aria-hidden="true"></span><span data-i18n="bots.allText">todos os canais de texto (inclusive os criados depois)</span></label>
            <div id="b-text" class="bot-channel-list"></div>
          </fieldset>
          <fieldset class="bot-section">
            <legend data-i18n="bots.voiceChannelsTitle">Canais de voz</legend>
            <label class="bot-switch-row bot-switch-row--all"><input type="checkbox" class="bot-switch" id="b-voice-all"><span class="bot-switch__track" aria-hidden="true"></span><span data-i18n="bots.allVoice">todos os canais de voz (inclusive os criados depois)</span></label>
            <div id="b-voice" class="bot-channel-list"></div>
          </fieldset>
        </div>
        <footer class="bot-modal__footer">
          <span id="bot-editor-notice" class="aviso"></span>
          <div class="bot-modal__actions">
            <button type="button" class="action" id="b-cancel" data-i18n="bots.cancel">Cancelar</button>
            <button type="button" class="action primary" id="b-save" data-i18n="bots.create">Criar bot</button>
          </div>
        </footer>
      </section>
    </div>
  </section>
</main>
<script>
(() => {
  // If any later initialization throws, the header says why instead of
  // staying forever on "connecting…".
  window.addEventListener("error", (event) => {
    const statusIndicator = document.getElementById("status");
    if (!statusIndicator) return;
    statusIndicator.className = "offline";
    statusIndicator.textContent = "error: " + (event.message || "script");
  });
  const $ = (id) => document.getElementById(id);
  const HEADERS = { "X-Vertice-Admin": "1" };
  const LOCALES = { pt: "pt-BR", en: "en-US", es: "es-ES" };
  const TEXTS = {
    pt: {
      "title": "Vértice — painel",
      "brand": "painel",
      "language": "Idioma",
      "tabs.logs": "Logs",
      "tabs.bots": "Bots",
            "tabs.themes": "Temas",
      "themes.intro": "Temas de evento publicados pelo servidor. Eles aparecem na Lojinha dos clientes; marcar 'forçar' aplica o tema ao entrar.",
      "themes.newTheme": "Novo tema",
      "themes.refresh": "Atualizar",
      "themes.editor": "Editor de tema",
      "themes.basic": "Informações",
      "themes.backgroundType": "Tipo",
      "themes.solid": "Cor",
      "themes.gradient": "Gradiente",
      "themes.media": "Imagem ou GIF",
      "themes.color": "Cor",
      "themes.from": "De",
      "themes.to": "Até",
      "themes.angle": "Ângulo",
      "themes.palette": "Cores do app",
      "themes.muted": "Texto secundário",
      "themes.panelSoft": "Painel claro",
      "themes.danger": "Perigo",
      "themes.warning": "Aviso",
      "themes.online": "Disponível",
      "themes.away": "Ausente",
      "themes.busy": "Ocupado",
      "themes.offline": "Invisível",
      "themes.avatarA": "Avatar 1",
      "themes.avatarB": "Avatar 2",
      "themes.avatarC": "Avatar 3",
      "themes.avatarD": "Avatar 4",
      "themes.bot": "Bot",
      "themes.mention": "Mención",
      "themes.link": "Enlaces",
      "themes.commandPrefix": "Prefijo de comando",
      "themes.commandName": "Nombre del comando",
      "themes.attachment": "Adjuntos",
      "themes.linkPreview": "Vista previa de enlace",
      "themes.mention": "Mention",
      "themes.link": "Links",
      "themes.commandPrefix": "Command prefix",
      "themes.commandName": "Command name",
      "themes.attachment": "Attachments",
      "themes.linkPreview": "Link preview",
      "themes.mention": "Menção",
      "themes.link": "Links",
      "themes.commandPrefix": "Prefixo de comando",
      "themes.commandName": "Nome do comando",
      "themes.attachment": "Anexos",
      "themes.linkPreview": "Prévia de link",
      "themes.adjustments": "Ajustes",
      "themes.overlay": "Escurecer",
      "themes.blur": "Desfoque",
      "themes.fit": "Enquadramento",
      "themes.cover": "Preencher",
      "themes.contain": "Ajustar",
      "themes.position": "Posição",
      "themes.center": "Centro",
      "themes.top": "Topo",
      "themes.bottom": "Base",
      "themes.left": "Esquerda",
      "themes.right": "Direita",
      "themes.sounds": "Sons da interface",
      "themes.soundHint": "Cada slot pode ter um som próprio. Use Ouvir para conferir antes de salvar.",
      "themes.advanced": "Tema avançado",
      "themes.advancedHint": "CSS local dos painéis, botões e ícones. Use .sidebar e .room-glyph; ícones em PNG, WebP ou JPEG no formato Base64. Comece os nomes de @keyframes com vt-theme-.",
      "themes.advancedCss": "CSS",
      "themes.advancedMotion": "Animação",
      "themes.advancedMotionHint": "Movimento de entrada dos painéis ao aplicar o tema. “Sem animação” desliga as transições.",
      "themes.advancedProfile": "Perfil visual",
      "themes.advancedColorway": "Variante",
      "themes.advancedInvalid": "Revise o CSS. Use seletores locais e funções sem recursos externos.",
      "themes.import": "Importar tema",
      "themes.importing": "Importando tema…",
      "themes.imported": "Tema importado.",
      "themes.importFailed": "Não consegui importar o tema.",
      "themes.images": "Imagens",
      "themes.imagesHint": "Imagens usadas no CSS avançado como url([n]). Envie arquivos ou converta Base64 do CSS.",
      "themes.addImages": "Adicionar imagens",
      "themes.base64ToImages": "Base64 em imagens",
      "themes.base64None": "Nenhuma imagem Base64 encontrada no CSS.",
      "themes.base64Converted": "{{count}} imagem(ns) Base64 convertida(s) em imagens do tema.",
      "themes.base64Invalid": "Há uma imagem Base64 inválida ou maior que 30 MB no CSS.",
      "themes.noImages": "Nenhuma imagem adicionada.",
      "themes.useImage": "Usar no CSS",
      "themes.replaceImage": "Trocar",
      "themes.removeImage": "Remover",
      "themes.imageInvalid": "Use PNG, JPEG, WebP, AVIF ou GIF de até 30 MB.",
      "themes.imageTooMany": "Limite de 128 imagens por tema.",
      "themes.advancedAssetsInvalid": "O CSS usa url([n]) de uma imagem que não está na lista.",
      "themes.tabSimple": "Simples",
      "themes.tabAdvanced": "Avançado",
      "themes.simpleTabHint": "Monte o tema com fundo, cores, ajustes e sons.",
      "themes.advancedTabHint": "Adicione CSS local, animação, perfil visual e imagens do tema.",
      "themes.motion.none": "Sem animação",
      "themes.motion.fade": "Dissolver",
      "themes.motion.lift": "Deslizar",
      "themes.motion.snap": "Em passos",
      "themes.motion.glide": "Deslizar de lado",
      "themes.motion.bloom": "Zoom suave",
      "themes.motion.reveal": "Abrir cortina",
      "themes.motion.glint": "Reflexo de luz",
      "themes.motion.default": "Padrão do app",
      "themes.profile.none": "Nenhum",
      "themes.profile.aero7": "Aero 7",
      "themes.profile.vista": "Aurora Vista",
      "themes.profile.retro95": "Retrô 95",
      "themes.profile.xp": "XP",
      "themes.profile.aeroglass": "Aero Glass",
      "themes.profile.snow": "Neve",
      "themes.profile.mac-classic": "Mac Classic",
      "themes.colorway.none": "Padrão",
      "themes.colorway.pink": "Rosa",
      "themes.colorway.white": "Branco",
      "themes.colorway.graphite": "Grafite",
      "themes.colorway.metal": "Metal",
      "themes.colorway.black": "Preto",
      "themes.cancel": "Cancelar",
      "themes.save": "Salvar",
      "themes.currentWallpaper": "Wallpaper atual",
      "themes.customSound": "Personalizado",
      "themes.defaultSound": "Padrão",
      "themes.listen": "Ouvir",
      "themes.upload": "Enviar",
      "themes.useDefault": "Usar padrão",
      "themes.imageRequired": "Escolha uma imagem ou GIF para o fundo.",
      "themes.name": "Nome do tema",
      "themes.start": "Início",
      "themes.end": "Fim",
      "themes.force": "Forçar",
      "themes.create": "Criar tema",
      "themes.edit": "Editar",
      "themes.save": "Salvar alterações",
      "themes.cancelEdit": "Cancelar edição",
      "themes.saved": "Tema atualizado.",
      "themes.saveFailed": "Não consegui salvar o tema.",
      "themes.nameCol": "Tema",
      "themes.window": "Janela",
      "themes.windowAlways": "Sempre ativo",
      "themes.windowInvalid": "O fim precisa ser depois do início.",
      "themes.duplicate": "Duplicar",
      "themes.copySuffix": "(cópia)",
      "themes.duplicated": "Tema duplicado.",
      "themes.duplicateFailed": "Não foi possível duplicar o tema.",
      "themes.disabled": "Desativado",
      "themes.assets": "Arquivos",
      "themes.hint": "Envie uma imagem/GIF de fundo e um som por slot. O cliente baixa e aplica; o tema fica na aba 'Do servidor'.",
      "themes.background": "Fundo",
      "themes.wallpaper": "Wallpaper",
      "themes.preview": "Prévia do tema",
      "themes.previewText": "Texto de exemplo da interface",
      "themes.previewAction": "Ação",
      "themes.sound": "Som",
      "themes.delete": "Excluir",
      "themes.empty": "Nenhum tema de evento.",
      "themes.nameRequired": "Dê um nome ao tema.",
      "themes.createFailed": "Não consegui criar o tema.",
      "themes.created": "Tema criado.",
      "themes.uploaded": "Arquivo enviado.",
      "themes.uploadFailed": "Não consegui enviar o arquivo.",
      "themes.listFailed": "Não consegui listar os temas.",
      "themes.confirmDelete": "Excluir o tema '{{name}}'?",
      "themes.slot.join": "Entrou",
      "themes.slot.move": "Moveu",
      "themes.slot.leave": "Saiu",
      "themes.slot.micOn": "Microfone ligado",
      "themes.slot.micOff": "Microfone desligado",
      "themes.slot.deafenOn": "Surdez ligada",
      "themes.slot.deafenOff": "Surdez desligada",
      "themes.slot.screen": "Transmissão",
      "themes.slot.shake": "Chamou atenção",
                  "themes.accent": "Destaque",
      "themes.canvas": "Fundo",
      "themes.panel": "Painel",
      "themes.ink": "Texto",
      "themes.inkLight": "Texto claro",
      "themes.previewLight": "Texto en fondo claro",
      "themes.previewHint": "La vista previa se actualiza al elegir el fondo, los colores y el fondo de pantalla.",
      "themes.inkLight": "Texto claro",
      "themes.previewLight": "Texto em fundo claro",
      "themes.previewHint": "A prévia atualiza conforme você escolhe o fundo, as cores e o wallpaper.",
"themes.packsTitle": "Pacotes de som",
      "themes.packName": "Nome do pacote",
      "themes.packNameCol": "Pacote",
      "themes.packSlots": "Sons",
      "themes.createPack": "Criar pacote",
      "themes.emptyPacks": "Nenhum pacote de som.",
      "themes.packCreated": "Pacote criado.",
      "themes.packCreateFailed": "Não consegui criar o pacote.",
      "themes.packConfirmDelete": "Excluir o pacote '{{name}}'?",
      "tabs.users": "Usuários",
      "tabs.network": "Rede",
      "tabs.server": "Servidor",
      "serverUpdate.intro": "Atualize a imagem do container do servidor. O volume de dados e o banco continuam intactos; as pessoas conectadas caem por alguns segundos.",
      "serverUpdate.version": "Versão atual",
      "serverUpdate.update": "Atualizar servidor",
      "serverUpdate.available": "Atualização disponível",
      "serverUpdate.availableVersion": "Atualização disponível: {{versao}}",
      "serverUpdate.upToDate": "Servidor já está na versão mais recente.",
      "serverUpdate.checkUnavailable": "Não consegui verificar se há atualização.",
      "serverUpdate.confirm": "Atualizar o servidor agora? As pessoas conectadas serão desconectadas por alguns segundos.",
      "serverUpdate.disabled": "Atualização pelo painel não está configurada neste servidor.",
      "serverUpdate.rooms": "{{count}} sala(s) com pessoas conectadas. Atualizar agora vai derrubar essas conexões.",
      "serverUpdate.requested": "Atualização solicitada. Aguardando o servidor reiniciar…",
      "serverUpdate.waiting": "Aguardando o servidor voltar…",
      "serverUpdate.updated": "Servidor atualizado para {{versao}}.",
      "serverUpdate.timeout": "O servidor não voltou a tempo. Confira os logs do container.",
      "serverUpdate.unreachable": "Não consegui falar com o atualizador.",
      "serverUpdate.badToken": "O token do atualizador foi recusado.",
      "serverUpdate.inProgress": "Já existe uma atualização em andamento.",
      "serverUpdate.configError": "Atualização pelo painel não está configurada.",
      "identity.legend": "Identidade do servidor",
      "identity.intro": "Nome e imagem que aparecem no rail do aplicativo antes de entrar. A imagem é exibida no lugar das iniciais.",
      "identity.name": "Nome do servidor",
      "identity.save": "Salvar nome",
      "identity.saved": "Identidade salva.",
      "identity.failed": "Não consegui salvar a identidade.",
      "identity.pickImage": "Escolher imagem",
      "identity.removeImage": "Remover imagem",
      "identity.removeConfirm": "Remover a imagem do servidor?",
      "identity.imageSaved": "Imagem atualizada.",
      "identity.uploading": "Enviando imagem…",
      "identity.imageFailed": "Não consegui enviar a imagem.",
      "identity.imageRemoved": "Imagem removida.",
      "identity.badImage": "Envie uma imagem PNG, JPG, GIF ou WebP.",
      "identity.tooLarge": "A imagem é maior que o limite.",
      "identity.storage": "O armazenamento de imagens não está disponível.",
      "identity.unavailable": "Identidade do servidor indisponível.",
      "identity.nameRequired": "Informe o nome do servidor.",
      "users.intro": "Contas desta instância. Edite o nome de exibição, o login ou defina uma nova senha. Redefinir a senha encerra as sessões abertas da conta.",
      "users.login": "Login",
      "users.display": "Nome de exibição",
      "users.email": "E-mail",
      "users.role": "Cargo",
      "users.password": "Senha",
      "users.online": "Online",
      "users.created": "Criada",
      "users.edit": "Editar",
      "users.editTitle": "Editar usuário",
      "users.newPassword": "Nova senha (deixe em branco para manter)",
      "users.passwordHint": "Ao definir uma nova senha, as sessões abertas desta conta serão encerradas.",
      "users.save": "Salvar",
      "users.cancel": "Cancelar",
      "users.close": "Fechar",
      "users.saved": "Usuário atualizado.",
      "users.nothing": "Nada para alterar.",
      "users.failed": "Não foi possível atualizar o usuário.",
      "users.listFailed": "Não foi possível carregar os usuários.",
      "users.unavailable": "O painel de usuários só está disponível no modo servidor (com contas).",
      "users.owner": "Dono",
      "users.yes": "sim",
      "users.no": "não",
      "users.empty": "Nenhuma conta cadastrada.",
      "network.intro": "Bloqueie um IP ou uma tag (@login) e aplique um timeout temporário. A lista fica no banco e vale para o servidor principal.",
      "network.ip": "IP",
      "network.tag": "Tag",
      "network.target": "Alvo",
      "network.targetType": "Tipo de alvo",
      "network.kind": "Tipo",
      "network.reason": "Motivo",
      "network.reasonPlaceholder": "Abuso",
      "network.ban": "Banimento",
      "network.timeout": "Timeout",
      "network.minutes": "Minutos (timeout)",
      "network.expires": "Expira",
      "network.created": "Criado",
      "network.permanent": "Permanente",
      "network.new": "Banir IP ou tag",
      "network.apply": "Aplicar",
      "network.remove": "Liberar",
      "network.confirmRemove": "Liberar {{alvo}}?",
      "network.empty": "Nenhum IP ou tag bloqueado.",
      "network.needTarget": "Informe um IP ou uma tag válida.",
      "network.saved": "Alvo bloqueado.",
      "network.error": "Não consegui concluir.",
      "network.connectionLost": "Conexão interrompida.",
      "status.connecting": "conectando…",
      "status.live": "ao vivo",
      "status.polling": "ao vivo (polling)",
      "status.reconnecting": "reconectando…",
      "logs.all": "Tudo",
      "logs.warnings": "Avisos e erros",
      "logs.errors": "Só erros",
      "logs.search": "Buscar (nome, sala, mensagem…)",
      "logs.pause": "pausar",
      "logs.clear": "Limpar a tela",
      "logs.events": "{{count}} eventos",
      "logs.level.info": "info",
      "logs.level.aviso": "aviso",
      "logs.level.erro": "erro",
      "bots.intro": "Um bot é um programa seu (o SDK @vertice/bot-sdk cuida do gateway). Ele não é uma conta: não entra na gestão de membros, não recebe cargo e só vê os canais marcados aqui. O token aparece uma vez; quem perdeu, gira de novo.",
      "bots.contract": "Contrato para o SDK:",
      "bots.reference": "referência",
      "bots.bot": "Bot",
      "bots.changeAvatar": "Alterar imagem",
      "bots.avatarFailed": "Não consegui enviar a imagem.",
      "bots.login": "Login",
      "bots.text": "Texto",
      "bots.voice": "Voz",
      "bots.lastUse": "Último uso",
      "bots.newBot": "Novo bot",
      "bots.editBot": "Editar bot",
      "bots.save": "Salvar alterações",
      "bots.cancel": "Cancelar",
      "bots.close": "Fechar",
      "bots.edit": "Editar",
      "bots.more": "Mais ações",
      "bots.updated": "Bot atualizado.",
      "bots.saveFailed": "Não consegui salvar as alterações.",
      "bots.inactive": "Desativado",
      "bots.intents": "Intents",
      "bots.intentMessagesHint": "Ler e responder mensagens",
      "bots.intentRoomsHint": "Entrar e acompanhar salas",
      "bots.intentMembersHint": "Ver membros e cargos",
      "bots.intentPresenceHint": "Receber presença e status",
      "bots.textChannelsTitle": "Canais de texto",
      "bots.voiceChannelsTitle": "Canais de voz",
      "bots.name": "Nome",
      "bots.namePlaceholder": "Música",
      "bots.display": "Exibição",
      "bots.displayPlaceholder": "(o nome)",
      "bots.loginPlaceholder": "(do nome)",
      "bots.prefix": "Prefixo",
      "bots.intentMessages": "mensagens",
      "bots.intentRooms": "salas",
      "bots.intentMembers": "membros",
      "bots.intentPresence": "presença",
      "bots.textChannels": "Canais de texto:",
      "bots.allText": "todos os canais de texto (inclusive os criados depois)",
      "bots.voiceChannels": "Canais de voz:",
      "bots.allVoice": "todos os canais de voz (inclusive os criados depois)",
      "bots.create": "Criar bot",
      "bots.empty": "Nenhum bot ainda.",
      "bots.disabled": " (desativado)",
      "bots.all": "todos",
      "bots.speakOnly": " (só falar)",
      "bots.listenOnly": " (só ouvir)",
      "bots.never": "nunca",
      "bots.rotate": "Girar token",
      "bots.rotateConfirm": "Girar o token de @{{usuario}}? O programa atual perde a conexão.",
      "bots.tokenNew": "Token novo de @{{usuario}} (aparece uma vez só):",
      "bots.webhook": "Webhook",
      "bots.createWebhook": "Criar webhook",
      "bots.webhookConfirm": "Gerar outro segredo de webhook para @{{usuario}}? O anterior para de funcionar.",
      "bots.removeWebhook": "Remover webhook",
      "bots.removeWebhookConfirm": "Remover o webhook de @{{usuario}}?",
      "bots.revoke": "Revogar",
      "bots.revokeConfirm": "Revogar o token de @{{usuario}}? Fica sem acesso até girar outro.",
      "bots.activate": "Ativar",
      "bots.deactivate": "Desativar",
      "bots.delete": "Apagar",
      "bots.deleteConfirm": "Apagar @{{usuario}} de vez?",
      "bots.copy": "Copiar",
      "bots.copied": "Copiado",
      "bots.webhookCreated": "Webhook criado. O segredo não aparece de novo:",
      "bots.webhookHint": "Troque o endereço pelo do servidor e o canal por um liberado (falar). O corpo do POST é o texto da mensagem.",
      "bots.created": "Bot criado. Guarde o token agora — ele não aparece de novo:",
      "bots.listFailed": "Não consegui listar os bots.",
      "bots.createFailed": "Não consegui criar.",
      "bots.failed": "Falhou.",
      "bots.noChannels": "nenhum canal criado ainda.",
      "server.hostNotAllowed": "Host não permitido.",
      "server.unauthorizedRequest": "Pedido não autorizado.",
      "server.notFound": "Não encontrado.",
      "server.internalError": "Erro interno.",
      "server.botsOffline": "Bots desligados: o banco do módulo não abriu.",
      "server.tryAgain": "Não consegui concluir; tente de novo.",
      "server.invalidFileName": "Nome de arquivo inválido: use .exe, .msi, .deb, .rpm, .AppImage, .dmg, .pkg, .zip, .tar.gz, .blockmap ou .apk.",
      "server.invalidSystem": "Sistema inválido (use {{systems}}).",
      "server.invalidLabel": "Informe o rótulo (ex.: Linux (.deb)).",
      "server.invalidVersion": "Versão inválida (ex.: 1.4.3).",
      "server.fileTooLarge": "Arquivo maior que o limite.",
      "server.botLoginInvalid": "O login do bot precisa ter de 3 a 20 letras, números, ponto, hífen ou sublinhado.",
      "server.botLoginTaken": "Já existe um bot com esse login.",
      "server.botNameTaken": "Esse nome já é usado por uma pessoa (login ou exibição).",
      "server.botNameRequired": "Dê um nome ao bot.",
      "server.botNotFound": "Bot não encontrado.",
      "server.botTokenInvalid": "Token de bot inválido ou revogado.",
      "server.botDisabled": "Este bot está desativado.",
      "server.botRateLimit": "Muitas partidas seguidas; espere um minuto.",
      "server.botSessionExpired": "Sessão expirada. Troque o token de novo.",
      "server.botSessionEnded": "Sessão encerrada (o token foi girado). Troque o token de novo.",
      "server.botWebhookInvalid": "Webhook inválido ou revogado.",
    },
    en: {
      "title": "Vértice — admin",
      "brand": "admin",
      "language": "Language",
      "tabs.logs": "Logs",
      "tabs.bots": "Bots",
            "tabs.themes": "Themes",
      "themes.intro": "Event themes published by the server. They appear in the client shop; 'force' applies the theme on entry.",
      "themes.newTheme": "New theme",
      "themes.refresh": "Refresh",
      "themes.editor": "Theme editor",
      "themes.basic": "Information",
      "themes.backgroundType": "Type",
      "themes.solid": "Color",
      "themes.gradient": "Gradient",
      "themes.media": "Image or GIF",
      "themes.color": "Color",
      "themes.from": "From",
      "themes.to": "To",
      "themes.angle": "Angle",
      "themes.palette": "App colors",
      "themes.muted": "Secondary text",
      "themes.panelSoft": "Raised panel",
      "themes.danger": "Danger",
      "themes.warning": "Warning",
      "themes.online": "Available",
      "themes.away": "Away",
      "themes.busy": "Busy",
      "themes.offline": "Invisible",
      "themes.avatarA": "Avatar 1",
      "themes.avatarB": "Avatar 2",
      "themes.avatarC": "Avatar 3",
      "themes.avatarD": "Avatar 4",
      "themes.bot": "Bot",
      "themes.adjustments": "Adjustments",
      "themes.overlay": "Dim",
      "themes.blur": "Blur",
      "themes.fit": "Fit",
      "themes.cover": "Cover",
      "themes.contain": "Contain",
      "themes.position": "Position",
      "themes.center": "Center",
      "themes.top": "Top",
      "themes.bottom": "Bottom",
      "themes.left": "Left",
      "themes.right": "Right",
      "themes.sounds": "Interface sounds",
      "themes.soundHint": "Each slot can have its own sound. Use Listen to check it before saving.",
      "themes.advanced": "Advanced theme",
      "themes.advancedHint": "Local CSS for panels, buttons and icons. Use .sidebar and .room-glyph; icons as Base64 PNG, WebP or JPEG. Start @keyframes names with vt-theme-.",
      "themes.advancedCss": "CSS",
      "themes.advancedMotion": "Animation",
      "themes.advancedMotionHint": "How panels enter when the theme is applied. “No animation” turns transitions off.",
      "themes.advancedProfile": "Visual profile",
      "themes.advancedColorway": "Variant",
      "themes.advancedInvalid": "Check your CSS. Use local selectors and functions without external resources.",
      "themes.import": "Import theme",
      "themes.importing": "Importing theme…",
      "themes.imported": "Theme imported.",
      "themes.importFailed": "Couldn't import the theme.",
      "themes.images": "Images",
      "themes.imagesHint": "Images used in the advanced CSS as url([n]). Upload files or convert Base64 from the CSS.",
      "themes.addImages": "Add images",
      "themes.base64ToImages": "Base64 to images",
      "themes.base64None": "No Base64 image found in the CSS.",
      "themes.base64Converted": "{{count}} Base64 image(s) converted to theme images.",
      "themes.base64Invalid": "There is an invalid Base64 image or one larger than 30 MB in the CSS.",
      "themes.noImages": "No images added.",
      "themes.useImage": "Use in CSS",
      "themes.replaceImage": "Replace",
      "themes.removeImage": "Remove",
      "themes.imageInvalid": "Use PNG, JPEG, WebP, AVIF or GIF up to 30 MB.",
      "themes.imageTooMany": "Limit of 128 images per theme.",
      "themes.advancedAssetsInvalid": "The CSS uses url([n]) for an image that is not in the list.",
      "themes.tabSimple": "Simple",
      "themes.tabAdvanced": "Advanced",
      "themes.simpleTabHint": "Build the theme with background, colors, adjustments and sounds.",
      "themes.advancedTabHint": "Add local CSS, animation, visual profile and theme images.",
      "themes.motion.none": "No animation",
      "themes.motion.fade": "Fade",
      "themes.motion.lift": "Slide",
      "themes.motion.snap": "Stepped",
      "themes.motion.glide": "Side glide",
      "themes.motion.bloom": "Soft zoom",
      "themes.motion.reveal": "Curtain reveal",
      "themes.motion.glint": "Light reflection",
      "themes.motion.default": "App default",
      "themes.profile.none": "None",
      "themes.profile.aero7": "Aero 7",
      "themes.profile.vista": "Aurora Vista",
      "themes.profile.retro95": "Retro 95",
      "themes.profile.xp": "XP",
      "themes.profile.aeroglass": "Aero Glass",
      "themes.profile.snow": "Snow",
      "themes.profile.mac-classic": "Mac Classic",
      "themes.colorway.none": "Default",
      "themes.colorway.pink": "Pink",
      "themes.colorway.white": "White",
      "themes.colorway.graphite": "Graphite",
      "themes.colorway.metal": "Metal",
      "themes.colorway.black": "Black",
      "themes.cancel": "Cancel",
      "themes.save": "Save",
      "themes.currentWallpaper": "Current wallpaper",
      "themes.customSound": "Custom",
      "themes.defaultSound": "Default",
      "themes.listen": "Listen",
      "themes.upload": "Upload",
      "themes.useDefault": "Use default",
      "themes.imageRequired": "Choose an image or GIF for the background.",
      "themes.name": "Theme name",
      "themes.start": "Start",
      "themes.end": "End",
      "themes.force": "Force",
      "themes.create": "Create theme",
      "themes.edit": "Edit",
      "themes.save": "Save changes",
      "themes.cancelEdit": "Cancel edit",
      "themes.saved": "Theme updated.",
      "themes.saveFailed": "Could not save the theme.",
      "themes.nameCol": "Theme",
      "themes.window": "Window",
      "themes.windowAlways": "Always on",
      "themes.windowInvalid": "The end must be after the start.",
      "themes.duplicate": "Duplicate",
      "themes.copySuffix": "(copy)",
      "themes.duplicated": "Theme duplicated.",
      "themes.duplicateFailed": "Could not duplicate the theme.",
      "themes.disabled": "Disabled",
      "themes.assets": "Files",
      "themes.hint": "Upload a background image/GIF and one sound per slot. The client downloads and applies it; the theme shows under 'From the server'.",
      "themes.background": "Background",
      "themes.wallpaper": "Wallpaper",
      "themes.preview": "Theme preview",
      "themes.previewText": "Sample interface text",
      "themes.previewAction": "Action",
      "themes.sound": "Sound",
      "themes.delete": "Delete",
      "themes.empty": "No event themes.",
      "themes.nameRequired": "Give the theme a name.",
      "themes.createFailed": "Could not create the theme.",
      "themes.created": "Theme created.",
      "themes.uploaded": "File uploaded.",
      "themes.uploadFailed": "Could not upload the file.",
      "themes.listFailed": "Could not list themes.",
      "themes.confirmDelete": "Delete the theme '{{name}}'?",
      "themes.slot.join": "Joined",
      "themes.slot.move": "Moved",
      "themes.slot.leave": "Left",
      "themes.slot.micOn": "Microphone on",
      "themes.slot.micOff": "Microphone off",
      "themes.slot.deafenOn": "Deafened",
      "themes.slot.deafenOff": "Undeafened",
      "themes.slot.screen": "Screen share",
      "themes.slot.shake": "Called attention",
                  "themes.accent": "Accent",
      "themes.canvas": "Background",
      "themes.panel": "Panel",
      "themes.ink": "Text",
      "themes.inkLight": "Text on light",
      "themes.previewLight": "Text on light background",
      "themes.previewHint": "The preview updates as you choose the background, colors and wallpaper.",
"themes.packsTitle": "Sound packs",
      "themes.packName": "Pack name",
      "themes.packNameCol": "Pack",
      "themes.packSlots": "Sounds",
      "themes.createPack": "Create pack",
      "themes.emptyPacks": "No sound packs.",
      "themes.packCreated": "Pack created.",
      "themes.packCreateFailed": "Could not create the pack.",
      "themes.packConfirmDelete": "Delete the pack '{{name}}'?",
      "tabs.users": "Users",
      "tabs.network": "Network",
      "tabs.server": "Server",
      "serverUpdate.intro": "Update the server container image. The data volume and database are preserved; connected people drop for a few seconds.",
      "serverUpdate.version": "Current version",
      "serverUpdate.update": "Update server",
      "serverUpdate.available": "Update available",
      "serverUpdate.availableVersion": "Update available: {{versao}}",
      "serverUpdate.upToDate": "Server is already on the latest version.",
      "serverUpdate.checkUnavailable": "Could not check for updates.",
      "serverUpdate.confirm": "Update the server now? Connected people will be disconnected for a few seconds.",
      "serverUpdate.disabled": "Panel updates are not configured on this server.",
      "serverUpdate.rooms": "{{count}} room(s) with connected people. Updating now will drop those connections.",
      "serverUpdate.requested": "Update requested. Waiting for the server to restart…",
      "serverUpdate.waiting": "Waiting for the server to come back…",
      "serverUpdate.updated": "Server updated to {{versao}}.",
      "serverUpdate.timeout": "The server did not come back in time. Check the container logs.",
      "serverUpdate.unreachable": "Could not reach the updater.",
      "serverUpdate.badToken": "The updater rejected the token.",
      "serverUpdate.inProgress": "An update is already in progress.",
      "serverUpdate.configError": "Panel updates are not configured.",
      "identity.legend": "Server identity",
      "identity.intro": "Name and image shown in the app rail before signing in. The image replaces the initials.",
      "identity.name": "Server name",
      "identity.save": "Save name",
      "identity.saved": "Identity saved.",
      "identity.failed": "Could not save the identity.",
      "identity.pickImage": "Choose an image",
      "identity.removeImage": "Remove image",
      "identity.removeConfirm": "Remove the server image?",
      "identity.imageSaved": "Image updated.",
      "identity.uploading": "Uploading image…",
      "identity.imageFailed": "Could not upload the image.",
      "identity.imageRemoved": "Image removed.",
      "identity.badImage": "Upload a PNG, JPG, GIF or WebP image.",
      "identity.tooLarge": "The image is larger than the limit.",
      "identity.storage": "Image storage is not available.",
      "identity.unavailable": "Server identity is unavailable.",
      "identity.nameRequired": "Enter the server name.",
      "users.intro": "Accounts on this instance. Edit the display name, the login, or set a new password. Resetting the password ends that account's open sessions.",
      "users.login": "Login",
      "users.display": "Display name",
      "users.email": "Email",
      "users.role": "Role",
      "users.password": "Password",
      "users.online": "Online",
      "users.created": "Created",
      "users.edit": "Edit",
      "users.editTitle": "Edit user",
      "users.newPassword": "New password (leave blank to keep)",
      "users.passwordHint": "Setting a new password ends this account's open sessions.",
      "users.save": "Save",
      "users.cancel": "Cancel",
      "users.close": "Close",
      "users.saved": "User updated.",
      "users.nothing": "Nothing to change.",
      "users.failed": "Could not update the user.",
      "users.listFailed": "Could not load users.",
      "users.unavailable": "The users panel is only available in server mode (with accounts).",
      "users.owner": "Owner",
      "users.yes": "yes",
      "users.no": "no",
      "users.empty": "No accounts yet.",
      "network.intro": "Block an IP or a tag (@login) and apply a temporary timeout. The list is stored in the database and applies to the main server.",
      "network.ip": "IP",
      "network.tag": "Tag",
      "network.target": "Target",
      "network.targetType": "Target type",
      "network.kind": "Type",
      "network.reason": "Reason",
      "network.reasonPlaceholder": "Abuse",
      "network.ban": "Ban",
      "network.timeout": "Timeout",
      "network.minutes": "Minutes (timeout)",
      "network.expires": "Expires",
      "network.created": "Created",
      "network.permanent": "Permanent",
      "network.new": "Ban IP or tag",
      "network.apply": "Apply",
      "network.remove": "Release",
      "network.confirmRemove": "Release {{alvo}}?",
      "network.empty": "No banned IPs or tags.",
      "network.needTarget": "Enter a valid IP or tag.",
      "network.saved": "Target blocked.",
      "network.error": "Could not complete it.",
      "network.connectionLost": "Connection interrupted.",
      "status.connecting": "connecting…",
      "status.live": "live",
      "status.polling": "live (polling)",
      "status.reconnecting": "reconnecting…",
      "logs.all": "Everything",
      "logs.warnings": "Warnings and errors",
      "logs.errors": "Errors only",
      "logs.search": "Search (name, room, message…)",
      "logs.pause": "pause",
      "logs.clear": "Clear the screen",
      "logs.events": "{{count}} events",
      "logs.level.info": "info",
      "logs.level.aviso": "warn",
      "logs.level.erro": "error",
      "bots.intro": "A bot is your own program (the @vertice/bot-sdk handles the gateway). It is not an account: it does not join member management, does not get a role and only sees the channels marked here. The token appears once; whoever loses it rotates a new one.",
      "bots.contract": "SDK contract:",
      "bots.reference": "reference",
      "bots.bot": "Bot",
      "bots.changeAvatar": "Change image",
      "bots.avatarFailed": "I could not upload the image.",
      "bots.login": "Login",
      "bots.text": "Text",
      "bots.voice": "Voice",
      "bots.lastUse": "Last used",
      "bots.newBot": "New bot",
      "bots.editBot": "Edit bot",
      "bots.save": "Save changes",
      "bots.cancel": "Cancel",
      "bots.close": "Close",
      "bots.edit": "Edit",
      "bots.more": "More actions",
      "bots.updated": "Bot updated.",
      "bots.saveFailed": "Couldn't save the changes.",
      "bots.inactive": "Disabled",
      "bots.intents": "Intents",
      "bots.intentMessagesHint": "Read and reply to messages",
      "bots.intentRoomsHint": "Join and follow rooms",
      "bots.intentMembersHint": "See members and roles",
      "bots.intentPresenceHint": "Receive presence and status",
      "bots.textChannelsTitle": "Text channels",
      "bots.voiceChannelsTitle": "Voice channels",
      "bots.name": "Name",
      "bots.namePlaceholder": "Music",
      "bots.display": "Display",
      "bots.displayPlaceholder": "(the name)",
      "bots.loginPlaceholder": "(from the name)",
      "bots.prefix": "Prefix",
      "bots.intentMessages": "messages",
      "bots.intentRooms": "rooms",
      "bots.intentMembers": "members",
      "bots.intentPresence": "presence",
      "bots.textChannels": "Text channels:",
      "bots.allText": "all text channels (including ones created later)",
      "bots.voiceChannels": "Voice channels:",
      "bots.allVoice": "all voice channels (including ones created later)",
      "bots.create": "Create bot",
      "bots.empty": "No bots yet.",
      "bots.disabled": " (disabled)",
      "bots.all": "all",
      "bots.speakOnly": " (speak only)",
      "bots.listenOnly": " (listen only)",
      "bots.never": "never",
      "bots.rotate": "Rotate token",
      "bots.rotateConfirm": "Rotate the token for @{{usuario}}? The current program loses the connection.",
      "bots.tokenNew": "New token for @{{usuario}} (shown only once):",
      "bots.webhook": "Webhook",
      "bots.createWebhook": "Create webhook",
      "bots.webhookConfirm": "Generate another webhook secret for @{{usuario}}? The previous one stops working.",
      "bots.removeWebhook": "Remove webhook",
      "bots.removeWebhookConfirm": "Remove the webhook for @{{usuario}}?",
      "bots.revoke": "Revoke",
      "bots.revokeConfirm": "Revoke the token for @{{usuario}}? It has no access until another is rotated.",
      "bots.activate": "Activate",
      "bots.deactivate": "Deactivate",
      "bots.delete": "Delete",
      "bots.deleteConfirm": "Delete @{{usuario}} permanently?",
      "bots.copy": "Copy",
      "bots.copied": "Copied",
      "bots.webhookCreated": "Webhook created. The secret is not shown again:",
      "bots.webhookHint": "Replace the address with the server's and the channel with one allowed to speak. The POST body is the message text.",
      "bots.created": "Bot created. Save the token now — it is not shown again:",
      "bots.listFailed": "Couldn't list the bots.",
      "bots.createFailed": "Couldn't create it.",
      "bots.failed": "Failed.",
      "bots.noChannels": "no channel created yet.",
      "server.hostNotAllowed": "Host not allowed.",
      "server.unauthorizedRequest": "Request not authorized.",
      "server.notFound": "Not found.",
      "server.internalError": "Internal error.",
      "server.botsOffline": "Bots are off: the module dattabse did not open.",
      "server.tryAgain": "Could not complete it; try again.",
      "server.invalidFileName": "Invalid file name: use .exe, .msi, .deb, .rpm, .AppImage, .dmg, .pkg, .zip, .tar.gz, .blockmap or .apk.",
      "server.invalidSystem": "Invalid system (use {{systems}}).",
      "server.invalidLabel": "Enter the label (e.g. Linux (.deb)).",
      "server.invalidVersion": "Invalid version (e.g. 1.4.3).",
      "server.fileTooLarge": "File exceeds the limit.",
      "server.botLoginInvalid": "The bot login must have 3 to 20 letters, digits, dots, hyphens or underscores.",
      "server.botLoginTaken": "A bot with that login already exists.",
      "server.botNameTaken": "That name is already used by a person (login or display name).",
      "server.botNameRequired": "Give the bot a name.",
      "server.botNotFound": "Bot not found.",
      "server.botTokenInvalid": "Invalid or revoked bot token.",
      "server.botDisabled": "This bot is disabled.",
      "server.botRateLimit": "Too many starts in a row; wait a minute.",
      "server.botSessionExpired": "Session expired. Rotate the token again.",
      "server.botSessionEnded": "Session ended (the token was rotated). Rotate the token again.",
      "server.botWebhookInvalid": "Invalid or revoked webhook.",
    },
    es: {
      "title": "Vértice — panel",
      "brand": "panel",
      "language": "Idioma",
      "tabs.logs": "Logs",
      "tabs.bots": "Bots",
            "tabs.themes": "Temas",
      "themes.intro": "Temas de evento publicados por el servidor. Aparecen en la tienda del cliente; 'forzar' aplica el tema al entrar.",
      "themes.newTheme": "Nuevo tema",
      "themes.refresh": "Actualizar",
      "themes.editor": "Editor de tema",
      "themes.basic": "Información",
      "themes.backgroundType": "Tipo",
      "themes.solid": "Color",
      "themes.gradient": "Degradado",
      "themes.media": "Imagen o GIF",
      "themes.color": "Color",
      "themes.from": "Desde",
      "themes.to": "Hasta",
      "themes.angle": "Ángulo",
      "themes.palette": "Colores de la app",
      "themes.muted": "Texto secundario",
      "themes.panelSoft": "Panel elevado",
      "themes.danger": "Peligro",
      "themes.warning": "Aviso",
      "themes.online": "Disponible",
      "themes.away": "Ausente",
      "themes.busy": "Ocupado",
      "themes.offline": "Invisible",
      "themes.avatarA": "Avatar 1",
      "themes.avatarB": "Avatar 2",
      "themes.avatarC": "Avatar 3",
      "themes.avatarD": "Avatar 4",
      "themes.bot": "Bot",
      "themes.adjustments": "Ajustes",
      "themes.overlay": "Oscurecer",
      "themes.blur": "Desenfoque",
      "themes.fit": "Ajuste",
      "themes.cover": "Cubrir",
      "themes.contain": "Contener",
      "themes.position": "Posición",
      "themes.center": "Centro",
      "themes.top": "Arriba",
      "themes.bottom": "Abajo",
      "themes.left": "Izquierda",
      "themes.right": "Derecha",
      "themes.sounds": "Sonidos de la interfaz",
      "themes.soundHint": "Cada ranura puede tener su propio sonido. Usa Escuchar para comprobarlo antes de guardar.",
      "themes.advanced": "Tema avanzado",
      "themes.advancedHint": "CSS local de paneles, botones e iconos. Usa .sidebar y .room-glyph; iconos en PNG, WebP o JPEG en Base64. Los nombres de @keyframes deben empezar por vt-theme-.",
      "themes.advancedCss": "CSS",
      "themes.advancedMotion": "Animación",
      "themes.advancedMotionHint": "Movimiento de entrada de los paneles al aplicar el tema. “Sin animación” desactiva las transiciones.",
      "themes.advancedProfile": "Perfil visual",
      "themes.advancedColorway": "Variante",
      "themes.advancedInvalid": "Revisa el CSS. Usa selectores locales y funciones sin recursos externos.",
      "themes.import": "Importar tema",
      "themes.importing": "Importando tema…",
      "themes.imported": "Tema importado.",
      "themes.importFailed": "No pude importar el tema.",
      "themes.images": "Imágenes",
      "themes.imagesHint": "Imágenes usadas en el CSS avanzado como url([n]). Sube archivos o convierte Base64 del CSS.",
      "themes.addImages": "Añadir imágenes",
      "themes.base64ToImages": "Base64 a imágenes",
      "themes.base64None": "No se encontró ninguna imagen Base64 en el CSS.",
      "themes.base64Converted": "{{count}} imagen(es) Base64 convertida(s) en imágenes del tema.",
      "themes.base64Invalid": "Hay una imagen Base64 inválida o mayor que 30 MB en el CSS.",
      "themes.noImages": "Ninguna imagen añadida.",
      "themes.useImage": "Usar en CSS",
      "themes.replaceImage": "Cambiar",
      "themes.removeImage": "Quitar",
      "themes.imageInvalid": "Usa PNG, JPEG, WebP, AVIF o GIF de hasta 30 MB.",
      "themes.imageTooMany": "Límite de 128 imágenes por tema.",
      "themes.advancedAssetsInvalid": "El CSS usa url([n]) de una imagen que no está en la lista.",
      "themes.tabSimple": "Simple",
      "themes.tabAdvanced": "Avanzado",
      "themes.simpleTabHint": "Arma el tema con fondo, colores, ajustes y sonidos.",
      "themes.advancedTabHint": "Añade CSS local, animación, perfil visual e imágenes del tema.",
      "themes.motion.none": "Sin animación",
      "themes.motion.fade": "Fundido",
      "themes.motion.lift": "Deslizar",
      "themes.motion.snap": "En pasos",
      "themes.motion.glide": "Deslizar de lado",
      "themes.motion.bloom": "Zoom suave",
      "themes.motion.reveal": "Abrir cortina",
      "themes.motion.glint": "Reflejo de luz",
      "themes.motion.default": "Predeterminado de la app",
      "themes.profile.none": "Ninguno",
      "themes.profile.aero7": "Aero 7",
      "themes.profile.vista": "Aurora Vista",
      "themes.profile.retro95": "Retro 95",
      "themes.profile.xp": "XP",
      "themes.profile.aeroglass": "Aero Glass",
      "themes.profile.snow": "Nieve",
      "themes.profile.mac-classic": "Mac Classic",
      "themes.colorway.none": "Predeterminado",
      "themes.colorway.pink": "Rosa",
      "themes.colorway.white": "Blanco",
      "themes.colorway.graphite": "Grafito",
      "themes.colorway.metal": "Metal",
      "themes.colorway.black": "Negro",
      "themes.cancel": "Cancelar",
      "themes.save": "Guardar",
      "themes.currentWallpaper": "Fondo actual",
      "themes.customSound": "Personalizado",
      "themes.defaultSound": "Predeterminado",
      "themes.listen": "Escuchar",
      "themes.upload": "Subir",
      "themes.useDefault": "Usar predeterminado",
      "themes.imageRequired": "Elige una imagen o GIF para el fondo.",
      "themes.name": "Nombre del tema",
      "themes.start": "Inicio",
      "themes.end": "Fin",
      "themes.force": "Forzar",
      "themes.create": "Crear tema",
      "themes.edit": "Editar",
      "themes.save": "Guardar cambios",
      "themes.cancelEdit": "Cancelar edición",
      "themes.saved": "Tema actualizado.",
      "themes.saveFailed": "No se pudo guardar el tema.",
      "themes.nameCol": "Tema",
      "themes.window": "Ventana",
      "themes.windowAlways": "Siempre activo",
      "themes.windowInvalid": "El fin debe ser posterior al inicio.",
      "themes.duplicate": "Duplicar",
      "themes.copySuffix": "(copia)",
      "themes.duplicated": "Tema duplicado.",
      "themes.duplicateFailed": "No se pudo duplicar el tema.",
      "themes.disabled": "Desactivado",
      "themes.assets": "Archivos",
      "themes.hint": "Sube una imagen/GIF de fondo y un sonido por ranura. El cliente lo descarga y aplica; el tema aparece en 'Del servidor'.",
      "themes.background": "Fondo",
      "themes.wallpaper": "Fondo",
      "themes.preview": "Vista previa del tema",
      "themes.previewText": "Texto de ejemplo de la interfaz",
      "themes.previewAction": "Acción",
      "themes.sound": "Sonido",
      "themes.delete": "Eliminar",
      "themes.empty": "No hay temas de evento.",
      "themes.nameRequired": "Ponle un nombre al tema.",
      "themes.createFailed": "No se pudo crear el tema.",
      "themes.created": "Tema creado.",
      "themes.uploaded": "Archivo subido.",
      "themes.uploadFailed": "No se pudo subir el archivo.",
      "themes.listFailed": "No se pudieron listar los temas.",
      "themes.confirmDelete": "¿Eliminar el tema '{{name}}'?",
      "themes.slot.join": "Entró",
      "themes.slot.move": "Movido",
      "themes.slot.leave": "Salió",
      "themes.slot.micOn": "Micrófono activado",
      "themes.slot.micOff": "Micrófono desactivado",
      "themes.slot.deafenOn": "Sordera activada",
      "themes.slot.deafenOff": "Sordera desactivada",
      "themes.slot.screen": "Transmisión",
      "themes.slot.shake": "Llamó la atención",
                  "themes.accent": "Acento",
      "themes.canvas": "Fondo",
      "themes.panel": "Panel",
      "themes.ink": "Texto",
"themes.packsTitle": "Paquetes de sonido",
      "themes.packName": "Nombre del paquete",
      "themes.packNameCol": "Paquete",
      "themes.packSlots": "Sonidos",
      "themes.createPack": "Crear paquete",
      "themes.emptyPacks": "No hay paquetes de sonido.",
      "themes.packCreated": "Paquete creado.",
      "themes.packCreateFailed": "No se pudo crear el paquete.",
      "themes.packConfirmDelete": "¿Eliminar el paquete '{{name}}'?",
      "tabs.users": "Usuarios",
      "tabs.network": "Red",
      "tabs.server": "Servidor",
      "serverUpdate.intro": "Actualiza la imagen del contenedor del servidor. El volumen de datos y la base de datos se conservan; las personas conectadas se caen unos segundos.",
      "serverUpdate.version": "Versión actual",
      "serverUpdate.update": "Actualizar servidor",
      "serverUpdate.available": "Actualización disponible",
      "serverUpdate.availableVersion": "Actualización disponible: {{versao}}",
      "serverUpdate.upToDate": "El servidor ya está en la versión más reciente.",
      "serverUpdate.checkUnavailable": "No pude comprobar si hay actualización.",
      "serverUpdate.confirm": "¿Actualizar el servidor ahora? Las personas conectadas se desconectarán unos segundos.",
      "serverUpdate.disabled": "La actualización desde el panel no está configurada en este servidor.",
      "serverUpdate.rooms": "{{count}} sala(s) con personas conectadas. Actualizar ahora cortará esas conexiones.",
      "serverUpdate.requested": "Actualización solicitada. Esperando que el servidor se reinicie…",
      "serverUpdate.waiting": "Esperando que el servidor vuelva…",
      "serverUpdate.updated": "Servidor actualizado a la {{versao}}.",
      "serverUpdate.timeout": "El servidor no volvió a tiempo. Revisa los logs del contenedor.",
      "serverUpdate.unreachable": "No pude comunicarme con el actualizador.",
      "serverUpdate.badToken": "El actualizador rechazó el token.",
      "serverUpdate.inProgress": "Ya hay una actualización en curso.",
      "serverUpdate.configError": "La actualización desde el panel no está configurada.",
      "identity.legend": "Identidad del servidor",
      "identity.intro": "Nombre e imagen que aparecen en el rail de la app antes de entrar. La imagen reemplaza a las iniciales.",
      "identity.name": "Nombre del servidor",
      "identity.save": "Guardar nombre",
      "identity.saved": "Identidad guardada.",
      "identity.failed": "No pude guardar la identidad.",
      "identity.pickImage": "Elegir imagen",
      "identity.removeImage": "Quitar imagen",
      "identity.removeConfirm": "¿Quitar la imagen del servidor?",
      "identity.imageSaved": "Imagen actualizada.",
      "identity.uploading": "Enviando imagen…",
      "identity.imageFailed": "No pude enviar la imagen.",
      "identity.imageRemoved": "Imagen quitada.",
      "identity.badImage": "Envía una imagen PNG, JPG, GIF o WebP.",
      "identity.tooLarge": "La imagen supera el límite.",
      "identity.storage": "El almacenamiento de imágenes no está disponible.",
      "identity.unavailable": "La identidad del servidor no está disponible.",
      "identity.nameRequired": "Indica el nombre del servidor.",
      "users.intro": "Cuentas de esta instancia. Edite el nombre de exhibición, el login o defina una nueva contraseña. Restablecer la contraseña cierra las sesiones abiertas de la cuenta.",
      "users.login": "Login",
      "users.display": "Nombre de exhibición",
      "users.email": "Correo",
      "users.role": "Cargo",
      "users.password": "Contraseña",
      "users.online": "En línea",
      "users.created": "Creada",
      "users.edit": "Editar",
      "users.editTitle": "Editar usuario",
      "users.newPassword": "Nueva contraseña (deje vacío para mantener)",
      "users.passwordHint": "Al definir una nueva contraseña, se cierran las sesiones abiertas de esta cuenta.",
      "users.save": "Guardar",
      "users.cancel": "Cancelar",
      "users.close": "Cerrar",
      "users.saved": "Usuario actualizado.",
      "users.nothing": "Nada que cambiar.",
      "users.failed": "No se pudo actualizar el usuario.",
      "users.listFailed": "No se pudieron cargar los usuarios.",
      "users.unavailable": "El panel de usuarios solo está disponible en modo servidor (con cuentas).",
      "users.owner": "Dueño",
      "users.yes": "sí",
      "users.no": "no",
      "users.empty": "Ninguna cuenta registrada.",
      "network.intro": "Bloquea una IP o una tag (@login) y aplica un timeout temporal. La lista se guarda en la base y vale para el servidor principal.",
      "network.ip": "IP",
      "network.tag": "Tag",
      "network.target": "Objetivo",
      "network.targetType": "Tipo de objetivo",
      "network.kind": "Tipo",
      "network.reason": "Motivo",
      "network.reasonPlaceholder": "Abuso",
      "network.ban": "Bloqueo",
      "network.timeout": "Timeout",
      "network.minutes": "Minutos (timeout)",
      "network.expires": "Expira",
      "network.created": "Creado",
      "network.permanent": "Permanente",
      "network.new": "Bloquear IP o tag",
      "network.apply": "Aplicar",
      "network.remove": "Liberar",
      "network.confirmRemove": "¿Liberar {{alvo}}?",
      "network.empty": "No hay IPs ni tags bloqueadas.",
      "network.needTarget": "Indica una IP o una tag válida.",
      "network.saved": "Objetivo bloqueado.",
      "network.error": "No pude completarlo.",
      "network.connectionLost": "Conexión interrumpida.",
      "status.connecting": "conectando…",
      "status.live": "en vivo",
      "status.polling": "en vivo (polling)",
      "status.reconnecting": "reconectando…",
      "logs.all": "Todo",
      "logs.warnings": "Avisos y errores",
      "logs.errors": "Solo errores",
      "logs.search": "Buscar (nombre, sala, mensaje…)",
      "logs.pause": "pausar",
      "logs.clear": "Limpiar la pantalla",
      "logs.events": "{{count}} eventos",
      "logs.level.info": "info",
      "logs.level.aviso": "aviso",
      "logs.level.erro": "error",
      "bots.intro": "Un bot es un programa tuyo (el SDK @vertice/bot-sdk se encarga del gateway). No es una cuenta: no entra en la gestión de miembros, no recibe cargo y solo ve los canales marcados aquí. El token aparece una vez; quien lo pierde, gira otro.",
      "bots.contract": "Contrato para el SDK:",
      "bots.reference": "referencia",
      "bots.bot": "Bot",
      "bots.changeAvatar": "Cambiar imagen",
      "bots.avatarFailed": "No pude enviar la imagen.",
      "bots.login": "Login",
      "bots.text": "Texto",
      "bots.voice": "Voz",
      "bots.lastUse": "Último uso",
      "bots.newBot": "Nuevo bot",
      "bots.editBot": "Editar bot",
      "bots.save": "Guardar cambios",
      "bots.cancel": "Cancelar",
      "bots.close": "Cerrar",
      "bots.edit": "Editar",
      "bots.more": "Más acciones",
      "bots.updated": "Bot actualizado.",
      "bots.saveFailed": "No pude guardar los cambios.",
      "bots.inactive": "Desactivado",
      "bots.intents": "Intents",
      "bots.intentMessagesHint": "Leer y responder mensajes",
      "bots.intentRoomsHint": "Entrar y seguir salas",
      "bots.intentMembersHint": "Ver miembros y cargos",
      "bots.intentPresenceHint": "Recibir presencia y estado",
      "bots.textChannelsTitle": "Canales de texto",
      "bots.voiceChannelsTitle": "Canales de voz",
      "bots.name": "Nombre",
      "bots.namePlaceholder": "Música",
      "bots.display": "Exhibición",
      "bots.displayPlaceholder": "(el nombre)",
      "bots.loginPlaceholder": "(del nombre)",
      "bots.prefix": "Prefijo",
      "bots.intentMessages": "mensajes",
      "bots.intentRooms": "salas",
      "bots.intentMembers": "miembros",
      "bots.intentPresence": "presencia",
      "bots.textChannels": "Canales de texto:",
      "bots.allText": "todos los canales de texto (incluso los creados después)",
      "bots.voiceChannels": "Canales de voz:",
      "bots.allVoice": "todos los canales de voz (incluso los creados después)",
      "bots.create": "Crear bot",
      "bots.empty": "Aún no hay bots.",
      "bots.disabled": " (desactivado)",
      "bots.all": "todos",
      "bots.speakOnly": " (solo hablar)",
      "bots.listenOnly": " (solo escuchar)",
      "bots.never": "nunca",
      "bots.rotate": "Girar token",
      "bots.rotateConfirm": "¿Girar el token de @{{usuario}}? El programa actual pierde la conexión.",
      "bots.tokenNew": "Token nuevo de @{{usuario}} (aparece una sola vez):",
      "bots.webhook": "Webhook",
      "bots.createWebhook": "Crear webhook",
      "bots.webhookConfirm": "¿Generar otro secreto de webhook para @{{usuario}}? El anterior deja de funcionar.",
      "bots.removeWebhook": "Quitar webhook",
      "bots.removeWebhookConfirm": "¿Quitar el webhook de @{{usuario}}?",
      "bots.revoke": "Revocar",
      "bots.revokeConfirm": "¿Revocar el token de @{{usuario}}? Queda sin acceso hasta girar otro.",
      "bots.activate": "Activar",
      "bots.deactivate": "Desactivar",
      "bots.delete": "Borrar",
      "bots.deleteConfirm": "¿Borrar @{{usuario}} definitivamente?",
      "bots.copy": "Copiar",
      "bots.copied": "Copiado",
      "bots.webhookCreated": "Webhook creado. El secreto no aparece de nuevo:",
      "bots.webhookHint": "Cambia la dirección por la del servidor y el canal por uno permitido (hablar). El cuerpo del POST es el texto del mensaje.",
      "bots.created": "Bot creado. Guarda el token ahora — no aparece de nuevo:",
      "bots.listFailed": "No pude listar los bots.",
      "bots.createFailed": "No pude crearlo.",
      "bots.failed": "Falló.",
      "bots.noChannels": "aún no hay canales creados.",
      "server.hostNotAllowed": "Host no permitido.",
      "server.unauthorizedRequest": "Petición no autorizada.",
      "server.notFound": "No encontrado.",
      "server.internalError": "Error interno.",
      "server.botsOffline": "Bots apagados: la base del módulo no se abrió.",
      "server.tryAgain": "No pude completarlo; inténtalo de nuevo.",
      "server.invalidFileName": "Nombre de archivo inválido: usa .exe, .msi, .deb, .rpm, .AppImage, .dmg, .pkg, .zip, .tar.gz, .blockmap o .apk.",
      "server.invalidSystem": "Sistema inválido (usa {{systems}}).",
      "server.invalidLabel": "Indica la etiqueta (ej.: Linux (.deb)).",
      "server.invalidVersion": "Versión inválida (ej.: 1.4.3).",
      "server.fileTooLarge": "El archivo supera el límite.",
      "server.botLoginInvalid": "El login del bot debe tener de 3 a 20 letras, números, punto, guion o guion bajo.",
      "server.botLoginTaken": "Ya existe un bot con ese login.",
      "server.botNameTaken": "Ese nombre ya lo usa una persona (login o nombre visible).",
      "server.botNameRequired": "Dale un nombre al bot.",
      "server.botNotFound": "Bot no encontrado.",
      "server.botTokenInvalid": "Token de bot inválido o revocado.",
      "server.botDisabled": "Este bot está desactivado.",
      "server.botRateLimit": "Demasiados inicios seguidos; espera un minuto.",
      "server.botSessionExpired": "Sesión expirada. Gira el token de nuevo.",
      "server.botSessionEnded": "Sesión cerrada (el token se giró). Gira el token de nuevo.",
      "server.botWebhookInvalid": "Webhook inválido o revocado.",
    },
  };

  const normalizeLanguage = (value) => {
    const base = String(value ?? "").trim().toLowerCase().split(/[-_]/)[0];
    return base === "pt" || base === "en" || base === "es" ? base : null;
  };
  const initialLanguage =
    normalizeLanguage(new URLSearchParams(location.search).get("lang")) ??
    normalizeLanguage(localStorage.getItem("vertice-admin-idioma")) ??
    normalizeLanguage("__VERTICE_IDIOMA__") ??
    normalizeLanguage(navigator.language) ??
    "pt";
  let language = initialLanguage;

  const T = (key, values = {}) => {
    const template = TEXTS[language][key] ?? TEXTS.pt[key] ?? key;
    return template.replace(/\\{\\{(\\w+)\\}\\}/g, (_, displayName) =>
      String(values[displayName] ?? ""),
    );
  };

  const SERVER_ERRORS = {
    "Host não permitido.": "server.hostNotAllowed",
    "Pedido não autorizado.": "server.unauthorizedRequest",
    "Não encontrado.": "server.notFound",
    "Erro interno.": "server.internalError",
    "Bots desligados: o banco do módulo não abriu.": "server.botsOffline",
    "Não consegui concluir; tente de novo.": "server.tryAgain",
    "Nome de arquivo inválido: use .exe, .msi, .deb, .rpm, .AppImage, .dmg, .pkg, .zip, .tar.gz, .blockmap ou .apk.": "server.invalidFileName",
    "Informe o rótulo (ex.: Linux (.deb)).": "server.invalidLabel",
    "Versão inválida (ex.: 1.4.3).": "server.invalidVersion",
    "Arquivo maior que o limite.": "server.fileTooLarge",
    "O login do bot precisa ter de 3 a 20 letras, números, ponto, hífen ou sublinhado.": "server.botLoginInvalid",
    "Já existe um bot com esse login.": "server.botLoginTaken",
    "Esse nome já é usado por uma pessoa (login ou exibição).": "server.botNameTaken",
    "Dê um nome ao bot.": "server.botNameRequired",
    "Bot não encontrado.": "server.botNotFound",
    "Token de bot inválido ou revogado.": "server.botTokenInvalid",
    "Este bot está desativado.": "server.botDisabled",
    "Muitas partidas seguidas; espere um minuto.": "server.botRateLimit",
    "Sessão expirada. Troque o token de novo.": "server.botSessionExpired",
    "Sessão encerrada (o token foi girado). Troque o token de novo.": "server.botSessionEnded",
    "Webhook inválido ou revogado.": "server.botWebhookInvalid",
    "Atualização pelo painel não está configurada.": "serverUpdate.configError",
    "Atualizador indisponível.": "serverUpdate.unreachable",
    "Atualizador recusou o token.": "serverUpdate.badToken",
    "Já existe uma atualização em andamento.": "serverUpdate.inProgress",
  };
  const translateServerError = (text, code) => {
    if (code === "formato") return T("identity.badImage");
    if (code === "tamanho") return T("identity.tooLarge");
    if (code === "storage") return T("identity.storage");
    if (code === "identidade-indisponivel") return T("identity.unavailable");
    if (code === "nome-invalido") return T("identity.nameRequired");
    if (!text) return "";
    if (text.startsWith("Sistema inválido (use ")) {
      const systems = text.slice("Sistema inválido (use ".length, -2);
      return T("server.invalidSystem", { systems });
    }
    const key = SERVER_ERRORS[text];
    if (key) return T(key);
    if (code === "nao-encontrado") return T("server.notFound");
    return text;
  };
  const locale = () => LOCALES[language];
  const applyLanguage = () => {
    document.documentElement.lang = language === "pt" ? "pt-BR" : language;
    for (const element of document.querySelectorAll("[data-i18n]"))
      element.textContent = T(element.dataset.i18n);
    for (const element of document.querySelectorAll("[data-i18n-placeholder]"))
      element.placeholder = T(element.dataset.i18nPlaceholder);
    for (const element of document.querySelectorAll("[data-i18n-aria-label]"))
      element.setAttribute("aria-label", T(element.dataset.i18nAriaLabel));
    $("language").value = language;
  };
  $("language").value = language;
  $("language").onchange = () => {
    language = normalizeLanguage($("language").value) ?? "pt";
    localStorage.setItem("vertice-admin-idioma", language);
    applyLanguage();
    // Dates and levels already rendered follow the new language.
    if (typeof reloadAll === "function") reloadAll();
  };
  applyLanguage();

  // ---- tabs
  const tabs = { logs: ["tab-logs", "logs-tab"], temas: ["tab-themes", "themes-tab"], usuarios: ["tab-users", "users-tab"], bots: ["tab-bots", "bots-tab"], rede: ["tab-network", "network-tab"], servidor: ["tab-server", "server-tab"] };
  for (const [name, [button, section]] of Object.entries(tabs))
    $(button).onclick = () => {
      for (const [b, s] of Object.values(tabs)) { $(b).classList.toggle("active", b === button); $(s).hidden = s !== section; }
      if (name === "temas") { listThemes(); listPacks(); }
      if (name === "usuarios") listUsers();
      if (name === "bots") listBots();
      if (name === "rede") listBans();
      if (name === "servidor") loadServer();
    };

  // ---- logs
  const LEVELS = { info: 0, aviso: 1, erro: 2 };
  const box = $("logs");
  let lineCount = 0;
  const seen = new Set();
  const time = (t) => new Date(t).toLocaleTimeString(locale());
  function logLine(e) {
    const el = document.createElement("div");
    el.className = "ev " + e.nivel;
    for (const [className, text] of [["time", time(e.quando)], ["level", T("logs.level." + e.nivel)], ["source", e.origem], ["message", e.mensagem]]) {
      const s = document.createElement("span"); s.className = className; s.textContent = text; el.append(s);
    }
    if (e.dados) {
      const d = document.createElement("pre"); d.className = "data"; d.textContent = JSON.stringify(e.dados, null, 2);
      el.lastChild.append(d); el.onclick = () => el.classList.toggle("open");
    }
    return el;
  }
  const passes = (e) => LEVELS[e.nivel] >= LEVELS[$("level").value] &&
    (!$("search").value || (e.origem + " " + e.mensagem + " " + JSON.stringify(e.dados)).toLowerCase().includes($("search").value.toLowerCase()));
  function addLog(e) {
    // The same event can arrive from the initial load and from the live
    // stream (or from a reconnect). The id is the stable key.
    if (e.id !== undefined && e.id !== null) {
      if (seen.has(e.id)) return;
      seen.add(e.id);
    }
    const atEnd = box.scrollTop + box.clientHeight >= box.scrollHeight - 30;
    box.append(logLine(e)); lineCount++;
    while (box.childElementCount > 3000) { box.firstChild.remove(); lineCount--; }
    $("count").textContent = T("logs.events", { count: lineCount });
    if (atEnd) box.scrollTop = box.scrollHeight;
  }
  async function load() {
    const q = new URLSearchParams({ nivel: $("level").value, busca: $("search").value, limite: "1000" });
    const r = await fetch("/api/logs?" + q);
    box.replaceChildren(); lineCount = 0; seen.clear();
    (await r.json()).eventos.forEach(addLog);
    box.scrollTop = box.scrollHeight;
  }
  $("level").onchange = load; $("search").oninput = load; $("clear").onclick = () => { box.replaceChildren(); lineCount = 0; $("count").textContent = ""; };
  let livePolling = null;
  function stopPolling() {
    if (livePolling === null) return;
    clearInterval(livePolling);
    livePolling = null;
  }
  function startPolling() {
    if (livePolling !== null) return;
    livePolling = setInterval(() => {
      if (!$("pause").checked) load();
    }, 3000);
    $("status").className = "ok";
    $("status").textContent = T("status.polling");
  }
  function connectLive() {
    const source = new EventSource("/api/logs/ao-vivo");
    source.onopen = () => {
      stopPolling();
      $("status").className = "ok";
      $("status").textContent = T("status.live");
    };
    source.onerror = () => {
      $("status").className = "offline";
      $("status").textContent = T("status.reconnecting");
      // Some browsers/proxies do not reuse Basic credentials for EventSource.
      // Polling keeps the panel useful even when the stream cannot open.
      startPolling();
    };
    source.onmessage = (m) => { if (!$("pause").checked) { const e = JSON.parse(m.data); if (passes(e)) addLog(e); } };
  }
  // Start before the newer tabs initialize: a later script error must not
  // leave the logs screen stuck on "connecting…".
  load();
  connectLive();

  // ---- network: IP bans and timeouts
  const banNotice = $("ban-notice");
  const banMessage = (text, className = "") => {
    banNotice.textContent = text || "";
    banNotice.className = className;
  };
  async function listBans() {
    banMessage("");
    const response = await fetch("/api/banidos");
    if (!response.ok) return banMessage(T("network.error"), "erro");
    const { banidos = [] } = await response.json();
    const body = $("banned-list");
    body.replaceChildren();
    if (!banidos.length) {
      const td = document.createElement("td");
      td.colSpan = 6;
      td.className = "empty";
      td.textContent = T("network.empty");
      body.append(document.createElement("tr"));
      body.lastChild.append(td);
      return;
    }
    for (const bannedEntry of banidos) {
      const tr = document.createElement("tr");
      const cell = (text) => { const td = document.createElement("td"); td.textContent = text; tr.append(td); };
      cell(bannedEntry.alvoTipo === "tag" ? "@" + bannedEntry.tag : bannedEntry.ip);
      cell(T(bannedEntry.tipo === "timeout" ? "network.timeout" : "network.ban"));
      cell(bannedEntry.motivo || "—");
      cell(bannedEntry.expiraEm ? new Date(bannedEntry.expiraEm).toLocaleString(locale()) : T("network.permanent"));
      cell(new Date(bannedEntry.criadoEm).toLocaleString(locale()));
      const td = document.createElement("td");
      const button = document.createElement("button");
      button.className = "action danger";
      button.textContent = T("network.remove");
      button.onclick = async () => {
        const targetValue = bannedEntry.alvoTipo === "tag" ? "@" + bannedEntry.tag : bannedEntry.ip;
        if (!confirm(T("network.confirmRemove", { alvo: targetValue }))) return;
        const webhookPath = bannedEntry.alvoTipo === "tag"
          ? "/api/banidos/tag/" + encodeURIComponent(bannedEntry.tag)
          : "/api/banidos/" + encodeURIComponent(bannedEntry.ip);
        await fetch(webhookPath, { method: "DELETE", headers: HEADERS });
        listBans();
      };
      td.append(button); tr.append(td); body.append(tr);
    }
  }
  $("ban").onclick = async () => {
    banMessage("");
    const targetValue = $("ban-target").value.trim();
    const targetType = $("ban-target-type").value;
    const reason = $("ban-reason").value.trim();
    const kind = $("ban-type").value;
    const minutes = Number($("ban-minutes").value);
    if (!targetValue) return banMessage(T("network.needTarget"), "erro");
    try {
      const response = await fetch("/api/banidos", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...HEADERS },
        body: JSON.stringify({
          alvoTipo: targetType,
          ...(targetType === "tag" ? { tag: targetValue } : { ip: targetValue }),
          motivo: reason,
          tipo: kind,
          minutos: minutes,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) return banMessage(data.erro || T("network.error"), "erro");
      $("ban-target").value = "";
      $("ban-reason").value = "";
      banMessage(T("network.saved"), "ok");
      listBans();
    } catch {
      banMessage(T("network.connectionLost"), "erro");
    }
  };

  // ---- themes
  const SLOTS = ["join","move","leave","micOn","micOff","deafenOn","deafenOff","screen","shake","notification"];
  let editingTheme = null;
  let themeBackgroundFile = null;
  let themePreviewUrl = null;
  let themeAudio = null;
  const themeSounds = {};
  const themesNotice = (text, className) => { $("themes-notice").textContent = text; $("themes-notice").className = className || ""; };
  const themeEditorNotice = (text, className) => { $("theme-editor-notice").textContent = text; $("theme-editor-notice").className = "aviso " + (className || ""); };
  const ADVANCED_MOTIONS = ["none","fade","lift","snap","glide","bloom","reveal","glint","default"];
  const ADVANCED_PROFILES = ["aero7","vista","retro95","xp","aeroglass","snow","mac-classic"];
  const ADVANCED_COLORWAYS = ["pink","white","graphite","metal","black"];
  const ADVANCED_CSS_FUNCTIONS = new Set(("calc min max clamp var rgb rgba hsl hsla oklab oklch color-mix " +
    "linear-gradient radial-gradient repeating-radial-gradient conic-gradient repeating-linear-gradient repeating-conic-gradient " +
    "blur brightness contrast saturate grayscale drop-shadow " +
    "translate translatex translatey scale rotate cubic-bezier steps polygon circle inset minmax repeat " +
    "is where not nth-child nth-of-type").split(" "));
  function validateAdvancedCss(input) {
    const css = String(input ?? "").replace(/\\/\\*[\\s\\S]*?\\*\\//g, "").trim();
    if (!css) return "";
    if (/[\\\\<]|!\\s*important/i.test(css)) throw new Error("css");
    for (const [, rule] of css.matchAll(/@([\\w-]+)/g))
      if (!["keyframes","media","supports"].includes(rule.toLowerCase())) throw new Error("css");
    for (const [, name] of css.matchAll(/@keyframes\\s+([^\\s{]+)/gi))
      if (!/^vt-theme-[\\w-]+$/.test(name)) throw new Error("css");
    for (const _match of css.matchAll(/var\\(\\s*(?!\\s*--)/gi))
      throw new Error("css");
    const functionText = css
      .replace(
        /url\\(\\s*(["'])data:image\\/(?:png|webp|jpeg|jpg|avif|gif);base64,[a-z0-9+/]+=*\\1\\s*\\)/gi,
        "",
      )
      .replace(/url\\(\\s*(["']?)\\[(\\d+)\\]\\1\\s*\\)/gi, "");
    for (const [, name] of functionText.matchAll(/([\\w-]+)\\(/g))
      if (!ADVANCED_CSS_FUNCTIONS.has(name.toLowerCase())) throw new Error("css");
    return css;
  }
  let themeAdvancedAssets = [];
  let themeAssetCounter = 0;
  const THEME_IMAGE_LIMIT = 30 * 1024 * 1024;
  const THEME_IMAGE_BY_EXT = { png:"image/png", jpg:"image/jpeg", jpeg:"image/jpeg", webp:"image/webp", avif:"image/avif", gif:"image/gif" };
  const THEME_EXT_BY_MIME = { "image/png":"png", "image/jpeg":"jpg", "image/jpg":"jpg", "image/webp":"webp", "image/avif":"avif", "image/gif":"gif" };
  const THEME_ASSET_REF = /url\\(\\s*(["']?)\\[(\\d+)\\]\\1\\s*\\)/gi;
  const THEME_INLINE_IMAGE = /url\\(\\s*(["']?)data:image\\/(png|jpeg|jpg|webp|avif|gif);base64,([a-z0-9+/=\\s]+?)\\1\\s*\\)/gi;
  function themeBytes(value) {
    const bytes = Number(value) || 0;
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  }
  function newThemeAssetId() {
    themeAssetCounter += 1;
    return "pending-" + Date.now().toString(36) + "-" + themeAssetCounter;
  }
  function releaseThemeAsset(asset) {
    if (asset && asset.previewUrl) {
      URL.revokeObjectURL(asset.previewUrl);
      asset.previewUrl = null;
    }
  }
  function clearThemeAssets() {
    for (const asset of themeAdvancedAssets) releaseThemeAsset(asset);
    themeAdvancedAssets = [];
  }
  function advancedAssetSrc(asset) {
    if (!asset) return "";
    if (asset.previewUrl) return asset.previewUrl;
    if (asset.url) return asset.url;
    if (asset.id && editingTheme && editingTheme.id)
      return "/themes/" + encodeURIComponent(editingTheme.id) + "/" + encodeURIComponent(asset.id);
    return "";
  }
  function themeImageInfo(file) {
    const type = String(file?.type || "").split(";")[0].trim().toLowerCase();
    let mime = THEME_EXT_BY_MIME[type]
      ? (type === "image/jpg" ? "image/jpeg" : type)
      : "";
    if (!mime) {
      const parts = String(file?.name || "").split(".");
      const ext = parts.length > 1 ? parts.pop().toLowerCase() : "";
      mime = THEME_IMAGE_BY_EXT[ext] || "";
    }
    if (!mime) return null;
    return { mime, ext: THEME_EXT_BY_MIME[mime] || "png" };
  }
  function setThemeImageFile(file, replaceIndex) {
    if (!file) return false;
    const info = themeImageInfo(file);
    if (!info || !file.size || file.size > THEME_IMAGE_LIMIT) {
      themeEditorNotice(T("themes.imageInvalid"), "erro");
      return false;
    }
    if (replaceIndex === null && themeAdvancedAssets.length >= 128) {
      themeEditorNotice(T("themes.imageTooMany"), "erro");
      return false;
    }
    const position = replaceIndex !== null ? replaceIndex : themeAdvancedAssets.length;
    const entry = {
      id: newThemeAssetId(),
      name: String(file.name || ("imagem-" + (position + 1) + "." + info.ext)).slice(0, 160),
      mime: info.mime,
      size: file.size,
      file,
      previewUrl: URL.createObjectURL(file),
    };
    if (replaceIndex !== null) {
      if (!themeAdvancedAssets[replaceIndex]) {
        releaseThemeAsset(entry);
        return false;
      }
      releaseThemeAsset(themeAdvancedAssets[replaceIndex]);
      themeAdvancedAssets[replaceIndex] = entry;
    } else {
      themeAdvancedAssets.push(entry);
    }
    return true;
  }
  function insertThemeImageReference(index) {
    const area = $("te-advanced-css");
    const token = "url([" + index + "])";
    const start = typeof area.selectionStart === "number" ? area.selectionStart : area.value.length;
    const end = typeof area.selectionEnd === "number" ? area.selectionEnd : start;
    area.value = area.value.slice(0, start) + token + area.value.slice(end);
    const cursor = start + token.length;
    if (typeof area.setSelectionRange === "function") area.setSelectionRange(cursor, cursor);
    area.focus();
  }
  function removeThemeImage(index) {
    if (!Number.isInteger(index) || index < 0 || index >= themeAdvancedAssets.length) return;
    releaseThemeAsset(themeAdvancedAssets[index]);
    themeAdvancedAssets.splice(index, 1);
    const area = $("te-advanced-css");
    THEME_ASSET_REF.lastIndex = 0;
    area.value = area.value.replace(THEME_ASSET_REF, function (full, quote, raw) {
      const current = Number(raw);
      if (current === index) return "none";
      if (current > index) return "url([" + (current - 1) + "])";
      return full;
    });
    renderThemeImages();
  }
  function renderThemeImages() {
    const box = $("te-images");
    if (!box) return;
    box.replaceChildren();
    if (!themeAdvancedAssets.length) {
      const empty = document.createElement("p");
      empty.className = "theme-image__empty";
      empty.textContent = T("themes.noImages");
      box.append(empty);
      return;
    }
    themeAdvancedAssets.forEach((asset, index) => {
      const card = document.createElement("article");
      card.className = "theme-image";
      const src = advancedAssetSrc(asset);
      let thumb;
      if (src) {
        thumb = document.createElement("img");
        thumb.src = src;
        thumb.alt = asset.name || "";
      } else {
        thumb = document.createElement("div");
        thumb.textContent = "?";
      }
      thumb.className = "theme-image__thumb";
      const body = document.createElement("div");
      body.className = "theme-image__body";
      const head = document.createElement("div");
      head.className = "theme-image__head";
      const badge = document.createElement("span");
      badge.className = "theme-image__index";
      badge.textContent = "[" + index + "]";
      const name = document.createElement("span");
      name.className = "theme-image__name";
      name.textContent = asset.name || ("imagem-" + (index + 1));
      head.append(badge, name);
      const meta = document.createElement("span");
      meta.className = "theme-image__meta";
      meta.textContent = (asset.mime || "image/*") + (asset.size ? " · " + themeBytes(asset.size) : "");
      const actions = document.createElement("div");
      actions.className = "theme-image__actions";
      const useButton = document.createElement("button");
      useButton.type = "button";
      useButton.className = "action";
      useButton.textContent = T("themes.useImage");
      useButton.onclick = () => insertThemeImageReference(index);
      const replaceButton = document.createElement("button");
      replaceButton.type = "button";
      replaceButton.className = "action";
      replaceButton.textContent = T("themes.replaceImage");
      const picker = document.createElement("input");
      picker.type = "file";
      picker.hidden = true;
      picker.accept = "image/png,image/jpeg,image/webp,image/avif,image/gif";
      picker.onchange = () => {
        const file = picker.files?.[0];
        picker.value = "";
        if (!file) return;
        if (setThemeImageFile(file, index)) {
          themeEditorNotice("", "");
          renderThemeImages();
        }
      };
      replaceButton.onclick = () => picker.click();
      const removeButton = document.createElement("button");
      removeButton.type = "button";
      removeButton.className = "action danger";
      removeButton.textContent = T("themes.removeImage");
      removeButton.onclick = () => removeThemeImage(index);
      actions.append(useButton, replaceButton, removeButton, picker);
      body.append(head, meta, actions);
      card.append(thumb, body);
      box.append(card);
    });
  }
  function decodeThemeBase64(data) {
    const clean = String(data || "").replace(/\\s+/g, "");
    if (!clean) return null;
    try {
      const binary = atob(clean);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1)
        bytes[index] = binary.charCodeAt(index);
      return bytes;
    } catch {
      return null;
    }
  }
  function convertBase64ToImages() {
    const area = $("te-advanced-css");
    const css = area.value;
    THEME_INLINE_IMAGE.lastIndex = 0;
    const matches = Array.from(css.matchAll(THEME_INLINE_IMAGE));
    if (!matches.length) {
      themeEditorNotice(T("themes.base64None"), "ok");
      return;
    }
    const unique = [];
    const seen = new Set();
    for (const match of matches) {
      const rawMime = String(match[2] || "").toLowerCase();
      const mime = rawMime === "jpg" ? "image/jpeg" : "image/" + rawMime;
      const data = String(match[3] || "").replace(/\\s+/g, "");
      const key = mime + ";" + data;
      if (seen.has(key)) continue;
      const bytes = decodeThemeBase64(data);
      if (!bytes || !bytes.length || bytes.length > THEME_IMAGE_LIMIT) {
        themeEditorNotice(T("themes.base64Invalid"), "erro");
        return;
      }
      if (themeAdvancedAssets.length + unique.length >= 128) {
        themeEditorNotice(T("themes.imageTooMany"), "erro");
        return;
      }
      const ext = THEME_EXT_BY_MIME[mime] || "png";
      const name = "inline-" + (themeAdvancedAssets.length + unique.length + 1) + "." + ext;
      const file = new File([bytes], name, { type: mime });
      seen.add(key);
      unique.push({ key, name, mime, size: bytes.length, file });
    }
    const indexes = new Map();
    for (const item of unique) {
      const index = themeAdvancedAssets.length;
      themeAdvancedAssets.push({
        id: newThemeAssetId(),
        name: item.name,
        mime: item.mime,
        size: item.size,
        file: item.file,
        previewUrl: URL.createObjectURL(item.file),
      });
      indexes.set(item.key, index);
    }
    THEME_INLINE_IMAGE.lastIndex = 0;
    area.value = css.replace(THEME_INLINE_IMAGE, function (full, quote, rawMime, rawData) {
      const mime = String(rawMime || "").toLowerCase() === "jpg" ? "image/jpeg" : "image/" + String(rawMime || "").toLowerCase();
      const index = indexes.get(mime + ";" + String(rawData || "").replace(/\\s+/g, ""));
      return index === undefined ? full : "url([" + index + "])";
    });
    renderThemeImages();
    themeEditorNotice(T("themes.base64Converted", { count: unique.length }), "ok");
  }
  function updateAdvancedColorway() {
    $("te-advanced-colorway").disabled = !$("te-advanced-profile").value;
  }
  function setThemeEditorTab(tab) {
    const active = tab === "advanced" ? "advanced" : "simple";
    for (const name of ["simple", "advanced"]) {
      const selected = name === active;
      const button = $("te-tab-" + name);
      const panel = $("te-panel-" + name);
      if (button) {
        button.setAttribute("aria-selected", selected ? "true" : "false");
        button.tabIndex = selected ? 0 : -1;
      }
      if (panel) panel.hidden = !selected;
    }
  }
  const themeInputDate = (ms) => {
    if (!ms) return "";
    const d = new Date(Number(ms));
    const p = (n) => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + "T" + p(d.getHours()) + ":" + p(d.getMinutes());
  };
  const themeWhen = (value) => value ? new Date(Number(value)).toLocaleString(locale()) : "—";
  const themeWindow = (item) => {
    if (!item.startsAt && !item.endsAt) return T("themes.windowAlways");
    const start = item.startsAt ? themeWhen(item.startsAt) : "…";
    const end = item.endsAt ? themeWhen(item.endsAt) : "…";
    return start + " → " + end;
  };
  const themeLuminance = (color) => {
    const h = /^#([0-9a-f]{6})$/i.exec(color || "");
    if (!h) return 0.2;
    const n = parseInt(h[1], 16);
    const channels = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  };
  function revokeSoundUrls() {
    for (const fileInput of Object.values(themeSounds)) {
      if (fileInput.file && fileInput.url) URL.revokeObjectURL(fileInput.url);
    }
  }
  function clearSounds() {
    revokeSoundUrls();
    for (const slot of SLOTS) delete themeSounds[slot];
  }
  function updateBackgroundGroups() {
    const kind = $("te-bg-kind").value;
    $("te-group-color").hidden = kind !== "solid";
    $("te-group-gradient").hidden = kind !== "gradient";
    $("te-group-media").hidden = kind !== "media";
  }
  function updateThemePreview() {
    const kind = $("te-bg-kind").value;
    const canvas = $("te-canvas").value;
    const panel = $("te-panel").value;
    const ink = $("te-ink").value;
    const inkLight = $("te-ink-light").value;
    const accent = $("te-accent").value;
    const online = $("te-online").value;
    const away = $("te-away").value;
    const busy = $("te-busy").value;
    const offline = $("te-offline").value;
    const bot = $("te-bot").value;
    const mention = $("te-mention").value;
    const link = $("te-link").value;
    const commandPrefix = $("te-command-prefix").value;
    const commandName = $("te-command-name").value;
    const attachment = $("te-attachment").value;
    const preview = $("te-preview").value;
    const bg = $("te-preview-bg");
    if (themePreviewUrl) {
      URL.revokeObjectURL(themePreviewUrl);
      themePreviewUrl = null;
    }
    let url = null;
    if (kind === "media") {
      if (themeBackgroundFile) {
        themePreviewUrl = URL.createObjectURL(themeBackgroundFile);
        url = themePreviewUrl;
      } else if (editingTheme?.theme?.background?.kind === "media") {
        const background = editingTheme.theme.background;
        url = background.url ?? (background.assetId
          ? "/themes/" + encodeURIComponent(editingTheme.id) + "/" + encodeURIComponent(background.assetId)
          : null);
      }
    }
    bg.style.backgroundColor = canvas;
    if (kind === "gradient") {
      bg.style.backgroundImage = "linear-gradient(" + $("te-angle").value + "deg, " + $("te-from").value + ", " + $("te-to").value + ")";
    } else if (url) {
      bg.style.backgroundImage = "url('" + String(url).replace(/'/g, "%27") + "')";
    } else {
      bg.style.backgroundImage = "none";
    }
    bg.style.backgroundSize = $("te-fit").value;
    bg.style.backgroundPosition = $("te-position").value;
    bg.style.backgroundRepeat = "no-repeat";
    bg.style.filter = Number($("te-blur").value) > 0 ? "blur(" + $("te-blur").value + "px)" : "none";
    bg.style.transform = Number($("te-blur").value) > 0 ? "scale(1.04)" : "none";
    const shade = document.querySelector("#theme-editor-background .theme-preview__shade");
    if (shade) shade.style.background = "rgba(0,0,0," + Number($("te-overlay").value) / 100 + ")";
    $("te-preview-panel").style.background = panel;
    $("te-preview-panel").style.color = themeLuminance(panel) > 0.48 ? inkLight : ink;
    $("te-preview-light").style.color = inkLight;
    $("te-preview-dot").style.background = accent;
    $("te-preview-button").style.background = accent;
    $("te-preview-button").style.color = themeLuminance(accent) > 0.48 ? "#0b0d0c" : "#ffffff";
    $("te-preview-online").style.background = online;
    $("te-preview-away").style.background = away;
    $("te-preview-busy").style.background = busy;
    $("te-preview-offline").style.borderColor = offline;
    $("te-preview-ping").style.color = online;
    $("te-preview-ping").querySelector("i").style.background = online;
    const avatarColors = [
      ["te-avatar-a", "te-preview-avatar-a"],
      ["te-avatar-b", "te-preview-avatar-b"],
      ["te-avatar-c", "te-preview-avatar-c"],
      ["te-avatar-d", "te-preview-avatar-d"],
    ];
    for (const [inputId, previewId] of avatarColors) {
      const color = $(inputId).value;
      $(previewId).style.background = color;
      $(previewId).style.color = themeLuminance(color) > 0.48 ? "#0b0d0c" : "#ffffff";
    }
    $("te-preview-bot").style.color = bot;
    $("te-preview-bot").style.background = "color-mix(in srgb, " + bot + " 16%, transparent)";
    $("te-preview-mention").style.color = mention;
    $("te-preview-mention").style.background = "color-mix(in srgb, " + mention + " 14%, transparent)";
    $("te-preview-command-prefix").style.color = commandPrefix;
    $("te-preview-command-name").style.color = commandName;
    $("te-preview-link").style.color = link;
    $("te-preview-file").style.color = attachment;
    $("te-preview-file").style.borderColor = "color-mix(in srgb, " + attachment + " 40%, transparent)";
    $("te-preview-file").style.background = "color-mix(in srgb, " + attachment + " 8%, transparent)";
    $("te-preview-preview").style.borderLeftColor = preview;
    $("te-preview-preview").style.background = "color-mix(in srgb, " + preview + " 6%, transparent)";
    $("te-preview-preview").querySelector("b").style.color = preview;
  }
  function renderSons() {
    const box = $("te-sounds");
    box.replaceChildren();
    for (const slot of SLOTS) {
      const entry = themeSounds[slot];
      const row = document.createElement("div");
      row.className = "theme-sound";
      const displayName = document.createElement("span");
      displayName.className = "theme-sound__name";
      displayName.textContent = T("themes.slot." + slot);
      const value = document.createElement("span");
      value.className = "theme-sound__value";
      value.textContent = entry?.file ? entry.file.name : (entry ? T("themes.customSound") : T("themes.defaultSound"));
      const listenButton = document.createElement("button");
      listenButton.type = "button"; listenButton.className = "action"; listenButton.textContent = T("themes.listen");
      listenButton.disabled = !entry?.url;
      listenButton.onclick = () => {
        if (!entry?.url) return;
        try {
          if (themeAudio) themeAudio.pause();
          themeAudio = new Audio(entry.url);
          void themeAudio.play().catch(() => {});
        } catch { /* no preview */ }
      };
      const sendButton = document.createElement("button");
      sendButton.type = "button"; sendButton.className = "action"; sendButton.textContent = T("themes.upload");
      const filePicker = document.createElement("input");
      filePicker.type = "file"; filePicker.hidden = true;
      filePicker.accept = "audio/mpeg,audio/ogg,audio/wav,audio/webm,audio/mp4";
      filePicker.onchange = () => {
        const file = filePicker.files?.[0];
        filePicker.value = "";
        if (!file) return;
        if (entry?.file && entry.url) URL.revokeObjectURL(entry.url);
        themeSounds[slot] = { file, url: URL.createObjectURL(file) };
        renderSons();
      };
      sendButton.onclick = () => filePicker.click();
      const resetButton = document.createElement("button");
      resetButton.type = "button"; resetButton.className = "action"; resetButton.textContent = T("themes.useDefault");
      resetButton.disabled = !entry;
      resetButton.onclick = () => {
        const current = themeSounds[slot];
        if (current?.file && current.url) URL.revokeObjectURL(current.url);
        delete themeSounds[slot];
        renderSons();
      };
      row.append(displayName, value, listenButton, sendButton, resetButton);
      row.append(filePicker);
      box.append(row);
    }
  }
  function openEditor(item) {
    editingTheme = item ?? null;
    themeBackgroundFile = null;
    $("te-wallpaper-file").value = "";
    clearSounds();
    clearThemeAssets();
    const theme = item?.theme ?? {};
    const palette = theme.palette ?? {};
    $("theme-editor-title").textContent = item ? T("themes.edit") : T("themes.newTheme");
    $("theme-editor-save").textContent = item ? T("themes.save") : T("themes.create");
    $("te-name").value = item?.name ?? "";
    $("te-start").value = themeInputDate(item?.startsAt);
    $("te-end").value = themeInputDate(item?.endsAt);
    $("te-force").checked = Boolean(item?.forced);
    $("te-disabled").checked = Boolean(item?.disabled);
    const bgKind = theme.background?.kind ?? "solid";
    $("te-bg-kind").value = bgKind;
    $("te-color").value = theme.background?.kind === "solid" ? theme.background.color : (palette.canvas ?? "#101312");
    $("te-from").value = theme.background?.kind === "gradient" ? theme.background.from : "#112b36";
    $("te-to").value = theme.background?.kind === "gradient" ? theme.background.to : "#0b1018";
    $("te-angle").value = theme.background?.kind === "gradient" ? theme.background.angle : 135;
    $("te-accent").value = palette.accent ?? "#c7f277";
    $("te-ink").value = palette.ink ?? "#e9e9e2";
    $("te-ink-light").value = palette.inkLight ?? "#101312";
    $("te-muted").value = palette.muted ?? "#8e938e";
    $("te-canvas").value = palette.canvas ?? "#101312";
    $("te-panel").value = palette.panel ?? "#171a19";
    $("te-panel-soft").value = palette.panelSoft ?? "#1c201e";
    $("te-danger").value = palette.danger ?? "#ef806b";
    $("te-warning").value = palette.warning ?? "#f0c674";
    $("te-online").value = palette.online ?? "#22c55e";
    $("te-away").value = palette.away ?? "#f0c674";
    $("te-busy").value = palette.busy ?? "#ef806b";
    $("te-offline").value = palette.offline ?? "#8e938e";
    $("te-avatar-a").value = palette.avatarA ?? palette.accent ?? "#c7f277";
    $("te-avatar-b").value = palette.avatarB ?? palette.danger ?? "#ef806b";
    $("te-avatar-c").value = palette.avatarC ?? palette.warning ?? "#f0c674";
    $("te-avatar-d").value = palette.avatarD ?? "#baa9ee";
    $("te-bot").value = palette.bot ?? "#9dc0ff";
    $("te-mention").value = palette.mention ?? palette.accent ?? "#c7f277";
    $("te-link").value = palette.link ?? palette.accent ?? "#c7f277";
    $("te-command-prefix").value = palette.commandPrefix ?? palette.accent ?? "#c7f277";
    $("te-command-name").value = palette.commandName ?? palette.warning ?? "#f0c674";
    $("te-attachment").value = palette.attachment ?? palette.accent ?? "#c7f277";
    $("te-preview").value = palette.preview ?? palette.accent ?? "#c7f277";
    $("te-overlay").value = theme.overlay ?? 0;
    $("te-blur").value = theme.blur ?? 0;
    $("te-fit").value = theme.fit === "contain" ? "contain" : "cover";
    $("te-position").value = theme.position ?? "center";
    const advanced = theme.advanced ?? {};
    $("te-advanced-css").value = typeof advanced.css === "string" ? advanced.css : "";
    $("te-advanced-motion").value = ADVANCED_MOTIONS.includes(advanced.motion) ? advanced.motion : "none";
    $("te-advanced-profile").value = ADVANCED_PROFILES.includes(advanced.profile) ? advanced.profile : "";
    $("te-advanced-colorway").value = ADVANCED_COLORWAYS.includes(advanced.colorway) ? advanced.colorway : "";
    themeAdvancedAssets = (Array.isArray(advanced.assets) ? advanced.assets : [])
      .filter((asset) => asset && typeof asset === "object")
      .map((asset) => ({
        ...asset,
        url: asset.url || (item && asset.id ? "/themes/" + encodeURIComponent(item.id) + "/" + encodeURIComponent(asset.id) : ""),
      }));
    const hasAdvanced = Boolean(
      (typeof advanced.css === "string" && advanced.css.trim()) ||
      advanced.profile ||
      themeAdvancedAssets.length ||
      !["none", "default", undefined].includes(advanced.motion),
    );
    setThemeEditorTab(hasAdvanced ? "advanced" : "simple");
    renderThemeImages();
    updateAdvancedColorway();
    $("te-wallpaper-name").textContent = theme.background?.kind === "media" ? T("themes.currentWallpaper") : "";
    for (const [slot, source] of Object.entries(theme.soundOverrides ?? {})) {
      const url = source?.url ?? (source?.assetId && item
        ? "/themes/" + encodeURIComponent(item.id) + "/" + encodeURIComponent(source.assetId)
        : null);
      if (url) themeSounds[slot] = { source, url };
    }
    updateBackgroundGroups();
    renderSons();
    updateThemePreview();
    $("theme-editor-notice").textContent = "";
    $("theme-editor-background").hidden = false;
    $("te-name").focus();
  }
  function closeEditor() {
    $("theme-editor-background").hidden = true;
    editingTheme = null;
    themeBackgroundFile = null;
    $("te-wallpaper-file").value = "";
    clearThemeAssets();
    $("te-images").replaceChildren();
    clearSounds();
    setThemeEditorTab("simple");
    if (themePreviewUrl) { URL.revokeObjectURL(themePreviewUrl); themePreviewUrl = null; }
    if (themeAudio) { themeAudio.pause(); themeAudio = null; }
  }
  async function uploadThemeAsset(id, kind, slot, file) {
    const q = new URLSearchParams({ kind });
    if (slot) q.set("slot", slot);
    const reply = await fetch("/api/themes/" + encodeURIComponent(id) + "/asset?" + q, {
      method: "POST",
      headers: { "Content-Type": file.type || "application/octet-stream", ...HEADERS },
      body: file,
    });
    if (!reply.ok) {
      const problem = await reply.json().catch(() => ({}));
      throw new Error(problem.erro || T("themes.uploadFailed"));
    }
  }
  async function listThemes() {
    const reply = await fetch("/api/themes");
    if (!reply.ok) return themesNotice(T("themes.listFailed"), "erro");
    const payload = await reply.json();
    const body = $("themes-list");
    body.replaceChildren();
    if (!payload.themes.length) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = 6; td.className = "empty"; td.textContent = T("themes.empty");
      tr.append(td); body.append(tr); return;
    }
    for (const item of payload.themes) {
      const tr = document.createElement("tr");
      const cell = (text, className) => { const td = document.createElement("td"); td.textContent = text; if (className) td.className = className; tr.append(td); };
      cell(item.name);
      cell(themeWindow(item), "theme-window");
      const force = document.createElement("input");
      force.type = "checkbox"; force.checked = Boolean(item.forced);
      force.onchange = async () => {
        await fetch("/api/themes/" + encodeURIComponent(item.id), {
          method: "PATCH", headers: { "Content-Type": "application/json", ...HEADERS },
          body: JSON.stringify({ forced: force.checked }),
        });
        listThemes();
      };
      const tdForce = document.createElement("td"); tdForce.append(force); tr.append(tdForce);
      const disabled = document.createElement("input");
      disabled.type = "checkbox"; disabled.checked = Boolean(item.disabled);
      disabled.onchange = async () => {
        await fetch("/api/themes/" + encodeURIComponent(item.id), {
          method: "PATCH", headers: { "Content-Type": "application/json", ...HEADERS },
          body: JSON.stringify({ disabled: disabled.checked }),
        });
        listThemes();
      };
      const tdDisabled = document.createElement("td"); tdDisabled.append(disabled); tr.append(tdDisabled);
      cell(String(Object.keys(item.assets || {}).length));
      const td = document.createElement("td");
      const actions = document.createElement("div");
      actions.className = "bar"; actions.style.margin = "0";
      const editButton = document.createElement("button");
      editButton.type = "button"; editButton.className = "action"; editButton.textContent = T("themes.edit");
      editButton.onclick = () => openEditor(item);
      const duplicateButton = document.createElement("button");
      duplicateButton.type = "button"; duplicateButton.className = "action"; duplicateButton.textContent = T("themes.duplicate");
      duplicateButton.onclick = async () => {
        const reply = await fetch("/api/themes/" + encodeURIComponent(item.id) + "/duplicate", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...HEADERS },
          body: JSON.stringify({ name: item.name + " " + T("themes.copySuffix") }),
        });
        if (!reply.ok) {
          const problem = await reply.json().catch(() => ({}));
          return themesNotice(problem.erro || T("themes.duplicateFailed"), "erro");
        }
        themesNotice(T("themes.duplicated"), "ok");
        listThemes();
      };
      const deleteButton = document.createElement("button");
      deleteButton.type = "button"; deleteButton.className = "action danger"; deleteButton.textContent = T("themes.delete");
      deleteButton.onclick = async () => {
        if (!confirm(T("themes.confirmDelete", { name: item.name }))) return;
        await fetch("/api/themes/" + encodeURIComponent(item.id), { method: "DELETE", headers: HEADERS });
        listThemes();
      };
      actions.append(editButton, duplicateButton, deleteButton); td.append(actions); tr.append(td);
      body.append(tr);
    }
  }
  async function saveEditor() {
    const name = $("te-name").value.trim();
    if (!name) return themeEditorNotice(T("themes.nameRequired"), "erro");
    const kind = $("te-bg-kind").value;
    const existente = editingTheme?.theme ?? {};
    let background;
    if (kind === "solid") background = { kind: "solid", color: $("te-color").value };
    else if (kind === "gradient") background = { kind: "gradient", from: $("te-from").value, to: $("te-to").value, angle: Number($("te-angle").value) };
    else if (themeBackgroundFile) background = { kind: "media", mime: themeBackgroundFile.type || "image/*" };
    else if (existente.background?.kind === "media") background = existente.background;
    else return themeEditorNotice(T("themes.imageRequired"), "erro");
    const soundOverrides = {};
    for (const [slot, entrada] of Object.entries(themeSounds)) {
      if (entrada.source) soundOverrides[slot] = entrada.source;
    }
    const advancedCss = $("te-advanced-css").value;
    const advancedMotion = $("te-advanced-motion").value;
    const advancedProfile = $("te-advanced-profile").value;
    const advancedColorway = $("te-advanced-colorway").value;
    const advancedAssets = themeAdvancedAssets.map((asset, index) => {
      const rawMime = String(asset.mime || "").trim().toLowerCase();
      const mime = rawMime === "image/jpg" ? "image/jpeg" : rawMime;
      const rawId = String(asset.id || "");
      const id = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(rawId) ? rawId : newThemeAssetId();
      const entry = {
        id,
        name: String(asset.name || ("imagem-" + (index + 1))).slice(0, 160),
        mime: mime || "image/png",
      };
      const size = Number(asset.size);
      if (Number.isFinite(size) && size >= 0) entry.size = size;
      return entry;
    });
    let advanced;
    if (advancedCss.trim() || advancedProfile || advancedAssets.length || !["none","default"].includes(advancedMotion)) {
      try {
        validateAdvancedCss(advancedCss);
      } catch {
        return themeEditorNotice(T("themes.advancedInvalid"), "erro");
      }
      THEME_ASSET_REF.lastIndex = 0;
      for (const reference of advancedCss.matchAll(THEME_ASSET_REF)) {
        const assetIndex = Number(reference[2]);
        if (!Number.isInteger(assetIndex) || assetIndex < 0 || assetIndex >= advancedAssets.length)
          return themeEditorNotice(T("themes.advancedAssetsInvalid"), "erro");
      }
      advanced = {
        css: advancedCss,
        motion: ADVANCED_MOTIONS.includes(advancedMotion) ? advancedMotion : "none",
      };
      if (advancedProfile) {
        advanced.profile = advancedProfile;
        if (advancedColorway) advanced.colorway = advancedColorway;
      }
      if (advancedAssets.length) advanced.assets = advancedAssets;
    }
    const theme = {
      ...existente,
      background,
      overlay: Number($("te-overlay").value),
      blur: Number($("te-blur").value),
      fit: $("te-fit").value,
      position: $("te-position").value,
      palette: {
        accent: $("te-accent").value,
        ink: $("te-ink").value,
        inkLight: $("te-ink-light").value,
        muted: $("te-muted").value,
        canvas: $("te-canvas").value,
        panel: $("te-panel").value,
        panelSoft: $("te-panel-soft").value,
        danger: $("te-danger").value,
        warning: $("te-warning").value,
        online: $("te-online").value,
        away: $("te-away").value,
        busy: $("te-busy").value,
        offline: $("te-offline").value,
        avatarA: $("te-avatar-a").value,
        avatarB: $("te-avatar-b").value,
        avatarC: $("te-avatar-c").value,
        avatarD: $("te-avatar-d").value,
        bot: $("te-bot").value,
        mention: $("te-mention").value,
        link: $("te-link").value,
        commandPrefix: $("te-command-prefix").value,
        commandName: $("te-command-name").value,
        attachment: $("te-attachment").value,
        preview: $("te-preview").value,
      },
      soundOverrides,
    };
    if (advanced) theme.advanced = advanced;
    else delete theme.advanced;
    const startMs = $("te-start").value ? new Date($("te-start").value).getTime() : null;
    const endMs = $("te-end").value ? new Date($("te-end").value).getTime() : null;
    if (startMs && endMs && endMs <= startMs) {
      return themeEditorNotice(T("themes.windowInvalid"), "erro");
    }
    const body = {
      name,
      startsAt: Number.isFinite(startMs) ? startMs : null,
      endsAt: Number.isFinite(endMs) ? endMs : null,
      forced: $("te-force").checked,
      disabled: $("te-disabled").checked,
      theme,
    };
    const url = editingTheme ? "/api/themes/" + encodeURIComponent(editingTheme.id) : "/api/themes";
    const reply = await fetch(url, {
      method: editingTheme ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json", ...HEADERS },
      body: JSON.stringify(body),
    });
    if (!reply.ok) {
      const problem = await reply.json().catch(() => ({}));
      return themeEditorNotice(problem.erro || T("themes.saveFailed"), "erro");
    }
    const saved = await reply.json();
    const id = editingTheme?.id ?? saved?.theme?.id;
    try {
      if (themeBackgroundFile && id) await uploadThemeAsset(id, "background", null, themeBackgroundFile);
      for (const [slot, entrada] of Object.entries(themeSounds)) {
        if (entrada.file && id) await uploadThemeAsset(id, "sound", slot, entrada.file);
      }
      for (const [index, asset] of themeAdvancedAssets.entries()) {
        if (asset.file && id) await uploadThemeAsset(id, "advanced", String(index), asset.file);
      }
    } catch (error) {
      themeEditorNotice(String(error?.message ?? error), "erro");
      listThemes();
      return;
    }
    const editing = Boolean(editingTheme);
    closeEditor();
    themesNotice(T(editing ? "themes.saved" : "themes.created"), "ok");
    listThemes();
  }
  async function listPacks() {
    const payload = await (await fetch("/api/themes")).json();
    const body = $("packs-list");
    body.replaceChildren();
    if (!payload.packs.length) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = 3; td.className = "empty"; td.textContent = T("themes.emptyPacks");
      tr.append(td); body.append(tr); return;
    }
    for (const item of payload.packs) {
      const tr = document.createElement("tr");
      const name = document.createElement("td"); name.textContent = item.name; tr.append(name);
      const slots = document.createElement("td"); slots.textContent = String(Object.keys(item.slots || {}).length); tr.append(slots);
      const actionsCell = document.createElement("td");
      const actions = document.createElement("div"); actions.className = "bar"; actions.style.margin = "0";
      const slot = document.createElement("select");
      for (const value of SLOTS) {
        const option = document.createElement("option"); option.value = value; option.textContent = T("themes.slot." + value); slot.append(option);
      }
      const sendButton = document.createElement("button"); sendButton.type = "button"; sendButton.className = "action"; sendButton.textContent = T("themes.upload");
      const filePicker = document.createElement("input"); filePicker.type = "file"; filePicker.hidden = true;
      filePicker.accept = "audio/mpeg,audio/ogg,audio/wav,audio/webm,audio/mp4";
      filePicker.onchange = async () => {
        const file = filePicker.files?.[0]; filePicker.value = "";
        if (!file) return;
        const reply = await fetch("/api/themes/packs/" + encodeURIComponent(item.id) + "/asset?slot=" + encodeURIComponent(slot.value), {
          method: "POST", headers: { "Content-Type": file.type || "application/octet-stream", ...HEADERS }, body: file,
        });
        if (!reply.ok) {
          const problem = await reply.json().catch(() => ({}));
          return themesNotice(problem.erro || T("themes.uploadFailed"), "erro");
        }
        themesNotice(T("themes.uploaded"), "ok"); listPacks();
      };
      sendButton.onclick = () => filePicker.click();
      const remove = document.createElement("button"); remove.className = "action danger"; remove.textContent = T("themes.delete");
      remove.onclick = async () => {
        if (!confirm(T("themes.packConfirmDelete", { name: item.name }))) return;
        await fetch("/api/themes/packs/" + encodeURIComponent(item.id), { method: "DELETE", headers: HEADERS });
        listPacks();
      };
      actions.append(slot, sendButton, filePicker, remove); actionsCell.append(actions); tr.append(actionsCell);
      body.append(tr);
    }
  }
  $("theme-new").onclick = () => openEditor(null);
  $("themes-reload").onclick = () => { listThemes(); listPacks(); };
  $("theme-import").onchange = async () => {
    const input = $("theme-import");
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    themesNotice(T("themes.importing"), "");
    try {
      const reply = await fetch("/api/themes/import", {
        method: "POST",
        headers: { "Content-Type": file.type || "application/octet-stream", ...HEADERS },
        body: file,
      });
      if (!reply.ok) {
        const problem = await reply.json().catch(() => ({}));
        return themesNotice(problem.erro || T("themes.importFailed"), "erro");
      }
      themesNotice(T("themes.imported"), "ok");
      listThemes();
    } catch (error) {
      themesNotice(String(error?.message || error) || T("themes.importFailed"), "erro");
    }
  };
  $("te-image-add").onclick = () => $("te-image-file").click();
  $("te-image-file").onchange = () => {
    const input = $("te-image-file");
    const files = Array.from(input.files || []);
    input.value = "";
    let added = 0;
    for (const file of files) {
      if (setThemeImageFile(file, null)) added += 1;
    }
    if (added) {
      themeEditorNotice("", "");
      renderThemeImages();
    }
  };
  $("te-base64-convert").onclick = convertBase64ToImages;
  $("theme-editor-close").onclick = closeEditor;
  $("theme-editor-cancel").onclick = closeEditor;
  $("theme-editor-save").onclick = saveEditor;
  for (const name of ["simple", "advanced"]) {
    const button = $("te-tab-" + name);
    button.onclick = () => setThemeEditorTab(name);
    button.onkeydown = (event) => {
      if (event.key === "Home") {
        event.preventDefault();
        setThemeEditorTab("simple");
        $("te-tab-simple").focus();
      } else if (event.key === "End") {
        event.preventDefault();
        setThemeEditorTab("advanced");
        $("te-tab-advanced").focus();
      } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        const next = name === "simple" ? "advanced" : "simple";
        setThemeEditorTab(next);
        $("te-tab-" + next).focus();
      }
    };
  }
  $("te-advanced-profile").onchange = updateAdvancedColorway;
  $("te-bg-kind").onchange = () => { updateBackgroundGroups(); updateThemePreview(); };
  $("te-wallpaper").onclick = () => $("te-wallpaper-file").click();
  $("te-wallpaper-file").onchange = () => {
    themeBackgroundFile = $("te-wallpaper-file").files?.[0] ?? null;
    $("te-wallpaper-name").textContent = themeBackgroundFile ? themeBackgroundFile.name : "";
    updateThemePreview();
  };
  for (const id of ["te-color","te-from","te-to","te-angle","te-accent","te-ink","te-ink-light","te-muted","te-canvas","te-panel","te-panel-soft","te-danger","te-warning","te-online","te-away","te-busy","te-offline","te-avatar-a","te-avatar-b","te-avatar-c","te-avatar-d","te-bot","te-mention","te-link","te-command-prefix","te-command-name","te-attachment","te-preview","te-overlay","te-blur","te-fit","te-position"])
    $(id).oninput = updateThemePreview;
  $("pack-create").onclick = async () => {
    const name = $("pack-name").value.trim();
    if (!name) return themesNotice(T("themes.nameRequired"), "erro");
    const reply = await fetch("/api/themes/packs", {
      method: "POST", headers: { "Content-Type": "application/json", ...HEADERS }, body: JSON.stringify({ name }),
    });
    if (!reply.ok) {
      const problem = await reply.json().catch(() => ({}));
      return themesNotice(problem.erro || T("themes.packCreateFailed"), "erro");
    }
    $("pack-name").value = "";
    themesNotice(T("themes.packCreated"), "ok");
    listPacks();
  };

  // ---- users
  let users = [];
  let editingUser = null;

  function usersNotice(text, className = "") {
    const noticeBox = $("users-notice");
    noticeBox.textContent = text;
    noticeBox.className = "aviso" + (className ? " " + className : "");
  }

  async function listUsers() {
    try {
      const reply = await fetch("/api/usuarios");
      const payload = await reply.json().catch(() => ({}));
      if (!reply.ok) {
        usersNotice(
          reply.status === 409
            ? T("users.unavailable")
            : translateServerError(payload.erro, payload.codigo) || T("users.listFailed"),
          "erro",
        );
        $("users-list").replaceChildren();
        return;
      }
      usersNotice("");
      users = payload.usuarios ?? [];
      renderUsers();
    } catch (error) {
      usersNotice(error.message, "erro");
    }
  }

  function renderUsers() {
    const body = $("users-list");
    body.replaceChildren();
    if (!users.length) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = 8;
      td.className = "empty";
      td.textContent = T("users.empty");
      tr.append(td);
      body.append(tr);
      return;
    }
    for (const accountUser of users) {
      const tr = document.createElement("tr");
      const cell = (text, className) => {
        const td = document.createElement("td");
        td.textContent = text;
        if (className) td.className = className;
        tr.append(td);
      };
      cell("@" + accountUser.usuario);
      cell(accountUser.exibicao);
      cell(accountUser.email || "—");
      cell(accountUser.dono ? T("users.owner") : accountUser.cargo?.nome || "—");
      cell(accountUser.comSenha ? T("users.yes") : T("users.no"));
      cell(
        accountUser.online ? "●" : "—",
        accountUser.online ? "user-online" : "user-offline",
      );
      cell(
        accountUser.criadaEm
          ? new Date(accountUser.criadaEm).toLocaleDateString(locale())
          : "—",
      );
      const td = document.createElement("td");
      const editButton = document.createElement("button");
      editButton.type = "button";
      editButton.className = "action user-edit";
      editButton.textContent = T("users.edit");
      editButton.onclick = () => openUser(accountUser.id);
      td.append(editButton);
      tr.append(td);
      body.append(tr);
    }
  }

  function openUser(id) {
    const accountUser = users.find((item) => item.id === id);
    if (!accountUser) return;
    editingUser = accountUser;
    $("u-title").textContent = "@" + accountUser.usuario;
    $("u-username").value = accountUser.usuario;
    $("u-display").value = accountUser.exibicao;
    $("u-password").value = "";
    $("u-notice").textContent = "";
    $("u-notice").className = "aviso";
    $("user-editor-background").hidden = false;
    $("u-username").focus();
  }

  function closeUser() {
    editingUser = null;
    $("user-editor-background").hidden = true;
    $("u-password").value = "";
    $("u-notice").textContent = "";
    $("u-notice").className = "aviso";
  }

  async function saveUser() {
    if (!editingUser) return;
    const accountUser = $("u-username").value.trim();
    const displayValue = $("u-display").value.trim();
    const newPassword = $("u-password").value;
    const body = {};
    if (accountUser !== editingUser.usuario) body.usuario = accountUser;
    if (displayValue !== editingUser.exibicao) body.exibicao = displayValue;
    if (newPassword) body.senha = newPassword;
    const noticeBox = $("u-notice");
    if (!Object.keys(body).length) {
      noticeBox.textContent = T("users.nothing");
      noticeBox.className = "aviso erro";
      return;
    }
    let reply;
    try {
      reply = await fetch(
        "/api/usuarios/" + encodeURIComponent(editingUser.id),
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json", ...HEADERS },
          body: JSON.stringify(body),
        },
      );
    } catch (error) {
      noticeBox.textContent = error.message;
      noticeBox.className = "aviso erro";
      return;
    }
    const payload = await reply.json().catch(() => ({}));
    if (!reply.ok) {
      noticeBox.textContent =
        translateServerError(payload.erro, payload.codigo) ||
        payload.erro ||
        T("users.failed");
      noticeBox.className = "aviso erro";
      return;
    }
    closeUser();
    await listUsers();
    usersNotice(T("users.saved"), "ok");
  }

  $("u-save").onclick = saveUser;
  $("u-cancel").onclick = closeUser;
  $("user-editor-close").onclick = closeUser;
  $("user-editor-background").onclick = (event) => {
    if (event.target === $("user-editor-background")) closeUser();
  };
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !$("user-editor-background").hidden) closeUser();
  });

  // ---- bots
  let panelRooms = [];
  let panelBots = [];
  let botsLoaded = false;
  let editingBot = null;
  let botExistingText = {};
  let botExistingVoice = new Set();
  const INTENT_LABELS = {
    MESSAGES: "bots.intentMessages",
    ROOMS: "bots.intentRooms",
    MEMBERS: "bots.intentMembers",
    PRESENCE: "bots.intentPresence",
  };

  function setBotsNotice(text, kind) {
    const box = $("bots-notice");
    box.textContent = text || "";
    box.className = kind ? "aviso " + kind : "aviso";
  }

  function setBotEditorNotice(text, kind) {
    const box = $("bot-editor-notice");
    box.textContent = text || "";
    box.className = kind ? "aviso " + kind : "aviso";
  }

  function syncBotChannelGroup(type) {
    const all = $(type === "text" ? "b-text-all" : "b-voice-all");
    const box = $(type === "text" ? "b-text" : "b-voice");
    box.classList.toggle("is-disabled", all.checked);
    for (const input of box.querySelectorAll("input")) input.disabled = all.checked;
  }

  $("b-text-all").onchange = () => syncBotChannelGroup("text");
  $("b-voice-all").onchange = () => syncBotChannelGroup("voice");

  function channelSwitchRow(room, type, checked) {
    const label = document.createElement("label");
    label.className = "bot-channel-row";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.className = "bot-switch " + (type === "text" ? "b-text-channel" : "b-voice-channel");
    input.value = room.code;
    input.checked = checked;
    const track = document.createElement("span");
    track.className = "bot-switch__track";
    track.setAttribute("aria-hidden", "true");
    const text = document.createElement("span");
    text.className = "bot-channel-row__text";
    const title = document.createElement("strong");
    title.textContent = room.name || room.code;
    const code = document.createElement("small");
    code.textContent = room.code;
    text.append(title, code);
    label.append(input, track, text);
    return label;
  }

  function renderBotChannels() {
    const textBox = $("b-text");
    const voiceBox = $("b-voice");
    textBox.replaceChildren();
    voiceBox.replaceChildren();
    const textRooms = panelRooms.filter((room) => room.tipo === "texto");
    const voiceRooms = panelRooms.filter((room) => room.tipo !== "texto");
    const knownText = new Set(textRooms.map((room) => room.code));
    const knownVoice = new Set(voiceRooms.map((room) => room.code));
    for (const code of Object.keys(botExistingText)) {
      if (code !== "*" && !knownText.has(code)) {
        textRooms.push({ code, name: code, tipo: "texto" });
        knownText.add(code);
      }
    }
    for (const code of botExistingVoice) {
      if (code !== "*" && !knownVoice.has(code)) {
        voiceRooms.push({ code, name: code, tipo: "voz" });
        knownVoice.add(code);
      }
    }
    const textSelected = new Set(Object.keys(botExistingText).filter((code) => code !== "*"));
    const voiceSelected = new Set([...botExistingVoice].filter((code) => code !== "*"));
    if (!textRooms.length) {
      const empty = document.createElement("div");
      empty.className = "bot-empty";
      empty.textContent = T("bots.noChannels");
      textBox.append(empty);
    } else {
      for (const room of textRooms) textBox.append(channelSwitchRow(room, "text", textSelected.has(room.code)));
    }
    if (!voiceRooms.length) {
      const empty = document.createElement("div");
      empty.className = "bot-empty";
      empty.textContent = T("bots.noChannels");
      voiceBox.append(empty);
    } else {
      for (const room of voiceRooms) voiceBox.append(channelSwitchRow(room, "voice", voiceSelected.has(room.code)));
    }
    syncBotChannelGroup("text");
    syncBotChannelGroup("voice");
  }

  function openBotEditor(bot = null) {
    editingBot = bot;
    botExistingText = {};
    for (const channel of bot?.canaisTexto ?? []) botExistingText[channel.code] = channel;
    botExistingVoice = new Set(bot?.canaisVoz ?? []);
    const editing = Boolean(bot);
    $("bot-editor-title").dataset.i18n = editing ? "bots.editBot" : "bots.newBot";
    $("bot-editor-title").textContent = T(editing ? "bots.editBot" : "bots.newBot");
    $("b-save").dataset.i18n = editing ? "bots.save" : "bots.create";
    $("b-save").textContent = T(editing ? "bots.save" : "bots.create");
    $("b-name").value = bot?.nome ?? "";
    $("b-display").value = bot?.exibicao ?? "";
    $("b-username").value = bot?.usuario ?? "";
    $("b-prefix").value = bot?.prefix ?? "";
    const intents = new Set(bot?.intents ?? ["MESSAGES", "ROOMS"]);
    for (const input of document.querySelectorAll(".b-intent")) input.checked = intents.has(input.value);
    $("b-text-all").checked = Boolean(botExistingText["*"]);
    $("b-voice-all").checked = botExistingVoice.has("*");
    setBotEditorNotice("");
    renderBotChannels();
    $("bot-editor-background").hidden = false;
    $("b-name").focus();
  }

  function closeBotEditor() {
    $("bot-editor-background").hidden = true;
    editingBot = null;
  }

  function botFormBody() {
    const intents = [...document.querySelectorAll(".b-intent:checked")].map((input) => input.value);
    const prefixValue = $("b-prefix").value.trim();
    const prefixUnchanged = prefixValue === String(editingBot?.prefix ?? "");
    const textAll = $("b-text-all").checked;
    const textCodes = textAll
      ? ["*"]
      : [...document.querySelectorAll(".b-text-channel:checked")].map((input) => input.value);
    const canaisTexto = textCodes.map((code) => {
      const existing = botExistingText[code];
      return {
        code,
        escutar: existing?.escutar ?? true,
        falar: existing?.falar ?? true,
        prefix: existing && prefixUnchanged ? (existing.prefix ?? null) : (prefixValue || null),
      };
    });
    const voiceAll = $("b-voice-all").checked;
    const canaisVoz = voiceAll
      ? ["*"]
      : [...document.querySelectorAll(".b-voice-channel:checked")].map((input) => input.value);
    return {
      nome: $("b-name").value,
      exibicao: $("b-display").value,
      usuario: $("b-username").value,
      prefix: $("b-prefix").value,
      intents,
      canaisTexto,
      canaisVoz,
    };
  }

  function chipRow(items, className) {
    const row = document.createElement("div");
    row.className = "bot-chip-row";
    if (!items.length) {
      const empty = document.createElement("span");
      empty.className = "bot-muted";
      empty.textContent = "—";
      row.append(empty);
      return row;
    }
    for (const item of items) {
      const chip = document.createElement("span");
      chip.className = "bot-chip" + (className ? " " + className : "");
      if (typeof item === "string") {
        chip.textContent = item;
      } else {
        chip.textContent = item.text;
        if (item.all) chip.classList.add("bot-chip--all");
        if (item.title) chip.title = item.title;
      }
      row.append(chip);
    }
    return row;
  }

  async function listBots() {
    const response = await fetch("/api/bots");
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      setBotsNotice(translateServerError(body.erro, body.codigo) || T("bots.listFailed"), "erro");
      return;
    }
    setBotsNotice("");
    panelBots = body.bots || [];
    panelRooms = body.salas || [];
    botsLoaded = true;
    const tableBody = $("bots-list");
    tableBody.replaceChildren();
    if (!panelBots.length) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = 6;
      td.className = "empty";
      td.textContent = T("bots.empty");
      tr.append(td);
      tableBody.append(tr);
      return;
    }
    const botCell = (bot) => {
      const td = document.createElement("td");
      const box = document.createElement("div");
      box.className = "bot-cell";
      const labelInput = document.createElement("label");
      labelInput.className = "bot-avatar";
      labelInput.title = T("bots.changeAvatar");
      labelInput.setAttribute("aria-label", T("bots.changeAvatar"));
      labelInput.tabIndex = 0;
      if (bot.avatar) {
        const image = document.createElement("img");
        image.src = bot.avatar;
        image.alt = "";
        labelInput.append(image);
      } else {
        const initial = document.createElement("span");
        initial.textContent = (bot.exibicao || bot.usuario || "?").slice(0, 1).toUpperCase();
        labelInput.append(initial);
      }
      const pencil = document.createElement("span");
      pencil.className = "bot-avatar-edit";
      pencil.textContent = "✎";
      labelInput.append(pencil);
      const fileInput = document.createElement("input");
      fileInput.type = "file";
      fileInput.accept = "image/png,image/jpeg,image/gif,image/webp";
      fileInput.hidden = true;
      fileInput.onchange = async () => {
        const file = fileInput.files?.[0];
        fileInput.value = "";
        if (!file) return;
        const reply = await fetch("/api/bots/" + bot.id + "/avatar", {
          method: "POST",
          headers: { "Content-Type": file.type, ...HEADERS },
          body: file,
        });
        const data = await reply.json().catch(() => ({}));
        if (!reply.ok) {
          setBotsNotice(translateServerError(data.erro, data.codigo) || T("bots.avatarFailed"), "erro");
          return;
        }
        listBots();
      };
      labelInput.append(fileInput);
      labelInput.onkeydown = (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          fileInput.click();
        }
      };
      const copy = document.createElement("div");
      copy.className = "bot-cell__copy";
      const displayName = document.createElement("span");
      displayName.className = "bot-name";
      displayName.textContent = bot.exibicao;
      if (bot.nome) displayName.title = bot.nome;
      const handle = document.createElement("span");
      handle.className = "bot-handle";
      handle.textContent = "@" + bot.usuario;
      copy.append(displayName, handle);
      if (bot.desativadoEm) {
        const badge = document.createElement("span");
        badge.className = "bot-badge";
        badge.textContent = T("bots.inactive");
        copy.append(badge);
      }
      box.append(labelInput, copy);
      td.append(box);
      return td;
    };
    for (const bot of panelBots) {
      const tr = document.createElement("tr");
      if (bot.desativadoEm) tr.className = "bot-row--off";
      tr.append(botCell(bot));

      const textItems = (bot.canaisTexto ?? []).map((channel) => {
        const label = (channel.code === "*" ? T("bots.all") : channel.code)
          + (channel.escutar ? "" : T("bots.speakOnly"))
          + (channel.falar ? "" : T("bots.listenOnly"))
          + (channel.prefix ? " " + channel.prefix : "");
        return { text: label, all: channel.code === "*" };
      });
      const textTd = document.createElement("td");
      textTd.append(chipRow(textItems));
      tr.append(textTd);

      const voiceItems = (bot.canaisVoz ?? []).map((code) => ({ text: code === "*" ? T("bots.all") : code, all: code === "*" }));
      const voiceTd = document.createElement("td");
      voiceTd.append(chipRow(voiceItems));
      tr.append(voiceTd);

      const intentItems = (bot.intents ?? []).map((intent) => T(INTENT_LABELS[intent] || intent));
      const intentTd = document.createElement("td");
      intentTd.append(chipRow(intentItems, "bot-chip--intent"));
      tr.append(intentTd);

      const lastUseTd = document.createElement("td");
      lastUseTd.className = "bot-muted";
      lastUseTd.textContent = bot.ultimoUsoEm ? new Date(bot.ultimoUsoEm).toLocaleString(locale()) : T("bots.never");
      tr.append(lastUseTd);

      const actionsTd = document.createElement("td");
      const actions = document.createElement("div");
      actions.className = "bot-actions";
      const editButton = document.createElement("button");
      editButton.type = "button";
      editButton.className = "action bot-edit";
      editButton.textContent = T("bots.edit");
      editButton.onclick = () => openBotEditor(bot);
      actions.append(editButton);
      const menu = document.createElement("details");
      menu.className = "bot-menu";
      const summary = document.createElement("summary");
      summary.title = T("bots.more");
      summary.setAttribute("aria-label", T("bots.more"));
      summary.textContent = "⋯";
      const menuList = document.createElement("div");
      menuList.className = "bot-menu__list";
      const addAction = (text, danger, handler) => {
        const item = document.createElement("button");
        item.type = "button";
        item.className = "bot-menu__item" + (danger ? " danger" : "");
        item.textContent = text;
        item.onclick = async () => {
          menu.removeAttribute("open");
          await handler();
        };
        menuList.append(item);
      };
      addAction(T("bots.rotate"), false, async () => {
        if (!confirm(T("bots.rotateConfirm", { usuario: bot.usuario }))) return;
        const reply = await fetch("/api/bots/" + bot.id + "/token", { method: "POST", headers: HEADERS });
        const data = await reply.json().catch(() => ({}));
        if (!reply.ok) return showToken(translateServerError(data.erro, data.codigo) || T("bots.failed"), null);
        showToken(T("bots.tokenNew", { usuario: bot.usuario }), data.token);
        listBots();
      });
      addAction(bot.webhook ? T("bots.webhook") : T("bots.createWebhook"), false, async () => {
        if (bot.webhook && !confirm(T("bots.webhookConfirm", { usuario: bot.usuario }))) return;
        const reply = await fetch("/api/bots/" + bot.id + "/webhook", { method: "POST", headers: HEADERS });
        const data = await reply.json().catch(() => ({}));
        if (!reply.ok) return showToken(translateServerError(data.erro, data.codigo) || T("bots.failed"), null);
        showWebhook(data);
        listBots();
      });
      if (bot.webhook) addAction(T("bots.removeWebhook"), true, async () => {
        if (!confirm(T("bots.removeWebhookConfirm", { usuario: bot.usuario }))) return;
        await fetch("/api/bots/" + bot.id + "/webhook", { method: "DELETE", headers: HEADERS });
        listBots();
      });
      addAction(T("bots.revoke"), true, async () => {
        if (!confirm(T("bots.revokeConfirm", { usuario: bot.usuario }))) return;
        await fetch("/api/bots/" + bot.id + "/token", { method: "DELETE", headers: HEADERS });
        listBots();
      });
      addAction(bot.desativadoEm ? T("bots.activate") : T("bots.deactivate"), false, async () => {
        await fetch("/api/bots/" + bot.id + "/" + (bot.desativadoEm ? "ativar" : "desativar"), { method: "POST", headers: HEADERS });
        listBots();
      });
      addAction(T("bots.delete"), true, async () => {
        if (!confirm(T("bots.deleteConfirm", { usuario: bot.usuario }))) return;
        await fetch("/api/bots/" + bot.id, { method: "DELETE", headers: HEADERS });
        listBots();
      });
      menu.append(summary, menuList);
      actions.append(menu);
      actionsTd.append(actions);
      tr.append(actionsTd);
      tableBody.append(tr);
    }
  }

  function showToken(titleText, token) {
    const box = $("b-output");
    box.replaceChildren();
    box.hidden = false;
    box.className = "bot-output " + (token ? "ok" : "erro");
    const titleElement = document.createElement("div");
    titleElement.className = "bot-output__title";
    titleElement.textContent = titleText;
    box.append(titleElement);
    if (!token) return;
    const codeElement = document.createElement("code");
    codeElement.textContent = token;
    const copyButton = document.createElement("button");
    copyButton.type = "button";
    copyButton.className = "action";
    copyButton.textContent = T("bots.copy");
    copyButton.onclick = () => navigator.clipboard.writeText(token).then(() => {
      copyButton.textContent = T("bots.copied");
      setTimeout(() => { copyButton.textContent = T("bots.copy"); }, 1500);
    });
    box.append(codeElement, copyButton);
  }

  /** The webhook is a URL with a secret: show it once and explain how to use it. */
  function showWebhook({ caminho: webhookPath }) {
    const box = $("b-output");
    showToken(
      T("bots.webhookCreated"),
      location.origin + webhookPath + "?canal=PATIO",
    );
    const hint = document.createElement("div");
    hint.className = "bot-output__hint";
    hint.textContent = T("bots.webhookHint");
    box.append(hint);
  }

  $("bots-new").onclick = async () => {
    if (!botsLoaded) await listBots();
    openBotEditor(null);
  };
  $("bot-editor-close").onclick = closeBotEditor;
  $("b-cancel").onclick = closeBotEditor;
  $("bot-editor-background").onclick = (event) => {
    if (event.target === $("bot-editor-background")) closeBotEditor();
  };
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !$("bot-editor-background").hidden) closeBotEditor();
  });
  document.addEventListener("click", (event) => {
    for (const menu of document.querySelectorAll(".bot-menu[open]")) {
      if (!menu.contains(event.target)) menu.removeAttribute("open");
    }
  });
  $("b-save").onclick = async () => {
    const editing = Boolean(editingBot);
    const button = $("b-save");
    button.disabled = true;
    try {
      const reply = await fetch(editing ? "/api/bots/" + editingBot.id : "/api/bots", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json", ...HEADERS },
        body: JSON.stringify(botFormBody()),
      });
      const data = await reply.json().catch(() => ({}));
      if (!reply.ok) {
        setBotEditorNotice(translateServerError(data.erro, data.codigo) || T(editing ? "bots.saveFailed" : "bots.createFailed"), "erro");
        return;
      }
      closeBotEditor();
      if (editing) {
        await listBots();
        setBotsNotice(T("bots.updated"), "ok");
      } else {
        showToken(T("bots.created"), data.token);
        await listBots();
      }
    } catch {
      setBotEditorNotice(T(editing ? "bots.saveFailed" : "bots.createFailed"), "erro");
    } finally {
      button.disabled = false;
    }
  };

  // ---- server identity
  let serverIdentity = { name: "", icon: null };
  function identityInitials(value) {
    const parts = String(value || "Vértice")
      .replace(/^https?:\\/\\//i, "")
      .replace(/^www\\./i, "")
      .split(/[\\s._-]+/)
      .filter(Boolean);
    if (!parts.length) return "V";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  function setIdentityStatus(text, kind) {
    const status = $("identity-status");
    status.textContent = text;
    status.className = kind ? "aviso " + kind : "aviso";
  }
  function renderIdentity({ syncName = true } = {}) {
    const name = String(serverIdentity?.name ?? "");
    const icon = serverIdentity?.icon;
    if (syncName) $("identity-name").value = name;
    const image = $("identity-icon");
    const initials = $("identity-initials");
    if (icon) {
      image.src = icon;
      image.hidden = false;
      initials.hidden = true;
    } else {
      image.removeAttribute("src");
      image.hidden = true;
      initials.hidden = false;
      initials.textContent = identityInitials(name);
    }
    const avatar = $("identity-avatar");
    avatar.title = T("identity.pickImage");
    avatar.setAttribute("aria-label", T("identity.pickImage"));
    $("identity-remove").disabled = !icon;
  }
  async function imageForIcon(file) {
    // The rail draws 48px; a 256px square is plenty and keeps the upload small.
    if (file.type === "image/gif") return file;
    try {
      const bitmap = await createImageBitmap(file);
      const size = 256;
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const context = canvas.getContext("2d");
      const scale = Math.max(size / bitmap.width, size / bitmap.height);
      const width = bitmap.width * scale;
      const height = bitmap.height * scale;
      context.drawImage(bitmap, (size - width) / 2, (size - height) / 2, width, height);
      bitmap.close?.();
      const blob = await new Promise((resolve) =>
        canvas.toBlob(resolve, "image/webp", 0.9),
      );
      return blob ?? file;
    } catch {
      return file;
    }
  }
  async function saveIdentityName() {
    const name = $("identity-name").value.trim();
    $("identity-save").disabled = true;
    try {
      const response = await fetch("/api/server/identity", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...HEADERS },
        body: JSON.stringify({ name }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setIdentityStatus(
          translateServerError(data.erro, data.codigo) || T("identity.failed"),
          "erro",
        );
        return;
      }
      serverIdentity = data;
      renderIdentity();
      setIdentityStatus(T("identity.saved"), "ok");
    } catch {
      setIdentityStatus(T("identity.failed"), "erro");
    } finally {
      $("identity-save").disabled = false;
    }
  }
  async function uploadIdentityIcon(file) {
    if (!file) return;
    const prepared = await imageForIcon(file);
    setIdentityStatus(T("identity.uploading"));
    try {
      const response = await fetch("/api/server/identity/icon", {
        method: "POST",
        headers: { "Content-Type": prepared.type || file.type, ...HEADERS },
        body: prepared,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setIdentityStatus(
          translateServerError(data.erro, data.codigo) || T("identity.imageFailed"),
          "erro",
        );
        return;
      }
      serverIdentity = data;
      renderIdentity({ syncName: false });
      setIdentityStatus(T("identity.imageSaved"), "ok");
    } catch {
      setIdentityStatus(T("identity.imageFailed"), "erro");
    }
  }
  async function removeIdentityIcon() {
    if (!serverIdentity?.icon) return;
    if (!confirm(T("identity.removeConfirm"))) return;
    try {
      const response = await fetch("/api/server/identity/icon", {
        method: "DELETE",
        headers: HEADERS,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setIdentityStatus(
          translateServerError(data.erro, data.codigo) || T("identity.imageFailed"),
          "erro",
        );
        return;
      }
      serverIdentity = data;
      renderIdentity({ syncName: false });
      setIdentityStatus(T("identity.imageRemoved"), "ok");
    } catch {
      setIdentityStatus(T("identity.imageFailed"), "erro");
    }
  }
  $("identity-save").onclick = saveIdentityName;
  $("identity-remove").onclick = removeIdentityIcon;
  $("identity-avatar").onkeydown = (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      $("identity-file").click();
    }
  };
  $("identity-file").onchange = async () => {
    const file = $("identity-file").files?.[0];
    $("identity-file").value = "";
    if (file) await uploadIdentityIcon(file);
  };
  $("identity-icon").onerror = () => {
    $("identity-icon").hidden = true;
    $("identity-initials").hidden = false;
  };

  // ---- server update
  let serverInfo = null;
  let serverPoll = null;
  function setServerStatus(text, kind) {
    const status = $("server-update-status");
    status.textContent = text;
    status.className = kind ? "aviso " + kind : "aviso";
  }
  function renderUpdateAvailability(atualizacao) {
    const badge = $("server-update-available");
    if (!atualizacao?.habilitada) {
      badge.hidden = true;
      badge.textContent = "";
      return;
    }
    badge.hidden = false;
    if (atualizacao.disponivel === true) {
      badge.className = "aviso ok";
      badge.textContent = atualizacao.versaoDisponivel
        ? T("serverUpdate.availableVersion", { versao: atualizacao.versaoDisponivel })
        : T("serverUpdate.available");
    } else if (atualizacao.disponivel === false) {
      badge.className = "aviso";
      badge.textContent = T("serverUpdate.upToDate");
    } else {
      badge.className = "aviso";
      badge.textContent = T("serverUpdate.checkUnavailable");
    }
  }
  async function loadServer() {
    try {
      const response = await fetch("/api/server");
      if (!response.ok) throw new Error("server");
      serverInfo = await response.json();
      serverIdentity = serverInfo.identidade ?? { name: "", icon: null };
      renderIdentity();
      $("server-version").textContent = serverInfo.versao || "?";
      const enabled = Boolean(serverInfo.atualizacao?.habilitada);
      $("server-update").disabled = !enabled;
      renderUpdateAvailability(serverInfo.atualizacao);
      if (!enabled) setServerStatus(T("serverUpdate.disabled"));
      else if (!serverPoll) setServerStatus("");
      const activeRooms = Number(serverInfo.salasAtivas) || 0;
      $("server-rooms").textContent = activeRooms > 0 ? T("serverUpdate.rooms", { count: activeRooms }) : "";
      $("server-rooms").className = activeRooms > 0 ? "aviso erro" : "aviso";
    } catch {
      setServerStatus(T("serverUpdate.unreachable"), "erro");
    }
  }
  async function requestServerUpdate() {
    if (!confirm(T("serverUpdate.confirm"))) return;
    $("server-update").disabled = true;
    setServerStatus(T("serverUpdate.waiting"));
    try {
      const response = await fetch("/api/server/update", { method: "POST", headers: HEADERS });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        $("server-update").disabled = false;
        setServerStatus(translateServerError(data.erro, data.codigo) || T("serverUpdate.unreachable"), "erro");
        return;
      }
      const before = serverInfo;
      setServerStatus(T("serverUpdate.requested"), "ok");
      let attempts = 0;
      if (serverPoll) clearInterval(serverPoll);
      serverPoll = setInterval(async () => {
        attempts += 1;
        try {
          const poll = await fetch("/api/server");
          if (!poll.ok) throw new Error("server");
          const info = await poll.json();
          const restarted = Boolean(before?.iniciadoEm) && info.iniciadoEm !== before.iniciadoEm;
          const changed = Boolean(before?.versao) && info.versao !== before.versao;
          if (restarted || changed) {
            clearInterval(serverPoll);
            serverPoll = null;
            serverInfo = info;
            $("server-version").textContent = info.versao || "?";
            $("server-rooms").textContent = "";
            $("server-update").disabled = !info.atualizacao?.habilitada;
            renderUpdateAvailability(info.atualizacao);
            setServerStatus(T("serverUpdate.updated", { versao: info.versao }), "ok");
            load();
            return;
          }
        } catch {
          // The container is down while Watchtower replaces it.
        }
        if (attempts >= 150) {
          clearInterval(serverPoll);
          serverPoll = null;
          $("server-update").disabled = false;
          setServerStatus(T("serverUpdate.timeout"), "erro");
        }
      }, 2000);
    } catch {
      $("server-update").disabled = false;
      setServerStatus(T("serverUpdate.unreachable"), "erro");
    }
  }
  $("server-update").onclick = requestServerUpdate;
  setInterval(() => {
    if (!serverPoll && !$("server-tab").hidden) loadServer();
  }, 60_000);

  function reloadAll() {
    load();
    listThemes();
    listPacks();
    if (!$("users-tab").hidden) listUsers();
    if (!$("server-tab").hidden) loadServer();
    listBots();
  }

  updateThemePreview();

})();
</script>
</body>
</html>`;
