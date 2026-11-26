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
  .bot-name { min-width:0; overflow:hidden; text-overflow:ellipsis; }
  fieldset { border:1px solid var(--line); border-radius:10px; padding:14px; } legend { padding:0 6px; color:var(--lime); }
  fieldset label { display:inline-flex; flex-direction:column; gap:4px; margin:0 12px 10px 0; font-size:12px; color:var(--muted); }
  #notice { min-height:20px; margin-top:8px; } #notice.erro { color:var(--erro); } #notice.ok { color:var(--lime); }
  .aviso { min-height:20px; margin:8px 0; } .aviso.erro { color:var(--erro); } .aviso.ok { color:var(--lime); }
  .user-online { color:var(--lime); } .user-offline { color:var(--muted); }
  #f-version { width:130px; }
  .drop-zone { margin:8px 0 12px; padding:22px 16px; border:1.5px dashed var(--line); border-radius:12px; background:rgba(255,255,255,.015); color:var(--muted); text-align:center; cursor:pointer; transition:border-color .15s ease, background .15s ease, color .15s ease; }
  .drop-zone strong { display:block; margin-bottom:4px; color:var(--ink); font-size:14px; }
  .drop-zone.dragging { border-color:var(--lime); background:rgba(199,242,119,.07); color:var(--ink); }
  .drop-zone:focus-visible { outline:2px solid rgba(199,242,119,.55); outline-offset:2px; }
  .queue { display:flex; flex-direction:column; gap:8px; margin:0 0 12px; }
  .queue-item { display:grid; grid-template-columns:minmax(0,1.6fr) 120px minmax(110px,1fr) 94px 30px; gap:8px; align-items:center; padding:9px 10px; border:1px solid var(--line); border-radius:9px; background:var(--panel); }
  .queue-item.ok { border-color:rgba(199,242,119,.34); }
  .queue-item.erro { border-color:rgba(239,128,107,.42); }
  .queue-name { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .queue-name small { display:block; color:var(--muted); font-size:11px; }
  .queue-item label { display:flex; flex-direction:column; gap:3px; margin:0; font-size:11px; }
  .queue-item select, .queue-item input { width:100%; padding:4px 6px; font-size:12px; }
  .queue-status { font-size:11px; color:var(--muted); }
  .queue-status.ok { color:var(--lime); } .queue-status.erro { color:var(--erro); }
  .queue-progress { grid-column:1 / -1; width:100%; height:5px; margin:0; }
  .queue-remove { padding:2px 6px; border:1px solid var(--line); border-radius:6px; background:none; color:var(--muted); cursor:pointer; }
  .queue-remove:hover { border-color:var(--erro); color:var(--erro); }
  .queue-remove:disabled { opacity:.35; cursor:default; }
  #queue-count { color:var(--muted); font-size:12px; }
  @media (max-width: 720px) {
    .queue-item { grid-template-columns:1fr 1fr; }
    .queue-name { grid-column:1 / -1; }
    .queue-status { grid-column:1 / 2; }
  }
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
  .theme-editor { display:flex; flex-direction:column; width:min(100%, 980px); max-height:92vh; border:1px solid var(--line); border-radius:16px; background:var(--panel); color:var(--ink-panel); box-shadow:0 30px 100px rgba(0,0,0,.55); overflow:hidden; }
  .theme-editor__header { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; padding:18px 20px 14px; border-bottom:1px solid var(--line); background:linear-gradient(180deg,var(--panel-soft),var(--panel)); }
  .theme-editor__header h2 { margin:4px 0 0; font-size:20px; }
  .theme-editor__close { width:32px; height:32px; border:1px solid var(--line); border-radius:8px; color:var(--muted); background:transparent; font-size:18px; cursor:pointer; }
  .theme-editor__close:hover { color:var(--ink-panel); border-color:var(--lime); }
  .theme-editor__body { display:grid; grid-template-columns:minmax(260px,.9fr) minmax(360px,1.1fr); gap:18px; min-height:0; padding:18px; overflow-y:auto; }
  .theme-editor__preview-col { position:sticky; top:0; align-self:start; }
  .theme-editor__fields { display:flex; flex-direction:column; gap:12px; min-width:0; }
  .theme-group { margin:0; padding:12px; border:1px solid var(--line); border-radius:10px; background:color-mix(in srgb,var(--panel-soft) 70%,transparent); }
  .theme-group legend { padding:0 6px; color:var(--lime-text); font-size:11px; font-weight:700; }
  .theme-group label { display:flex; flex-direction:column; gap:4px; margin:0 0 8px; color:var(--muted); font-size:11px; }
  .theme-group input:not([type="checkbox"]):not([type="color"]):not([type="range"]), .theme-group select { width:100%; padding:7px 8px; border:1px solid var(--line); border-radius:7px; color:var(--ink-field); background:var(--field); font:inherit; }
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
  @media (max-width: 760px) { .theme-editor__body { grid-template-columns:1fr; } .theme-editor__preview-col { position:static; } .theme-sound { grid-template-columns:1fr 1fr; } .theme-sound__value { grid-column:1 / -1; } }
</style>
</head>
<body data-admin-build="2026-11-25-live1">
<header>
  <h1><span>Vértice</span> · <span data-i18n="brand">painel</span></h1>
  <nav>
    <button id="tab-logs" class="active" data-i18n="tabs.logs">Logs</button>
    <button id="tab-installers" data-i18n="tabs.installers">Instaladores</button>
    <button id="tab-users" data-i18n="tabs.users">Usuários</button>
    <button id="tab-bots" data-i18n="tabs.bots">Bots</button>
    <button id="tab-themes" data-i18n="tabs.themes">Temas</button>
    <button id="tab-network" data-i18n="tabs.network">Rede</button>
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
  <section id="installers-tab" hidden>
    <table>
      <thead><tr>
        <th data-i18n="installers.system">Sistema</th>
        <th data-i18n="installers.label">Rótulo</th>
        <th data-i18n="installers.version">Versão</th>
        <th data-i18n="installers.file">Arquivo</th>
        <th data-i18n="installers.size">Tamanho</th>
        <th>SHA-256</th>
        <th data-i18n="installers.uploaded">Enviado</th>
        <th></th>
      </tr></thead>
      <tbody id="list"></tbody>
    </table>
    <fieldset>
      <legend data-i18n="installers.sendTitle">Enviar instaladores</legend>
      <label><span data-i18n="installers.versionForAll">Versão para todos os arquivos</span> <input id="f-version" placeholder="1.4.3" inputmode="text"></label>
      <div id="drop-zone" class="drop-zone" role="button" tabindex="0">
        <strong data-i18n="installers.dropTitle">Arraste os instaladores aqui</strong>
        <span data-i18n="installers.dropHint">ou clique para selecionar vários</span>
        <input id="f-file" type="file" multiple hidden>
      </div>
      <div id="queue" class="queue"></div>
      <div class="bar">
        <button class="action" id="send" data-i18n="installers.send">Enviar</button>
        <button class="action" id="clear-queue" data-i18n="installers.clearQueue">Limpar fila</button>
        <span id="queue-count"></span>
      </div>
      <div id="notice"></div>
      <div style="color:var(--muted);font-size:12px" data-i18n="installers.sendHint">Enviar com o mesmo sistema e rótulo substitui o arquivo anterior. Quem baixa recebe o link por /baixar/… no servidor principal.</div>
      <div style="color:var(--muted);font-size:12px;margin-top:6px" data-i18n="installers.updateHint">O AppImage/.deb (Linux), o .exe (Windows) e o .apk (Android) enviados aqui também alimentam a atualização automática e o download pelo site. No Linux, envie o AppImage e o .deb com rótulos diferentes. No Windows, envie também o .blockmap. No Android, envie o .apk com a mesma versão do app.</div>
    </fieldset>
  </section>
  <section id="themes-tab" hidden>
    <p style="color:var(--muted);font-size:12px;margin-top:0" data-i18n="themes.intro">Temas de evento publicados pelo servidor. Eles aparecem na Lojinha dos clientes; marcar “forçar” aplica o tema ao entrar.</p>
    <div class="bar">
      <button class="action" type="button" id="theme-new" data-i18n="themes.newTheme">Novo tema</button>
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

          <div class="theme-editor__fields">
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
    <fieldset id="user-editor" hidden>
      <legend><span data-i18n="users.editTitle">Editar usuário</span> <span id="u-title" style="color:var(--lime)"></span></legend>
      <label><span data-i18n="users.login">Login</span> <input id="u-username" size="22" autocomplete="off"></label>
      <label><span data-i18n="users.display">Nome de exibição</span> <input id="u-display" size="22"></label>
      <label><span data-i18n="users.newPassword">Nova senha (deixe em branco para manter)</span> <input id="u-password" type="password" size="22" autocomplete="new-password"></label>
      <div style="color:var(--muted);font-size:12px;margin:-4px 0 10px" data-i18n="users.passwordHint">Ao definir uma nova senha, as sessões abertas desta conta serão encerradas.</div>
      <div class="bar">
        <button class="action" id="u-save" data-i18n="users.save">Salvar</button>
        <button class="action" id="u-cancel" data-i18n="users.cancel">Cancelar</button>
        <span id="u-notice" class="aviso"></span>
      </div>
    </fieldset>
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
    <p style="color:var(--muted);font-size:12px;margin-top:0" data-i18n="bots.intro">Um bot é um programa seu (o SDK @vertice/bot-sdk cuida do gateway). Ele não é uma conta: não entra na gestão de membros, não recebe cargo e só vê os canais marcados aqui. O token aparece uma vez; quem perdeu, gira de novo.</p>
    <div id="bots-notice" style="min-height:18px;margin-bottom:8px"></div>
    <p style="margin:0 0 10px;font-size:12px">
      <span data-i18n="bots.contract">Contrato para o SDK:</span>
      <a href="/api/bots/docs" target="_blank" rel="noopener" style="color:var(--lime)" data-i18n="bots.reference">referência</a> ·
      <a href="/api/bots/openapi.json" download style="color:var(--lime)">openapi.json</a> ·
      <a href="/api/bots/asyncapi.json" download style="color:var(--lime)">asyncapi.json</a>
    </p>
    <table>
      <thead><tr>
        <th data-i18n="bots.bot">Bot</th>
        <th data-i18n="bots.login">Login</th>
        <th data-i18n="bots.text">Texto</th>
        <th data-i18n="bots.voice">Voz</th>
        <th>Intents</th>
        <th data-i18n="bots.lastUse">Último uso</th>
        <th></th>
      </tr></thead>
      <tbody id="bots-list"></tbody>
    </table>
    <fieldset>
      <legend data-i18n="bots.newBot">Novo bot</legend>
      <label><span data-i18n="bots.name">Nome</span> <input id="b-name" size="18" placeholder="Música" data-i18n-placeholder="bots.namePlaceholder"></label>
      <label><span data-i18n="bots.display">Exibição</span> <input id="b-display" size="14" placeholder="(o nome)" data-i18n-placeholder="bots.displayPlaceholder"></label>
      <label><span data-i18n="bots.login">Login</span> <input id="b-username" size="14" placeholder="(do nome)" data-i18n-placeholder="bots.loginPlaceholder"></label>
      <label><span data-i18n="bots.prefix">Prefixo</span> <input id="b-prefix" size="4" placeholder="!"></label>
      <div style="margin-bottom:10px">
        <span style="color:var(--muted);font-size:12px">Intents:</span>
        <label style="flex-direction:row;align-items:center;gap:4px"><input type="checkbox" class="b-intent" value="MESSAGES" checked> <span data-i18n="bots.intentMessages">mensagens</span></label>
        <label style="flex-direction:row;align-items:center;gap:4px"><input type="checkbox" class="b-intent" value="ROOMS" checked> <span data-i18n="bots.intentRooms">salas</span></label>
        <label style="flex-direction:row;align-items:center;gap:4px"><input type="checkbox" class="b-intent" value="MEMBERS"> <span data-i18n="bots.intentMembers">membros</span></label>
        <label style="flex-direction:row;align-items:center;gap:4px"><input type="checkbox" class="b-intent" value="PRESENCE"> <span data-i18n="bots.intentPresence">presença</span></label>
      </div>
      <div><span style="color:var(--muted);font-size:12px" data-i18n="bots.textChannels">Canais de texto:</span> <span id="b-text" style="font-size:12px"></span></div>
      <div style="margin-top:4px"><label style="flex-direction:row;align-items:center;gap:4px;color:var(--lime);font-size:12px"><input type="checkbox" id="b-text-all"> <span data-i18n="bots.allText">todos os canais de texto (inclusive os criados depois)</span></label></div>
      <div style="margin-top:6px"><span style="color:var(--muted);font-size:12px" data-i18n="bots.voiceChannels">Canais de voz:</span> <span id="b-voice" style="font-size:12px"></span></div>
      <div style="margin-top:4px"><label style="flex-direction:row;align-items:center;gap:4px;color:var(--lime);font-size:12px"><input type="checkbox" id="b-voice-all"> <span data-i18n="bots.allVoice">todos os canais de voz (inclusive os criados depois)</span></label></div>
      <div style="margin-top:12px"><button class="action" id="b-create" data-i18n="bots.create">Criar bot</button></div>
      <div id="b-output" style="margin-top:10px"></div>
    </fieldset>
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
      "tabs.installers": "Instaladores",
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
      "network.empty": "Nenhum IP ou tag bannedEntry.",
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
      "installers.system": "Sistema",
      "installers.label": "Rótulo",
      "installers.version": "Versão",
      "installers.file": "Arquivo",
      "installers.size": "Tamanho",
      "installers.uploaded": "Enviado",
      "installers.sendTitle": "Enviar instaladores",
      "installers.versionForAll": "Versão para todos os arquivos",
      "installers.dropTitle": "Arraste os instaladores aqui",
      "installers.dropHint": "ou clique para selecionar vários",
      "installers.ready": "Pronto",
      "installers.uploadedStatus": "Enviado",
      "installers.failedStatus": "Falhou",
      "installers.remove": "Remover",
      "installers.clearQueue": "Limpar fila",
      "installers.sendCount": "Enviar {{count}}",
      "installers.needVersion": "Informe a versão.",
      "installers.noFiles": "Adicione pelo menos um arquivo.",
      "installers.doneCount": "{{ok}} de {{total}} enviados.",
      "installers.queueCount": "{{count}} arquivo(s) na fila",
      "installers.labelHint": "Rótulo (aparece para quem baixa)",
      "installers.send": "Enviar",
      "installers.sendHint": "Enviar com o mesmo sistema e rótulo substitui o arquivo anterior. Quem baixa recebe o link por /baixar/… no servidor principal.",
      "installers.updateHint": "O AppImage/.deb (Linux), o .exe (Windows) e o .apk (Android) enviados aqui também alimentam a atualização automática e o download pelo site. No Linux, envie o AppImage e o .deb com rótulos diferentes. No Windows, envie também o .blockmap. No Android, envie o .apk com a mesma versão do app.",
      "installers.empty": "Nenhum instalador enviado ainda.",
      "installers.delete": "Apagar",
      "installers.confirmDelete": "Apagar {{rotulo}} {{versao}}?",
      "installers.chooseFile": "Escolha o arquivo.",
      "installers.uploading": "Enviando…",
      "installers.sent": "Enviado: {{nome}}",
      "installers.failed": "Falhou ({{status}}).",
      "installers.connectionLost": "Conexão interrompida.",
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
      "server.installerNotFound": "Instalador não encontrado.",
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
      "tabs.installers": "Installers",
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
      "installers.system": "System",
      "installers.label": "Label",
      "installers.version": "Version",
      "installers.file": "File",
      "installers.size": "Size",
      "installers.uploaded": "Uploaded",
      "installers.sendTitle": "Upload installers",
      "installers.versionForAll": "Version for all files",
      "installers.dropTitle": "Drop the installers here",
      "installers.dropHint": "or click to select several",
      "installers.ready": "Ready",
      "installers.uploadedStatus": "Uploaded",
      "installers.failedStatus": "Failed",
      "installers.remove": "Remove",
      "installers.clearQueue": "Clear queue",
      "installers.sendCount": "Upload {{count}}",
      "installers.needVersion": "Enter the version.",
      "installers.noFiles": "Add at least one file.",
      "installers.doneCount": "{{ok}} of {{total}} uploaded.",
      "installers.queueCount": "{{count}} file(s) in the queue",
      "installers.labelHint": "Label (shown to whoever downloads)",
      "installers.send": "Upload",
      "installers.sendHint": "Uploading with the same system and label replaces the previous file. Whoever downloads gets the link at /baixar/… on the main server.",
      "installers.updateHint": "The AppImage/.deb (Linux), .exe (Windows) and .apk (Android) uploaded here also feed automatic updates and the site download. On Linux, upload the AppImage and the .deb with different labels. On Windows, also upload the .blockmap. On Android, upload the .apk with the same version as the app.",
      "installers.empty": "No installer uploaded yet.",
      "installers.delete": "Delete",
      "installers.confirmDelete": "Delete {{rotulo}} {{versao}}?",
      "installers.chooseFile": "Choose the file.",
      "installers.uploading": "Uploading…",
      "installers.sent": "Uploaded: {{nome}}",
      "installers.failed": "Failed ({{status}}).",
      "installers.connectionLost": "Connection interrupted.",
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
      "server.installerNotFound": "Installer not found.",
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
      "tabs.installers": "Instaladores",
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
      "installers.system": "Sistema",
      "installers.label": "Etiqueta",
      "installers.version": "Versión",
      "installers.file": "Archivo",
      "installers.size": "Tamaño",
      "installers.uploaded": "Enviado",
      "installers.sendTitle": "Enviar instaladores",
      "installers.versionForAll": "Versión para todos los archivos",
      "installers.dropTitle": "Arrastra los instaladores aquí",
      "installers.dropHint": "o haz clic para seleccionar varios",
      "installers.ready": "Listo",
      "installers.uploadedStatus": "Enviado",
      "installers.failedStatus": "Falló",
      "installers.remove": "Quitar",
      "installers.clearQueue": "Limpiar cola",
      "installers.sendCount": "Enviar {{count}}",
      "installers.needVersion": "Indica la versión.",
      "installers.noFiles": "Añade al menos un archivo.",
      "installers.doneCount": "{{ok}} de {{total}} enviados.",
      "installers.queueCount": "{{count}} archivo(s) en la cola",
      "installers.labelHint": "Etiqueta (aparece para quien descarga)",
      "installers.send": "Enviar",
      "installers.sendHint": "Enviar con el mismo sistema y etiqueta sustituye el archivo anterior. Quien descarga recibe el enlace por /baixar/… en el servidor principal.",
      "installers.updateHint": "El AppImage/.deb (Linux), el .exe (Windows) y el .apk (Android) enviados aquí también alimentan la actualización automática y la descarga del sitio. En Linux, sube el AppImage y el .deb con etiquetas distintas. En Windows, sube también el .blockmap. En Android, sube el .apk con la misma versión de la app.",
      "installers.empty": "Aún no se envió ningún instalador.",
      "installers.delete": "Borrar",
      "installers.confirmDelete": "¿Borrar {{rotulo}} {{versao}}?",
      "installers.chooseFile": "Elige el archivo.",
      "installers.uploading": "Enviando…",
      "installers.sent": "Enviado: {{nome}}",
      "installers.failed": "Falló ({{status}}).",
      "installers.connectionLost": "Conexión interrumpida.",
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
      "server.installerNotFound": "Instalador no encontrado.",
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
    "Instalador não encontrado.": "server.installerNotFound",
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
  };
  const translateServerError = (text, code) => {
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
  const tabs = { logs: ["aba-logs", "logs-tab"], instaladores: ["aba-instaladores", "instaladores-aba"], temas: ["aba-temas", "themes-tab"], usuarios: ["aba-usuarios", "usuarios-aba"], bots: ["aba-bots", "bots-aba"], rede: ["aba-rede", "rede-aba"] };
  for (const [name, [button, section]] of Object.entries(tabs))
    $(button).onclick = () => {
      for (const [b, s] of Object.values(tabs)) { $(b).classList.toggle("active", b === button); $(s).hidden = s !== section; }
      if (name === "instaladores") listInstallers();
      if (displayName === "temas") { listThemes(); listPacks(); }
      if (name === "usuarios") listUsers();
      if (name === "bots") listBots();
      if (displayName === "rede") listBans();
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

  // ---- installers
  const formatSize = (b) => b > 1048576 ? (b / 1048576).toFixed(1) + " MB" : Math.ceil(b / 1024) + " KB";
  async function listInstallers() {
    const { instaladores } = await (await fetch("/api/instaladores")).json();
    const body = $("list"); body.replaceChildren();
    if (!instaladores.length) { const td = document.createElement("td"); td.colSpan = 8; td.className = "empty"; td.textContent = T("installers.empty"); body.append(document.createElement("tr")); body.lastChild.append(td); return; }
    for (const i of instaladores) {
      const tr = document.createElement("tr");
      const cell = (text, className) => { const td = document.createElement("td"); td.textContent = text; if (className) td.className = className; tr.append(td); };
      cell(i.sistema); cell(i.rotulo); cell(i.versao); cell(i.nome); cell(formatSize(i.tamanho)); cell(i.sha256.slice(0, 12) + "…", "hash"); cell(new Date(i.enviadoEm).toLocaleString(locale()));
      const td = document.createElement("td"); const b = document.createElement("button");
      b.className = "action danger"; b.textContent = T("installers.delete");
      b.onclick = async () => { if (!confirm(T("installers.confirmDelete", { rotulo: i.rotulo, versao: i.versao }))) return; await fetch("/api/instaladores/" + i.id, { method: "DELETE", headers: HEADERS }); listInstallers(); };
      td.append(b); tr.append(td); body.append(tr);
    }
  }
  const notice = (text, className) => { $("notice").textContent = text; $("notice").className = className || ""; };

  const dropZone = $("drop-zone");
  const fileInput = $("f-file");
  const queueBox = $("queue");
  const sendButton = $("send");
  const clearButton = $("clear-queue");
  const countLabel = $("queue-count");
  const versionField = $("f-version");
  let queue = [];
  let sending = false;

  const classify = (displayName) => {
    if (/\\.blockmap$/i.test(displayName)) return { sistema: "windows", rotulo: "Windows (blockmap)" };
    if (/\\.(exe|msi)$/i.test(displayName)) return { sistema: "windows", rotulo: "Windows" };
    if (/\\.AppImage$/i.test(displayName)) return { sistema: "linux", rotulo: "Linux (AppImage)" };
    if (/\\.deb$/i.test(displayName)) return { sistema: "linux", rotulo: "Linux (.deb)" };
    if (/\\.rpm$/i.test(displayName)) return { sistema: "linux", rotulo: "Linux (.rpm)" };
    if (/\\.dmg$/i.test(displayName)) return { sistema: "macos", rotulo: "macOS (DMG)" };
    if (/\\.(pkg|zip)$/i.test(displayName)) return { sistema: "macos", rotulo: "macOS" };
    if (/\\.apk$/i.test(displayName)) return { sistema: "android", rotulo: "Android (APK)" };
    return { sistema: "windows", rotulo: "Windows" };
  };
  const key = (file) => file.name + ":" + file.size + ":" + file.lastModified;
  const statusOf = (item) => {
    if (item.status === "enviando") return T("installers.uploading");
    if (item.status === "enviado") return T("installers.uploadedStatus");
    if (item.status === "erro") return T("installers.failedStatus");
    return T("installers.ready");
  };

  const updateRow = (item) => {
    const parts = item.pecas;
    if (!parts) return;
    parts.linha.className = "queue-item" + (item.status === "enviado" ? " ok" : item.status === "erro" ? " erro" : "");
    parts.status.textContent = statusOf(item);
    parts.status.className = "queue-status" + (item.status === "enviado" ? " ok" : item.status === "erro" ? " erro" : "");
    parts.status.title = item.status === "erro" ? (item.erro || "") : "";
    parts.progresso.hidden = item.status !== "enviando";
    parts.progresso.value = item.percentual || 0;
    const blocked = sending || item.status === "enviado";
    parts.sistema.disabled = blocked;
    parts.rotulo.disabled = blocked;
    parts.remover.disabled = sending;
  };

  const updateButtons = () => {
    const pending = queue.filter((item) => item.status !== "enviado").length;
    sendButton.disabled = sending || pending === 0;
    sendButton.textContent = sending
      ? T("installers.uploading")
      : pending > 1
        ? T("installers.sendCount", { count: pending })
        : T("installers.send");
    clearButton.disabled = sending || queue.length === 0;
    versionField.disabled = sending;
    countLabel.textContent = queue.length ? T("installers.queueCount", { count: queue.length }) : "";
  };

  const renderQueue = () => {
    queueBox.replaceChildren();
    for (const item of queue) {
      const logLine = document.createElement("div");
      const displayName = document.createElement("div");
      displayName.className = "queue-name";
      displayName.textContent = item.file.name;
      const sizeLabel = document.createElement("small");
      sizeLabel.textContent = formatSize(item.file.size);
      displayName.append(sizeLabel);

      const systemLabel = document.createElement("label");
      systemLabel.textContent = T("installers.system");
      const systemSelect = document.createElement("select");
      for (const value of ["windows", "linux", "macos", "android"]) {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = value === "macos" ? "macOS" : value === "android" ? "Android" : value[0].toUpperCase() + value.slice(1);
        systemSelect.append(option);
      }
      systemSelect.value = item.sistema;
      systemSelect.onchange = () => { item.sistema = systemSelect.value; };
      systemLabel.append(systemSelect);

      const labelField = document.createElement("label");
      labelField.textContent = T("installers.label");
      const labelInput = document.createElement("input");
      labelInput.value = item.rotulo;
      labelInput.size = 16;
      labelInput.oninput = () => { item.rotulo = labelInput.value; };
      labelField.append(labelInput);

      const status = document.createElement("span");
      status.className = "queue-status";
      const removeButton = document.createElement("button");
      removeButton.type = "button";
      removeButton.className = "queue-remove";
      removeButton.textContent = "×";
      removeButton.title = T("installers.remove");
      removeButton.setAttribute("aria-label", T("installers.remove"));
      removeButton.onclick = () => {
        if (sending) return;
        queue = queue.filter((otherItem) => otherItem !== item);
        renderQueue();
      };
      const progress = document.createElement("progress");
      progress.className = "queue-progress";
      progress.max = 100;
      progress.value = 0;

      logLine.append(displayName, systemLabel, labelField, status, removeButton, progress);
      item.pecas = { linha: logLine, status, progress, sistema: systemSelect, rotulo: labelInput, removeButton };
      updateRow(item);
      queueBox.append(logLine);
    }
    updateButtons();
  };

  const addFiles = (fileList) => {
    let added = 0;
    for (const file of fileList) {
      if (queue.some((item) => key(item.file) === key(file))) continue;
      const { sistema: systemSelect, rotulo: labelInput } = classify(file.name);
      queue.push({ file: file, sistema: systemSelect, rotulo: labelInput, status: "fila", percentual: 0, erro: "" });
      added += 1;
    }
    if (added) {
      notice("", "");
      renderQueue();
    }
  };

  const uploadFile = (item, versionValue) =>
    new Promise((resolve) => {
      // A blockmap belongs to one version; keeping the version in the label
      // preserves older blockmaps for differential downloads.
      const labelInput = item.file.name.toLowerCase().endsWith(".blockmap")
        ? "Windows (blockmap " + versionValue + ")"
        : item.rotulo;
      const q = new URLSearchParams({
        sistema: item.sistema,
        rotulo: labelInput,
        versao: versionValue,
        nome: item.file.name,
      });
      const x = new XMLHttpRequest();
      x.open("POST", "/api/instaladores?" + q);
      x.setRequestHeader("X-Vertice-Admin", "1");
      x.upload.onprogress = (event) => {
        if (!event.lengthComputable) return;
        item.percentual = Math.round((event.loaded / event.total) * 100);
        updateRow(item);
      };
      x.onload = () => {
        let body = {};
        try { body = JSON.parse(x.responseText); } catch { /* response was not JSON */ }
        if (x.status === 201) return resolve({ ok: true, body });
        resolve({
          ok: false,
          erro: translateServerError(body.erro, body.codigo) || T("installers.failed", { status: x.status }),
        });
      };
      x.onerror = () => resolve({ ok: false, erro: T("installers.connectionLost") });
      x.send(item.file);
    });

  sendButton.onclick = async () => {
    const versionValue = versionField.value.trim();
    if (!versionValue) return notice(T("installers.needVersion"), "erro");
    const pending = queue.filter((item) => item.status !== "enviado");
    if (!pending.length) return notice(T("installers.noFiles"), "erro");
    sending = true;
    notice(T("installers.uploading"));
    updateButtons();
    let sent = 0;
    for (const item of pending) {
      item.status = "enviando";
      item.percentual = 0;
      item.erro = "";
      updateRow(item);
      const response = await uploadFile(item, versionValue);
      if (response.ok) {
        item.status = "enviado";
        item.percentual = 100;
        sent += 1;
      } else {
        item.status = "erro";
        item.erro = response.erro;
      }
      updateRow(item);
    }
    sending = false;
    updateButtons();
    listInstallers();
    notice(
      T("installers.doneCount", { ok: sent, total: pending.length }),
      sent === pending.length ? "ok" : "erro",
    );
  };

  clearButton.onclick = () => {
    if (sending) return;
    queue = [];
    notice("", "");
    renderQueue();
  };

  dropZone.addEventListener("click", (event) => {
    if (event.target !== fileInput) fileInput.click();
  });
  fileInput.addEventListener("click", (event) => event.stopPropagation());
  fileInput.addEventListener("change", () => {
    addFiles(fileInput.files);
    fileInput.value = "";
  });
  dropZone.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      fileInput.click();
    }
  });
  for (const kind of ["dragenter", "dragover"])
    dropZone.addEventListener(kind, (event) => {
      event.preventDefault();
      event.stopPropagation();
      dropZone.classList.add("dragging");
    });
  for (const kind of ["dragleave", "dragend"])
    dropZone.addEventListener(kind, () => dropZone.classList.remove("dragging"));
  dropZone.addEventListener("drop", (event) => {
    event.preventDefault();
    event.stopPropagation();
    dropZone.classList.remove("dragging");
    if (event.dataTransfer?.files) addFiles(event.dataTransfer.files);
  });
  // A file dropped outside the zone must not navigate away from the panel.
  document.addEventListener("dragover", (event) => event.preventDefault());
  document.addEventListener("drop", (event) => {
    if (!event.target.closest?.("#drop-zone")) event.preventDefault();
  });

  renderQueue();

  load().then(connectLive);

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
          ...(targetType === "tag" ? { tag: targetValue } : { ip: targetValue }),
          targetType,
          reason,
          kind,
          minutes,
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
    clearSounds();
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
  $("theme-editor-close").onclick = closeEditor;
  $("theme-editor-cancel").onclick = closeEditor;
  $("theme-editor-save").onclick = saveEditor;
  $("te-bg-kind").onchange = () => { updateBackgroundGroups(); updateThemePreview(); };
  $("te-wallpaper").onclick = () => $("te-wallpaper-file").click();
  $("te-wallpaper-file").onchange = () => {
    themeBackgroundFile = $("te-wallpaper-file").files?.[0] ?? null;
    $("te-wallpaper-name").textContent = themeBackgroundFile ? themeBackgroundFile.name : "";
    updateThemePreview();
  };
  for (const id of ["te-color","te-from","te-to","te-angulo","te-accent","te-ink","te-ink-light","te-muted","te-canvas","te-panel","te-panel-soft","te-danger","te-warning","te-online","te-away","te-busy","te-offline","te-avatar-a","te-avatar-b","te-avatar-c","te-avatar-d","te-bot","te-mention","te-link","te-command-prefix","te-command-name","te-attachment","te-preview","te-overlay","te-blur","te-fit","te-position"])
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
      editButton.className = "action";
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
    $("user-editor").hidden = false;
    $("user-editor").scrollIntoView({ block: "nearest" });
  }

  function closeUser() {
    editingUser = null;
    $("user-editor").hidden = true;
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

  // ---- bots
  const mark = (box, values, onChange) => {
    box.replaceChildren();
    if (!values.length) { box.textContent = T("bots.noChannels"); return; }
    for (const room of values) {
      const labelInput = document.createElement("label");
      labelInput.style.cssText = "flex-direction:row;align-items:center;gap:4px;margin:0 10px 4px 0";
      const entry = document.createElement("input");
      entry.type = "checkbox"; entry.value = room.code;
      if (onChange) entry.checked = onChange(room);
      const text = document.createElement("span");
      text.textContent = room.name + " (" + room.code + ")";
      labelInput.append(entry, text); box.append(labelInput);
    }
  };
  const selected = (box) => [...box.querySelectorAll("input:checked")].map((i) => i.value);
  /** "All": clears individual selections (the asterisk already covers them) and disables the list. */
  const toggleAll = (boxId, allId) => {
    $(allId).onchange = () => {
      const allChecked = $(allId).checked;
      const box = $(boxId);
      box.style.opacity = allChecked ? "0.45" : "";
      for (const fileInput of box.querySelectorAll("input")) {
        fileInput.disabled = allChecked;
        if (allChecked) fileInput.checked = false;
      }
    };
  };
  toggleAll("b-texto", "b-texto-todos");
  toggleAll("b-voz", "b-voz-todos");
  /** Channels to send to: the asterisk when "all" is checked. */
  const selectedChannels = (boxId, allId) =>
    $(allId).checked ? ["*"] : selected($(boxId));
  let panelRooms = [];
  let panelBots = [];

  async function listBots() {
    const r = await fetch("/api/bots");
    const body = await r.json();
    const noticeBox = $("bots-notice");
    if (!r.ok) { noticeBox.textContent = translateServerError(body.erro, body.codigo) || T("bots.listFailed"); noticeBox.className = "erro"; return; }
    noticeBox.textContent = ""; noticeBox.className = "";
    panelBots = body.bots; panelRooms = body.salas;
    mark($("b-text"), panelRooms.filter((s) => s.tipo === "texto"));
    mark($("b-voice"), panelRooms.filter((s) => s.tipo !== "texto"));

    const tableBody = $("bots-list"); tableBody.replaceChildren();
    if (!panelBots.length) {
      const tr = document.createElement("tr"); const td = document.createElement("td");
      td.colSpan = 7; td.className = "empty"; td.textContent = T("bots.empty");
      tr.append(td); tableBody.append(tr); return;
    }
    const botCell = (bot) => {
      const td = document.createElement("td");
      const box = document.createElement("div"); box.className = "bot-cell";
      const labelInput = document.createElement("label"); labelInput.className = "bot-avatar"; labelInput.title = T("bots.changeAvatar"); labelInput.setAttribute("aria-label", T("bots.changeAvatar")); labelInput.tabIndex = 0;
      if (bot.avatar) {
        const image = document.createElement("img"); image.src = bot.avatar; image.alt = ""; labelInput.append(image);
      } else {
        const initial = document.createElement("span"); initial.textContent = (bot.exibicao || bot.usuario || "?").slice(0, 1).toUpperCase(); labelInput.append(initial);
      }
      const pencil = document.createElement("span"); pencil.className = "bot-avatar-edit"; pencil.textContent = "✎"; labelInput.append(pencil);
      const fileInput = document.createElement("input"); fileInput.type = "file"; fileInput.accept = "image/png,image/jpeg,image/gif,image/webp"; fileInput.hidden = true;
      fileInput.onchange = async () => {
        const file = fileInput.files?.[0]; fileInput.value = "";
        if (!file) return;
        const noticeBox = $("bots-notice");
        const response = await fetch("/api/bots/" + bot.id + "/avatar", {
          method: "POST",
          headers: { "Content-Type": file.type, ...HEADERS },
          body: file,
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          noticeBox.textContent = translateServerError(data.erro, data.codigo) || T("bots.avatarFailed"); noticeBox.className = "erro";
          return;
        }
        listBots();
      };
      labelInput.append(fileInput);
      labelInput.onkeydown = (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); fileInput.click(); } };
      const displayName = document.createElement("span"); displayName.className = "bot-name"; displayName.textContent = bot.exibicao + (bot.desativadoEm ? T("bots.disabled") : "");
      box.append(labelInput, displayName); td.append(box);
      return td;
    };
    for (const bot of panelBots) {
      const tr = document.createElement("tr");
      const cell = (text, className) => { const td = document.createElement("td"); td.textContent = text; if (className) td.className = className; tr.append(td); };
      tr.append(botCell(bot));
      cell("@" + bot.usuario);
      cell(bot.canaisTexto.map((c) => (c.code === "*" ? T("bots.all") : c.code) + (c.escutar ? "" : T("bots.speakOnly")) + (c.falar ? "" : T("bots.listenOnly")) + (c.prefix ? " " + c.prefix : "")).join(", ") || "—");
      cell(bot.canaisVoz.map((code) => (code === "*" ? T("bots.all") : code)).join(", ") || "—");
      cell(bot.intents.join(", "));
      cell(bot.ultimoUsoEm ? new Date(bot.ultimoUsoEm).toLocaleString(locale()) : T("bots.never"));
      const td = document.createElement("td");
      const button = (text, className, onClick) => {
        const b = document.createElement("button"); b.className = "action " + (className || ""); b.textContent = text;
        b.style.marginRight = "6px"; b.onclick = onClick; td.append(b);
      };
      button(T("bots.rotate"), "", async () => {
        if (!confirm(T("bots.rotateConfirm", { usuario: bot.usuario }))) return;
        const response = await fetch("/api/bots/" + bot.id + "/token", { method: "POST", headers: HEADERS });
        const data = await response.json();
        if (!response.ok) return showToken(translateServerError(data.erro, data.codigo) || T("bots.failed"), null);
        showToken(T("bots.tokenNew", { usuario: bot.usuario }), data.token);
        listBots();
      });
      button(bot.webhook ? T("bots.webhook") : T("bots.createWebhook"), "", async () => {
        if (bot.webhook && !confirm(T("bots.webhookConfirm", { usuario: bot.usuario }))) return;
        const response = await fetch("/api/bots/" + bot.id + "/webhook", { method: "POST", headers: HEADERS });
        const data = await response.json();
        if (!response.ok) return showToken(translateServerError(data.erro, data.codigo) || T("bots.failed"), null);
        showWebhook(data);
        listBots();
      });
      if (bot.webhook)
        button(T("bots.removeWebhook"), "perigo", async () => {
          if (!confirm(T("bots.removeWebhookConfirm", { usuario: bot.usuario }))) return;
          await fetch("/api/bots/" + bot.id + "/webhook", { method: "DELETE", headers: HEADERS });
          listBots();
        });
      button(T("bots.revoke"), "perigo", async () => {
        if (!confirm(T("bots.revokeConfirm", { usuario: bot.usuario }))) return;
        await fetch("/api/bots/" + bot.id + "/token", { method: "DELETE", headers: HEADERS });
        listBots();
      });
      button(bot.desativadoEm ? T("bots.activate") : T("bots.deactivate"), "", async () => {
        await fetch("/api/bots/" + bot.id + "/" + (bot.desativadoEm ? "ativar" : "desativar"), { method: "POST", headers: HEADERS });
        listBots();
      });
      button(T("bots.delete"), "perigo", async () => {
        if (!confirm(T("bots.deleteConfirm", { usuario: bot.usuario }))) return;
        await fetch("/api/bots/" + bot.id, { method: "DELETE", headers: HEADERS });
        listBots();
      });
      tr.append(td); tableBody.append(tr);
    }
  }

  function showToken(titleText, token) {
    const box = $("b-output"); box.replaceChildren();
    const titleElement = document.createElement("div"); titleElement.textContent = titleText; box.append(titleElement);
    if (!token) { box.className = "erro"; return; }
    box.className = "ok";
    const codeElement = document.createElement("code");
    codeElement.textContent = token;
    codeElement.style.cssText = "display:block;padding:8px;margin:6px 0;background:var(--canvas);border:1px solid var(--line);border-radius:6px;overflow-wrap:anywhere";
    const copyButton = document.createElement("button"); copyButton.className = "action"; copyButton.textContent = T("bots.copy");
    copyButton.onclick = () => navigator.clipboard.writeText(token).then(() => { copyButton.textContent = T("bots.copied"); setTimeout(() => { copyButton.textContent = T("bots.copy"); }, 1500); });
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
    hint.style.cssText = "margin-top:8px;color:var(--muted);font-size:12px";
    hint.textContent = T("bots.webhookHint");
    box.append(hint);
  }

  $("b-create").onclick = async () => {
    const intents = [...document.querySelectorAll(".b-intent:checked")].map((i) => i.value);
    const textChannels = selectedChannels("b-texto", "b-texto-todos").map((code) => ({ code, escutar: true, falar: true, prefix: $("b-prefix").value.trim() || null }));
    const body = {
      nome: $("b-name").value, exibicao: $("b-display").value, usuario: $("b-username").value,
      prefix: $("b-prefix").value, intents, canaisTexto: textChannels, canaisVoz: selectedChannels("b-voz", "b-voz-todos"),
    };
    const response = await fetch("/api/bots", { method: "POST", headers: { "Content-Type": "application/json", ...HEADERS }, body: JSON.stringify(body) });
    const data = await response.json();
    if (!response.ok) return showToken(translateServerError(data.erro, data.codigo) || T("bots.createFailed"), null);
    showToken(T("bots.created"), data.token);
    $("b-name").value = ""; $("b-display").value = ""; $("b-username").value = "";
    listBots();
  };

  function reloadAll() {
    load();
    listInstallers();
    listThemes();
    listPacks();
    if (!$("users-tab").hidden) listUsers();
    listBots();
  }

  updateThemePreview();

})();
</script>
</body>
</html>`;
