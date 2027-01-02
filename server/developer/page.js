// Standalone developer panel page: no framework or build step, matching the
// admin panel approach. Every dynamic value enters the DOM through textContent.
import { ADDRESS_COUNTRIES, ADDRESS_FIELD_LABELS } from "./address.js";
import { DEVELOPER_TEXTS } from "./i18n.js";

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
  #language-select { border:1px solid var(--line); border-radius:8px; color:var(--ink); background:var(--panel); padding:7px 9px; }
  .address-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:0 12px; width:100%; }
  .address-grid select { width:100%; color:var(--ink); }
  .address-grid .field.full { grid-column:1 / -1; }
  @media (max-width: 620px) { .address-grid { grid-template-columns:1fr; } }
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
  <select id="language-select" aria-label="Idioma" data-i18n-aria-label="header.language" data-i18n-title="header.language">
    <option value="pt">Português</option>
    <option value="en">English</option>
    <option value="es">Español</option>
  </select>
  <div id="header-actions" class="row" hidden>
    <span id="account-label" class="muted"></span>
    <button type="button" id="logout" class="action" data-i18n="header.logout">Sair</button>
  </div>
</header>
<main>
  <section id="login-view" hidden>
    <form id="login-form" class="card">
      <h2 data-i18n="login.title">Painel do desenvolvedor</h2>
      <p class="muted" data-i18n="login.subtitle">Entre com a mesma conta do servidor Vértice.</p>
      <label class="field"><span data-i18n="login.username">Usuário</span><input id="login-username" autocomplete="username" required maxlength="20"></label>
      <label class="field"><span data-i18n="login.password">Senha</span><input id="login-password" type="password" autocomplete="current-password" required></label>
      <button type="submit" class="action primary wide" data-i18n="login.submit">Entrar</button>
      <p id="login-error" class="error" role="alert"></p>
      <div class="divider"><span data-i18n="login.or">ou</span></div>
      <button type="button" id="login-central" class="action wide" data-i18n="login.central">Entrar com Vértice</button>
      <p class="faint" style="margin-top:8px" data-i18n="login.centralHint">Abre a janela oficial do Vértice. Sua senha oficial nunca passa por este painel.</p>
    </form>
    <form id="central-handle-form" class="card" hidden>
      <h2 data-i18n="login.handleTitle">Escolha seu @ neste servidor</h2>
      <p id="central-handle-intro" class="muted"></p>
      <label class="field"><span data-i18n="login.handleLabel">@ neste servidor</span><input id="central-handle" autocomplete="username" required maxlength="20" autocapitalize="none" spellcheck="false"></label>
      <p class="faint" style="margin-top:-6px;margin-bottom:10px" data-i18n="login.handleHint">De 3 a 20 caracteres: letras, números, ponto, hífen ou sublinhado.</p>
      <button type="submit" class="action primary wide" data-i18n="login.central">Entrar com Vértice</button>
      <p id="central-handle-error" class="error" role="alert"></p>
      <button type="button" id="central-handle-cancel" class="action wide" data-i18n="common.back">Voltar</button>
    </form>
  </section>

  <section id="request-view" hidden>
    <div class="panel" style="max-width:720px;margin:30px auto">
      <h2 data-i18n="request.title">Permissão de desenvolvedor</h2>
      <p id="request-status" class="muted"></p>
      <p id="request-reason" class="error"></p>
      <form id="request-form">
        <label class="field"><span data-i18n="request.fullName">Nome completo</span><input id="req-fullname" required maxlength="120" autocomplete="name"></label>
        <label class="field"><span data-i18n="request.email">E-mail</span><input id="req-email" type="email" required maxlength="160" autocomplete="email"></label>
        <div id="request-address-fields" class="address-grid"></div>
        <p class="faint" style="margin:0 0 10px" data-i18n="request.addressHint"></p>
        <button type="submit" class="action primary" data-i18n="request.submit">Solicitar acesso</button>
        <p id="request-error" class="error" role="alert"></p>
      </form>
    </div>
  </section>

  <section id="dashboard-view" hidden>
    <nav id="tabs" class="tabs">
      <button type="button" data-tab="apps" class="active" data-i18n="tabs.apps">Meus apps</button>
      <button type="button" data-tab="profile" id="tab-profile" hidden data-i18n="profile.tab">Meus dados</button>
      <button type="button" data-tab="review" id="tab-review" hidden data-i18n="tabs.review">Solicitações</button>
      <button type="button" data-tab="catalog" id="tab-catalog" hidden data-i18n="tabs.catalog">Aplicativos</button>
      <button type="button" data-tab="reports" id="tab-reports" hidden data-i18n="tabs.reports">Denúncias</button>
      <button type="button" data-tab="developers" id="tab-developers" hidden data-i18n="tabs.developers">Desenvolvedores</button>
      <button type="button" data-tab="audit" id="tab-audit" hidden data-i18n="tabs.audit">Auditoria</button>
    </nav>
    <p id="feedback" class="notice" role="status"></p>

    <section id="panel-apps" class="stack">
      <div class="panel">
        <h3 data-i18n="apps.uploadTitle">Enviar novo app</h3>
        <p class="muted" data-i18n="apps.uploadHint">Pacote ZIP com vertice-app.json na raiz e arquivos estáticos. Toda publicação fica pendente de aprovação.</p>
        <div class="row">
          <input id="new-app-file" type="file" accept=".zip,application/zip">
          <button type="button" id="new-app-upload" class="action primary" data-i18n="apps.uploadButton">Enviar para aprovação</button>
        </div>
      </div>
      <div>
        <h3 data-i18n="apps.myApps">Meus apps</h3>
        <div id="my-apps" class="stack"></div>
      </div>
      <div>
        <h3 data-i18n="apps.myRequests">Minhas solicitações</h3>
        <div id="my-requests" class="stack"></div>
      </div>
    </section>

    <section id="panel-profile" hidden>
      <div class="panel" style="max-width:720px">
        <h2 data-i18n="profile.title">Meus dados pessoais</h2>
        <p class="muted" data-i18n="profile.hint">Atualize seu nome, e-mail e endereço completo. Os administradores veem estes dados para aprovar seus aplicativos.</p>
        <form id="profile-form">
          <label class="field"><span data-i18n="request.fullName">Nome completo</span><input id="profile-fullname" required maxlength="120" autocomplete="name"></label>
          <label class="field"><span data-i18n="request.email">E-mail</span><input id="profile-email" type="email" required maxlength="160" autocomplete="email"></label>
          <div id="profile-address-fields" class="address-grid"></div>
          <p class="faint" style="margin:0 0 10px" data-i18n="profile.addressHint"></p>
          <button type="submit" class="action primary" data-i18n="profile.save">Salvar dados</button>
          <p id="profile-error" class="error" role="alert"></p>
        </form>
      </div>
    </section>

    <section id="panel-review" hidden>
      <div class="toolbar">
        <label class="row"><input type="checkbox" id="review-all"> <span data-i18n="review.showAll">Mostrar todas (histórico)</span></label>
        <button type="button" id="review-refresh" class="action" data-i18n="review.refresh">Atualizar</button>
      </div>
      <div id="review-list" class="stack"></div>
    </section>

    <section id="panel-catalog" hidden>
      <div class="toolbar">
        <input type="search" id="catalog-search" placeholder="Buscar por nome, ID ou autor…" aria-label="Buscar aplicativos" data-i18n-placeholder="catalog.searchPlaceholder" data-i18n-aria-label="catalog.searchAria" style="flex:1;min-width:220px">
        <select id="catalog-sort" aria-label="Ordenar aplicativos" data-i18n-aria-label="catalog.sortAria">
          <option value="score-desc" data-i18n="catalog.sortScoreDesc">Maior score</option>
          <option value="score-asc" data-i18n="catalog.sortScoreAsc">Menor score</option>
          <option value="reviews-desc" data-i18n="catalog.sortReviewsDesc">Mais avaliações</option>
          <option value="name-asc" data-i18n="catalog.sortNameAsc">Nome (A-Z)</option>
        </select>
      </div>
      <div id="catalog-list" class="stack"></div>
    </section>

    <section id="panel-reports" hidden>
      <div class="toolbar">
        <select id="reports-status" aria-label="Filtrar denúncias por status" data-i18n-aria-label="reports.statusFilterAria">
          <option value="open" data-i18n="reports.statusOpen">Abertas</option>
          <option value="all" data-i18n="reports.statusAll">Todas</option>
          <option value="resolved" data-i18n="reports.statusResolved">Resolvidas</option>
          <option value="dismissed" data-i18n="reports.statusDismissed">Ignoradas</option>
        </select>
        <select id="reports-type" aria-label="Filtrar por tipo" data-i18n-aria-label="reports.typeFilterAria">
          <option value="all" data-i18n="reports.typeAll">Todos os tipos</option>
          <option value="app" data-i18n="reports.typeApp">Apps</option>
          <option value="review" data-i18n="reports.typeReview">Avaliações</option>
        </select>
      </div>
      <div id="reports-list" class="stack"></div>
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
        <small data-i18n="sandbox.eyebrow">Teste em sandbox</small>
        <h3 id="sandbox-title">App</h3>
      </div>
      <label class="row muted" style="font-size:12px"><span data-i18n="sandbox.simulate">Simular</span>
        <select id="sandbox-role">
          <option value="host" data-i18n="sandbox.host">Anfitrião</option>
          <option value="guest" data-i18n="sandbox.guest">Convidado</option>
        </select>
      </label>
      <button type="button" id="sandbox-reload" class="action" data-i18n="sandbox.reload">Recarregar</button>
      <button type="button" id="sandbox-close" class="action" data-i18n="sandbox.close">Fechar</button>
    </div>
    <div class="sandbox__body">
      <iframe id="sandbox-frame" sandbox="allow-scripts allow-pointer-lock" referrerpolicy="no-referrer" allow="camera 'none'; microphone 'none'; geolocation 'none'; display-capture 'none'; clipboard-read 'none'; clipboard-write 'none'"></iframe>
      <pre id="sandbox-log" class="sandbox__log"></pre>
    </div>
  </div>
