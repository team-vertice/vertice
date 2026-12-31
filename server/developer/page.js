// Standalone developer panel page: no framework or build step, matching the
// admin panel approach. Every dynamic value enters the DOM through textContent.
export const PAGE = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Vértice — painel do desenvolvedor</title>
<link rel="icon" href="data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA2NCA2NCI+PHJlY3Qgd2lkdGg9IjY0IiBoZWlnaHQ9IjY0IiByeD0iMTUiIGZpbGw9IiMxMDEzMTIiLz48Y2lyY2xlIGN4PSIzMiIgY3k9IjMyIiByPSIyMS41IiBmaWxsPSJub25lIiBzdHJva2U9IiNjN2YyNzciIHN0cm9rZS13aWR0aD0iNCIvPjxnIGZpbGw9IiNjN2YyNzciIHRyYW5zZm9ybT0icm90YXRlKC0xMiAzMiAzMikiPjxyZWN0IHg9IjIzLjUiIHk9IjI1IiB3aWR0aD0iNCIgaGVpZ2h0PSIxMiIgcng9IjIiLz48cmVjdCB4PSIzMCIgeT0iMjAuNSIgd2lkdGg9IjQiIGhlaWdodD0iMjEiIHJ4PSIyIi8+PHJlY3QgeD0iMzYuNSIgeT0iMjciIHdpZHRoPSI0IiBoZWlnaHQ9IjEwIiByeD0iMiIvPjwvZz48L3N2Zz4=">
<style>
  :root { --canvas:#101312; --panel:#171a19; --panel-soft:#1c201e; --line:#2a2f2d; --ink:#e9e9e2; --muted:#9aa09a; --faint:#6f756f; --lime:#c7f277; --yellow:#f0c674; --erro:#ef806b; --blue:#7dd3fc; }
  * { box-sizing:border-box; }
  [hidden] { display:none !important; }
  body { margin:0; background:var(--canvas); color:var(--ink); font:14px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif; }
  header.top { display:flex; align-items:center; gap:16px; padding:12px 20px; border-bottom:1px solid var(--line); background:var(--panel); }
  header.top h1 { margin:0; font-size:16px; font-weight:650; }
  header.top h1 span.brand { color:var(--lime); }
  .spacer { margin-left:auto; }
  .muted { color:var(--muted); } .faint { color:var(--faint); font-size:12px; }
  main { padding:20px; max-width:1180px; margin:0 auto; }
  h2 { margin:0 0 6px; font-size:18px; } h3 { margin:0 0 6px; font-size:14px; }
  p { margin:0 0 8px; }
  button, input, select, textarea { font:inherit; }
  button.action, input, select, textarea { border:1px solid var(--line); border-radius:8px; color:var(--ink); background:var(--panel); padding:8px 10px; }
  button.action, .link-button { cursor:pointer; }
  button.action:hover, .link-button:hover { border-color:var(--lime); }
  button.action.primary { background:var(--lime); border-color:var(--lime); color:var(--canvas); font-weight:650; }
  button.action.danger { color:var(--erro); border-color:color-mix(in srgb,var(--erro) 45%,var(--line)); }
  button.action:disabled { opacity:.5; cursor:default; }
  input[type=file] { padding:6px; }
  label.field { display:flex; flex-direction:column; gap:5px; margin-bottom:12px; color:var(--muted); font-size:12px; }
  label.field input, label.field textarea { width:100%; color:var(--ink); }
  textarea { resize:vertical; min-height:88px; }
  .card, .panel { padding:16px; border:1px solid var(--line); border-radius:12px; background:var(--panel); }
  .card { width:min(100%,420px); margin:40px auto; }
  .card h2 { margin-bottom:4px; }
  .card button.wide { width:100%; }
  .card .divider { display:flex; align-items:center; gap:10px; margin:14px 0 4px; color:var(--faint); font-size:11px; text-transform:uppercase; letter-spacing:.08em; }
  .card .divider::before, .card .divider::after { content:""; flex:1; height:1px; background:var(--line); }
  .error { color:var(--erro); min-height:20px; font-size:12px; }
  .ok { color:var(--lime); font-size:12px; }
  .notice { min-height:22px; margin:0 0 12px; font-size:12px; color:var(--muted); }
  .notice.error { color:var(--erro); } .notice.ok { color:var(--lime); }
  nav.tabs { display:flex; flex-wrap:wrap; gap:6px; margin-bottom:14px; border-bottom:1px solid var(--line); padding-bottom:10px; }
  nav.tabs button { padding:7px 13px; border:1px solid transparent; border-radius:8px; color:var(--muted); background:none; cursor:pointer; font:inherit; }
  nav.tabs button.active { color:var(--canvas); background:var(--lime); font-weight:650; }
  .toolbar { display:flex; flex-wrap:wrap; align-items:center; gap:10px; margin-bottom:12px; }
  .stack { display:flex; flex-direction:column; gap:12px; }
  .row { display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
  .row.between { justify-content:space-between; }
  .app-card, .request-card, .dev-card { display:flex; gap:12px; align-items:flex-start; flex-wrap:wrap; padding:13px; border:1px solid var(--line); border-radius:12px; background:var(--panel); }
  .app-icon { width:42px; height:42px; border-radius:11px; display:grid; place-items:center; flex:none; color:#101312; font-size:20px; }
  .grow { flex:1; min-width:220px; }
  .title { font-weight:650; font-size:14px; }
  .sub { color:var(--muted); font-size:12px; overflow-wrap:anywhere; }
  .badge { display:inline-flex; align-items:center; padding:2px 7px; border-radius:999px; border:1px solid var(--line); font-size:10px; font-weight:650; text-transform:uppercase; letter-spacing:.05em; color:var(--muted); }
  .badge.pending { color:var(--yellow); border-color:color-mix(in srgb,var(--yellow) 45%,var(--line)); }
  .badge.ok { color:var(--lime); border-color:color-mix(in srgb,var(--lime) 45%,var(--line)); }
  .badge.bad { color:var(--erro); border-color:color-mix(in srgb,var(--erro) 45%,var(--line)); }
  .badge.blue { color:var(--blue); border-color:color-mix(in srgb,var(--blue) 45%,var(--line)); }
  .actions { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
  .link-button { display:inline-flex; align-items:center; gap:6px; padding:7px 11px; border:1px solid var(--line); border-radius:8px; background:var(--panel); color:var(--ink); font-size:12px; text-decoration:none; }
  .details { width:100%; padding:10px; border-radius:8px; background:var(--panel-soft); color:var(--muted); font-size:12px; white-space:pre-wrap; overflow-wrap:anywhere; }
  .empty { padding:18px; border:1px dashed var(--line); border-radius:10px; color:var(--muted); font-size:13px; }
  .sandbox { position:fixed; inset:0; z-index:200; display:grid; place-items:center; padding:18px; background:rgba(4,6,5,.78); backdrop-filter:blur(8px); }
  .sandbox__window { display:flex; flex-direction:column; width:min(100%,1080px); height:min(90vh,760px); border:1px solid var(--line); border-radius:16px; background:var(--panel); overflow:hidden; box-shadow:0 30px 100px rgba(0,0,0,.55); }
  .sandbox__head { display:flex; align-items:center; gap:12px; flex-wrap:wrap; padding:12px 16px; border-bottom:1px solid var(--line); }
  .sandbox__head h3 { margin:0; } .sandbox__head small { color:var(--lime); display:block; font-size:10px; letter-spacing:.12em; text-transform:uppercase; }
  .sandbox__body { flex:1; display:grid; grid-template-columns:minmax(0,1fr) 280px; min-height:0; }
  .sandbox__body iframe { width:100%; height:100%; border:0; background:#0b0f0d; }
  .sandbox__log { margin:0; padding:12px; border-left:1px solid var(--line); background:var(--panel-soft); color:var(--muted); font:11px/1.5 ui-monospace,Menlo,monospace; overflow:auto; white-space:pre-wrap; overflow-wrap:anywhere; }
  .catalog-details { width:100%; padding:10px; border-radius:8px; background:var(--panel-soft); color:var(--muted); font-size:12px; }
  .catalog-details summary { cursor:pointer; color:var(--ink); font-weight:600; }
  .catalog-row { padding:6px 0; border-top:1px solid var(--line); white-space:pre-wrap; overflow-wrap:anywhere; }
  .catalog-stars { color:var(--yellow); font-weight:650; }
  .audit-list { display:flex; flex-direction:column; gap:6px; }
  .audit-item { padding:8px 10px; border:1px solid var(--line); border-radius:8px; background:var(--panel); font-size:12px; color:var(--muted); }
  .audit-item strong { color:var(--ink); }
  @media (max-width: 760px) { .sandbox__body { grid-template-columns:1fr; grid-template-rows:minmax(0,1fr) 180px; } .sandbox__log { border-left:0; border-top:1px solid var(--line); } }
</style>
</head>
<body>
<header class="top">
  <h1><span class="brand">Vértice</span> · <span>developer</span></h1>
  <span class="spacer"></span>
  <div id="header-actions" class="row" hidden>
    <span id="account-label" class="muted"></span>
    <button type="button" id="logout" class="action">Sair</button>
  </div>
</header>
<main>
  <section id="login-view" hidden>
    <form id="login-form" class="card">
      <h2>Painel do desenvolvedor</h2>
      <p class="muted">Entre com a mesma conta do servidor Vértice.</p>
      <label class="field">Usuário<input id="login-username" autocomplete="username" required maxlength="20"></label>
      <label class="field">Senha<input id="login-password" type="password" autocomplete="current-password" required></label>
      <button type="submit" class="action primary wide">Entrar</button>
      <p id="login-error" class="error" role="alert"></p>
      <div class="divider"><span>ou</span></div>
      <button type="button" id="login-central" class="action wide">Entrar com Vértice</button>
      <p class="faint" style="margin-top:8px">Abre a janela oficial do Vértice. Sua senha oficial nunca passa por este painel.</p>
    </form>
    <form id="central-handle-form" class="card" hidden>
      <h2>Escolha seu @ neste servidor</h2>
      <p id="central-handle-intro" class="muted"></p>
      <label class="field">@ neste servidor<input id="central-handle" autocomplete="username" required maxlength="20" autocapitalize="none" spellcheck="false"></label>
      <p class="faint" style="margin-top:-6px;margin-bottom:10px">De 3 a 20 caracteres: letras, números, ponto, hífen ou sublinhado.</p>
      <button type="submit" class="action primary wide">Entrar com Vértice</button>
      <p id="central-handle-error" class="error" role="alert"></p>
      <button type="button" id="central-handle-cancel" class="action wide">Voltar</button>
    </form>
  </section>

  <section id="request-view" hidden>
    <div class="panel" style="max-width:640px;margin:30px auto">
      <h2>Permissão de desenvolvedor</h2>
      <p id="request-status" class="muted"></p>
      <p id="request-reason" class="error"></p>
      <form id="request-form">
        <label class="field">Nome completo<input id="req-fullname" required maxlength="120" autocomplete="name"></label>
        <label class="field">E-mail<input id="req-email" type="email" required maxlength="160" autocomplete="email"></label>
        <label class="field">Endereço físico<textarea id="req-address" required maxlength="400" rows="4" placeholder="Rua, número, complemento, cidade, estado, CEP, país"></textarea></label>
        <button type="submit" class="action primary">Solicitar acesso</button>
        <p id="request-error" class="error" role="alert"></p>
      </form>
    </div>
  </section>

  <section id="dashboard-view" hidden>
    <nav id="tabs" class="tabs">
      <button type="button" data-tab="apps" class="active">Meus apps</button>
      <button type="button" data-tab="review" id="tab-review" hidden>Solicitações</button>
      <button type="button" data-tab="catalog" id="tab-catalog" hidden>Aplicativos</button>
      <button type="button" data-tab="developers" id="tab-developers" hidden>Desenvolvedores</button>
      <button type="button" data-tab="audit" id="tab-audit" hidden>Auditoria</button>
    </nav>
    <p id="feedback" class="notice" role="status"></p>

    <section id="panel-apps" class="stack">
      <div class="panel">
        <h3>Enviar novo app</h3>
        <p class="muted">Pacote ZIP com <code>vertice-app.json</code> na raiz e arquivos estáticos. Toda publicação fica pendente de aprovação.</p>
        <div class="row">
          <input id="new-app-file" type="file" accept=".zip,application/zip">
          <button type="button" id="new-app-upload" class="action primary">Enviar para aprovação</button>
        </div>
      </div>
      <div>
        <h3>Meus apps</h3>
        <div id="my-apps" class="stack"></div>
      </div>
      <div>
        <h3>Minhas solicitações</h3>
        <div id="my-requests" class="stack"></div>
      </div>
    </section>

    <section id="panel-review" hidden>
      <div class="toolbar">
        <label class="row"><input type="checkbox" id="review-all"> Mostrar todas (histórico)</label>
        <button type="button" id="review-refresh" class="action">Atualizar</button>
      </div>
      <div id="review-list" class="stack"></div>
    </section>

    <section id="panel-catalog" hidden>
      <div class="toolbar">
        <input type="search" id="catalog-search" placeholder="Buscar por nome, ID ou autor…" aria-label="Buscar aplicativos" style="flex:1;min-width:220px">
        <select id="catalog-sort" aria-label="Ordenar aplicativos">
          <option value="score-desc">Maior score</option>
          <option value="score-asc">Menor score</option>
          <option value="reviews-desc">Mais avaliações</option>
          <option value="name-asc">Nome (A-Z)</option>
        </select>
      </div>
      <div id="catalog-list" class="stack"></div>
    </section>

    <section id="panel-developers" hidden>
      <div id="developers-list" class="stack"></div>
    </section>

    <section id="panel-audit" hidden>
      <div id="audit-list" class="audit-list"></div>
    </section>
  </section>
</main>

<div id="sandbox-modal" class="sandbox" hidden>
  <div class="sandbox__window">
    <div class="sandbox__head">
      <div class="spacer" style="display:none"></div>
      <div class="grow">
        <small>Teste em sandbox</small>
        <h3 id="sandbox-title">App</h3>
      </div>
      <label class="row muted" style="font-size:12px">Simular
        <select id="sandbox-role">
          <option value="host">Anfitrião</option>
          <option value="guest">Convidado</option>
        </select>
      </label>
      <button type="button" id="sandbox-reload" class="action">Recarregar</button>
      <button type="button" id="sandbox-close" class="action">Fechar</button>
    </div>
    <div class="sandbox__body">
      <iframe id="sandbox-frame" sandbox="allow-scripts" referrerpolicy="no-referrer" allow="camera 'none'; microphone 'none'; geolocation 'none'; display-capture 'none'; clipboard-read 'none'; clipboard-write 'none'"></iframe>
      <pre id="sandbox-log" class="sandbox__log"></pre>
    </div>
  </div>
</div>

<script>
(() => {
  const $ = (id) => document.getElementById(id);
  const state = {
    session: null,
    tab: "apps",
    apps: [],
    requests: [],
    review: [],
    reviewAll: false,
    developers: [],
    catalogApps: [],
    catalogSearch: "",
    catalogSort: "score-desc",
    audit: [],
    busy: false,
    central: { popup: null, continuation: null, busy: false, handleBusy: false },
  };

  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [key, value] of Object.entries(attrs)) {
        if (value === false || value === null || value === undefined) continue;
        if (key === "class") node.className = value;
        else if (key === "text") node.textContent = value;
        else if (key.startsWith("on") && typeof value === "function")
          node.addEventListener(key.slice(2).toLowerCase(), value);
        else if (key === "disabled") node.disabled = Boolean(value);
        else node.setAttribute(key, value === true ? "" : String(value));
      }
    }
    for (const child of children.flat()) {
      if (child === false || child === null || child === undefined) continue;
      node.append(child instanceof Node ? child : document.createTextNode(String(child)));
    }
    return node;
  }

  function setNotice(text, kind) {
    const node = $("feedback");
    node.textContent = text || "";
    node.className = "notice" + (kind ? " " + kind : "");
  }

  async function api(path, options = {}) {
    const headers = { "x-vertice-developer": "1", ...(options.headers || {}) };
    if (options.json !== undefined) {
      headers["Content-Type"] = "application/json";
    }
    const init = {
      method: options.method || "GET",
      credentials: "same-origin",
      headers,
    };
    if (options.json !== undefined) init.body = JSON.stringify(options.json);
    else if (options.body !== undefined) init.body = options.body;
    const response = await fetch(path, init);
    const type = String(response.headers.get("content-type") || "");
    const body = type.includes("application/json")
      ? await response.json().catch(() => null)
      : null;
    if (!response.ok) {
      const error = new Error((body && body.erro) || "Erro HTTP " + response.status);
      error.code = (body && body.codigo) || "erro";
      error.status = response.status;
      throw error;
    }
    return body;
  }

  function fmtDate(ms) {
    if (!ms) return "";
    try { return new Date(Number(ms)).toLocaleString(); } catch { return String(ms); }
  }

  function badge(text, kind) {
    return el("span", { class: "badge" + (kind ? " " + kind : ""), text });
  }

  function kindLabel(kind) {
    return kind === "publish" ? "Publicar" : kind === "update" ? "Atualizar" : kind === "remove" ? "Remover" : kind;
  }

  function statusLabel(status) {
    return status === "pending" ? "Pendente" : status === "approved" ? "Aprovada" : status === "rejected" ? "Recusada" : status === "cancelled" ? "Cancelada" : status;
  }

  function showView(name) {
    $("login-view").hidden = name !== "login";
    $("request-view").hidden = name !== "request";
    $("dashboard-view").hidden = name !== "dashboard";
  }

  function setSession(session) {
    state.session = session;
    if (!session || !session.authenticated) {
      $("header-actions").hidden = true;
      $("account-label").textContent = "";
      resetCentralState();
      showView("login");
      return;
    }
    $("header-actions").hidden = false;
    $("account-label").textContent =
      (session.account.displayName || session.account.username) +
      (session.account.isAdmin ? " · admin" : "") +
      " · @" + session.account.username;
    const isAdmin = Boolean(session.account.isAdmin);
    $("tab-review").hidden = !isAdmin;
    $("tab-catalog").hidden = !isAdmin;
    $("tab-developers").hidden = !isAdmin;
    $("tab-audit").hidden = !isAdmin;
    if (!session.canSubmit) {
      showView("request");
      renderRequestView(session);
      return;
    }
    showView("dashboard");
    setTab(state.tab === "review" && !isAdmin || state.tab === "catalog" && !isAdmin || state.tab === "developers" && !isAdmin || state.tab === "audit" && !isAdmin ? "apps" : state.tab);
    void loadDashboard();
  }

  function renderRequestView(session) {
    const dev = session.developer;
    const status = $("request-status");
    const reason = $("request-reason");
    const form = $("request-form");
    $("request-error").textContent = "";
    const effective = dev ? (dev.effectiveStatus || dev.status) : "";
    if (effective === "banned") {
      status.textContent = "Sua conta de desenvolvedor foi banida. Você não pode enviar nem gerenciar aplicativos.";
      reason.textContent = dev.banReason ? "Motivo: " + dev.banReason : "";
      form.hidden = true;
      return;
    }
    if (effective === "timeout") {
      status.textContent = "Seu acesso de desenvolvedor está suspenso até " + fmtDate(dev.timeoutUntil) + ". O acesso volta automaticamente após esse prazo; recarregue a página para continuar.";
      reason.textContent = dev.timeoutReason ? "Motivo: " + dev.timeoutReason : "";
      form.hidden = true;
      return;
    }
    if (dev && dev.status === "pending") {
      status.textContent = "Sua solicitação está pendente de aprovação. Você receberá acesso após um administrador analisar.";
      reason.textContent = "";
      form.hidden = true;
      return;
    }
    if (dev && dev.status === "rejected") {
      status.textContent = "Sua solicitação foi recusada. Corrija os dados e envie novamente.";
      reason.textContent = dev.reason ? "Motivo: " + dev.reason : "";
    } else {
      status.textContent = "Para enviar aplicativos, solicite permissão de desenvolvedor. Um administrador precisa aprovar.";
      reason.textContent = "";
    }
    form.hidden = false;
    if (dev) {
      $("req-fullname").value = dev.fullName || "";
      $("req-email").value = dev.email || session.account.email || "";
      $("req-address").value = dev.address || "";
    } else {
      $("req-fullname").value = session.account.displayName || "";
      $("req-email").value = session.account.email || "";
    }
  }

  function setTab(tab) {
    state.tab = tab;
    for (const button of $("tabs").querySelectorAll("button[data-tab]")) {
      button.classList.toggle("active", button.getAttribute("data-tab") === tab);
    }
    for (const name of ["apps", "review", "catalog", "developers", "audit"]) {
      $("panel-" + name).hidden = name !== tab;
    }
    if (tab === "apps") void loadDashboard();
    if (tab === "review") void loadReview();
    if (tab === "catalog") void loadCatalogApps();
    if (tab === "developers") void loadDevelopers();
    if (tab === "audit") void loadAudit();
  }

  async function refreshSession() {
    try {
      const session = await api("/api/session");
      setSession(session);
    } catch (error) {
      if (error.status === 401) setSession(null);
      else {
        $("login-error").textContent = error.message;
        setSession(null);
      }
    }
  }

  async function loadDashboard() {
    try {
      const data = await api("/api/apps");
      state.apps = Array.isArray(data.apps) ? data.apps : [];
      state.requests = Array.isArray(data.requests) ? data.requests : [];
      state.session = data;
      renderApps();
      renderMyRequests();
      if (data.account && data.account.isAdmin && state.tab === "review") void loadReview();
    } catch (error) {
      setNotice(error.message, "error");
    }
  }

  function appIcon(app) {
    return el("span", { class: "app-icon", style: "background:" + (app.color || "#c7f277"), "aria-hidden": "true" }, app.icon || "🧩");
  }

  function renderApps() {
    const root = $("my-apps");
    root.replaceChildren();
    if (!state.apps.length) {
      root.append(el("div", { class: "empty", text: "Você ainda não tem aplicativos publicados." }));
      return;
    }
    for (const app of state.apps) {
      const pending = app.pendingRequest;
      const moderation = app.moderation;
      const suspended = Boolean(moderation);
      const permanent = moderation?.kind === "permanent";
      const changeRequested = moderation?.kind === "change_request";
      const card = el("div", { class: "app-card" });
      card.append(appIcon(app));
      const copy = el("div", { class: "grow" });
      copy.append(
        el("div", { class: "row" },
          el("span", { class: "title", text: app.name }),
          el("span", { class: "sub", text: app.version ? "v" + app.version : "" }),
          badge(app.scope === "server" ? "Do servidor" : "Comunidade", app.scope === "server" ? "blue" : ""),
          permanent
            ? badge("Suspenso permanentemente", "bad")
            : changeRequested
              ? badge("Alteração solicitada", "pending")
              : app.disabled
                ? badge("Desativado", "bad")
                : badge("Publicado", "ok")
        ),
        el("div", { class: "sub", text: "ID: " + app.id + " · dono: " + (app.ownerName || "—") + (pending ? " · " + kindLabel(pending.kind) + " pendente" : "") })
      );
      if (moderation) {
        copy.append(
          el("div", { class: "details", text:
            (permanent ? "Suspensão permanente" : "Alteração solicitada") +
            (moderation.reason ? ": " + moderation.reason : "") +
            (moderation.by?.name ? " · por " + moderation.by.name : "") +
            (moderation.at ? " em " + fmtDate(moderation.at) : "") })
        );
      }
      card.append(copy);
      const actions = el("div", { class: "actions" });
      if (pending) {
        actions.append(
          el("button", {
            type: "button",
            class: "action danger",
            disabled: state.busy,
            text: "Cancelar solicitação",
            onclick: () => cancelRequest(pending.id),
          })
        );
      } else if (!app.disabled && app.published && !permanent) {
        const fileInput = el("input", { type: "file", accept: ".zip,application/zip", hidden: true });
        fileInput.addEventListener("change", () => {
          const file = fileInput.files && fileInput.files[0];
          if (file) void uploadUpdate(app.id, file);
          fileInput.value = "";
        });
        actions.append(
          el("button", {
            type: "button",
            class: "action",
            disabled: state.busy,
            text: "Enviar atualização",
            onclick: () => fileInput.click(),
          }),
          fileInput,
          el("button", {
            type: "button",
            class: "action danger",
            disabled: state.busy,
            text: "Solicitar remoção",
            onclick: () => removeApp(app.id),
          })
        );
      }
      if (actions.childNodes.length) card.append(actions);
      root.append(card);
    }
  }

  function renderMyRequests() {
    const root = $("my-requests");
    root.replaceChildren();
    if (!state.requests.length) {
      root.append(el("div", { class: "empty", text: "Nenhuma solicitação enviada ainda." }));
      return;
    }
    for (const request of state.requests) {
      const card = el("div", { class: "request-card" });
      const copy = el("div", { class: "grow" });
      const statusKind = request.status === "pending" ? "pending" : request.status === "approved" ? "ok" : request.status === "rejected" ? "bad" : "";
      copy.append(
        el("div", { class: "row" },
          el("span", { class: "title", text: request.name || request.appId }),
          el("span", { class: "sub", text: request.version ? "v" + request.version : "" }),
          badge(kindLabel(request.kind), request.scope === "server" ? "blue" : ""),
          badge(statusLabel(request.status), statusKind)
        ),
        el("div", { class: "sub", text: "Enviada em " + fmtDate(request.createdAt) + (request.decidedAt ? " · decidida em " + fmtDate(request.decidedAt) : "") + (request.reason ? " · " + request.reason : "") })
      );
      card.append(copy);
      const actions = el("div", { class: "actions" });
      if (request.hasPackage) {
        actions.append(
          el("a", { class: "link-button", href: "/api/requests/" + request.id + "/download", text: "Baixar ZIP" })
        );
      }
      if (request.status === "pending") {
        actions.append(
          el("button", {
            type: "button",
            class: "action danger",
            disabled: state.busy,
            text: "Cancelar",
            onclick: () => cancelRequest(request.id),
          })
        );
      }
      card.append(actions);
      root.append(card);
    }
  }

  async function withBusy(task) {
    if (state.busy) return;
    state.busy = true;
    try {
      await task();
    } catch (error) {
      setNotice(error.message || String(error), "error");
    } finally {
      state.busy = false;
      // Lists are often re-rendered while the request was still in flight,
      // which left their action buttons disabled. Release them now.
      for (const button of document.querySelectorAll("#dashboard-view button.action"))
        button.disabled = false;
    }
  }

  async function uploadNew(file) {
    await withBusy(async () => {
      await api("/api/apps", {
        method: "POST",
        headers: { "Content-Type": "application/zip" },
        body: file,
      });
      setNotice("Solicitação de publicação enviada para aprovação.", "ok");
      await loadDashboard();
    });
  }

  async function uploadUpdate(id, file) {
    await withBusy(async () => {
      await api("/api/apps/" + encodeURIComponent(id) + "/update", {
        method: "POST",
        headers: { "Content-Type": "application/zip" },
        body: file,
      });
      setNotice("Solicitação de atualização enviada para aprovação.", "ok");
      await loadDashboard();
    });
  }

  async function removeApp(id) {
    if (!window.confirm("Solicitar a remoção de " + id + "? O app fica desativado até a decisão do administrador.")) return;
    await withBusy(async () => {
      await api("/api/apps/" + encodeURIComponent(id) + "/remove", { method: "POST" });
      setNotice("Remoção solicitada. O app foi desativado e aguarda aprovação.", "ok");
      await loadDashboard();
    });
  }

  async function cancelRequest(id) {
    await withBusy(async () => {
      const result = await api("/api/requests/" + encodeURIComponent(id) + "/cancel", { method: "POST" });
      setNotice(result.reactivated ? "Solicitação cancelada. O app foi reativado." : "Solicitação cancelada.", "ok");
      await loadDashboard();
    });
  }

  async function loadReview() {
    try {
      const query = state.reviewAll ? "" : "?status=pending";
      const data = await api("/api/admin/requests" + query);
      state.review = Array.isArray(data.requests) ? data.requests : [];
      renderReview();
    } catch (error) {
      setNotice(error.message, "error");
    }
  }

  function renderReview() {
    const root = $("review-list");
    root.replaceChildren();
    if (!state.review.length) {
      root.append(el("div", { class: "empty", text: state.reviewAll ? "Nenhuma solicitação no histórico." : "Nenhuma solicitação pendente." }));
      return;
    }
    for (const request of state.review) {
      const card = el("div", { class: "request-card" });
      const copy = el("div", { class: "grow" });
      const statusKind = request.status === "pending" ? "pending" : request.status === "approved" ? "ok" : request.status === "rejected" ? "bad" : "";
      copy.append(
        el("div", { class: "row" },
          el("span", { class: "title", text: (request.name || request.appId) + (request.version ? " v" + request.version : "") }),
          badge(kindLabel(request.kind), request.scope === "server" ? "blue" : ""),
          request.scope === "server" ? badge("Do servidor", "blue") : badge("Comunidade"),
          badge(statusLabel(request.status), statusKind),
          request.appDisabled ? badge("App desativado", "bad") : null
        ),
        el("div", { class: "sub", text: "ID: " + request.appId + " · enviado por @" + (request.author?.username || "?") + " (" + (request.author?.name || "—") + ") · " + fmtDate(request.createdAt) })
      );
      if (request.developer) {
        copy.append(
          el("div", { class: "details", text:
            "Nome completo: " + (request.developer.fullName || "—") +
            "\\nE-mail: " + (request.developer.email || "—") +
            "\\nEndereço: " + (request.developer.address || "—") })
        );
      }
      if (request.publishedVersion) {
        copy.append(el("div", { class: "sub", text: "Versão publicada atualmente: v" + request.publishedVersion }));
      }
      if (request.status === "pending") {
        const note = el("input", { type: "text", placeholder: "Observação / motivo (opcional)", maxlength: "300" });
        note.style.width = "100%";
        note.style.marginTop = "8px";
        copy.append(note);
        request._noteInput = note;
      } else if (request.decidedAt || request.reason) {
        copy.append(el("div", { class: "sub", text: "Decisão: " + fmtDate(request.decidedAt) + (request.decidedBy?.name ? " por " + request.decidedBy.name : "") + (request.reason ? " · " + request.reason : "") }));
      }
      card.append(copy);
      const actions = el("div", { class: "actions" });
      if (request.hasPackage) {
        actions.append(
          el("a", { class: "link-button", href: "/api/requests/" + request.id + "/download", text: "Baixar ZIP" }),
          el("button", {
            type: "button",
            class: "action",
            text: "Testar em sandbox",
            onclick: () => openSandbox(request),
          })
        );
      }
      if (request.status === "pending") {
        actions.append(
          el("button", {
            type: "button",
            class: "action primary",
            disabled: state.busy,
            text: "Aprovar",
            onclick: () => approveRequest(request),
          }),
          el("button", {
            type: "button",
            class: "action danger",
            disabled: state.busy,
            text: "Recusar",
            onclick: () => rejectRequest(request),
          })
        );
      }
      card.append(actions);
      root.append(card);
    }
  }

  async function approveRequest(request) {
    const note = request._noteInput ? request._noteInput.value.trim() : "";
    await withBusy(async () => {
      await api("/api/admin/requests/" + encodeURIComponent(request.id) + "/approve", {
        method: "POST",
        json: { note },
      });
      setNotice("Solicitação aprovada.", "ok");
      await loadReview();
    });
  }

  async function rejectRequest(request) {
    const inline = request._noteInput ? request._noteInput.value.trim() : "";
    const reason = inline || window.prompt("Motivo da recusa (opcional):", "") || "";
    await withBusy(async () => {
      await api("/api/admin/requests/" + encodeURIComponent(request.id) + "/reject", {
        method: "POST",
        json: { reason },
      });
      setNotice("Solicitação recusada.", "ok");
      await loadReview();
    });
  }

  function fmtScore(value) {
    return Number(value || 0).toFixed(1).replace(".", ",");
  }

  async function loadCatalogApps() {
    try {
      const data = await api("/api/admin/apps");
      state.catalogApps = Array.isArray(data.apps) ? data.apps : [];
      renderCatalogApps();
    } catch (error) {
      setNotice(error.message, "error");
    }
  }

  function renderCatalogApps() {
    const root = $("catalog-list");
    root.replaceChildren();
    const query = state.catalogSearch.trim().toLowerCase();
    let apps = state.catalogApps.filter((app) => {
      if (!query) return true;
      return [app.id, app.name, app.description, app.author, app.ownerName, app.scope]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(query);
    });
    const sort = state.catalogSort;
    apps = apps.slice().sort((a, b) => {
      const ar = Number(a.rating?.average || 0);
      const br = Number(b.rating?.average || 0);
      const ac = Number(a.rating?.count || 0);
      const bc = Number(b.rating?.count || 0);
      if (sort === "score-asc") return ar - br || ac - bc || a.name.localeCompare(b.name);
      if (sort === "reviews-desc") return bc - ac || br - ar || a.name.localeCompare(b.name);
      if (sort === "name-asc") return a.name.localeCompare(b.name);
      return br - ar || bc - ac || a.name.localeCompare(b.name);
    });
    if (!apps.length) {
      root.append(el("div", { class: "empty", text: query ? "Nenhum aplicativo encontrado para a busca." : "Nenhum aplicativo cadastrado." }));
      return;
    }
    for (const app of apps) {
      const card = el("div", { class: "app-card" });
      card.append(appIcon(app));
      const copy = el("div", { class: "grow" });
      const moderation = app.moderation;
      const suspended = Boolean(app.suspended || moderation);
      const kind = moderation?.kind;
      const sourceLabel = app.source === "community" ? "Comunidade" : app.source === "builtin" ? "Embutido" : "Do servidor";
      const openReports = Array.isArray(app.reports)
        ? app.reports.filter((report) => report.status === "open").length
        : 0;
      const reviewCount = Number(app.rating?.count || 0);
      copy.append(
        el("div", { class: "row" },
          el("span", { class: "title", text: app.name }),
          el("span", { class: "sub", text: "v" + (app.version || "?") }),
          badge(sourceLabel, app.source === "community" ? "" : "blue"),
          suspended
            ? badge(kind === "permanent" ? "Suspenso permanentemente" : "Suspenso · alteração", kind === "permanent" ? "bad" : "pending")
            : app.status === "disabled"
              ? badge("Desativado", "bad")
              : badge("Ativo", "ok")
        ),
        el("div", { class: "sub", text: "ID: " + app.id + " · " + (app.author || app.ownerName || "—") + " · " + (app.source === "builtin" ? "app do Vértice" : app.scope === "server" ? "do servidor" : "da comunidade") }),
        el("div", { class: "sub" },
          el("span", { class: "catalog-stars", text: "★ " + fmtScore(app.rating?.average) + " (" + reviewCount + " avaliação" + (reviewCount === 1 ? "" : "ões") + ")" }),
          " · " + openReports + " denúncia(s) aberta(s)"
        )
      );
      if (moderation) {
        copy.append(
          el("div", { class: "details", text:
            (kind === "permanent" ? "Suspensão permanente" : "Solicitação de alteração") +
            (moderation.reason ? ": " + moderation.reason : "") +
            (moderation.by?.name ? " · por " + moderation.by.name : "") +
            (moderation.at ? " em " + fmtDate(moderation.at) : "") })
        );
      }
      card.append(copy);
      const actions = el("div", { class: "actions" });
      if (suspended) {
        actions.append(
          el("button", {
            type: "button",
            class: "action primary",
            disabled: state.busy,
            text: "Reativar",
            onclick: () => reactivateCatalogApp(app),
          })
        );
      } else {
        actions.append(
          el("button", {
            type: "button",
            class: "action",
            disabled: state.busy,
            text: "Solicitar alteração",
            onclick: () => { app._suspendKind = "change_request"; renderCatalogApps(); },
          }),
          el("button", {
            type: "button",
            class: "action danger",
            disabled: state.busy,
            text: "Suspensão permanente",
            onclick: () => { app._suspendKind = "permanent"; renderCatalogApps(); },
          })
        );
      }
      if (actions.childNodes.length) card.append(actions);
      if (!suspended && app._suspendKind) {
        const kindOpen = app._suspendKind;
        const reasonInput = el("input", {
          type: "text",
          maxlength: "500",
          placeholder: kindOpen === "change_request"
            ? "Descreva a alteração necessária (obrigatório)"
            : "Motivo da suspensão (opcional)",
        });
        reasonInput.style.flex = "1";
        reasonInput.style.minWidth = "220px";
        card.append(
          el("div", { class: "row", style: "width:100%" },
            reasonInput,
            el("button", {
              type: "button",
              class: "action primary",
              disabled: state.busy,
              text: kindOpen === "change_request" ? "Suspender e solicitar alteração" : "Suspender permanentemente",
              onclick: () => suspendCatalogApp(app, kindOpen, reasonInput.value),
            }),
            el("button", {
              type: "button",
              class: "action",
              disabled: state.busy,
              text: "Cancelar",
              onclick: () => { app._suspendKind = null; renderCatalogApps(); },
            })
          )
        );
      }
      const details = el("details", { class: "catalog-details" });
      const reviewList = Array.isArray(app.reviews) ? app.reviews : [];
      const reportList = Array.isArray(app.reports) ? app.reports : [];
      details.append(
        el("summary", { text: "Avaliações (" + reviewList.length + ") e denúncias (" + reportList.length + ")" })
      );
      if (reviewList.length) {
        for (const review of reviewList) {
          details.append(
            el("div", { class: "catalog-row", text:
              "★ " + review.rating + " · " + (review.displayName || review.userName || "Usuário") +
              (review.userName ? " (@" + review.userName + ")" : "") +
              " · " + fmtDate(review.updatedAt || review.createdAt) +
              (review.comment ? " — " + review.comment : "") })
          );
        }
      } else {
        details.append(el("div", { class: "catalog-row", text: "Nenhuma avaliação ainda." }));
      }
      if (reportList.length) {
        for (const report of reportList) {
          const row = el("div", { class: "catalog-row" },
            el("span", { text:
              (report.status === "open" ? "ABERTA" : report.status === "resolved" ? "RESOLVIDA" : "IGNORADA") +
              " · " + (report.displayName || report.userName || "Usuário") +
              " · " + fmtDate(report.createdAt || report.updatedAt) +
              " — " + report.reason })
          );
          if (report.status === "open") {
            row.append(
              " ",
              el("button", {
                type: "button",
                class: "action",
                disabled: state.busy,
                text: "Resolver",
                style: "padding:4px 8px;font-size:11px",
                onclick: () => resolveCatalogReport(app, report, "resolved"),
              }),
              " ",
              el("button", {
                type: "button",
                class: "action",
                disabled: state.busy,
                text: "Ignorar",
                style: "padding:4px 8px;font-size:11px",
                onclick: () => resolveCatalogReport(app, report, "dismissed"),
              })
            );
          }
          details.append(row);
        }
      } else {
        details.append(el("div", { class: "catalog-row", text: "Nenhuma denúncia recebida." }));
      }
      card.append(details);
      root.append(card);
    }
  }

  async function suspendCatalogApp(app, kind, reason) {
    const textReason = String(reason || "").trim();
    if (kind === "change_request" && !textReason) {
      setNotice("Descreva a alteração solicitada antes de suspender.", "error");
      return;
    }
    await withBusy(async () => {
      await api("/api/admin/apps/" + encodeURIComponent(app.id) + "/suspend", {
        method: "POST",
        json: { kind, reason: textReason },
      });
      setNotice(
        kind === "change_request"
          ? "Aplicativo suspenso com solicitação de alteração."
          : "Aplicativo suspenso permanentemente.",
        "ok",
      );
      await loadCatalogApps();
    });
  }

  async function reactivateCatalogApp(app) {
    await withBusy(async () => {
      await api("/api/admin/apps/" + encodeURIComponent(app.id) + "/reactivate", {
        method: "POST",
        json: {},
      });
      setNotice("Aplicativo reativado.", "ok");
      await loadCatalogApps();
    });
  }

  async function resolveCatalogReport(app, report, status) {
    await withBusy(async () => {
      await api("/api/admin/apps/" + encodeURIComponent(app.id) + "/reports/" + encodeURIComponent(report.id) + "/resolve", {
        method: "POST",
        json: { status },
      });
      setNotice(status === "resolved" ? "Denúncia resolvida." : "Denúncia ignorada.", "ok");
      await loadCatalogApps();
    });
  }

  async function loadDevelopers() {
    try {
      const data = await api("/api/admin/developers");
      state.developers = Array.isArray(data.developers) ? data.developers : [];
      renderDevelopers();
    } catch (error) {
      setNotice(error.message, "error");
    }
  }

  function renderDevelopers() {
    const root = $("developers-list");
    root.replaceChildren();
    if (!state.developers.length) {
      root.append(el("div", { class: "empty", text: "Nenhuma solicitação de desenvolvedor." }));
      return;
    }
    for (const dev of state.developers) {
      const effective = dev.effectiveStatus || dev.status;
      const card = el("div", { class: "dev-card" });
      const copy = el("div", { class: "grow" });
      const statusKind =
        effective === "pending" || effective === "timeout"
          ? "pending"
          : effective === "approved"
            ? "ok"
            : "bad";
      const statusText =
        effective === "pending"
          ? "Pendente"
          : effective === "approved"
            ? "Aprovado"
            : effective === "timeout"
              ? "Suspenso"
              : effective === "banned"
                ? "Banido"
                : "Recusado";
      copy.append(
        el("div", { class: "row" },
          el("span", { class: "title", text: dev.fullName || dev.username }),
          el("span", { class: "sub", text: "@" + (dev.username || "?") }),
          badge(statusText, statusKind)
        ),
        el("div", { class: "sub", text: "E-mail: " + (dev.email || "—") }),
        el("div", { class: "sub", text: "Endereço: " + (dev.address || "—") }),
        el("div", { class: "sub", text: "Solicitado em " + fmtDate(dev.requestedAt) + (dev.decidedAt ? " · decidido em " + fmtDate(dev.decidedAt) + (dev.decidedBy?.name ? " por " + dev.decidedBy.name : "") : "") + (dev.reason ? " · " + dev.reason : "") })
      );
      if (effective === "timeout" && dev.timeoutUntil) {
        copy.append(
          el("div", { class: "sub", text:
            "Suspenso até " + fmtDate(dev.timeoutUntil) +
            (dev.timeoutBy?.name ? " por " + dev.timeoutBy.name : "") +
            (dev.timeoutReason ? " · motivo: " + dev.timeoutReason : "") })
        );
      }
      if (effective === "banned" && dev.bannedAt) {
        copy.append(
          el("div", { class: "sub", text:
            "Banido em " + fmtDate(dev.bannedAt) +
            (dev.bannedBy?.name ? " por " + dev.bannedBy.name : "") +
            (dev.banReason ? " · motivo: " + dev.banReason : "") })
        );
      }
      card.append(copy);
      const actions = el("div", { class: "actions" });
      if (effective === "pending") {
        actions.append(
          el("button", {
            type: "button",
            class: "action primary",
            disabled: state.busy,
            text: "Aprovar",
            onclick: () => approveDeveloper(dev),
          }),
          el("button", {
            type: "button",
            class: "action danger",
            disabled: state.busy,
            text: "Recusar",
            onclick: () => rejectDeveloper(dev),
          })
        );
      }
      if (effective === "approved") {
        actions.append(
          el("button", {
            type: "button",
            class: "action",
            disabled: state.busy,
            text: "Dar timeout",
            onclick: () => { dev._timeoutOpen = true; renderDevelopers(); },
          })
        );
      } else if (effective === "timeout") {
        actions.append(
          el("button", {
            type: "button",
            class: "action",
            disabled: state.busy,
            text: "Remover timeout",
            onclick: () => removeTimeoutDeveloper(dev),
          })
        );
      }
      if (effective === "banned") {
        actions.append(
          el("button", {
            type: "button",
            class: "action",
            disabled: state.busy,
            text: "Desbanir",
            onclick: () => unbanDeveloper(dev),
          })
        );
      } else {
        actions.append(
          el("button", {
            type: "button",
            class: "action danger",
            disabled: state.busy,
            text: "Banir",
            onclick: () => banDeveloper(dev),
          })
        );
      }
      if (actions.childNodes.length) card.append(actions);
      if (effective === "approved" && dev._timeoutOpen) {
        const duration = el("select", { "aria-label": "Duração do timeout" },
          el("option", { value: "1", text: "1 hora" }),
          el("option", { value: "24", text: "24 horas (1 dia)" }),
          el("option", { value: "168", text: "7 dias" }),
          el("option", { value: "720", text: "30 dias" })
        );
        duration.value = "24";
        const reasonInput = el("input", {
          type: "text",
          placeholder: "Motivo do timeout (opcional)",
          maxlength: "300",
        });
        reasonInput.style.flex = "1";
        reasonInput.style.minWidth = "180px";
        card.append(
          el("div", { class: "row", style: "width:100%" },
            duration,
            reasonInput,
            el("button", {
              type: "button",
              class: "action primary",
              disabled: state.busy,
              text: "Aplicar",
              onclick: () => timeoutDeveloper(dev, Number(duration.value), reasonInput.value),
            }),
            el("button", {
              type: "button",
              class: "action",
              disabled: state.busy,
              text: "Cancelar",
              onclick: () => { dev._timeoutOpen = false; renderDevelopers(); },
            })
          )
        );
      }
      root.append(card);
    }
  }

  async function approveDeveloper(dev) {
    await withBusy(async () => {
      await api("/api/admin/developers/" + encodeURIComponent(dev.accountId) + "/approve", { method: "POST" });
      setNotice("Desenvolvedor aprovado.", "ok");
      await loadDevelopers();
    });
  }

  async function rejectDeveloper(dev) {
    const reason = window.prompt("Motivo da recusa (opcional):", "") || "";
    await withBusy(async () => {
      await api("/api/admin/developers/" + encodeURIComponent(dev.accountId) + "/reject", {
        method: "POST",
        json: { reason },
      });
      setNotice("Solicitação de desenvolvedor recusada.", "ok");
      await loadDevelopers();
    });
  }

  async function timeoutDeveloper(dev, hours, reason) {
    await withBusy(async () => {
      await api("/api/admin/developers/" + encodeURIComponent(dev.accountId) + "/timeout", {
        method: "POST",
        json: { hours, reason: String(reason || "").trim() },
      });
      dev._timeoutOpen = false;
      setNotice("Timeout aplicado.", "ok");
      await loadDevelopers();
    });
  }

  async function removeTimeoutDeveloper(dev) {
    await withBusy(async () => {
      await api("/api/admin/developers/" + encodeURIComponent(dev.accountId) + "/untimeout", {
        method: "POST",
        json: {},
      });
      setNotice("Timeout removido.", "ok");
      await loadDevelopers();
    });
  }

  async function banDeveloper(dev) {
    const reason = window.prompt("Banir @" + (dev.username || dev.accountId) + "? Motivo (opcional):", "");
    if (reason === null) return;
    await withBusy(async () => {
      await api("/api/admin/developers/" + encodeURIComponent(dev.accountId) + "/ban", {
        method: "POST",
        json: { reason },
      });
      setNotice("Desenvolvedor banido.", "ok");
      await loadDevelopers();
    });
  }

  async function unbanDeveloper(dev) {
    await withBusy(async () => {
      await api("/api/admin/developers/" + encodeURIComponent(dev.accountId) + "/unban", {
        method: "POST",
        json: {},
      });
      setNotice("Banimento removido.", "ok");
      await loadDevelopers();
    });
  }

  async function loadAudit() {
    try {
      const data = await api("/api/admin/audit");
      state.audit = Array.isArray(data.events) ? data.events : [];
      renderAudit();
    } catch (error) {
      setNotice(error.message, "error");
    }
  }

  function renderAudit() {
    const root = $("audit-list");
    root.replaceChildren();
    if (!state.audit.length) {
      root.append(el("div", { class: "empty", text: "Sem eventos de auditoria." }));
      return;
    }
    for (const event of state.audit) {
      const parts = [fmtDate(event.at), event.action];
      if (event.actorName || event.actorId) parts.push("ator: " + (event.actorName || event.actorId));
      if (event.appId) parts.push("app: " + event.appId);
      if (event.version) parts.push("v" + event.version);
      if (event.accountId) parts.push("conta: " + event.accountId + (event.username ? " (@" + event.username + ")" : ""));
      if (event.reason) parts.push("motivo: " + event.reason);
      if (event.mode) parts.push("modo: " + event.mode);
      if (event.rating) parts.push("nota: " + event.rating);
      if (event.until) parts.push("até: " + fmtDate(event.until));
      if (event.zipHash) parts.push("sha256: " + String(event.zipHash).slice(0, 16) + "…");
      root.append(
        el("div", { class: "audit-item" },
          el("strong", { text: event.action || "evento" }),
          " · " + parts.slice(1).join(" · ")
        )
      );
    }
  }

  // ---- sandbox preview -------------------------------------------------
  const sandbox = { request: null, port: null, channel: null, log: [] };

  function sandboxContext(isHost) {
    const request = sandbox.request;
    const meId = isHost ? "preview-host" : "preview-guest";
    const meName = isHost ? "Você (anfitrião)" : "Você (convidado)";
    return {
      appId: request.appId,
      sessionId: "preview-" + request.id,
      you: { id: meId, name: meName },
      isHost,
      hostId: "preview-host",
      hostName: "Anfitrião (teste)",
      participants: [
        { id: "preview-host", name: "Anfitrião (teste)" },
        { id: "preview-guest", name: "Convidado (teste)" },
      ],
      room: { code: "TESTE", roomName: "Sala de teste" },
      locale: document.documentElement.lang || "pt",
    };
  }

  function appendSandboxLog(line) {
    sandbox.log.push(line);
    if (sandbox.log.length > 80) sandbox.log.shift();
    $("sandbox-log").textContent = sandbox.log.join("\\n");
  }

  function closeSandbox() {
    $("sandbox-modal").hidden = true;
    if (sandbox.port) { try { sandbox.port.close(); } catch {} }
    sandbox.port = null;
    sandbox.channel = null;
    sandbox.request = null;
    $("sandbox-frame").src = "about:blank";
  }

  function loadSandboxFrame() {
    const request = sandbox.request;
    if (!request) return;
    if (sandbox.port) { try { sandbox.port.close(); } catch {} }
    sandbox.port = null;
    sandbox.channel = null;
    sandbox.log = [];
    $("sandbox-log").textContent = "";
    const entry = String(request.entry || "index.html")
      .split("/")
      .map((part) => encodeURIComponent(part))
      .join("/");
    const frame = $("sandbox-frame");
    if (!request.previewToken) {
      appendSandboxLog("Pré-visualização indisponível para esta solicitação.");
      return;
    }
    frame.src =
      "/preview/" +
      encodeURIComponent(request.id) +
      "/" +
      encodeURIComponent(request.previewToken) +
      "/" +
      entry +
      "?t=" +
      Date.now();
  }

  function openSandbox(request) {
    sandbox.request = request;
    $("sandbox-title").textContent = (request.name || request.appId) + " v" + (request.version || "?") + " · " + request.appId;
    $("sandbox-role").value = "host";
    $("sandbox-modal").hidden = false;
    loadSandboxFrame();
  }

  window.addEventListener("message", (event) => {
    const frame = $("sandbox-frame");
    if ($("sandbox-modal").hidden || !sandbox.request) return;
    if (event.source !== frame.contentWindow) return;
    const data = event.data;
    if (!data || data.type !== "vertice-app:ready" || sandbox.port) return;
    const channel = new MessageChannel();
    sandbox.channel = channel;
    sandbox.port = channel.port1;
    channel.port1.onmessage = (message) => {
      const payload = message.data;
      if (!payload || typeof payload !== "object") return;
      if (payload.type === "vertice-app:send") {
        appendSandboxLog("EVENTO → " + JSON.stringify(payload.data));
      } else if (payload.type === "vertice-app:snapshot") {
        appendSandboxLog("SNAPSHOT → " + JSON.stringify(payload.data));
      }
    };
    channel.port1.start();
    const context = sandboxContext($("sandbox-role").value !== "guest");
    appendSandboxLog("INIT · " + context.you.name + " · " + context.locale);
    frame.contentWindow.postMessage(
      { type: "vertice-app:init", context, snapshot: null },
      "*",
      [channel.port2]
    );
  }, true);

  $("sandbox-role").addEventListener("change", () => {
    if (!sandbox.port || !sandbox.request) return;
    const context = sandboxContext($("sandbox-role").value !== "guest");
    appendSandboxLog("CONTEXTO → " + context.you.name);
    sandbox.port.postMessage({ type: "vertice-app:context", context, snapshot: null });
  });
  $("sandbox-reload").addEventListener("click", () => loadSandboxFrame());
  $("sandbox-close").addEventListener("click", closeSandbox);

  // ---- "Entrar com Vértice" (official central login) --------------------
  function setCentralBusy(busy) {
    state.central.busy = busy;
    $("login-central").disabled = busy;
    $("login-central").textContent = busy ? "Aguardando o Vértice…" : "Entrar com Vértice";
    $("login-username").disabled = busy;
    $("login-password").disabled = busy;
    const submit = document.querySelector("#login-form button[type=submit]");
    if (submit) submit.disabled = busy;
  }

  function setCentralHandleBusy(busy) {
    state.central.handleBusy = busy;
    $("central-handle").disabled = busy;
    $("central-handle-cancel").disabled = busy;
    const submit = document.querySelector("#central-handle-form button[type=submit]");
    if (submit) submit.disabled = busy;
  }

  function showLoginForm() {
    $("login-form").hidden = false;
    $("central-handle-form").hidden = true;
    $("central-handle-error").textContent = "";
  }

  function resetCentralState() {
    if (state.central.popup && !state.central.popup.closed) {
      try { state.central.popup.close(); } catch {}
    }
    state.central.popup = null;
    state.central.continuation = null;
    setCentralBusy(false);
    setCentralHandleBusy(false);
    showLoginForm();
  }

  function waitForCentralCode(popup, origin, expectedState, timeoutMs = 5 * 60_000) {
    return new Promise((resolve, reject) => {
      let closedTimer;
      let timeout;
      const cleanup = () => {
        window.removeEventListener("message", onMessage);
        if (closedTimer !== undefined) window.clearInterval(closedTimer);
        if (timeout !== undefined) window.clearTimeout(timeout);
      };
      const onMessage = (event) => {
        if (event.origin !== origin) return;
        if (event.source !== popup) return;
        const data = event.data;
        if (
          !data ||
          data.type !== "vertice-central-link" ||
          data.state !== expectedState ||
          typeof data.code !== "string"
        )
          return;
        cleanup();
        resolve(data.code);
      };
      window.addEventListener("message", onMessage);
      closedTimer = window.setInterval(() => {
        if (!popup || popup.closed) {
          cleanup();
          reject(new Error("central-window-closed"));
        }
      }, 500);
      timeout = window.setTimeout(() => {
        cleanup();
        reject(new Error("central-window-expired"));
      }, timeoutMs);
    });
  }

  function centralErrorMessage(error) {
    const key = String((error && error.message) || "");
    if (key === "central-window-closed")
      return "A janela do Vértice foi fechada antes de concluir.";
    if (key === "central-window-expired")
      return "O pedido de login com o Vértice expirou. Tente de novo.";
    return key || "Não consegui entrar com o Vértice. Tente de novo.";
  }

  function showCentralHandle(result) {
    state.central.continuation = result.continuation || null;
    showView("login");
    $("login-form").hidden = true;
    $("central-handle-form").hidden = false;
    const name = result.displayName || result.suggestedHandle || "conta oficial";
    $("central-handle-intro").textContent =
      "Bem-vindo, " + name + ". Escolha o @ que você vai usar neste servidor:";
    $("central-handle").value = String(result.suggestedHandle || "")
      .toLowerCase()
      .replace(/[^a-z0-9_.-]/g, "");
    $("central-handle-error").textContent = "";
    setCentralHandleBusy(false);
    $("central-handle").focus();
  }

  async function beginCentralLogin() {
    if (state.central.busy) return;
    $("login-error").textContent = "";
    const popup = window.open(
      "about:blank",
      "vertice-central-panel",
      "popup=yes,width=480,height=720"
    );
    if (!popup) {
      $("login-error").textContent =
        "Não consegui abrir a janela do Vértice. Libere pop-ups e tente de novo.";
      return;
    }
    popup.focus();
    state.central.popup = popup;
    setCentralBusy(true);
    try {
      const rawLang = String(navigator.language || "pt").slice(0, 2).toLowerCase();
      const lang = ["pt", "en", "es"].includes(rawLang) ? rawLang : "pt";
      const started = await api("/api/central/start", {
        method: "POST",
        json: { lang },
      });
      if (!popup || popup.closed) throw new Error("central-window-closed");
      popup.location.replace(started.url);
      popup.focus();
      const code = await waitForCentralCode(
        popup,
        new URL(started.url).origin,
        started.state
      );
      if (!popup.closed) popup.close();
      state.central.popup = null;
      const result = await api("/api/central/complete", {
        method: "POST",
        json: { state: started.state, code },
      });
      setCentralBusy(false);
      if (result && result.authenticated) {
        setSession(result);
        return;
      }
      if (result && result.needsHandle) {
        showCentralHandle(result);
        return;
      }
      throw new Error("O servidor não concluiu o login com o Vértice.");
    } catch (error) {
      if (popup && !popup.closed) {
        try { popup.close(); } catch {}
      }
      state.central.popup = null;
      setCentralBusy(false);
      $("login-error").textContent = centralErrorMessage(error);
    }
  }

  // ---- events ----------------------------------------------------------
  $("login-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    $("login-error").textContent = "";
    try {
      const session = await api("/api/login", {
        method: "POST",
        json: {
          username: $("login-username").value,
          password: $("login-password").value,
        },
      });
      $("login-password").value = "";
      setSession(session);
    } catch (error) {
      $("login-error").textContent = error.message;
    }
  });

  $("login-central").addEventListener("click", () => void beginCentralLogin());

  $("central-handle").addEventListener("input", () => {
    const clean = $("central-handle").value
      .toLowerCase()
      .replace(/[^a-z0-9_.-]/g, "");
    if ($("central-handle").value !== clean) $("central-handle").value = clean;
  });

  $("central-handle-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (state.central.handleBusy) return;
    $("central-handle-error").textContent = "";
    const continuation = state.central.continuation;
    if (!continuation) {
      resetCentralState();
      $("login-error").textContent =
        "O pedido de login com o Vértice expirou. Tente de novo.";
      return;
    }
    const handle = $("central-handle").value.trim().replace(/^@/, "");
    if (!/^[a-z0-9_.-]{3,20}$/.test(handle)) {
      $("central-handle-error").textContent =
        "Use de 3 a 20 caracteres: letras, números, ponto, hífen ou sublinhado.";
      return;
    }
    setCentralHandleBusy(true);
    try {
      const result = await api("/api/central/handle", {
        method: "POST",
        json: { continuation, handle },
      });
      state.central.continuation = null;
      $("central-handle").value = "";
      setCentralHandleBusy(false);
      setSession(result);
    } catch (error) {
      setCentralHandleBusy(false);
      if (error.status === 410 || error.code === "central-expired") {
        resetCentralState();
        $("login-error").textContent =
          error.message ||
          "O pedido de login com o Vértice expirou. Tente de novo.";
      } else {
        $("central-handle-error").textContent = error.message;
      }
    }
  });

  $("central-handle-cancel").addEventListener("click", () => {
    resetCentralState();
    $("login-error").textContent = "";
  });

  $("logout").addEventListener("click", async () => {
    try { await api("/api/logout", { method: "POST" }); } catch {}
    state.apps = []; state.requests = []; state.review = []; state.developers = []; state.audit = [];
    setSession(null);
  });

  $("request-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    $("request-error").textContent = "";
    try {
      const result = await api("/api/developer/request", {
        method: "POST",
        json: {
          fullName: $("req-fullname").value,
          email: $("req-email").value,
          address: $("req-address").value,
        },
      });
      if (result.developer) {
        renderRequestView({ ...state.session, developer: result.developer, canSubmit: false });
      }
      await refreshSession();
    } catch (error) {
      $("request-error").textContent = error.message;
    }
  });

  $("new-app-upload").addEventListener("click", () => {
    const file = $("new-app-file").files && $("new-app-file").files[0];
    if (!file) { setNotice("Escolha um arquivo ZIP primeiro.", "error"); return; }
    void uploadNew(file).finally(() => { $("new-app-file").value = ""; });
  });

  $("tabs").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-tab]");
    if (!button || button.hidden) return;
    setTab(button.getAttribute("data-tab"));
  });

  $("review-all").addEventListener("change", () => {
    state.reviewAll = $("review-all").checked;
    void loadReview();
  });
  $("review-refresh").addEventListener("click", () => void loadReview());

  $("catalog-search").addEventListener("input", () => {
    state.catalogSearch = $("catalog-search").value;
    renderCatalogApps();
  });
  $("catalog-sort").addEventListener("change", () => {
    state.catalogSort = $("catalog-sort").value;
    renderCatalogApps();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !$("sandbox-modal").hidden) closeSandbox();
  });

  void refreshSession();
})();
</script>
</body>
</html>`;
