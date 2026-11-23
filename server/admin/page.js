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
  button.acao { cursor:pointer; } button.acao:hover { border-color:var(--lime); } button.perigo:hover { border-color:var(--erro); color:var(--erro); }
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
</style>
</head>
<body>
<header>
  <h1><span>Vértice</span> · <span data-i18n="brand">painel</span></h1>
  <nav>
    <button id="aba-logs" class="ativa" data-i18n="tabs.logs">Logs</button>
    <button id="aba-instaladores" data-i18n="tabs.installers">Instaladores</button>
    <button id="aba-usuarios" data-i18n="tabs.users">Usuários</button>
    <button id="aba-bots" data-i18n="tabs.bots">Bots</button>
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
      "tabs.network": "Rede",
      "tabs.users": "Usuários",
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
      "tabs.network": "Network",
      "tabs.users": "Users",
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
      "tabs.network": "Red",
      "tabs.users": "Usuarios",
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
  const tabs = { logs: ["aba-logs", "logs-aba"], instaladores: ["aba-instaladores", "instaladores-aba"], usuarios: ["aba-usuarios", "usuarios-aba"], bots: ["aba-bots", "bots-aba"], rede: ["aba-rede", "rede-aba"] };
  for (const [nome, [botao, secao]] of Object.entries(tabs))
    $(botao).onclick = () => {
      for (const [b, s] of Object.values(tabs)) { $(b).classList.toggle("ativa", b === botao); $(s).hidden = s !== secao; }
      if (nome === "instaladores") listInstallers();
      if (nome === "usuarios") listUsuarios();
      if (nome === "bots") listBots();
      if (nome === "rede") listBans();
    };

  // ---- logs
  const LEVELS = { info: 0, aviso: 1, erro: 2 };
  const caixa = $("logs");
  let linhas = 0;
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
    const noFim = caixa.scrollTop + caixa.clientHeight >= caixa.scrollHeight - 30;
    caixa.append(linha(e)); linhas++;
    while (caixa.childElementCount > 3000) { caixa.firstChild.remove(); linhas--; }
    $("contagem").textContent = T("logs.events", { count: linhas });
    if (noFim) caixa.scrollTop = caixa.scrollHeight;
  }
  async function load() {
    const q = new URLSearchParams({ nivel: $("nivel").value, busca: $("busca").value, limite: "1000" });
    const r = await fetch("/api/logs?" + q);
    caixa.replaceChildren(); linhas = 0;
    (await r.json()).eventos.forEach(adicionar);
    caixa.scrollTop = caixa.scrollHeight;
  }
  $("nivel").onchange = load; $("busca").oninput = load; $("limpar").onclick = () => { caixa.replaceChildren(); linhas = 0; $("contagem").textContent = ""; };
  function ligar() {
    const fonte = new EventSource("/api/logs/ao-vivo");
    fonte.onopen = () => { $("estado").className = "ok"; $("estado").textContent = T("status.live"); };
    fonte.onerror = () => { $("estado").className = "fora"; $("estado").textContent = T("status.reconnecting"); };
    fonte.onmessage = (m) => { if (!$("pausa").checked) { const e = JSON.parse(m.data); if (passa(e)) adicionar(e); } };
  }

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
    if (!$("usuarios-aba").hidden) listUsuarios();
    listBots();
  }

})();
</script>
</body>
</html>`;