</div>

<script>
(() => {
  const $ = (id) => document.getElementById(id);
  const TEXTS = ${JSON.stringify(DEVELOPER_TEXTS)};
  const ADDRESS_META = ${JSON.stringify({
    countries: ADDRESS_COUNTRIES,
    labels: ADDRESS_FIELD_LABELS,
  })};

  function normalizeLanguage(value) {
    const clean = String(value || "").trim().toLowerCase().slice(0, 2);
    return ["pt", "en", "es"].includes(clean) ? clean : "pt";
  }

  const initialLanguage = (() => {
    try {
      const fromUrl = new URLSearchParams(location.search).get("lang");
      const saved = localStorage.getItem("vertice-developer-idioma");
      return normalizeLanguage(fromUrl || saved || "pt");
    } catch {
      return "pt";
    }
  })();

  const state = {
    language: initialLanguage,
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
    reports: [],
    reportsStatus: "open",
    reportsType: "all",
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

  function t(key, vars = {}) {
    const entry = TEXTS[key];
    let text = (entry && (entry[state.language] || entry.pt)) || key;
    for (const [name, value] of Object.entries(vars))
      text = text.replaceAll("{{" + name + "}}", String(value));
    return text;
  }

  function tx(entry, fallback = "") {
    if (!entry) return fallback;
    if (typeof entry === "string") return entry;
    return entry[state.language] || entry.pt || fallback;
  }

  function locale() {
    return state.language === "pt"
      ? "pt-BR"
      : state.language === "es"
        ? "es-ES"
        : "en-US";
  }

  const addressForms = {};

  function addressLabelFor(meta, key) {
    const entry = meta?.labels?.[key] || ADDRESS_META.labels[key];
    return tx(entry, key);
  }

  function createAddressForm(prefix, container) {
    const values = {
      country: "BR",
      postalCode: "",
      street: "",
      number: "",
      complement: "",
      neighborhood: "",
      city: "",
      region: "",
    };
    function capture() {
      for (const input of container.querySelectorAll("[data-address-field]")) {
        values[input.dataset.addressField] = input.value;
      }
    }
    function render() {
      if (!ADDRESS_META.countries.some((item) => item.code === values.country))
        values.country = "BR";
      const meta =
        ADDRESS_META.countries.find((item) => item.code === values.country) ||
        ADDRESS_META.countries[0];
      container.replaceChildren();
      const countryLabel = el(
        "label",
        { class: "field" },
        el("span", { text: tx(ADDRESS_META.labels.country, "País") }),
      );
      const select = el("select", { "data-address-field": "country" });
      for (const item of ADDRESS_META.countries) {
        select.append(
          el("option", { value: item.code, text: tx(item.name, item.code) }),
        );
      }
      select.value = meta.code;
      select.addEventListener("change", () => {
        capture();
        values.country = select.value;
        render();
      });
      countryLabel.append(select);
      container.append(countryLabel);
      const fields = [
        { key: "postalCode", full: false, required: true, autocomplete: "postal-code" },
        { key: "street", full: true, required: true, autocomplete: "address-line1" },
        { key: "number", full: false, required: true, autocomplete: "address-line2" },
        { key: "complement", full: false, required: false, autocomplete: "address-line3" },
        {
          key: "neighborhood",
          full: false,
          required: Boolean(meta.requireNeighborhood),
          autocomplete: "address-line3",
        },
        { key: "city", full: false, required: true, autocomplete: "address-level2" },
        { key: "region", full: false, required: true, autocomplete: "address-level1" },
      ];
      for (const field of fields) {
        const input = el("input", {
          type: "text",
          maxlength: field.key === "street" ? "140" : "120",
          autocomplete: field.autocomplete,
          required: field.required,
          "data-address-field": field.key,
        });
        input.value = values[field.key] || "";
        input.addEventListener("input", () => {
          values[field.key] = input.value;
        });
        const label = el(
          "label",
          { class: "field" + (field.full ? " full" : "") },
          el("span", { text: addressLabelFor(meta, field.key) }),
          input,
        );
        container.append(label);
      }
    }
    return {
      render,
      setValues(raw) {
        const data = raw && typeof raw === "object" ? raw : {};
        const code = String(data.country || "").toUpperCase();
        values.country = ADDRESS_META.countries.some((item) => item.code === code)
          ? code
          : "BR";
        for (const key of [
          "postalCode",
          "street",
          "number",
          "complement",
          "neighborhood",
          "city",
          "region",
        ])
          values[key] = String(data[key] ?? "");
        render();
      },
      getValues() {
        capture();
        return { ...values };
      },
    };
  }

  function applyStaticTexts() {
    document.title = t("app.title");
    document.documentElement.lang = locale();
    $("language-select").value = state.language;
    for (const node of document.querySelectorAll("[data-i18n]"))
      node.textContent = t(node.getAttribute("data-i18n"));
    for (const node of document.querySelectorAll("[data-i18n-placeholder]"))
      node.setAttribute("placeholder", t(node.getAttribute("data-i18n-placeholder")));
    for (const node of document.querySelectorAll("[data-i18n-aria-label]"))
      node.setAttribute("aria-label", t(node.getAttribute("data-i18n-aria-label")));
    for (const node of document.querySelectorAll("[data-i18n-title]"))
      node.setAttribute("title", t(node.getAttribute("data-i18n-title")));
    $("login-central").textContent = state.central.busy
      ? t("login.awaitingCentral")
      : t("login.central");
    if (Object.keys(addressForms).length) {
      for (const form of Object.values(addressForms)) form.render();
    }
  }

  function changeLanguage(lang) {
    const next = normalizeLanguage(lang);
    if (next === state.language) return;
    state.language = next;
    try {
      localStorage.setItem("vertice-developer-idioma", next);
    } catch {
      /* storage unavailable */
    }
    applyStaticTexts();
    if (state.session?.authenticated) {
      setSession(state.session);
    } else if (!$("central-handle-form").hidden && state.central.pendingIntroName) {
      $("central-handle-intro").textContent = t("login.handleWelcome", {
        name: state.central.pendingIntroName,
      });
    }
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
    try { return new Date(Number(ms)).toLocaleString(locale()); } catch { return String(ms); }
  }

  function badge(text, kind) {
    return el("span", { class: "badge" + (kind ? " " + kind : ""), text });
  }

  function kindLabel(kind) {
    return kind === "publish"
      ? t("kind.publish")
      : kind === "update"
        ? t("kind.update")
        : kind === "remove"
          ? t("kind.remove")
          : kind;
  }

  function statusLabel(status) {
    return status === "pending"
      ? t("badge.pending")
      : status === "approved"
        ? t("badge.approvedRequest")
        : status === "rejected"
          ? t("badge.rejectedRequest")
          : status === "cancelled"
            ? t("badge.cancelledRequest")
            : status;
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
    $("tab-profile").hidden = !session.developer;
    $("tab-review").hidden = !isAdmin;
    $("tab-catalog").hidden = !isAdmin;
    $("tab-reports").hidden = !isAdmin;
    $("tab-developers").hidden = !isAdmin;
    $("tab-audit").hidden = !isAdmin;
    if (!session.canSubmit) {
      showView("request");
      renderRequestView(session);
      return;
    }
    showView("dashboard");
    const invalidTab =
      (state.tab === "profile" && !session.developer) ||
      (state.tab === "review" && !isAdmin) ||
      (state.tab === "catalog" && !isAdmin) ||
      (state.tab === "reports" && !isAdmin) ||
      (state.tab === "developers" && !isAdmin) ||
      (state.tab === "audit" && !isAdmin);
    setTab(invalidTab ? "apps" : state.tab);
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
      status.textContent = t("request.banned");
      reason.textContent = dev.banReason
        ? t("request.reasonPrefix", { reason: dev.banReason })
        : "";
      form.hidden = true;
      return;
    }
    if (effective === "timeout") {
      status.textContent = t("request.timeout", {
        date: fmtDate(dev.timeoutUntil),
      });
      reason.textContent = dev.timeoutReason
        ? t("request.reasonPrefix", { reason: dev.timeoutReason })
        : "";
      form.hidden = true;
      return;
    }
    if (dev && dev.status === "pending") {
      status.textContent = t("request.pending");
      reason.textContent = "";
      form.hidden = true;
      return;
    }
    if (dev && dev.status === "rejected") {
      status.textContent = t("request.rejected");
      reason.textContent = dev.reason
        ? t("request.reasonPrefix", { reason: dev.reason })
        : "";
    } else {
      status.textContent = t("request.initial");
      reason.textContent = "";
    }
    form.hidden = false;
    if (dev) {
      $("req-fullname").value = dev.fullName || "";
      $("req-email").value = dev.email || session.account.email || "";
      addressForms.req?.setValues(dev.addressData || {});
    } else {
      $("req-fullname").value = session.account.displayName || "";
      $("req-email").value = session.account.email || "";
      addressForms.req?.setValues({ country: "BR" });
    }
  }

  function renderProfileView() {
    const dev = state.session?.developer;
    const form = $("profile-form");
    if (!dev) {
      form.hidden = true;
      return;
    }
    form.hidden = false;
    $("profile-error").textContent = "";
    $("profile-fullname").value = dev.fullName || "";
    $("profile-email").value = dev.email || state.session.account.email || "";
    addressForms.profile?.setValues(dev.addressData || {});
  }

  function setTab(tab) {
    state.tab = tab;
    for (const button of $("tabs").querySelectorAll("button[data-tab]")) {
      button.classList.toggle("active", button.getAttribute("data-tab") === tab);
    }
    for (const name of ["apps", "profile", "review", "catalog", "reports", "developers", "audit"]) {
      $("panel-" + name).hidden = name !== tab;
    }
    if (tab === "apps") void loadDashboard();
    if (tab === "profile") renderProfileView();
    if (tab === "review") void loadReview();
    if (tab === "catalog") void loadCatalogApps();
    if (tab === "reports") void loadReports();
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

  function formatDeveloperAddress(dev) {
    const data = dev?.addressData;
    if (!data || typeof data !== "object") return dev?.address || "—";
    const meta = ADDRESS_META.countries.find((item) => item.code === data.country);
    const country = meta ? tx(meta.name, data.country) : data.country || "";
    const street = [data.street, data.number].filter(Boolean).join(", ");
    const city = [data.city, data.region].filter(Boolean).join(" - ");
    return [
      street,
      data.complement,
      data.neighborhood,
      city,
      data.postalCode,
      country,
    ]
      .filter(Boolean)
      .join(" · ") || "—";
  }

  function moderationSummary(moderation, permanent) {
    return (
      (permanent
        ? t("catalog.moderationPermanent")
        : t("catalog.moderationChange")) +
      (moderation.reason ? ": " + moderation.reason : "") +
      (moderation.by?.name
        ? " · " + t("apps.decisionBy", { name: moderation.by.name })
        : "") +
      (moderation.at
        ? " · " + t("apps.at", { date: fmtDate(moderation.at) })
        : "")
    );
  }

  function renderApps() {
    const root = $("my-apps");
    root.replaceChildren();
    if (!state.apps.length) {
      root.append(el("div", { class: "empty", text: t("apps.emptyApps") }));
      return;
    }
    for (const app of state.apps) {
      const pending = app.pendingRequest;
      const moderation = app.moderation;
      const permanent = moderation?.kind === "permanent";
      const changeRequested = moderation?.kind === "change_request";
      const card = el("div", { class: "app-card" });
      card.append(appIcon(app));
      const copy = el("div", { class: "grow" });
      copy.append(
        el("div", { class: "row" },
          el("span", { class: "title", text: app.name }),
          el("span", { class: "sub", text: app.version ? "v" + app.version : "" }),
          badge(app.scope === "server" ? t("badge.server") : t("badge.community"), app.scope === "server" ? "blue" : ""),
          permanent
            ? badge(t("badge.permanent"), "bad")
            : changeRequested
              ? badge(t("badge.changeRequest"), "pending")
              : app.disabled
                ? badge(t("badge.disabled"), "bad")
                : badge(t("badge.published"), "ok")
        ),
        el("div", { class: "sub", text:
          t("apps.idOwner", { id: app.id, owner: app.ownerName || "—" }) +
          (pending ? t("apps.pendingSuffix", { kind: kindLabel(pending.kind) }) : "") })
      );
      if (moderation) {
        copy.append(
          el("div", { class: "details", text: moderationSummary(moderation, permanent) })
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
            text: t("apps.cancelRequest"),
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
            text: t("apps.uploadUpdate"),
            onclick: () => fileInput.click(),
          }),
          fileInput,
          el("button", {
            type: "button",
            class: "action danger",
            disabled: state.busy,
            text: t("apps.removeRequest"),
            onclick: () => removeApp(app.id),
          })
        );
      }
      if (actions.childNodes.length) card.append(actions);
      const rating = app.rating || { average: 0, count: 0 };
      const appReviews = Array.isArray(app.reviews) ? app.reviews : [];
      const reviewDetails = el("details", { class: "catalog-details" });
      reviewDetails.append(
        el("summary", { text: t("apps.reviewsSummary", { score: fmtScore(rating.average), count: Number(rating.count || 0) }) })
      );
      if (!appReviews.length) {
        reviewDetails.append(
          el("div", { class: "catalog-row", text: t("apps.noReviews") })
        );
      } else {
        for (const review of appReviews) {
          const row = el("div", { class: "catalog-row" },
            el("span", { text:
              "★ " + review.rating + " · " + (review.displayName || review.userName || t("common.user")) +
              (review.userName ? " (@" + review.userName + ")" : "") +
              " · " + fmtDate(review.updatedAt || review.createdAt) +
              (review.comment ? " — " + review.comment : "") })
          );
          if (review.reported) {
            row.append(" ", badge(t("badge.reported"), "pending"));
          } else {
            row.append(
              " ",
              el("button", {
                type: "button",
                class: "action",
                disabled: state.busy,
                text: t("apps.reportReview"),
                style: "padding:4px 8px;font-size:11px",
                onclick: () => reportAppReview(app, review),
              })
            );
          }
          reviewDetails.append(row);
        }
      }
      card.append(reviewDetails);
      root.append(card);
    }
  }

  function renderMyRequests() {
    const root = $("my-requests");
    root.replaceChildren();
    if (!state.requests.length) {
      root.append(el("div", { class: "empty", text: t("apps.emptyRequests") }));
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
        el("div", { class: "sub", text: [
          t("apps.sentAt", { date: fmtDate(request.createdAt) }),
          request.decidedAt ? t("apps.decidedAt", { date: fmtDate(request.decidedAt) }) : "",
          request.reason ? t("common.reasonLine", { reason: request.reason }) : "",
        ].filter(Boolean).join(" · ") })
      );
      card.append(copy);
      const actions = el("div", { class: "actions" });
      if (request.hasPackage) {
        actions.append(
          el("a", { class: "link-button", href: "/api/requests/" + request.id + "/download", text: t("apps.downloadZip") })
        );
      }
      if (request.status === "pending") {
        actions.append(
          el("button", {
            type: "button",
            class: "action danger",
            disabled: state.busy,
            text: t("apps.cancel"),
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
      setNotice(t("apps.uploadedRequest"), "ok");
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
      setNotice(t("apps.updatedRequest"), "ok");
      await loadDashboard();
    });
  }

  async function removeApp(id) {
    if (!window.confirm(t("apps.removeConfirm", { id }))) return;
    await withBusy(async () => {
      await api("/api/apps/" + encodeURIComponent(id) + "/remove", { method: "POST" });
      setNotice(t("apps.removalRequested"), "ok");
      await loadDashboard();
    });
  }

  async function cancelRequest(id) {
    await withBusy(async () => {
      const result = await api("/api/requests/" + encodeURIComponent(id) + "/cancel", { method: "POST" });
      setNotice(
        result.reactivated
          ? t("apps.requestCancelledReactivated")
          : t("apps.requestCancelled"),
        "ok"
      );
      await loadDashboard();
    });
  }

  async function reportAppReview(app, review) {
    const reason = window.prompt(
      t("apps.reportReviewPrompt", {
        user: review.userName || t("common.user").toLowerCase(),
      }),
      ""
    );
    if (reason === null) return;
    if (String(reason).trim().length < 2) {
      setNotice(t("apps.reportReviewReasonRequired"), "error");
      return;
    }
    await withBusy(async () => {
      await api(
        "/api/apps/" + encodeURIComponent(app.id) + "/reviews/" + encodeURIComponent(review.id) + "/report",
        { method: "POST", json: { reason: String(reason).trim() } }
      );
      setNotice(t("apps.reportReviewSent"), "ok");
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
      root.append(el("div", { class: "empty", text: state.reviewAll ? t("review.emptyHistory") : t("review.emptyPending") }));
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
          request.scope === "server" ? badge(t("badge.server"), "blue") : badge(t("badge.community")),
          badge(statusLabel(request.status), statusKind),
          request.appDisabled ? badge(t("review.appDisabled"), "bad") : null
        ),
        el("div", { class: "sub", text: t("review.submittedBy", {
          id: request.appId,
          username: request.author?.username || "?",
          name: request.author?.name || "—",
          date: fmtDate(request.createdAt),
        }) })
      );
      if (request.developer) {
        copy.append(
          el("div", { class: "details", text: [
            t("review.fullName", { value: request.developer.fullName || "—" }),
            t("review.email", { value: request.developer.email || "—" }),
            t("review.address", { value: formatDeveloperAddress(request.developer) }),
          ].join("\\n") })
        );
      }
      if (request.publishedVersion) {
        copy.append(el("div", { class: "sub", text: t("review.publishedVersion", { version: request.publishedVersion }) }));
      }
      if (request.status === "pending") {
        const note = el("input", { type: "text", placeholder: t("review.notePlaceholder"), maxlength: "300" });
        note.style.width = "100%";
        note.style.marginTop = "8px";
        copy.append(note);
        request._noteInput = note;
      } else if (request.decidedAt || request.reason) {
        copy.append(el("div", { class: "sub", text:
          t("review.decision", {
            date: fmtDate(request.decidedAt),
            by: request.decidedBy?.name
              ? " " + t("apps.decisionBy", { name: request.decidedBy.name })
              : "",
            reason: request.reason
              ? " · " + t("common.reasonLine", { reason: request.reason })
              : "",
          }) }));
      }
      card.append(copy);
      const actions = el("div", { class: "actions" });
      if (request.hasPackage) {
        actions.append(
          el("a", { class: "link-button", href: "/api/requests/" + request.id + "/download", text: t("apps.downloadZip") }),
          el("button", {
            type: "button",
            class: "action",
            text: t("review.sandbox"),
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
            text: t("review.approve"),
            onclick: () => approveRequest(request),
          }),
          el("button", {
            type: "button",
            class: "action danger",
            disabled: state.busy,
            text: t("review.reject"),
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
      setNotice(t("review.approvedNotice"), "ok");
      await loadReview();
    });
  }

  async function rejectRequest(request) {
    const inline = request._noteInput ? request._noteInput.value.trim() : "";
    const reason = inline || window.prompt(t("review.rejectPrompt"), "") || "";
    await withBusy(async () => {
      await api("/api/admin/requests/" + encodeURIComponent(request.id) + "/reject", {
        method: "POST",
        json: { reason },
      });
      setNotice(t("review.rejectedNotice"), "ok");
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
      root.append(el("div", { class: "empty", text: query ? t("catalog.emptySearch") : t("catalog.empty") }));
      return;
    }
    for (const app of apps) {
      const card = el("div", { class: "app-card" });
      card.append(appIcon(app));
      const copy = el("div", { class: "grow" });
      const moderation = app.moderation;
      const suspended = Boolean(app.suspended || moderation);
      const kind = moderation?.kind;
      const sourceKey =
        app.source === "community"
          ? "badge.community"
          : app.source === "builtin"
            ? "badge.builtin"
            : "badge.server";
      const originKey =
        app.source === "builtin"
          ? "catalog.originBuiltin"
          : app.source === "community"
            ? "catalog.originCommunity"
            : "catalog.originServer";
      const openReports = Array.isArray(app.reports)
        ? app.reports.filter((report) => report.status === "open").length
        : 0;
      const reviewCount = Number(app.rating?.count || 0);
      const reviewsLabel =
        reviewCount === 1 ? t("catalog.reviewOne") : t("catalog.reviewMany");
      const reportsLabel =
        openReports === 1 ? t("catalog.reportOne") : t("catalog.reportMany");
      copy.append(
        el("div", { class: "row" },
          el("span", { class: "title", text: app.name }),
          el("span", { class: "sub", text: "v" + (app.version || "?") }),
          badge(t(sourceKey), app.source === "community" ? "" : "blue"),
          suspended
            ? badge(kind === "permanent" ? t("badge.permanent") : t("badge.suspendedChange"), kind === "permanent" ? "bad" : "pending")
            : app.status === "disabled"
              ? badge(t("badge.disabled"), "bad")
              : badge(t("badge.active"), "ok")
        ),
        el("div", { class: "sub", text: t("catalog.idLine", {
          id: app.id,
          author: app.author || app.ownerName || "—",
          origin: t(originKey),
        }) }),
        el("div", { class: "sub" },
          el("span", { class: "catalog-stars", text: t("catalog.stars", {
            score: fmtScore(app.rating?.average),
            count: reviewCount,
            reviews: reviewsLabel,
          }) }),
          " · " + openReports + " " + reportsLabel
        )
      );
      if (moderation) {
        copy.append(
          el("div", { class: "details", text: moderationSummary(moderation, kind === "permanent") })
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
            text: t("catalog.reactivate"),
            onclick: () => reactivateCatalogApp(app),
          })
        );
      } else {
        actions.append(
          el("button", {
            type: "button",
            class: "action",
            disabled: state.busy,
            text: t("catalog.requestChange"),
            onclick: () => { app._suspendKind = "change_request"; renderCatalogApps(); },
          }),
          el("button", {
            type: "button",
            class: "action danger",
            disabled: state.busy,
            text: t("catalog.permanentSuspension"),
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
          placeholder: t(kindOpen === "change_request" ? "catalog.changePlaceholder" : "catalog.permanentPlaceholder"),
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
              text: t(kindOpen === "change_request" ? "catalog.suspendChangeButton" : "catalog.suspendPermanentButton"),
              onclick: () => suspendCatalogApp(app, kindOpen, reasonInput.value),
            }),
            el("button", {
              type: "button",
              class: "action",
              disabled: state.busy,
              text: t("common.cancel"),
              onclick: () => { app._suspendKind = null; renderCatalogApps(); },
            })
          )
        );
      }
      const details = el("details", { class: "catalog-details" });
      const reviewList = Array.isArray(app.reviews) ? app.reviews : [];
      const reportList = Array.isArray(app.reports) ? app.reports : [];
      const reviewReportList = Array.isArray(app.reviewReports) ? app.reviewReports : [];
      details.append(
        el("summary", { text: t("catalog.detailsSummary", {
          reviews: reviewList.length,
          reports: reportList.length,
          reviewReports: reviewReportList.length,
        }) })
      );
      if (reviewList.length) {
        for (const review of reviewList) {
          details.append(
            el("div", { class: "catalog-row", text:
              "★ " + review.rating + " · " + (review.displayName || review.userName || t("common.user")) +
              (review.userName ? " (@" + review.userName + ")" : "") +
              " · " + fmtDate(review.updatedAt || review.createdAt) +
              (review.comment ? " — " + review.comment : "") +
              (review.hidden ? t("catalog.hiddenSuffix") : "") })
          );
        }
      } else {
        details.append(el("div", { class: "catalog-row", text: t("apps.noReviews") }));
      }
      if (reportList.length) {
        for (const report of reportList) {
          const statusLabel =
            report.status === "open"
              ? t("catalog.reportOpen")
              : report.status === "resolved"
                ? t("catalog.reportResolved")
                : t("catalog.reportDismissed");
          const row = el("div", { class: "catalog-row" },
            el("span", { text:
              statusLabel +
              " · " + (report.displayName || report.userName || t("common.user")) +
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
                text: t("catalog.resolve"),
                style: "padding:4px 8px;font-size:11px",
                onclick: () => resolveCatalogReport(app, report, "resolved"),
              }),
              " ",
              el("button", {
                type: "button",
                class: "action",
                disabled: state.busy,
                text: t("catalog.ignore"),
                style: "padding:4px 8px;font-size:11px",
                onclick: () => resolveCatalogReport(app, report, "dismissed"),
              })
            );
          }
          details.append(row);
        }
      } else {
        details.append(el("div", { class: "catalog-row", text: t("catalog.noReports") }));
      }
      if (reviewReportList.length) {
        for (const report of reviewReportList) {
          const reviewed = reviewList.find((review) => review.id === report.reviewId);
          const reportLabel =
            report.status === "open"
              ? t("catalog.reviewReportOpen")
              : report.status === "resolved"
                ? t("catalog.reviewReportResolved")
                : t("catalog.reviewReportDismissed");
          const row = el("div", { class: "catalog-row" },
            el("span", { text:
              reportLabel +
              " · " + t("apps.decisionBy", { name: report.reporterName || t("common.user") }) +
              (report.reporterUsername ? " (@" + report.reporterUsername + ")" : "") +
              " · " + fmtDate(report.createdAt || report.updatedAt) +
              " — " + report.reason +
              (reviewed
                ? " · " + t("catalog.reviewPrefix") + " ★ " + reviewed.rating +
                  (reviewed.comment ? " — " + reviewed.comment : "")
                : "") })
          );
          if (report.status === "open") {
            row.append(
              " ",
              el("button", {
                type: "button",
                class: "action",
                disabled: state.busy,
                text: t("catalog.hideReview"),
                style: "padding:4px 8px;font-size:11px",
                onclick: () => resolveCatalogReviewReport(app, report, "resolved", true),
              }),
              " ",
              el("button", {
                type: "button",
                class: "action",
                disabled: state.busy,
                text: t("catalog.ignore"),
                style: "padding:4px 8px;font-size:11px",
                onclick: () => resolveCatalogReviewReport(app, report, "dismissed", false),
              })
            );
          }
          details.append(row);
        }
      }
      card.append(details);
      root.append(card);
    }
  }

  async function suspendCatalogApp(app, kind, reason) {
    const textReason = String(reason || "").trim();
    if (kind === "change_request" && !textReason) {
      setNotice(t("catalog.changeRequired"), "error");
      return;
    }
    await withBusy(async () => {
      await api("/api/admin/apps/" + encodeURIComponent(app.id) + "/suspend", {
        method: "POST",
        json: { kind, reason: textReason },
      });
      setNotice(
        kind === "change_request"
          ? t("catalog.suspendedChangeNotice")
          : t("catalog.suspendedPermanentNotice"),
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
      setNotice(t("catalog.reactivatedNotice"), "ok");
      await loadCatalogApps();
    });
  }

  async function resolveCatalogReport(app, report, status) {
    await withBusy(async () => {
      await api("/api/admin/apps/" + encodeURIComponent(app.id) + "/reports/" + encodeURIComponent(report.id) + "/resolve", {
        method: "POST",
        json: { status },
      });
      setNotice(status === "resolved" ? t("catalog.reportResolvedNotice") : t("catalog.reportIgnoredNotice"), "ok");
      await loadCatalogApps();
    });
  }

  async function resolveCatalogReviewReport(app, report, status, hideReview) {
    await withBusy(async () => {
      await api(
        "/api/admin/apps/" + encodeURIComponent(app.id) + "/review-reports/" + encodeURIComponent(report.id) + "/resolve",
        {
          method: "POST",
          json: { status, hideReview: Boolean(hideReview) },
        }
      );
      setNotice(
        hideReview ? t("catalog.reviewHiddenNotice") : t("catalog.reviewReportIgnoredNotice"),
        "ok"
      );
      await loadCatalogApps();
    });
  }

  async function loadReports() {
    try {
      const data = await api("/api/admin/reports");
      state.reports = Array.isArray(data.reports) ? data.reports : [];
      renderReports();
    } catch (error) {
      setNotice(error.message, "error");
    }
  }

  function renderReports() {
    const root = $("reports-list");
    root.replaceChildren();
    const statusFilter = state.reportsStatus;
    const typeFilter = state.reportsType;
    const reports = state.reports.filter(
      (report) =>
        (statusFilter === "all" || report.status === statusFilter) &&
        (typeFilter === "all" || report.type === typeFilter)
    );
    if (!reports.length) {
      root.append(el("div", { class: "empty", text: t("reports.empty") }));
      return;
    }
    for (const report of reports) {
      const card = el("div", { class: "request-card" });
      card.append(appIcon({ color: report.appColor, icon: report.appIcon }));
      const copy = el("div", { class: "grow" });
      const statusKey =
        report.status === "open"
          ? "reports.badgeOpen"
          : report.status === "resolved"
            ? "reports.badgeResolved"
            : "reports.badgeDismissed";
      const statusKind =
        report.status === "open"
          ? "pending"
          : report.status === "resolved"
            ? "ok"
            : "";
      copy.append(
        el("div", { class: "row" },
          el("span", { class: "title", text: report.appName || report.appId }),
          badge(
            report.type === "review"
              ? t("reports.badgeReview")
              : t("reports.badgeApp"),
            report.type === "review" ? "pending" : "blue"
          ),
          badge(t(statusKey), statusKind)
        ),
        el("div", { class: "sub", text: t("reports.appLine", {
          name: report.appName || report.appId,
          id: report.appId,
        }) }),
        el("div", { class: "sub", text: t("reports.reporterLine", {
          name: report.reporter?.name || t("common.user"),
          username: report.reporter?.username
            ? " (@" + report.reporter.username + ")"
            : "",
          date: fmtDate(report.createdAt),
        }) }),
        el("div", { class: "sub", text: t("reports.reasonLine", { reason: report.reason }) })
      );
      if (report.type === "review" && report.review) {
        copy.append(
          el("div", { class: "details", text: t("reports.reviewLine", {
            user:
              report.review.displayName ||
              report.review.userName ||
              t("common.user"),
            rating: report.review.rating,
            comment: report.review.comment
              ? " — " + report.review.comment
              : "",
            hidden: report.review.hidden
              ? t("reports.reviewHiddenSuffix")
              : "",
          }) })
        );
      }
      if (
        report.status !== "open" &&
        (report.resolvedAt || report.resolvedBy?.name)
      ) {
        copy.append(
          el("div", { class: "sub", text: t("reports.resolvedLine", {
            date: fmtDate(report.resolvedAt),
            by: report.resolvedBy?.name
              ? " " + t("apps.decisionBy", { name: report.resolvedBy.name })
              : "",
          }) })
        );
      }
      card.append(copy);
      if (report.status === "open") {
        const actions = el("div", { class: "actions" });
        if (report.type === "review") {
          actions.append(
            el("button", {
              type: "button",
              class: "action danger",
              disabled: state.busy,
              text: t("catalog.hideReview"),
              onclick: () => resolveAdminReviewReport(report, "resolved", true),
            }),
            el("button", {
              type: "button",
              class: "action primary",
              disabled: state.busy,
              text: t("catalog.resolve"),
              onclick: () => resolveAdminReviewReport(report, "resolved", false),
            }),
            el("button", {
              type: "button",
              class: "action",
              disabled: state.busy,
              text: t("catalog.ignore"),
              onclick: () => resolveAdminReviewReport(report, "dismissed", false),
            })
          );
        } else {
          actions.append(
            el("button", {
              type: "button",
              class: "action primary",
              disabled: state.busy,
              text: t("catalog.resolve"),
              onclick: () => resolveAdminAppReport(report, "resolved"),
            }),
            el("button", {
              type: "button",
              class: "action",
              disabled: state.busy,
              text: t("catalog.ignore"),
              onclick: () => resolveAdminAppReport(report, "dismissed"),
            })
          );
        }
        card.append(actions);
      }
      root.append(card);
    }
  }

  async function resolveAdminAppReport(report, status) {
    await withBusy(async () => {
      await api(
        "/api/admin/apps/" + encodeURIComponent(report.appId) + "/reports/" + encodeURIComponent(report.id) + "/resolve",
        { method: "POST", json: { status } }
      );
      setNotice(
        status === "resolved"
          ? t("catalog.reportResolvedNotice")
          : t("catalog.reportIgnoredNotice"),
        "ok"
      );
      await loadReports();
    });
  }

  async function resolveAdminReviewReport(report, status, hideReview) {
    await withBusy(async () => {
      await api(
        "/api/admin/apps/" + encodeURIComponent(report.appId) + "/review-reports/" + encodeURIComponent(report.id) + "/resolve",
        {
          method: "POST",
          json: { status, hideReview: Boolean(hideReview) },
        }
      );
      setNotice(
        hideReview
          ? t("catalog.reviewHiddenNotice")
          : status === "dismissed"
            ? t("catalog.reviewReportIgnoredNotice")
            : t("reports.reviewResolvedNotice"),
        "ok"
      );
      await loadReports();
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
      root.append(el("div", { class: "empty", text: t("developers.empty") }));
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
          ? t("badge.pending")
          : effective === "approved"
            ? t("badge.approvedDev")
            : effective === "timeout"
              ? t("badge.suspendedDev")
              : effective === "banned"
                ? t("badge.bannedDev")
                : t("badge.rejectedDev");
      const decision =
        t("developers.requestedAt", { date: fmtDate(dev.requestedAt) }) +
        (dev.decidedAt
          ? " · " + t("developers.decidedAt", { date: fmtDate(dev.decidedAt) }) +
            (dev.decidedBy?.name ? " " + t("developers.by", { name: dev.decidedBy.name }) : "")
          : "") +
        (dev.reason ? " · " + t("common.reasonLine", { reason: dev.reason }) : "");
      copy.append(
        el("div", { class: "row" },
          el("span", { class: "title", text: dev.fullName || dev.username }),
          el("span", { class: "sub", text: "@" + (dev.username || "?") }),
          badge(statusText, statusKind)
        ),
        el("div", { class: "sub", text: t("developers.emailPrefix") + " " + (dev.email || "—") }),
        el("div", { class: "sub", text: t("developers.addressPrefix") + " " + formatDeveloperAddress(dev) }),
        el("div", { class: "sub", text: decision })
      );
      if (effective === "timeout" && dev.timeoutUntil) {
        copy.append(
          el("div", { class: "sub", text: t("developers.suspendedUntil", {
            date: fmtDate(dev.timeoutUntil),
            by: dev.timeoutBy?.name ? " " + t("developers.by", { name: dev.timeoutBy.name }) : "",
            reason: dev.timeoutReason ? " · " + t("common.reasonLine", { reason: dev.timeoutReason }) : "",
          }) })
        );
      }
      if (effective === "banned" && dev.bannedAt) {
        copy.append(
          el("div", { class: "sub", text: t("developers.bannedAt", {
            date: fmtDate(dev.bannedAt),
            by: dev.bannedBy?.name ? " " + t("developers.by", { name: dev.bannedBy.name }) : "",
            reason: dev.banReason ? " · " + t("common.reasonLine", { reason: dev.banReason }) : "",
          }) })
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
            text: t("developers.approve"),
            onclick: () => approveDeveloper(dev),
          }),
          el("button", {
            type: "button",
            class: "action danger",
            disabled: state.busy,
            text: t("developers.reject"),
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
            text: t("developers.timeout"),
            onclick: () => { dev._timeoutOpen = true; renderDevelopers(); },
          })
        );
      } else if (effective === "timeout") {
        actions.append(
          el("button", {
            type: "button",
            class: "action",
            disabled: state.busy,
            text: t("developers.removeTimeout"),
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
            text: t("developers.unban"),
            onclick: () => unbanDeveloper(dev),
          })
        );
      } else {
        actions.append(
          el("button", {
            type: "button",
            class: "action danger",
            disabled: state.busy,
            text: t("developers.ban"),
            onclick: () => banDeveloper(dev),
          })
        );
      }
      if (actions.childNodes.length) card.append(actions);
      if (effective === "approved" && dev._timeoutOpen) {
        const duration = el("select", { "aria-label": t("developers.durationAria") },
          el("option", { value: "1", text: t("developers.timeout1h") }),
          el("option", { value: "24", text: t("developers.timeout24h") }),
          el("option", { value: "168", text: t("developers.timeout7d") }),
          el("option", { value: "720", text: t("developers.timeout30d") })
        );
        duration.value = "24";
        const reasonInput = el("input", {
          type: "text",
          placeholder: t("developers.reasonPlaceholder"),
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
              text: t("developers.apply"),
              onclick: () => timeoutDeveloper(dev, Number(duration.value), reasonInput.value),
            }),
            el("button", {
              type: "button",
              class: "action",
              disabled: state.busy,
              text: t("common.cancel"),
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
      setNotice(t("developers.approvedNotice"), "ok");
      await loadDevelopers();
    });
  }

  async function rejectDeveloper(dev) {
    const reason = window.prompt(t("developers.rejectPrompt"), "") || "";
    await withBusy(async () => {
      await api("/api/admin/developers/" + encodeURIComponent(dev.accountId) + "/reject", {
        method: "POST",
        json: { reason },
      });
      setNotice(t("developers.rejectedNotice"), "ok");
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
      setNotice(t("developers.timeoutApplied"), "ok");
      await loadDevelopers();
    });
  }

  async function removeTimeoutDeveloper(dev) {
    await withBusy(async () => {
      await api("/api/admin/developers/" + encodeURIComponent(dev.accountId) + "/untimeout", {
        method: "POST",
        json: {},
      });
      setNotice(t("developers.timeoutRemoved"), "ok");
      await loadDevelopers();
    });
  }

  async function banDeveloper(dev) {
    const reason = window.prompt(t("developers.banPrompt", { username: dev.username || dev.accountId }), "");
    if (reason === null) return;
    await withBusy(async () => {
      await api("/api/admin/developers/" + encodeURIComponent(dev.accountId) + "/ban", {
        method: "POST",
        json: { reason },
      });
      setNotice(t("developers.bannedNotice"), "ok");
      await loadDevelopers();
    });
  }

  async function unbanDeveloper(dev) {
    await withBusy(async () => {
      await api("/api/admin/developers/" + encodeURIComponent(dev.accountId) + "/unban", {
        method: "POST",
        json: {},
      });
      setNotice(t("developers.unbannedNotice"), "ok");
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
      root.append(el("div", { class: "empty", text: t("audit.empty") }));
      return;
    }
    for (const event of state.audit) {
      const parts = [fmtDate(event.at), event.action];
      if (event.actorName || event.actorId)
        parts.push(t("audit.actor", { value: event.actorName || event.actorId }));
      if (event.appId) parts.push(t("audit.app", { value: event.appId }));
      if (event.version) parts.push("v" + event.version);
      if (event.accountId)
        parts.push(t("audit.account", {
          value: event.accountId + (event.username ? " (@" + event.username + ")" : ""),
        }));
      if (event.reason) parts.push(t("audit.reason", { value: event.reason }));
      if (event.mode) parts.push(t("audit.mode", { value: event.mode }));
      if (event.rating) parts.push(t("audit.rating", { value: event.rating }));
      if (event.until) parts.push(t("audit.until", { value: fmtDate(event.until) }));
      if (event.zipHash) parts.push("sha256: " + String(event.zipHash).slice(0, 16) + "…");
      root.append(
        el("div", { class: "audit-item" },
          el("strong", { text: event.action || t("audit.eventFallback") }),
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
    const meName = isHost ? t("sandbox.youHost") : t("sandbox.youGuest");
    const hostName = t("sandbox.hostTest");
    const guestName = t("sandbox.guestTest");
    return {
      appId: request.appId,
      sessionId: "preview-" + request.id,
      you: { id: meId, name: meName },
      isHost,
      hostId: "preview-host",
      hostName,
      participants: [
        { id: "preview-host", name: hostName },
        { id: "preview-guest", name: guestName },
      ],
      room: { code: "TESTE", roomName: t("sandbox.roomName") },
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
      appendSandboxLog(t("sandbox.previewUnavailable"));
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
        appendSandboxLog(t("sandbox.eventLog") + " " + JSON.stringify(payload.data));
      } else if (payload.type === "vertice-app:snapshot") {
        appendSandboxLog(t("sandbox.snapshotLog") + " " + JSON.stringify(payload.data));
      }
    };
    channel.port1.start();
    const context = sandboxContext($("sandbox-role").value !== "guest");
    appendSandboxLog(t("sandbox.initLog") + " · " + context.you.name + " · " + context.locale);
    frame.contentWindow.postMessage(
      { type: "vertice-app:init", context, snapshot: null },
      "*",
      [channel.port2]
    );
  }, true);

  $("sandbox-role").addEventListener("change", () => {
    if (!sandbox.port || !sandbox.request) return;
    const context = sandboxContext($("sandbox-role").value !== "guest");
    appendSandboxLog(t("sandbox.contextLog") + " " + context.you.name);
    sandbox.port.postMessage({ type: "vertice-app:context", context, snapshot: null });
  });
  $("sandbox-reload").addEventListener("click", () => loadSandboxFrame());
  $("sandbox-close").addEventListener("click", closeSandbox);

  // ---- "Entrar com Vértice" (official central login) --------------------
  function setCentralBusy(busy) {
    state.central.busy = busy;
    $("login-central").disabled = busy;
    $("login-central").textContent = busy
      ? t("login.awaitingCentral")
      : t("login.central");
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
    state.central.pendingIntroName = null;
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
    if (key === "central-window-closed") return t("login.windowClosed");
    if (key === "central-window-expired") return t("login.windowExpired");
    return key || t("login.genericCentralError");
  }

  function showCentralHandle(result) {
    state.central.continuation = result.continuation || null;
    showView("login");
    $("login-form").hidden = true;
    $("central-handle-form").hidden = false;
    const name =
      result.displayName || result.suggestedHandle || t("login.officialAccount");
    state.central.pendingIntroName = name;
    $("central-handle-intro").textContent = t("login.handleWelcome", { name });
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
      $("login-error").textContent = t("login.windowBlocked");
      return;
    }
    popup.focus();
    state.central.popup = popup;
    setCentralBusy(true);
    try {
      const lang = state.language;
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
      throw new Error(t("login.invalidCentralResponse"));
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
      $("login-error").textContent = t("login.centralExpired");
      return;
    }
    const handle = $("central-handle").value.trim().replace(/^@/, "");
    if (!/^[a-z0-9_.-]{3,20}$/.test(handle)) {
      $("central-handle-error").textContent = t("login.handleHint");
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
          error.message || t("login.centralExpired");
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
    state.apps = []; state.requests = []; state.review = []; state.developers = []; state.catalogApps = []; state.audit = [];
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
          address: addressForms.req.getValues(),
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

  $("profile-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    $("profile-error").textContent = "";
    try {
      const result = await api("/api/developer/profile", {
        method: "PUT",
        json: {
          fullName: $("profile-fullname").value,
          email: $("profile-email").value,
          address: addressForms.profile.getValues(),
        },
      });
      if (result && result.authenticated) {
        setSession(result);
      } else if (result && result.developer) {
        state.session = { ...state.session, developer: result.developer };
        renderProfileView();
      }
      setNotice(t("profile.saved"), "ok");
    } catch (error) {
      $("profile-error").textContent = error.message;
    }
  });

  $("new-app-upload").addEventListener("click", () => {
    const file = $("new-app-file").files && $("new-app-file").files[0];
    if (!file) { setNotice(t("apps.chooseZip"), "error"); return; }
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

  $("reports-status").addEventListener("change", () => {
    state.reportsStatus = $("reports-status").value;
    renderReports();
  });
  $("reports-type").addEventListener("change", () => {
    state.reportsType = $("reports-type").value;
    renderReports();
  });

  $("language-select").addEventListener("change", () => {
    changeLanguage($("language-select").value);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !$("sandbox-modal").hidden) closeSandbox();
  });

  addressForms.req = createAddressForm("req", $("request-address-fields"));
  addressForms.profile = createAddressForm("profile", $("profile-address-fields"));
  addressForms.req.setValues({ country: "BR" });
  addressForms.profile.setValues({ country: "BR" });
  applyStaticTexts();
  void refreshSession();
})();
</script>
</body>
</html>`;
