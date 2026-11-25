// The panel page: a single file, without library or build. Any text that
// comes from the server (names of those who entered, messages) enters by textContent,
// never like HTML. The interface labels follow the language chosen in the
// selector, with the same vocabulary as the client (pt/en/es).
export const PAGINA = `<!doctype html>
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
  nav button.ativa { color:var(--canvas); background:var(--lime); font-weight:600; }
  #estado { margin-left:auto; font-size:12px; color:var(--muted); } #estado.ok::before { content:"● "; color:var(--lime); } #estado.fora::before { content:"● "; color:var(--erro); }
  #idioma { padding:5px 8px; border:1px solid var(--line); border-radius:7px; color:var(--ink); background:var(--panel); font:inherit; }
  main { padding:16px 20px; } section[hidden] { display:none; }
  .barra { display:flex; flex-wrap:wrap; align-items:center; gap:10px; margin-bottom:12px; }
  input, select, button.acao { padding:6px 10px; border:1px solid var(--line); border-radius:7px; color:var(--ink); background:var(--panel); font:inherit; }
  button.acao, label.acao { cursor:pointer; } button.acao:hover, label.acao:hover { border-color:var(--lime); } label.acao { display:inline-block; } button.perigo:hover { border-color:var(--erro); color:var(--erro); }
  #logs { border:1px solid var(--line); border-radius:8px; background:var(--panel); height:calc(100vh - 170px); overflow:auto; font:12px/1.5 ui-monospace, Menlo, monospace; }
  .ev { display:flex; gap:10px; padding:2px 10px; border-bottom:1px solid #1f2321; cursor:default; }
  .ev:hover { background:#1c201e; } .ev .hora { color:var(--muted); flex:none; } .ev .nivel { flex:none; width:44px; text-transform:uppercase; font-size:10px; padding-top:2px; }
  .ev.info .nivel { color:var(--lime); } .ev.aviso .nivel { color:var(--aviso); } .ev.erro .nivel { color:var(--erro); } .ev.erro .msg { color:var(--erro); }
  .ev .origem { flex:none; width:76px; color:var(--muted); overflow:hidden; text-overflow:ellipsis; } .ev .msg { white-space:pre-wrap; overflow-wrap:anywhere; }
  .ev .dados { display:none; color:var(--muted); } .ev.aberto .dados { display:block; }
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
  #aviso { min-height:20px; margin-top:8px; } #aviso.erro { color:var(--erro); } #aviso.ok { color:var(--lime); }
  .aviso { min-height:20px; margin:8px 0; } .aviso.erro { color:var(--erro); } .aviso.ok { color:var(--lime); }
  .usuario-online { color:var(--lime); } .usuario-offline { color:var(--muted); }
  #f-versao { width:130px; }
  .zona-arrastar { margin:8px 0 12px; padding:22px 16px; border:1.5px dashed var(--line); border-radius:12px; background:rgba(255,255,255,.015); color:var(--muted); text-align:center; cursor:pointer; transition:border-color .15s ease, background .15s ease, color .15s ease; }
  .zona-arrastar strong { display:block; margin-bottom:4px; color:var(--ink); font-size:14px; }
  .zona-arrastar.arrastando { border-color:var(--lime); background:rgba(199,242,119,.07); color:var(--ink); }
  .zona-arrastar:focus-visible { outline:2px solid rgba(199,242,119,.55); outline-offset:2px; }
  .fila { display:flex; flex-direction:column; gap:8px; margin:0 0 12px; }
  .fila-item { display:grid; grid-template-columns:minmax(0,1.6fr) 120px minmax(110px,1fr) 94px 30px; gap:8px; align-items:center; padding:9px 10px; border:1px solid var(--line); border-radius:9px; background:var(--panel); }
  .fila-item.ok { border-color:rgba(199,242,119,.34); }
  .fila-item.erro { border-color:rgba(239,128,107,.42); }
  .fila-nome { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .fila-nome small { display:block; color:var(--muted); font-size:11px; }
  .fila-item label { display:flex; flex-direction:column; gap:3px; margin:0; font-size:11px; }
  .fila-item select, .fila-item input { width:100%; padding:4px 6px; font-size:12px; }
  .fila-status { font-size:11px; color:var(--muted); }
  .fila-status.ok { color:var(--lime); } .fila-status.erro { color:var(--erro); }
  .fila-progresso { grid-column:1 / -1; width:100%; height:5px; margin:0; }
  .fila-remover { padding:2px 6px; border:1px solid var(--line); border-radius:6px; background:none; color:var(--muted); cursor:pointer; }
  .fila-remover:hover { border-color:var(--erro); color:var(--erro); }
  .fila-remover:disabled { opacity:.35; cursor:default; }
  #fila-contagem { color:var(--muted); font-size:12px; }
  @media (max-width: 720px) {
    .fila-item { grid-template-columns:1fr 1fr; }
    .fila-nome { grid-column:1 / -1; }
    .fila-status { grid-column:1 / 2; }
  }
  .vazio { padding:20px; color:var(--muted); }
  .tema-preview { position:relative; height:170px; margin:4px 0 14px; border:1px solid var(--line); border-radius:12px; overflow:hidden; background:var(--canvas); }
  .tema-preview__bg, .tema-preview__shade { position:absolute; inset:0; background-size:cover; background-position:center; background-repeat:no-repeat; }
  .tema-preview__shade { background:rgba(0,0,0,.12); }
  .tema-preview__panel { position:absolute; left:18px; bottom:16px; width:min(340px, calc(100% - 36px)); padding:12px 14px; border-radius:10px; box-shadow:0 12px 30px rgba(0,0,0,.28); display:flex; flex-direction:column; gap:8px; }
  .tema-preview__brand { display:flex; align-items:center; gap:7px; font-weight:700; font-size:13px; }
  .tema-preview__dot { width:9px; height:9px; border-radius:50%; }
  .tema-preview__line { font-size:11px; opacity:.72; }
  .tema-preview__button { align-self:flex-start; padding:6px 12px; border:0; border-radius:7px; font:inherit; font-size:11px; font-weight:700; cursor:default; }
  .tema-preview__light { align-self:flex-start; padding:4px 8px; border-radius:6px; background:#f3f4f2; font-size:10px; }
  .tema-preview__row { display:flex; flex-wrap:wrap; align-items:center; gap:6px; }
  .tema-preview__status { width:8px; height:8px; border:1px solid transparent; border-radius:50%; }
  .tema-preview__ping { display:inline-flex; align-items:center; gap:3px; margin-left:auto; font-size:9px; font-variant-numeric:tabular-nums; }
  .tema-preview__ping i { width:5px; height:5px; border-radius:50%; }
  .tema-preview__avatar { display:grid; place-items:center; width:18px; height:18px; border-radius:50%; font-size:8px; font-weight:700; }
  .tema-preview__bot { margin-left:auto; padding:1px 5px; border-radius:4px; font-size:7px; font-weight:700; letter-spacing:.06em; }
  .tema-preview__effect { display:grid; place-items:center; width:24px; height:24px; border-radius:7px; background:rgba(127,127,127,.12); font-size:13px; }
  .tema-preview__mention { padding:1px 5px; border-radius:5px; font-size:9px; font-weight:600; }
  .tema-preview__command { display:inline-flex; gap:1px; margin-left:auto; font-family:ui-monospace,SFMono-Regular,Menlo,monospace; font-size:9px; }
  .tema-preview__link { font-size:9px; text-decoration:underline; overflow-wrap:anywhere; }
  .tema-preview__file { display:inline-flex; align-items:center; gap:3px; margin-left:auto; padding:1px 5px; border:1px solid transparent; border-radius:5px; font-size:8px; }
  .tema-preview__preview { padding:3px 6px; border-left:2px solid transparent; border-radius:0 5px 5px 0; font-size:9px; }
  .tema-preview--editor { height:340px; margin:0; }
  .tema-editor-fundo { position:fixed; inset:0; z-index:200; display:grid; place-items:center; padding:18px; background:rgba(4,6,5,.76); backdrop-filter:blur(8px); }
  .tema-editor { display:flex; flex-direction:column; width:min(100%, 980px); max-height:92vh; border:1px solid var(--line); border-radius:16px; background:var(--panel); color:var(--ink-panel); box-shadow:0 30px 100px rgba(0,0,0,.55); overflow:hidden; }
  .tema-editor__cabecalho { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; padding:18px 20px 14px; border-bottom:1px solid var(--line); background:linear-gradient(180deg,var(--panel-soft),var(--panel)); }
  .tema-editor__cabecalho h2 { margin:4px 0 0; font-size:20px; }
  .tema-editor__fechar { width:32px; height:32px; border:1px solid var(--line); border-radius:8px; color:var(--muted); background:transparent; font-size:18px; cursor:pointer; }
  .tema-editor__fechar:hover { color:var(--ink-panel); border-color:var(--lime); }
  .tema-editor__corpo { display:grid; grid-template-columns:minmax(260px,.9fr) minmax(360px,1.1fr); gap:18px; min-height:0; padding:18px; overflow-y:auto; }
  .tema-editor__preview-col { position:sticky; top:0; align-self:start; }
  .tema-editor__campos { display:flex; flex-direction:column; gap:12px; min-width:0; }
  .tema-grupo { margin:0; padding:12px; border:1px solid var(--line); border-radius:10px; background:color-mix(in srgb,var(--panel-soft) 70%,transparent); }
  .tema-grupo legend { padding:0 6px; color:var(--lime-text); font-size:11px; font-weight:700; }
  .tema-grupo label { display:flex; flex-direction:column; gap:4px; margin:0 0 8px; color:var(--muted); font-size:11px; }
  .tema-grupo input:not([type="checkbox"]):not([type="color"]):not([type="range"]), .tema-grupo select { width:100%; padding:7px 8px; border:1px solid var(--line); border-radius:7px; color:var(--ink-field); background:var(--field); font:inherit; }
  .tema-grupo input[type="color"] { width:100%; height:30px; padding:0; border:1px solid var(--line); border-radius:7px; background:transparent; }
  .tema-grupo input[type="range"] { width:100%; accent-color:var(--lime); }
  .tema-grupo__linha { display:grid; grid-template-columns:repeat(auto-fit,minmax(120px,1fr)); gap:8px; }
  .tema-grupo__linha label { margin:0; }
  .tema-check { flex-direction:row !important; align-items:center; gap:6px !important; }
  .tema-check input { accent-color:var(--lime); }
  .tema-cores { display:grid; grid-template-columns:repeat(auto-fit,minmax(110px,1fr)); gap:8px; }
  .tema-cores label { margin:0; }
  .tema-sons { display:flex; flex-direction:column; gap:5px; }
  .tema-som { display:grid; grid-template-columns:minmax(90px,1fr) minmax(70px,.8fr) auto auto auto; gap:6px; align-items:center; padding:6px 8px; border:1px solid var(--line); border-radius:7px; font-size:10px; }
  .tema-som__nome { font-weight:600; color:var(--ink-panel); }
  .tema-som__valor { color:var(--muted); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .tema-editor__rodape { display:flex; align-items:center; gap:8px; padding:12px 18px; border-top:1px solid var(--line); background:var(--panel); }
  .tema-editor__rodape .acao:last-child { background:var(--lime); color:var(--on-accent); border-color:var(--lime); font-weight:700; }
  @media (max-width: 760px) { .tema-editor__corpo { grid-template-columns:1fr; } .tema-editor__preview-col { position:static; } .tema-som { grid-template-columns:1fr 1fr; } .tema-som__valor { grid-column:1 / -1; } }
</style>
</head>
<body data-admin-build="2026-11-25-live1">
<header>
  <h1><span>Vértice</span> · <span data-i18n="brand">painel</span></h1>
  <nav>
    <button id="aba-logs" class="ativa" data-i18n="tabs.logs">Logs</button>
    <button id="aba-instaladores" data-i18n="tabs.installers">Instaladores</button>
    <button id="aba-usuarios" data-i18n="tabs.users">Usuários</button>
    <button id="aba-bots" data-i18n="tabs.bots">Bots</button>
    <button id="aba-temas" data-i18n="tabs.themes">Temas</button>
    <button id="aba-rede" data-i18n="tabs.network">Rede</button>
  </nav>
  <select id="idioma" aria-label="Idioma" data-i18n-aria-label="language">
    <option value="pt">Português</option>
    <option value="en">English</option>
    <option value="es">Español</option>
  </select>
  <span id="estado" data-i18n="status.connecting">conectando…</span>
</header>
<main>
  <section id="logs-aba">
    <div class="barra">
      <select id="nivel">
        <option value="info" data-i18n="logs.all">Tudo</option>
        <option value="aviso" data-i18n="logs.warnings">Avisos e erros</option>
        <option value="erro" data-i18n="logs.errors">Só erros</option>
      </select>
      <input id="busca" type="search" placeholder="Buscar (nome, sala, mensagem…)" size="34" data-i18n-placeholder="logs.search">
      <label><input id="pausa" type="checkbox"> <span data-i18n="logs.pause">pausar</span></label>
      <button class="acao" id="limpar" data-i18n="logs.clear">Limpar a tela</button>
      <span id="contagem" style="color:var(--muted)"></span>
    </div>
    <div id="logs"></div>
  </section>
  <section id="instaladores-aba" hidden>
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
      <tbody id="lista"></tbody>
    </table>
    <fieldset>
      <legend data-i18n="installers.sendTitle">Enviar instaladores</legend>
      <label><span data-i18n="installers.versionForAll">Versão para todos os arquivos</span> <input id="f-versao" placeholder="1.4.3" inputmode="text"></label>
      <div id="zona-arrastar" class="zona-arrastar" role="button" tabindex="0">
        <strong data-i18n="installers.dropTitle">Arraste os instaladores aqui</strong>
        <span data-i18n="installers.dropHint">ou clique para selecionar vários</span>
        <input id="f-arquivo" type="file" multiple hidden>
      </div>
      <div id="fila" class="fila"></div>
      <div class="barra">
        <button class="acao" id="enviar" data-i18n="installers.send">Enviar</button>
        <button class="acao" id="limpar-fila" data-i18n="installers.clearQueue">Limpar fila</button>
        <span id="fila-contagem"></span>
      </div>
      <div id="aviso"></div>
      <div style="color:var(--muted);font-size:12px" data-i18n="installers.sendHint">Enviar com o mesmo sistema e rótulo substitui o arquivo anterior. Quem baixa recebe o link por /baixar/… no servidor principal.</div>
      <div style="color:var(--muted);font-size:12px;margin-top:6px" data-i18n="installers.updateHint">O AppImage/.deb (Linux), o .exe (Windows) e o .apk (Android) enviados aqui também alimentam a atualização automática e o download pelo site. No Linux, envie o AppImage e o .deb com rótulos diferentes. No Windows, envie também o .blockmap. No Android, envie o .apk com a mesma versão do app.</div>
    </fieldset>
  </section>
  <section id="temas-aba" hidden>
    <p style="color:var(--muted);font-size:12px;margin-top:0" data-i18n="themes.intro">Temas de evento publicados pelo servidor. Eles aparecem na Lojinha dos clientes; marcar “forçar” aplica o tema ao entrar.</p>
    <div class="barra">
      <button class="acao" type="button" id="tema-novo" data-i18n="themes.newTheme">Novo tema</button>
      <button class="acao" type="button" id="temas-recarregar" data-i18n="themes.refresh">Atualizar</button>
    </div>
    <div id="temas-aviso" class="aviso"></div>
    <table>
      <thead><tr>
        <th data-i18n="themes.nameCol">Tema</th>
        <th data-i18n="themes.window">Janela</th>
        <th data-i18n="themes.force">Forçar</th>
        <th data-i18n="themes.disabled">Desativado</th>
        <th data-i18n="themes.assets">Arquivos</th>
        <th></th>
      </tr></thead>
      <tbody id="temas-lista"></tbody>
    </table>
    <p style="color:var(--muted);font-size:12px" data-i18n="themes.hint">Use o editor para escolher fundo, wallpaper/GIF, cores, sons e prévia antes de publicar.</p>

    <h3 style="margin-top:24px" data-i18n="themes.packsTitle">Pacotes de som</h3>
    <div class="barra">
      <input id="pack-nome" placeholder="Nome do pacote" data-i18n-placeholder="themes.packName">
      <button class="acao" id="pack-criar" data-i18n="themes.createPack">Criar pacote</button>
    </div>
    <table>
      <thead><tr>
        <th data-i18n="themes.packNameCol">Pacote</th>
        <th data-i18n="themes.packSlots">Sons</th>
        <th></th>
      </tr></thead>
      <tbody id="packs-lista"></tbody>
    </table>

    <div id="tema-editor-fundo" class="tema-editor-fundo" hidden>
      <section class="tema-editor" role="dialog" aria-modal="true" aria-label="Editor de tema">
        <header class="tema-editor__cabecalho">
          <div>
            <span class="eyebrow" data-i18n="themes.editor">Editor de tema</span>
            <h2 id="tema-editor-titulo" data-i18n="themes.newTheme">Novo tema</h2>
          </div>
          <button type="button" class="tema-editor__fechar" id="tema-editor-fechar" aria-label="Fechar">×</button>
        </header>

        <div class="tema-editor__corpo">
          <div class="tema-editor__preview-col">
            <div class="tema-preview tema-preview--editor" aria-label="Prévia do tema" data-i18n-aria-label="themes.preview">
              <div class="tema-preview__bg" id="te-preview-bg"></div>
              <div class="tema-preview__shade"></div>
              <div class="tema-preview__panel" id="te-preview-panel">
                <div class="tema-preview__brand"><span class="tema-preview__dot" id="te-preview-dot"></span> Vértice</div>
                <div class="tema-preview__line" data-i18n="themes.previewText">Texto de exemplo da interface</div>
                <div class="tema-preview__light" id="te-preview-light" data-i18n="themes.previewLight">Texto em fundo claro</div>
                <div class="tema-preview__row">
                  <span class="tema-preview__status" id="te-preview-online"></span>
                  <span class="tema-preview__status" id="te-preview-away"></span>
                  <span class="tema-preview__status" id="te-preview-busy"></span>
                  <span class="tema-preview__status" id="te-preview-offline"></span>
                  <span class="tema-preview__ping" id="te-preview-ping"><i></i> 12 ms</span>
                </div>
                <div class="tema-preview__row">
                  <span class="tema-preview__avatar" id="te-preview-avatar-a">A</span>
                  <span class="tema-preview__avatar" id="te-preview-avatar-b">B</span>
                  <span class="tema-preview__avatar" id="te-preview-avatar-c">C</span>
                  <span class="tema-preview__avatar" id="te-preview-avatar-d">D</span>
                  <span class="tema-preview__bot" id="te-preview-bot">BOT</span>
                </div>
                <div class="tema-preview__row">
                  <span class="tema-preview__effect">✋</span>
                  <span class="tema-preview__effect">🎧</span>
                  <span class="tema-preview__effect">✳️</span>
                </div>
                <div class="tema-preview__row">
                  <span class="tema-preview__mention" id="te-preview-mention">@nome</span>
                  <span class="tema-preview__command"><b id="te-preview-command-prefix">!</b><b id="te-preview-command-name">play</b></span>
                </div>
                <div class="tema-preview__row">
                  <span class="tema-preview__link" id="te-preview-link">https://…</span>
                  <span class="tema-preview__file" id="te-preview-file">📎 1,1 KB</span>
                </div>
                <div class="tema-preview__preview" id="te-preview-preview"><b>Título do link</b></div>
                <button class="tema-preview__button" id="te-preview-button" type="button" data-i18n="themes.previewAction">Ação</button>
              </div>
            </div>
            <p class="tema-hint" data-i18n="themes.previewHint">A prévia atualiza conforme você escolhe o fundo, as cores e o wallpaper.</p>
          </div>

          <div class="tema-editor__campos">
            <fieldset class="tema-grupo">
              <legend data-i18n="themes.basic">Informações</legend>
              <label><span data-i18n="themes.name">Nome do tema</span> <input id="te-nome" maxlength="64"></label>
              <div class="tema-grupo__linha">
                <label><span data-i18n="themes.start">Início</span> <input id="te-inicio" type="datetime-local"></label>
                <label><span data-i18n="themes.end">Fim</span> <input id="te-fim" type="datetime-local"></label>
              </div>
              <div class="tema-grupo__linha">
                <label class="tema-check"><input id="te-forcar" type="checkbox"> <span data-i18n="themes.force">Forçar</span></label>
                <label class="tema-check"><input id="te-desativado" type="checkbox"> <span data-i18n="themes.disabled">Desativado</span></label>
              </div>
            </fieldset>

            <fieldset class="tema-grupo">
              <legend data-i18n="themes.background">Fundo</legend>
              <label><span data-i18n="themes.backgroundType">Tipo</span>
                <select id="te-bg-tipo">
                  <option value="solid" data-i18n="themes.solid">Cor</option>
                  <option value="gradient" data-i18n="themes.gradient">Gradiente</option>
                  <option value="media" data-i18n="themes.media">Imagem ou GIF</option>
                </select>
              </label>
              <div id="te-grupo-cor" class="tema-grupo__linha">
                <label><span data-i18n="themes.color">Cor</span> <input id="te-cor" type="color" value="#101312"></label>
              </div>
              <div id="te-grupo-gradiente" class="tema-grupo__linha" hidden>
                <label><span data-i18n="themes.from">De</span> <input id="te-de" type="color" value="#112b36"></label>
                <label><span data-i18n="themes.to">Até</span> <input id="te-para" type="color" value="#0b1018"></label>
                <label><span data-i18n="themes.angle">Ângulo</span> <input id="te-angulo" type="number" min="0" max="360" value="135"></label>
              </div>
              <div id="te-grupo-midia" class="tema-grupo__linha" hidden>
                <button class="acao" type="button" id="te-wallpaper" data-i18n="themes.wallpaper">Wallpaper</button>
                <input id="te-wallpaper-arquivo" type="file" hidden accept="image/png,image/jpeg,image/webp,image/avif,image/gif">
                <span id="te-wallpaper-nome" class="tema-hint"></span>
              </div>
            </fieldset>

            <fieldset class="tema-grupo">
              <legend data-i18n="themes.palette">Cores do app</legend>
              <div class="tema-cores">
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

            <fieldset class="tema-grupo">
              <legend data-i18n="themes.adjustments">Ajustes</legend>
              <div class="tema-grupo__linha">
                <label><span data-i18n="themes.overlay">Escurecer</span> <input id="te-overlay" type="range" min="0" max="80" value="0"></label>
                <label><span data-i18n="themes.blur">Desfoque</span> <input id="te-blur" type="range" min="0" max="24" value="0"></label>
              </div>
              <div class="tema-grupo__linha">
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

            <fieldset class="tema-grupo">
              <legend data-i18n="themes.sounds">Sons da interface</legend>
              <p class="tema-hint" data-i18n="themes.soundHint">Cada slot pode ter um som próprio. Use “Ouvir” para conferir antes de salvar.</p>
              <div id="te-sons" class="tema-sons"></div>
            </fieldset>
          </div>
        </div>

        <footer class="tema-editor__rodape">
          <span id="tema-editor-aviso" class="aviso" style="margin-right:auto"></span>
          <button type="button" class="acao" id="tema-editor-cancelar" data-i18n="themes.cancel">Cancelar</button>
          <button type="button" class="acao" id="tema-editor-salvar" data-i18n="themes.save">Salvar</button>
        </footer>
      </section>
    </div>
  </section>
  <section id="usuarios-aba" hidden>
    <p style="color:var(--muted);font-size:12px;margin-top:0" data-i18n="users.intro">Contas desta instância. Edite o nome de exibição, o login ou defina uma nova senha. Redefinir a senha encerra as sessões abertas da conta.</p>
    <div id="usuarios-aviso" class="aviso"></div>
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
      <tbody id="usuarios-lista"></tbody>
    </table>
    <fieldset id="usuario-editor" hidden>
      <legend><span data-i18n="users.editTitle">Editar usuário</span> <span id="u-titulo" style="color:var(--lime)"></span></legend>
      <label><span data-i18n="users.login">Login</span> <input id="u-usuario" size="22" autocomplete="off"></label>
      <label><span data-i18n="users.display">Nome de exibição</span> <input id="u-exibicao" size="22"></label>
      <label><span data-i18n="users.newPassword">Nova senha (deixe em branco para manter)</span> <input id="u-senha" type="password" size="22" autocomplete="new-password"></label>
      <div style="color:var(--muted);font-size:12px;margin:-4px 0 10px" data-i18n="users.passwordHint">Ao definir uma nova senha, as sessões abertas desta conta serão encerradas.</div>
      <div class="barra">
        <button class="acao" id="u-salvar" data-i18n="users.save">Salvar</button>
        <button class="acao" id="u-cancelar" data-i18n="users.cancel">Cancelar</button>
        <span id="u-aviso" class="aviso"></span>
      </div>
    </fieldset>
  </section>
  <section id="rede-aba" hidden>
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
      <tbody id="banidos-lista"></tbody>
    </table>
    <fieldset>
      <legend data-i18n="network.new">Banir IP ou tag</legend>
      <label><span data-i18n="network.targetType">Tipo de alvo</span>
        <select id="ban-alvo-tipo">
          <option value="ip" data-i18n="network.ip">IP</option>
          <option value="tag" data-i18n="network.tag">Tag</option>
        </select>
      </label>
      <label><span data-i18n="network.target">Alvo</span> <input id="ban-alvo" size="28" placeholder="203.0.113.7 / @usuario"></label>
      <label><span data-i18n="network.reason">Motivo</span> <input id="ban-motivo" size="28" data-i18n-placeholder="network.reasonPlaceholder" placeholder="Abuso"></label>
      <label><span data-i18n="network.kind">Tipo</span>
        <select id="ban-tipo">
          <option value="ban" data-i18n="network.ban">Banimento</option>
          <option value="timeout" data-i18n="network.timeout">Timeout</option>
        </select>
      </label>
      <label><span data-i18n="network.minutes">Minutos (timeout)</span> <input id="ban-minutos" type="number" min="1" value="60"></label>
      <div class="barra">
        <button class="acao" id="banir" data-i18n="network.apply">Aplicar</button>
        <span id="ban-aviso"></span>
      </div>
    </fieldset>
  </section>
  <section id="bots-aba" hidden>
    <p style="color:var(--muted);font-size:12px;margin-top:0" data-i18n="bots.intro">Um bot é um programa seu (o SDK @vertice/bot-sdk cuida do gateway). Ele não é uma conta: não entra na gestão de membros, não recebe cargo e só vê os canais marcados aqui. O token aparece uma vez; quem perdeu, gira de novo.</p>
    <div id="bots-aviso" style="min-height:18px;margin-bottom:8px"></div>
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
      <tbody id="bots-lista"></tbody>
    </table>
    <fieldset>
      <legend data-i18n="bots.newBot">Novo bot</legend>
      <label><span data-i18n="bots.name">Nome</span> <input id="b-nome" size="18" placeholder="Música" data-i18n-placeholder="bots.namePlaceholder"></label>
      <label><span data-i18n="bots.display">Exibição</span> <input id="b-exibicao" size="14" placeholder="(o nome)" data-i18n-placeholder="bots.displayPlaceholder"></label>
      <label><span data-i18n="bots.login">Login</span> <input id="b-usuario" size="14" placeholder="(do nome)" data-i18n-placeholder="bots.loginPlaceholder"></label>
      <label><span data-i18n="bots.prefix">Prefixo</span> <input id="b-prefix" size="4" placeholder="!"></label>
      <div style="margin-bottom:10px">
        <span style="color:var(--muted);font-size:12px">Intents:</span>
        <label style="flex-direction:row;align-items:center;gap:4px"><input type="checkbox" class="b-intent" value="MESSAGES" checked> <span data-i18n="bots.intentMessages">mensagens</span></label>
        <label style="flex-direction:row;align-items:center;gap:4px"><input type="checkbox" class="b-intent" value="ROOMS" checked> <span data-i18n="bots.intentRooms">salas</span></label>
        <label style="flex-direction:row;align-items:center;gap:4px"><input type="checkbox" class="b-intent" value="MEMBERS"> <span data-i18n="bots.intentMembers">membros</span></label>
        <label style="flex-direction:row;align-items:center;gap:4px"><input type="checkbox" class="b-intent" value="PRESENCE"> <span data-i18n="bots.intentPresence">presença</span></label>
      </div>
      <div><span style="color:var(--muted);font-size:12px" data-i18n="bots.textChannels">Canais de texto:</span> <span id="b-texto" style="font-size:12px"></span></div>
      <div style="margin-top:4px"><label style="flex-direction:row;align-items:center;gap:4px;color:var(--lime);font-size:12px"><input type="checkbox" id="b-texto-todos"> <span data-i18n="bots.allText">todos os canais de texto (inclusive os criados depois)</span></label></div>
      <div style="margin-top:6px"><span style="color:var(--muted);font-size:12px" data-i18n="bots.voiceChannels">Canais de voz:</span> <span id="b-voz" style="font-size:12px"></span></div>
      <div style="margin-top:4px"><label style="flex-direction:row;align-items:center;gap:4px;color:var(--lime);font-size:12px"><input type="checkbox" id="b-voz-todos"> <span data-i18n="bots.allVoice">todos os canais de voz (inclusive os criados depois)</span></label></div>
      <div style="margin-top:12px"><button class="acao" id="b-criar" data-i18n="bots.create">Criar bot</button></div>
      <div id="b-saida" style="margin-top:10px"></div>
    </fieldset>
  </section>
</main>
<script>
(() => {
  // If any later initialization throws, the header says why instead of
  // staying forever on "connecting…".
  window.addEventListener("error", (event) => {
    const estado = document.getElementById("estado");
    if (!estado) return;
    estado.className = "fora";
    estado.textContent = "erro: " + (event.message || "script");
  });
  const $ = (id) => document.getElementById(id);
  const CABECALHO = { "X-Vertice-Admin": "1" };
  const LOCALES = { pt: "pt-BR", en: "en-US", es: "es-ES" };
  const TEXTOS = {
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
      "network.empty": "Nenhum IP ou tag banido.",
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

  const normalizeLanguage = (valor) => {
    const base = String(valor ?? "").trim().toLowerCase().split(/[-_]/)[0];
    return base === "pt" || base === "en" || base === "es" ? base : null;
  };
  const initialLanguage =
    normalizeLanguage(new URLSearchParams(location.search).get("lang")) ??
    normalizeLanguage(localStorage.getItem("vertice-admin-idioma")) ??
    normalizeLanguage("__VERTICE_IDIOMA__") ??
    normalizeLanguage(navigator.language) ??
    "pt";
  let idioma = initialLanguage;

  const T = (chave, valores = {}) => {
    const modelo = TEXTOS[idioma][chave] ?? TEXTOS.pt[chave] ?? chave;
    return modelo.replace(/\\{\\{(\\w+)\\}\\}/g, (_, nome) =>
      String(valores[nome] ?? ""),
    );
  };

  const ERROS_DO_SERVIDOR = {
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
  const translateServerError = (texto, codigo) => {
    if (!texto) return "";
    if (texto.startsWith("Sistema inválido (use ")) {
      const sistemas = texto.slice("Sistema inválido (use ".length, -2);
      return T("server.invalidSystem", { systems: sistemas });
    }
    const chave = ERROS_DO_SERVIDOR[texto];
    if (chave) return T(chave);
    if (codigo === "nao-encontrado") return T("server.notFound");
    return texto;
  };
  const locale = () => LOCALES[idioma];
  const applyLanguage = () => {
    document.documentElement.lang = idioma === "pt" ? "pt-BR" : idioma;
    for (const elemento of document.querySelectorAll("[data-i18n]"))
      elemento.textContent = T(elemento.dataset.i18n);
    for (const elemento of document.querySelectorAll("[data-i18n-placeholder]"))
      elemento.placeholder = T(elemento.dataset.i18nPlaceholder);
    for (const elemento of document.querySelectorAll("[data-i18n-aria-label]"))
      elemento.setAttribute("aria-label", T(elemento.dataset.i18nAriaLabel));
    $("idioma").value = idioma;
  };
  $("idioma").value = idioma;
  $("idioma").onchange = () => {
    idioma = normalizeLanguage($("idioma").value) ?? "pt";
    localStorage.setItem("vertice-admin-idioma", idioma);
    applyLanguage();
    // Dates and levels already rendered follow the new language.
    if (typeof reloadAll === "function") reloadAll();
  };
  applyLanguage();

  // ---- tabs
  const tabs = { logs: ["aba-logs", "logs-aba"], instaladores: ["aba-instaladores", "instaladores-aba"], temas: ["aba-temas", "temas-aba"], usuarios: ["aba-usuarios", "usuarios-aba"], bots: ["aba-bots", "bots-aba"], rede: ["aba-rede", "rede-aba"] };
  for (const [nome, [botao, secao]] of Object.entries(tabs))
    $(botao).onclick = () => {
      for (const [b, s] of Object.values(tabs)) { $(b).classList.toggle("ativa", b === botao); $(s).hidden = s !== secao; }
      if (nome === "instaladores") listInstallers();
      if (nome === "temas") { listTemas(); listPacks(); }
      if (nome === "usuarios") listUsuarios();
      if (nome === "bots") listBots();
      if (nome === "rede") listBans();
    };

  // ---- logs
  const LEVELS = { info: 0, aviso: 1, erro: 2 };
  const caixa = $("logs");
  let linhas = 0;
  const vistos = new Set();
  const hora = (t) => new Date(t).toLocaleTimeString(locale());
  function linha(e) {
    const el = document.createElement("div");
    el.className = "ev " + e.nivel;
    for (const [classe, texto] of [["hora", hora(e.quando)], ["nivel", T("logs.level." + e.nivel)], ["origem", e.origem], ["msg", e.mensagem]]) {
      const s = document.createElement("span"); s.className = classe; s.textContent = texto; el.append(s);
    }
    if (e.dados) {
      const d = document.createElement("pre"); d.className = "dados"; d.textContent = JSON.stringify(e.dados, null, 2);
      el.lastChild.append(d); el.onclick = () => el.classList.toggle("aberto");
    }
    return el;
  }
  const passa = (e) => LEVELS[e.nivel] >= LEVELS[$("nivel").value] &&
    (!$("busca").value || (e.origem + " " + e.mensagem + " " + JSON.stringify(e.dados)).toLowerCase().includes($("busca").value.toLowerCase()));
  function adicionar(e) {
    // The same event can arrive from the initial load and from the live
    // stream (or from a reconnect). The id is the stable key.
    if (e.id !== undefined && e.id !== null) {
      if (vistos.has(e.id)) return;
      vistos.add(e.id);
    }
    const noFim = caixa.scrollTop + caixa.clientHeight >= caixa.scrollHeight - 30;
    caixa.append(linha(e)); linhas++;
    while (caixa.childElementCount > 3000) { caixa.firstChild.remove(); linhas--; }
    $("contagem").textContent = T("logs.events", { count: linhas });
    if (noFim) caixa.scrollTop = caixa.scrollHeight;
  }
  async function load() {
    const q = new URLSearchParams({ nivel: $("nivel").value, busca: $("busca").value, limite: "1000" });
    const r = await fetch("/api/logs?" + q);
    caixa.replaceChildren(); linhas = 0; vistos.clear();
    (await r.json()).eventos.forEach(adicionar);
    caixa.scrollTop = caixa.scrollHeight;
  }
  $("nivel").onchange = load; $("busca").oninput = load; $("limpar").onclick = () => { caixa.replaceChildren(); linhas = 0; $("contagem").textContent = ""; };
  let pollingAoVivo = null;
  function pararPolling() {
    if (pollingAoVivo === null) return;
    clearInterval(pollingAoVivo);
    pollingAoVivo = null;
  }
  function iniciarPolling() {
    if (pollingAoVivo !== null) return;
    pollingAoVivo = setInterval(() => {
      if (!$("pausa").checked) load();
    }, 3000);
    $("estado").className = "ok";
    $("estado").textContent = T("status.polling");
  }
  function ligar() {
    const fonte = new EventSource("/api/logs/ao-vivo");
    fonte.onopen = () => {
      pararPolling();
      $("estado").className = "ok";
      $("estado").textContent = T("status.live");
    };
    fonte.onerror = () => {
      $("estado").className = "fora";
      $("estado").textContent = T("status.reconnecting");
      // Some browsers/proxies do not reuse Basic credentials for EventSource.
      // Polling keeps the panel useful even when the stream cannot open.
      iniciarPolling();
    };
    fonte.onmessage = (m) => { if (!$("pausa").checked) { const e = JSON.parse(m.data); if (passa(e)) adicionar(e); } };
  }
  // Start before the newer tabs initialize: a later script error must not
  // leave the logs screen stuck on "connecting…".
  load();
  ligar();

  // ---- instaladores
  const tamanho = (b) => b > 1048576 ? (b / 1048576).toFixed(1) + " MB" : Math.ceil(b / 1024) + " KB";
  async function listInstallers() {
    const { instaladores } = await (await fetch("/api/instaladores")).json();
    const corpo = $("lista"); corpo.replaceChildren();
    if (!instaladores.length) { const td = document.createElement("td"); td.colSpan = 8; td.className = "vazio"; td.textContent = T("installers.empty"); corpo.append(document.createElement("tr")); corpo.lastChild.append(td); return; }
    for (const i of instaladores) {
      const tr = document.createElement("tr");
      const celula = (texto, classe) => { const td = document.createElement("td"); td.textContent = texto; if (classe) td.className = classe; tr.append(td); };
      celula(i.sistema); celula(i.rotulo); celula(i.versao); celula(i.nome); celula(tamanho(i.tamanho)); celula(i.sha256.slice(0, 12) + "…", "hash"); celula(new Date(i.enviadoEm).toLocaleString(locale()));
      const td = document.createElement("td"); const b = document.createElement("button");
      b.className = "acao perigo"; b.textContent = T("installers.delete");
      b.onclick = async () => { if (!confirm(T("installers.confirmDelete", { rotulo: i.rotulo, versao: i.versao }))) return; await fetch("/api/instaladores/" + i.id, { method: "DELETE", headers: CABECALHO }); listInstallers(); };
      td.append(b); tr.append(td); corpo.append(tr);
    }
  }
  const mensagem = (texto, classe) => { $("aviso").textContent = texto; $("aviso").className = classe || ""; };

  const zona = $("zona-arrastar");
  const entrada = $("f-arquivo");
  const filaCaixa = $("fila");
  const botaoEnviar = $("enviar");
  const botaoLimpar = $("limpar-fila");
  const contagem = $("fila-contagem");
  const campoVersao = $("f-versao");
  let fila = [];
  let enviando = false;

  const classificar = (nome) => {
    if (/\\.blockmap$/i.test(nome)) return { sistema: "windows", rotulo: "Windows (blockmap)" };
    if (/\\.(exe|msi)$/i.test(nome)) return { sistema: "windows", rotulo: "Windows" };
    if (/\\.AppImage$/i.test(nome)) return { sistema: "linux", rotulo: "Linux (AppImage)" };
    if (/\\.deb$/i.test(nome)) return { sistema: "linux", rotulo: "Linux (.deb)" };
    if (/\\.rpm$/i.test(nome)) return { sistema: "linux", rotulo: "Linux (.rpm)" };
    if (/\\.dmg$/i.test(nome)) return { sistema: "macos", rotulo: "macOS (DMG)" };
    if (/\\.(pkg|zip)$/i.test(nome)) return { sistema: "macos", rotulo: "macOS" };
    if (/\\.apk$/i.test(nome)) return { sistema: "android", rotulo: "Android (APK)" };
    return { sistema: "windows", rotulo: "Windows" };
  };
  const chave = (arquivo) => arquivo.name + ":" + arquivo.size + ":" + arquivo.lastModified;
  const statusDe = (item) => {
    if (item.status === "enviando") return T("installers.uploading");
    if (item.status === "enviado") return T("installers.uploadedStatus");
    if (item.status === "erro") return T("installers.failedStatus");
    return T("installers.ready");
  };

  const atualizarLinha = (item) => {
    const pecas = item.pecas;
    if (!pecas) return;
    pecas.linha.className = "fila-item" + (item.status === "enviado" ? " ok" : item.status === "erro" ? " erro" : "");
    pecas.status.textContent = statusDe(item);
    pecas.status.className = "fila-status" + (item.status === "enviado" ? " ok" : item.status === "erro" ? " erro" : "");
    pecas.status.title = item.status === "erro" ? (item.erro || "") : "";
    pecas.progresso.hidden = item.status !== "enviando";
    pecas.progresso.value = item.percentual || 0;
    const bloqueado = enviando || item.status === "enviado";
    pecas.sistema.disabled = bloqueado;
    pecas.rotulo.disabled = bloqueado;
    pecas.remover.disabled = enviando;
  };

  const atualizarBotoes = () => {
    const pendentes = fila.filter((item) => item.status !== "enviado").length;
    botaoEnviar.disabled = enviando || pendentes === 0;
    botaoEnviar.textContent = enviando
      ? T("installers.uploading")
      : pendentes > 1
        ? T("installers.sendCount", { count: pendentes })
        : T("installers.send");
    botaoLimpar.disabled = enviando || fila.length === 0;
    campoVersao.disabled = enviando;
    contagem.textContent = fila.length ? T("installers.queueCount", { count: fila.length }) : "";
  };

  const renderFila = () => {
    filaCaixa.replaceChildren();
    for (const item of fila) {
      const linha = document.createElement("div");
      const nome = document.createElement("div");
      nome.className = "fila-nome";
      nome.textContent = item.file.name;
      const medida = document.createElement("small");
      medida.textContent = tamanho(item.file.size);
      nome.append(medida);

      const etiquetaSistema = document.createElement("label");
      etiquetaSistema.textContent = T("installers.system");
      const sistema = document.createElement("select");
      for (const valor of ["windows", "linux", "macos", "android"]) {
        const opcao = document.createElement("option");
        opcao.value = valor;
        opcao.textContent = valor === "macos" ? "macOS" : valor === "android" ? "Android" : valor[0].toUpperCase() + valor.slice(1);
        sistema.append(opcao);
      }
      sistema.value = item.sistema;
      sistema.onchange = () => { item.sistema = sistema.value; };
      etiquetaSistema.append(sistema);

      const etiquetaRotulo = document.createElement("label");
      etiquetaRotulo.textContent = T("installers.label");
      const rotulo = document.createElement("input");
      rotulo.value = item.rotulo;
      rotulo.size = 16;
      rotulo.oninput = () => { item.rotulo = rotulo.value; };
      etiquetaRotulo.append(rotulo);

      const status = document.createElement("span");
      status.className = "fila-status";
      const remover = document.createElement("button");
      remover.type = "button";
      remover.className = "fila-remover";
      remover.textContent = "×";
      remover.title = T("installers.remove");
      remover.setAttribute("aria-label", T("installers.remove"));
      remover.onclick = () => {
        if (enviando) return;
        fila = fila.filter((outro) => outro !== item);
        renderFila();
      };
      const progresso = document.createElement("progress");
      progresso.className = "fila-progresso";
      progresso.max = 100;
      progresso.value = 0;

      linha.append(nome, etiquetaSistema, etiquetaRotulo, status, remover, progresso);
      item.pecas = { linha, status, progresso, sistema, rotulo, remover };
      atualizarLinha(item);
      filaCaixa.append(linha);
    }
    atualizarBotoes();
  };

  const adicionarArquivos = (arquivos) => {
    let novos = 0;
    for (const arquivo of arquivos) {
      if (fila.some((item) => chave(item.file) === chave(arquivo))) continue;
      const { sistema, rotulo } = classificar(arquivo.name);
      fila.push({ file: arquivo, sistema, rotulo, status: "fila", percentual: 0, erro: "" });
      novos += 1;
    }
    if (novos) {
      mensagem("", "");
      renderFila();
    }
  };

  const enviarArquivo = (item, versao) =>
    new Promise((resolve) => {
      // A blockmap belongs to one version; keeping the version in the label
      // preserves older blockmaps for differential downloads.
      const rotulo = item.file.name.toLowerCase().endsWith(".blockmap")
        ? "Windows (blockmap " + versao + ")"
        : item.rotulo;
      const q = new URLSearchParams({
        sistema: item.sistema,
        rotulo,
        versao,
        nome: item.file.name,
      });
      const x = new XMLHttpRequest();
      x.open("POST", "/api/instaladores?" + q);
      x.setRequestHeader("X-Vertice-Admin", "1");
      x.upload.onprogress = (evento) => {
        if (!evento.lengthComputable) return;
        item.percentual = Math.round((evento.loaded / evento.total) * 100);
        atualizarLinha(item);
      };
      x.onload = () => {
        let corpo = {};
        try { corpo = JSON.parse(x.responseText); } catch { /* response was not JSON */ }
        if (x.status === 201) return resolve({ ok: true, corpo });
        resolve({
          ok: false,
          erro: translateServerError(corpo.erro, corpo.codigo) || T("installers.failed", { status: x.status }),
        });
      };
      x.onerror = () => resolve({ ok: false, erro: T("installers.connectionLost") });
      x.send(item.file);
    });

  botaoEnviar.onclick = async () => {
    const versao = campoVersao.value.trim();
    if (!versao) return mensagem(T("installers.needVersion"), "erro");
    const pendentes = fila.filter((item) => item.status !== "enviado");
    if (!pendentes.length) return mensagem(T("installers.noFiles"), "erro");
    enviando = true;
    mensagem(T("installers.uploading"));
    atualizarBotoes();
    let enviados = 0;
    for (const item of pendentes) {
      item.status = "enviando";
      item.percentual = 0;
      item.erro = "";
      atualizarLinha(item);
      const resposta = await enviarArquivo(item, versao);
      if (resposta.ok) {
        item.status = "enviado";
        item.percentual = 100;
        enviados += 1;
      } else {
        item.status = "erro";
        item.erro = resposta.erro;
      }
      atualizarLinha(item);
    }
    enviando = false;
    atualizarBotoes();
    listInstallers();
    mensagem(
      T("installers.doneCount", { ok: enviados, total: pendentes.length }),
      enviados === pendentes.length ? "ok" : "erro",
    );
  };

  botaoLimpar.onclick = () => {
    if (enviando) return;
    fila = [];
    mensagem("", "");
    renderFila();
  };

  zona.addEventListener("click", (evento) => {
    if (evento.target !== entrada) entrada.click();
  });
  entrada.addEventListener("click", (evento) => evento.stopPropagation());
  entrada.addEventListener("change", () => {
    adicionarArquivos(entrada.files);
    entrada.value = "";
  });
  zona.addEventListener("keydown", (evento) => {
    if (evento.key === "Enter" || evento.key === " ") {
      evento.preventDefault();
      entrada.click();
    }
  });
  for (const tipo of ["dragenter", "dragover"])
    zona.addEventListener(tipo, (evento) => {
      evento.preventDefault();
      evento.stopPropagation();
      zona.classList.add("arrastando");
    });
  for (const tipo of ["dragleave", "dragend"])
    zona.addEventListener(tipo, () => zona.classList.remove("arrastando"));
  zona.addEventListener("drop", (evento) => {
    evento.preventDefault();
    evento.stopPropagation();
    zona.classList.remove("arrastando");
    if (evento.dataTransfer?.files) adicionarArquivos(evento.dataTransfer.files);
  });
  // A file dropped outside the zone must not navigate away from the panel.
  document.addEventListener("dragover", (evento) => evento.preventDefault());
  document.addEventListener("drop", (evento) => {
    if (!evento.target.closest?.("#zona-arrastar")) evento.preventDefault();
  });

  renderFila();

  load().then(ligar);

  // ---- rede: IP bans and timeouts
  const banAviso = $("ban-aviso");
  const banMensagem = (texto, classe = "") => {
    banAviso.textContent = texto || "";
    banAviso.className = classe;
  };
  async function listBans() {
    banMensagem("");
    const resposta = await fetch("/api/banidos");
    if (!resposta.ok) return banMensagem(T("network.error"), "erro");
    const { banidos = [] } = await resposta.json();
    const corpo = $("banidos-lista");
    corpo.replaceChildren();
    if (!banidos.length) {
      const td = document.createElement("td");
      td.colSpan = 6;
      td.className = "vazio";
      td.textContent = T("network.empty");
      corpo.append(document.createElement("tr"));
      corpo.lastChild.append(td);
      return;
    }
    for (const banido of banidos) {
      const tr = document.createElement("tr");
      const celula = (texto) => { const td = document.createElement("td"); td.textContent = texto; tr.append(td); };
      celula(banido.alvoTipo === "tag" ? "@" + banido.tag : banido.ip);
      celula(T(banido.tipo === "timeout" ? "network.timeout" : "network.ban"));
      celula(banido.motivo || "—");
      celula(banido.expiraEm ? new Date(banido.expiraEm).toLocaleString(locale()) : T("network.permanent"));
      celula(new Date(banido.criadoEm).toLocaleString(locale()));
      const td = document.createElement("td");
      const botao = document.createElement("button");
      botao.className = "acao perigo";
      botao.textContent = T("network.remove");
      botao.onclick = async () => {
        const alvo = banido.alvoTipo === "tag" ? "@" + banido.tag : banido.ip;
        if (!confirm(T("network.confirmRemove", { alvo }))) return;
        const caminho = banido.alvoTipo === "tag"
          ? "/api/banidos/tag/" + encodeURIComponent(banido.tag)
          : "/api/banidos/" + encodeURIComponent(banido.ip);
        await fetch(caminho, { method: "DELETE", headers: CABECALHO });
        listBans();
      };
      td.append(botao); tr.append(td); corpo.append(tr);
    }
  }
  $("banir").onclick = async () => {
    banMensagem("");
    const alvo = $("ban-alvo").value.trim();
    const alvoTipo = $("ban-alvo-tipo").value;
    const motivo = $("ban-motivo").value.trim();
    const tipo = $("ban-tipo").value;
    const minutos = Number($("ban-minutos").value);
    if (!alvo) return banMensagem(T("network.needTarget"), "erro");
    try {
      const resposta = await fetch("/api/banidos", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...CABECALHO },
        body: JSON.stringify({
          ...(alvoTipo === "tag" ? { tag: alvo } : { ip: alvo }),
          alvoTipo,
          motivo,
          tipo,
          minutos,
        }),
      });
      const dados = await resposta.json().catch(() => ({}));
      if (!resposta.ok) return banMensagem(dados.erro || T("network.error"), "erro");
      $("ban-alvo").value = "";
      $("ban-motivo").value = "";
      banMensagem(T("network.saved"), "ok");
      listBans();
    } catch {
      banMensagem(T("network.connectionLost"), "erro");
    }
  };

  // ---- temas
  const SLOTS = ["join","move","leave","micOn","micOff","deafenOn","deafenOff","screen","shake","notification"];
  let temaEditando = null;
  let temaArquivoFundo = null;
  let temaPreviewUrl = null;
  let temaAudio = null;
  const temaSons = {};
  const temasAviso = (texto, classe) => { $("temas-aviso").textContent = texto; $("temas-aviso").className = classe || ""; };
  const temaEditorAviso = (texto, classe) => { $("tema-editor-aviso").textContent = texto; $("tema-editor-aviso").className = "aviso " + (classe || ""); };
  const temaInputDate = (ms) => {
    if (!ms) return "";
    const d = new Date(Number(ms));
    const p = (n) => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + "T" + p(d.getHours()) + ":" + p(d.getMinutes());
  };
  const temaQuando = (valor) => valor ? new Date(Number(valor)).toLocaleString(locale()) : "—";
  const temaJanela = (item) => {
    if (!item.startsAt && !item.endsAt) return T("themes.windowAlways");
    const inicio = item.startsAt ? temaQuando(item.startsAt) : "…";
    const fim = item.endsAt ? temaQuando(item.endsAt) : "…";
    return inicio + " → " + fim;
  };
  const temaLuminancia = (cor) => {
    const h = /^#([0-9a-f]{6})$/i.exec(cor || "");
    if (!h) return 0.2;
    const n = parseInt(h[1], 16);
    const canais = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * canais[0] + 0.7152 * canais[1] + 0.0722 * canais[2];
  };
  function revogarSomUrls() {
    for (const entrada of Object.values(temaSons)) {
      if (entrada.file && entrada.url) URL.revokeObjectURL(entrada.url);
    }
  }
  function limparSons() {
    revogarSomUrls();
    for (const slot of SLOTS) delete temaSons[slot];
  }
  function atualizarGruposFundo() {
    const tipo = $("te-bg-tipo").value;
    $("te-grupo-cor").hidden = tipo !== "solid";
    $("te-grupo-gradiente").hidden = tipo !== "gradient";
    $("te-grupo-midia").hidden = tipo !== "media";
  }
  function updateThemePreview() {
    const tipo = $("te-bg-tipo").value;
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
    if (temaPreviewUrl) {
      URL.revokeObjectURL(temaPreviewUrl);
      temaPreviewUrl = null;
    }
    let url = null;
    if (tipo === "media") {
      if (temaArquivoFundo) {
        temaPreviewUrl = URL.createObjectURL(temaArquivoFundo);
        url = temaPreviewUrl;
      } else if (temaEditando?.theme?.background?.kind === "media") {
        const background = temaEditando.theme.background;
        url = background.url ?? (background.assetId
          ? "/themes/" + encodeURIComponent(temaEditando.id) + "/" + encodeURIComponent(background.assetId)
          : null);
      }
    }
    bg.style.backgroundColor = canvas;
    if (tipo === "gradient") {
      bg.style.backgroundImage = "linear-gradient(" + $("te-angulo").value + "deg, " + $("te-de").value + ", " + $("te-para").value + ")";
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
    const shade = document.querySelector("#tema-editor-fundo .tema-preview__shade");
    if (shade) shade.style.background = "rgba(0,0,0," + Number($("te-overlay").value) / 100 + ")";
    $("te-preview-panel").style.background = panel;
    $("te-preview-panel").style.color = temaLuminancia(panel) > 0.48 ? inkLight : ink;
    $("te-preview-light").style.color = inkLight;
    $("te-preview-dot").style.background = accent;
    $("te-preview-button").style.background = accent;
    $("te-preview-button").style.color = temaLuminancia(accent) > 0.48 ? "#0b0d0c" : "#ffffff";
    $("te-preview-online").style.background = online;
    $("te-preview-away").style.background = away;
    $("te-preview-busy").style.background = busy;
    $("te-preview-offline").style.borderColor = offline;
    $("te-preview-ping").style.color = online;
    $("te-preview-ping").querySelector("i").style.background = online;
    const avatarCores = [
      ["te-avatar-a", "te-preview-avatar-a"],
      ["te-avatar-b", "te-preview-avatar-b"],
      ["te-avatar-c", "te-preview-avatar-c"],
      ["te-avatar-d", "te-preview-avatar-d"],
    ];
    for (const [inputId, previewId] of avatarCores) {
      const cor = $(inputId).value;
      $(previewId).style.background = cor;
      $(previewId).style.color = temaLuminancia(cor) > 0.48 ? "#0b0d0c" : "#ffffff";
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
    const box = $("te-sons");
    box.replaceChildren();
    for (const slot of SLOTS) {
      const entrada = temaSons[slot];
      const row = document.createElement("div");
      row.className = "tema-som";
      const nome = document.createElement("span");
      nome.className = "tema-som__nome";
      nome.textContent = T("themes.slot." + slot);
      const valor = document.createElement("span");
      valor.className = "tema-som__valor";
      valor.textContent = entrada?.file ? entrada.file.name : (entrada ? T("themes.customSound") : T("themes.defaultSound"));
      const ouvir = document.createElement("button");
      ouvir.type = "button"; ouvir.className = "acao"; ouvir.textContent = T("themes.listen");
      ouvir.disabled = !entrada?.url;
      ouvir.onclick = () => {
        if (!entrada?.url) return;
        try {
          if (temaAudio) temaAudio.pause();
          temaAudio = new Audio(entrada.url);
          void temaAudio.play().catch(() => {});
        } catch { /* no preview */ }
      };
      const enviar = document.createElement("button");
      enviar.type = "button"; enviar.className = "acao"; enviar.textContent = T("themes.upload");
      const arquivo = document.createElement("input");
      arquivo.type = "file"; arquivo.hidden = true;
      arquivo.accept = "audio/mpeg,audio/ogg,audio/wav,audio/webm,audio/mp4";
      arquivo.onchange = () => {
        const file = arquivo.files?.[0];
        arquivo.value = "";
        if (!file) return;
        if (entrada?.file && entrada.url) URL.revokeObjectURL(entrada.url);
        temaSons[slot] = { file, url: URL.createObjectURL(file) };
        renderSons();
      };
      enviar.onclick = () => arquivo.click();
      const padrao = document.createElement("button");
      padrao.type = "button"; padrao.className = "acao"; padrao.textContent = T("themes.useDefault");
      padrao.disabled = !entrada;
      padrao.onclick = () => {
        const atual = temaSons[slot];
        if (atual?.file && atual.url) URL.revokeObjectURL(atual.url);
        delete temaSons[slot];
        renderSons();
      };
      row.append(nome, valor, ouvir, enviar, padrao);
      row.append(arquivo);
      box.append(row);
    }
  }
  function abrirEditor(item) {
    temaEditando = item ?? null;
    temaArquivoFundo = null;
    $("te-wallpaper-arquivo").value = "";
    limparSons();
    const theme = item?.theme ?? {};
    const palette = theme.palette ?? {};
    $("tema-editor-titulo").textContent = item ? T("themes.edit") : T("themes.newTheme");
    $("tema-editor-salvar").textContent = item ? T("themes.save") : T("themes.create");
    $("te-nome").value = item?.name ?? "";
    $("te-inicio").value = temaInputDate(item?.startsAt);
    $("te-fim").value = temaInputDate(item?.endsAt);
    $("te-forcar").checked = Boolean(item?.forced);
    $("te-desativado").checked = Boolean(item?.disabled);
    const bgKind = theme.background?.kind ?? "solid";
    $("te-bg-tipo").value = bgKind;
    $("te-cor").value = theme.background?.kind === "solid" ? theme.background.color : (palette.canvas ?? "#101312");
    $("te-de").value = theme.background?.kind === "gradient" ? theme.background.from : "#112b36";
    $("te-para").value = theme.background?.kind === "gradient" ? theme.background.to : "#0b1018";
    $("te-angulo").value = theme.background?.kind === "gradient" ? theme.background.angle : 135;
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
    $("te-wallpaper-nome").textContent = theme.background?.kind === "media" ? T("themes.currentWallpaper") : "";
    for (const [slot, source] of Object.entries(theme.soundOverrides ?? {})) {
      const url = source?.url ?? (source?.assetId && item
        ? "/themes/" + encodeURIComponent(item.id) + "/" + encodeURIComponent(source.assetId)
        : null);
      if (url) temaSons[slot] = { source, url };
    }
    atualizarGruposFundo();
    renderSons();
    updateThemePreview();
    $("tema-editor-aviso").textContent = "";
    $("tema-editor-fundo").hidden = false;
    $("te-nome").focus();
  }
  function fecharEditor() {
    $("tema-editor-fundo").hidden = true;
    temaEditando = null;
    temaArquivoFundo = null;
    $("te-wallpaper-arquivo").value = "";
    limparSons();
    if (temaPreviewUrl) { URL.revokeObjectURL(temaPreviewUrl); temaPreviewUrl = null; }
    if (temaAudio) { temaAudio.pause(); temaAudio = null; }
  }
  async function enviarArquivoTema(id, kind, slot, file) {
    const q = new URLSearchParams({ kind });
    if (slot) q.set("slot", slot);
    const resposta = await fetch("/api/themes/" + encodeURIComponent(id) + "/asset?" + q, {
      method: "POST",
      headers: { "Content-Type": file.type || "application/octet-stream", ...CABECALHO },
      body: file,
    });
    if (!resposta.ok) {
      const erro = await resposta.json().catch(() => ({}));
      throw new Error(erro.erro || T("themes.uploadFailed"));
    }
  }
  async function listTemas() {
    const resposta = await fetch("/api/themes");
    if (!resposta.ok) return temasAviso(T("themes.listFailed"), "erro");
    const dados = await resposta.json();
    const corpo = $("temas-lista");
    corpo.replaceChildren();
    if (!dados.themes.length) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = 6; td.className = "vazio"; td.textContent = T("themes.empty");
      tr.append(td); corpo.append(tr); return;
    }
    for (const item of dados.themes) {
      const tr = document.createElement("tr");
      const celula = (texto, classe) => { const td = document.createElement("td"); td.textContent = texto; if (classe) td.className = classe; tr.append(td); };
      celula(item.name);
      celula(temaJanela(item), "tema-janela");
      const force = document.createElement("input");
      force.type = "checkbox"; force.checked = Boolean(item.forced);
      force.onchange = async () => {
        await fetch("/api/themes/" + encodeURIComponent(item.id), {
          method: "PATCH", headers: { "Content-Type": "application/json", ...CABECALHO },
          body: JSON.stringify({ forced: force.checked }),
        });
        listTemas();
      };
      const tdForce = document.createElement("td"); tdForce.append(force); tr.append(tdForce);
      const disabled = document.createElement("input");
      disabled.type = "checkbox"; disabled.checked = Boolean(item.disabled);
      disabled.onchange = async () => {
        await fetch("/api/themes/" + encodeURIComponent(item.id), {
          method: "PATCH", headers: { "Content-Type": "application/json", ...CABECALHO },
          body: JSON.stringify({ disabled: disabled.checked }),
        });
        listTemas();
      };
      const tdDisabled = document.createElement("td"); tdDisabled.append(disabled); tr.append(tdDisabled);
      celula(String(Object.keys(item.assets || {}).length));
      const td = document.createElement("td");
      const actions = document.createElement("div");
      actions.className = "barra"; actions.style.margin = "0";
      const editar = document.createElement("button");
      editar.type = "button"; editar.className = "acao"; editar.textContent = T("themes.edit");
      editar.onclick = () => abrirEditor(item);
      const duplicar = document.createElement("button");
      duplicar.type = "button"; duplicar.className = "acao"; duplicar.textContent = T("themes.duplicate");
      duplicar.onclick = async () => {
        const resposta = await fetch("/api/themes/" + encodeURIComponent(item.id) + "/duplicate", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...CABECALHO },
          body: JSON.stringify({ name: item.name + " " + T("themes.copySuffix") }),
        });
        if (!resposta.ok) {
          const erro = await resposta.json().catch(() => ({}));
          return temasAviso(erro.erro || T("themes.duplicateFailed"), "erro");
        }
        temasAviso(T("themes.duplicated"), "ok");
        listTemas();
      };
      const excluir = document.createElement("button");
      excluir.type = "button"; excluir.className = "acao perigo"; excluir.textContent = T("themes.delete");
      excluir.onclick = async () => {
        if (!confirm(T("themes.confirmDelete", { name: item.name }))) return;
        await fetch("/api/themes/" + encodeURIComponent(item.id), { method: "DELETE", headers: CABECALHO });
        listTemas();
      };
      actions.append(editar, duplicar, excluir); td.append(actions); tr.append(td);
      corpo.append(tr);
    }
  }
  async function salvarEditor() {
    const name = $("te-nome").value.trim();
    if (!name) return temaEditorAviso(T("themes.nameRequired"), "erro");
    const tipo = $("te-bg-tipo").value;
    const existente = temaEditando?.theme ?? {};
    let background;
    if (tipo === "solid") background = { kind: "solid", color: $("te-cor").value };
    else if (tipo === "gradient") background = { kind: "gradient", from: $("te-de").value, to: $("te-para").value, angle: Number($("te-angulo").value) };
    else if (temaArquivoFundo) background = { kind: "media", mime: temaArquivoFundo.type || "image/*" };
    else if (existente.background?.kind === "media") background = existente.background;
    else return temaEditorAviso(T("themes.imageRequired"), "erro");
    const soundOverrides = {};
    for (const [slot, entrada] of Object.entries(temaSons)) {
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
    const inicioMs = $("te-inicio").value ? new Date($("te-inicio").value).getTime() : null;
    const fimMs = $("te-fim").value ? new Date($("te-fim").value).getTime() : null;
    if (inicioMs && fimMs && fimMs <= inicioMs) {
      return temaEditorAviso(T("themes.windowInvalid"), "erro");
    }
    const body = {
      name,
      startsAt: Number.isFinite(inicioMs) ? inicioMs : null,
      endsAt: Number.isFinite(fimMs) ? fimMs : null,
      forced: $("te-forcar").checked,
      disabled: $("te-desativado").checked,
      theme,
    };
    const url = temaEditando ? "/api/themes/" + encodeURIComponent(temaEditando.id) : "/api/themes";
    const resposta = await fetch(url, {
      method: temaEditando ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json", ...CABECALHO },
      body: JSON.stringify(body),
    });
    if (!resposta.ok) {
      const erro = await resposta.json().catch(() => ({}));
      return temaEditorAviso(erro.erro || T("themes.saveFailed"), "erro");
    }
    const salvo = await resposta.json();
    const id = temaEditando?.id ?? salvo?.theme?.id;
    try {
      if (temaArquivoFundo && id) await enviarArquivoTema(id, "background", null, temaArquivoFundo);
      for (const [slot, entrada] of Object.entries(temaSons)) {
        if (entrada.file && id) await enviarArquivoTema(id, "sound", slot, entrada.file);
      }
    } catch (error) {
      temaEditorAviso(String(error?.message ?? error), "erro");
      listTemas();
      return;
    }
    const editing = Boolean(temaEditando);
    fecharEditor();
    temasAviso(T(editing ? "themes.saved" : "themes.created"), "ok");
    listTemas();
  }
  async function listPacks() {
    const dados = await (await fetch("/api/themes")).json();
    const corpo = $("packs-lista");
    corpo.replaceChildren();
    if (!dados.packs.length) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = 3; td.className = "vazio"; td.textContent = T("themes.emptyPacks");
      tr.append(td); corpo.append(tr); return;
    }
    for (const item of dados.packs) {
      const tr = document.createElement("tr");
      const name = document.createElement("td"); name.textContent = item.name; tr.append(name);
      const slots = document.createElement("td"); slots.textContent = String(Object.keys(item.slots || {}).length); tr.append(slots);
      const actionsCell = document.createElement("td");
      const actions = document.createElement("div"); actions.className = "barra"; actions.style.margin = "0";
      const slot = document.createElement("select");
      for (const value of SLOTS) {
        const option = document.createElement("option"); option.value = value; option.textContent = T("themes.slot." + value); slot.append(option);
      }
      const enviar = document.createElement("button"); enviar.type = "button"; enviar.className = "acao"; enviar.textContent = T("themes.upload");
      const arquivo = document.createElement("input"); arquivo.type = "file"; arquivo.hidden = true;
      arquivo.accept = "audio/mpeg,audio/ogg,audio/wav,audio/webm,audio/mp4";
      arquivo.onchange = async () => {
        const file = arquivo.files?.[0]; arquivo.value = "";
        if (!file) return;
        const resposta = await fetch("/api/themes/packs/" + encodeURIComponent(item.id) + "/asset?slot=" + encodeURIComponent(slot.value), {
          method: "POST", headers: { "Content-Type": file.type || "application/octet-stream", ...CABECALHO }, body: file,
        });
        if (!resposta.ok) {
          const erro = await resposta.json().catch(() => ({}));
          return temasAviso(erro.erro || T("themes.uploadFailed"), "erro");
        }
        temasAviso(T("themes.uploaded"), "ok"); listPacks();
      };
      enviar.onclick = () => arquivo.click();
      const remove = document.createElement("button"); remove.className = "acao perigo"; remove.textContent = T("themes.delete");
      remove.onclick = async () => {
        if (!confirm(T("themes.packConfirmDelete", { name: item.name }))) return;
        await fetch("/api/themes/packs/" + encodeURIComponent(item.id), { method: "DELETE", headers: CABECALHO });
        listPacks();
      };
      actions.append(slot, enviar, arquivo, remove); actionsCell.append(actions); tr.append(actionsCell);
      corpo.append(tr);
    }
  }
  $("tema-novo").onclick = () => abrirEditor(null);
  $("temas-recarregar").onclick = () => { listTemas(); listPacks(); };
  $("tema-editor-fechar").onclick = fecharEditor;
  $("tema-editor-cancelar").onclick = fecharEditor;
  $("tema-editor-salvar").onclick = salvarEditor;
  $("te-bg-tipo").onchange = () => { atualizarGruposFundo(); updateThemePreview(); };
  $("te-wallpaper").onclick = () => $("te-wallpaper-arquivo").click();
  $("te-wallpaper-arquivo").onchange = () => {
    temaArquivoFundo = $("te-wallpaper-arquivo").files?.[0] ?? null;
    $("te-wallpaper-nome").textContent = temaArquivoFundo ? temaArquivoFundo.name : "";
    updateThemePreview();
  };
  for (const id of ["te-cor","te-de","te-para","te-angulo","te-accent","te-ink","te-ink-light","te-muted","te-canvas","te-panel","te-panel-soft","te-danger","te-warning","te-online","te-away","te-busy","te-offline","te-avatar-a","te-avatar-b","te-avatar-c","te-avatar-d","te-bot","te-mention","te-link","te-command-prefix","te-command-name","te-attachment","te-preview","te-overlay","te-blur","te-fit","te-position"])
    $(id).oninput = updateThemePreview;
  $("pack-criar").onclick = async () => {
    const name = $("pack-nome").value.trim();
    if (!name) return temasAviso(T("themes.nameRequired"), "erro");
    const resposta = await fetch("/api/themes/packs", {
      method: "POST", headers: { "Content-Type": "application/json", ...CABECALHO }, body: JSON.stringify({ name }),
    });
    if (!resposta.ok) {
      const erro = await resposta.json().catch(() => ({}));
      return temasAviso(erro.erro || T("themes.packCreateFailed"), "erro");
    }
    $("pack-nome").value = "";
    temasAviso(T("themes.packCreated"), "ok");
    listPacks();
  };

  // ---- usuários
  let usuarios = [];
  let usuarioEditando = null;

  function avisoDeUsuarios(texto, classe = "") {
    const aviso = $("usuarios-aviso");
    aviso.textContent = texto;
    aviso.className = "aviso" + (classe ? " " + classe : "");
  }

  async function listUsuarios() {
    try {
      const resposta = await fetch("/api/usuarios");
      const dados = await resposta.json().catch(() => ({}));
      if (!resposta.ok) {
        avisoDeUsuarios(
          resposta.status === 409
            ? T("users.unavailable")
            : translateServerError(dados.erro, dados.codigo) || T("users.listFailed"),
          "erro",
        );
        $("usuarios-lista").replaceChildren();
        return;
      }
      avisoDeUsuarios("");
      usuarios = dados.usuarios ?? [];
      renderUsuarios();
    } catch (error) {
      avisoDeUsuarios(error.message, "erro");
    }
  }

  function renderUsuarios() {
    const corpo = $("usuarios-lista");
    corpo.replaceChildren();
    if (!usuarios.length) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = 8;
      td.className = "vazio";
      td.textContent = T("users.empty");
      tr.append(td);
      corpo.append(tr);
      return;
    }
    for (const usuario of usuarios) {
      const tr = document.createElement("tr");
      const celula = (texto, classe) => {
        const td = document.createElement("td");
        td.textContent = texto;
        if (classe) td.className = classe;
        tr.append(td);
      };
      celula("@" + usuario.usuario);
      celula(usuario.exibicao);
      celula(usuario.email || "—");
      celula(usuario.dono ? T("users.owner") : usuario.cargo?.nome || "—");
      celula(usuario.comSenha ? T("users.yes") : T("users.no"));
      celula(
        usuario.online ? "●" : "—",
        usuario.online ? "usuario-online" : "usuario-offline",
      );
      celula(
        usuario.criadaEm
          ? new Date(usuario.criadaEm).toLocaleDateString(locale())
          : "—",
      );
      const td = document.createElement("td");
      const editar = document.createElement("button");
      editar.className = "acao";
      editar.textContent = T("users.edit");
      editar.onclick = () => abrirUsuario(usuario.id);
      td.append(editar);
      tr.append(td);
      corpo.append(tr);
    }
  }

  function abrirUsuario(id) {
    const usuario = usuarios.find((item) => item.id === id);
    if (!usuario) return;
    usuarioEditando = usuario;
    $("u-titulo").textContent = "@" + usuario.usuario;
    $("u-usuario").value = usuario.usuario;
    $("u-exibicao").value = usuario.exibicao;
    $("u-senha").value = "";
    $("u-aviso").textContent = "";
    $("u-aviso").className = "aviso";
    $("usuario-editor").hidden = false;
    $("usuario-editor").scrollIntoView({ block: "nearest" });
  }

  function fecharUsuario() {
    usuarioEditando = null;
    $("usuario-editor").hidden = true;
    $("u-senha").value = "";
    $("u-aviso").textContent = "";
    $("u-aviso").className = "aviso";
  }

  async function salvarUsuario() {
    if (!usuarioEditando) return;
    const usuario = $("u-usuario").value.trim();
    const exibicao = $("u-exibicao").value.trim();
    const senha = $("u-senha").value;
    const corpo = {};
    if (usuario !== usuarioEditando.usuario) corpo.usuario = usuario;
    if (exibicao !== usuarioEditando.exibicao) corpo.exibicao = exibicao;
    if (senha) corpo.senha = senha;
    const aviso = $("u-aviso");
    if (!Object.keys(corpo).length) {
      aviso.textContent = T("users.nothing");
      aviso.className = "aviso erro";
      return;
    }
    let resposta;
    try {
      resposta = await fetch(
        "/api/usuarios/" + encodeURIComponent(usuarioEditando.id),
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json", ...CABECALHO },
          body: JSON.stringify(corpo),
        },
      );
    } catch (error) {
      aviso.textContent = error.message;
      aviso.className = "aviso erro";
      return;
    }
    const dados = await resposta.json().catch(() => ({}));
    if (!resposta.ok) {
      aviso.textContent =
        translateServerError(dados.erro, dados.codigo) ||
        dados.erro ||
        T("users.failed");
      aviso.className = "aviso erro";
      return;
    }
    fecharUsuario();
    await listUsuarios();
    avisoDeUsuarios(T("users.saved"), "ok");
  }

  $("u-salvar").onclick = salvarUsuario;
  $("u-cancelar").onclick = fecharUsuario;

  // ---- bots
  const marcar = (caixa, valores, aoMudar) => {
    caixa.replaceChildren();
    if (!valores.length) { caixa.textContent = T("bots.noChannels"); return; }
    for (const sala of valores) {
      const rotulo = document.createElement("label");
      rotulo.style.cssText = "flex-direction:row;align-items:center;gap:4px;margin:0 10px 4px 0";
      const entrada = document.createElement("input");
      entrada.type = "checkbox"; entrada.value = sala.code;
      if (aoMudar) entrada.checked = aoMudar(sala);
      const texto = document.createElement("span");
      texto.textContent = sala.name + " (" + sala.code + ")";
      rotulo.append(entrada, texto); caixa.append(rotulo);
    }
  };
  const escolhidos = (caixa) => [...caixa.querySelectorAll("input:checked")].map((i) => i.value);
  /** "All": clears individual selections (the asterisk already covers them) and disables the list. */
  const toggleAll = (idCaixa, idTodos) => {
    $(idTodos).onchange = () => {
      const todos = $(idTodos).checked;
      const caixa = $(idCaixa);
      caixa.style.opacity = todos ? "0.45" : "";
      for (const entrada of caixa.querySelectorAll("input")) {
        entrada.disabled = todos;
        if (todos) entrada.checked = false;
      }
    };
  };
  toggleAll("b-texto", "b-texto-todos");
  toggleAll("b-voz", "b-voz-todos");
  /** Channels to send to: the asterisk when "all" is checked. */
  const selectedChannels = (idCaixa, idTodos) =>
    $(idTodos).checked ? ["*"] : escolhidos($(idCaixa));
  let panelRooms = [];
  let panelBots = [];

  async function listBots() {
    const r = await fetch("/api/bots");
    const corpo = await r.json();
    const aviso = $("bots-aviso");
    if (!r.ok) { aviso.textContent = translateServerError(corpo.erro, corpo.codigo) || T("bots.listFailed"); aviso.className = "erro"; return; }
    aviso.textContent = ""; aviso.className = "";
    panelBots = corpo.bots; panelRooms = corpo.salas;
    marcar($("b-texto"), panelRooms.filter((s) => s.tipo === "texto"));
    marcar($("b-voz"), panelRooms.filter((s) => s.tipo !== "texto"));

    const corpoTabela = $("bots-lista"); corpoTabela.replaceChildren();
    if (!panelBots.length) {
      const tr = document.createElement("tr"); const td = document.createElement("td");
      td.colSpan = 7; td.className = "vazio"; td.textContent = T("bots.empty");
      tr.append(td); corpoTabela.append(tr); return;
    }
    const botCell = (bot) => {
      const td = document.createElement("td");
      const caixa = document.createElement("div"); caixa.className = "bot-cell";
      const rotulo = document.createElement("label"); rotulo.className = "bot-avatar"; rotulo.title = T("bots.changeAvatar"); rotulo.setAttribute("aria-label", T("bots.changeAvatar")); rotulo.tabIndex = 0;
      if (bot.avatar) {
        const imagem = document.createElement("img"); imagem.src = bot.avatar; imagem.alt = ""; rotulo.append(imagem);
      } else {
        const inicial = document.createElement("span"); inicial.textContent = (bot.exibicao || bot.usuario || "?").slice(0, 1).toUpperCase(); rotulo.append(inicial);
      }
      const lapis = document.createElement("span"); lapis.className = "bot-avatar-edit"; lapis.textContent = "✎"; rotulo.append(lapis);
      const entrada = document.createElement("input"); entrada.type = "file"; entrada.accept = "image/png,image/jpeg,image/gif,image/webp"; entrada.hidden = true;
      entrada.onchange = async () => {
        const arquivo = entrada.files?.[0]; entrada.value = "";
        if (!arquivo) return;
        const aviso = $("bots-aviso");
        const resposta = await fetch("/api/bots/" + bot.id + "/avatar", {
          method: "POST",
          headers: { "Content-Type": arquivo.type, ...CABECALHO },
          body: arquivo,
        });
        const dados = await resposta.json().catch(() => ({}));
        if (!resposta.ok) {
          aviso.textContent = translateServerError(dados.erro, dados.codigo) || T("bots.avatarFailed"); aviso.className = "erro";
          return;
        }
        listBots();
      };
      rotulo.append(entrada);
      rotulo.onkeydown = (evento) => { if (evento.key === "Enter" || evento.key === " ") { evento.preventDefault(); entrada.click(); } };
      const nome = document.createElement("span"); nome.className = "bot-name"; nome.textContent = bot.exibicao + (bot.desativadoEm ? T("bots.disabled") : "");
      caixa.append(rotulo, nome); td.append(caixa);
      return td;
    };
    for (const bot of panelBots) {
      const tr = document.createElement("tr");
      const celula = (texto, classe) => { const td = document.createElement("td"); td.textContent = texto; if (classe) td.className = classe; tr.append(td); };
      tr.append(botCell(bot));
      celula("@" + bot.usuario);
      celula(bot.canaisTexto.map((c) => (c.code === "*" ? T("bots.all") : c.code) + (c.escutar ? "" : T("bots.speakOnly")) + (c.falar ? "" : T("bots.listenOnly")) + (c.prefix ? " " + c.prefix : "")).join(", ") || "—");
      celula(bot.canaisVoz.map((code) => (code === "*" ? T("bots.all") : code)).join(", ") || "—");
      celula(bot.intents.join(", "));
      celula(bot.ultimoUsoEm ? new Date(bot.ultimoUsoEm).toLocaleString(locale()) : T("bots.never"));
      const td = document.createElement("td");
      const botao = (texto, classe, aoClicar) => {
        const b = document.createElement("button"); b.className = "acao " + (classe || ""); b.textContent = texto;
        b.style.marginRight = "6px"; b.onclick = aoClicar; td.append(b);
      };
      botao(T("bots.rotate"), "", async () => {
        if (!confirm(T("bots.rotateConfirm", { usuario: bot.usuario }))) return;
        const resposta = await fetch("/api/bots/" + bot.id + "/token", { method: "POST", headers: CABECALHO });
        const dados = await resposta.json();
        if (!resposta.ok) return showToken(translateServerError(dados.erro, dados.codigo) || T("bots.failed"), null);
        showToken(T("bots.tokenNew", { usuario: bot.usuario }), dados.token);
        listBots();
      });
      botao(bot.webhook ? T("bots.webhook") : T("bots.createWebhook"), "", async () => {
        if (bot.webhook && !confirm(T("bots.webhookConfirm", { usuario: bot.usuario }))) return;
        const resposta = await fetch("/api/bots/" + bot.id + "/webhook", { method: "POST", headers: CABECALHO });
        const dados = await resposta.json();
        if (!resposta.ok) return showToken(translateServerError(dados.erro, dados.codigo) || T("bots.failed"), null);
        showWebhook(dados);
        listBots();
      });
      if (bot.webhook)
        botao(T("bots.removeWebhook"), "perigo", async () => {
          if (!confirm(T("bots.removeWebhookConfirm", { usuario: bot.usuario }))) return;
          await fetch("/api/bots/" + bot.id + "/webhook", { method: "DELETE", headers: CABECALHO });
          listBots();
        });
      botao(T("bots.revoke"), "perigo", async () => {
        if (!confirm(T("bots.revokeConfirm", { usuario: bot.usuario }))) return;
        await fetch("/api/bots/" + bot.id + "/token", { method: "DELETE", headers: CABECALHO });
        listBots();
      });
      botao(bot.desativadoEm ? T("bots.activate") : T("bots.deactivate"), "", async () => {
        await fetch("/api/bots/" + bot.id + "/" + (bot.desativadoEm ? "ativar" : "desativar"), { method: "POST", headers: CABECALHO });
        listBots();
      });
      botao(T("bots.delete"), "perigo", async () => {
        if (!confirm(T("bots.deleteConfirm", { usuario: bot.usuario }))) return;
        await fetch("/api/bots/" + bot.id, { method: "DELETE", headers: CABECALHO });
        listBots();
      });
      tr.append(td); corpoTabela.append(tr);
    }
  }

  function showToken(titulo, token) {
    const caixa = $("b-saida"); caixa.replaceChildren();
    const tituloEl = document.createElement("div"); tituloEl.textContent = titulo; caixa.append(tituloEl);
    if (!token) { caixa.className = "erro"; return; }
    caixa.className = "ok";
    const codigo = document.createElement("code");
    codigo.textContent = token;
    codigo.style.cssText = "display:block;padding:8px;margin:6px 0;background:var(--canvas);border:1px solid var(--line);border-radius:6px;overflow-wrap:anywhere";
    const copiar = document.createElement("button"); copiar.className = "acao"; copiar.textContent = T("bots.copy");
    copiar.onclick = () => navigator.clipboard.writeText(token).then(() => { copiar.textContent = T("bots.copied"); setTimeout(() => { copiar.textContent = T("bots.copy"); }, 1500); });
    caixa.append(codigo, copiar);
  }

  /** The webhook is a URL with a secret: show it once and explain how to use it. */
  function showWebhook({ caminho }) {
    const caixa = $("b-saida");
    showToken(
      T("bots.webhookCreated"),
      location.origin + caminho + "?canal=PATIO",
    );
    const dica = document.createElement("div");
    dica.style.cssText = "margin-top:8px;color:var(--muted);font-size:12px";
    dica.textContent = T("bots.webhookHint");
    caixa.append(dica);
  }

  $("b-criar").onclick = async () => {
    const intents = [...document.querySelectorAll(".b-intent:checked")].map((i) => i.value);
    const canaisTexto = selectedChannels("b-texto", "b-texto-todos").map((code) => ({ code, escutar: true, falar: true, prefix: $("b-prefix").value.trim() || null }));
    const corpo = {
      nome: $("b-nome").value, exibicao: $("b-exibicao").value, usuario: $("b-usuario").value,
      prefix: $("b-prefix").value, intents, canaisTexto, canaisVoz: selectedChannels("b-voz", "b-voz-todos"),
    };
    const resposta = await fetch("/api/bots", { method: "POST", headers: { "Content-Type": "application/json", ...CABECALHO }, body: JSON.stringify(corpo) });
    const dados = await resposta.json();
    if (!resposta.ok) return showToken(translateServerError(dados.erro, dados.codigo) || T("bots.createFailed"), null);
    showToken(T("bots.created"), dados.token);
    $("b-nome").value = ""; $("b-exibicao").value = ""; $("b-usuario").value = "";
    listBots();
  };

  function reloadAll() {
    load();
    listInstallers();
    listTemas();
    listPacks();
    if (!$("usuarios-aba").hidden) listUsuarios();
    listBots();
  }

  updateThemePreview();

})();
</script>
</body>
</html>`;
