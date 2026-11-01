// The contract reference page: a single file, without build and **without CDN**
// (Vértice does not fetch anything from outside). It reads both JSON that the server itself
// serves and assembles the list — the same design as the administrative panel.
//
// What is exported is a string: nothing here runs on the server, it's just HTML.
const css = `
:root{--canvas:#101312;--panel:#171a19;--line:#2a2f2d;--ink:#e9e9e2;--muted:#9aa09a;--lime:#c7f277;--blue:#9dc0ff}
*{box-sizing:border-box}
body{margin:0;font:14px/1.5 system-ui,sans-serif;background:var(--canvas);color:var(--ink)}
header{display:flex;flex-wrap:wrap;align-items:baseline;gap:12px;padding:14px 20px;border-bottom:1px solid var(--line)}
h1{margin:0;font-size:16px}h1 span{color:var(--lime)}
header a{color:var(--blue);text-decoration:none;font-size:12px}
main{padding:18px 20px;max-width:1000px}
h2{margin:26px 0 8px;font-size:15px;color:var(--lime)}
h2:first-child{margin-top:0}
p.hint{color:var(--muted);font-size:12px;margin:0 0 12px}
.operation{border:1px solid var(--line);border-radius:10px;background:var(--panel);padding:12px 14px;margin:0 0 10px}
.row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.method{font:700 11px/1 ui-monospace,monospace;padding:4px 7px;border-radius:6px;background:var(--lime);color:var(--canvas)}
.method.post{background:var(--blue)}.method.delete{background:#ef806b;color:#1a1110}
.path{font:13px ui-monospace,monospace}
.summary{color:var(--muted);font-size:12px;margin-top:6px;white-space:pre-wrap}
.detail{margin-top:8px;font-size:12px}
.detail summary{cursor:pointer;color:var(--blue)}
ul.fields{list-style:none;margin:6px 0 0;padding:0}
ul.fields li{padding:2px 0;border-bottom:1px solid #1f2321}
ul.fields code{color:var(--lime)}
ul.fields small{color:var(--muted)}
.badge{font:700 9px/1.6 ui-monospace,monospace;letter-spacing:.06em;padding:1px 5px;border-radius:4px;background:rgba(157,192,255,.16);color:var(--blue)}
table{width:100%;border-collapse:collapse;font-size:12px;margin-top:6px}
th,td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--line);vertical-align:top}
th{color:var(--muted);font-weight:500}
code{font-family:ui-monospace,Menlo,monospace}
`;

const script = `
const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);

/** Schema type name, without descending into $ref. */
function typeName(schema) {
  if (!schema) return "?";
  if (schema.$ref) return schema.$ref.split("/").pop();
  if (schema.oneOf) return schema.oneOf.map(typeName).join(" | ");
  if (Array.isArray(schema.type)) return schema.type.join(" | ");
  return schema.type || (schema.allOf ? "objeto" : "?");
}

/** Schema fields, resolving one level of $ref/allOf. */
function fields(schema, schemas) {
  if (!schema) return [];
  if (schema.$ref) return fields(schemas[schema.$ref.split("/").pop()], schemas);
  if (schema.allOf) return schema.allOf.flatMap((part) => fields(part, schemas));
  const required = new Set(schema.required || []);
  return Object.entries(schema.properties || {}).map(([name, value]) => ({
    name,
    typeName: typeName(value),
    obrigatorio: required.has(name),
    description: value.description || "",
  }));
}

function fieldList(schema, schemas) {
  const items = fields(schema, schemas);
  if (!items.length) return "";
  return "<ul class=\\"fields\\">" + items.map((item) =>
    "<li><code>" + esc(item.name) + "</code> " +
    (item.obrigatorio ? '<span class="badge">required</span> ' : "") +
    "<small>(" + esc(item.typeName) + ")</small> <small>" + esc(item.description) + "</small></li>",
  ).join("") + "</ul>";
}

function operation(method, path, data, schemas) {
  const header =
    '<div class="row"><span class="method ' + method.toLowerCase() + '">' +
    method.toUpperCase() + '</span><span class="path">' + esc(path) + "</span></div>" +
    '<p class="summary">' + esc(data.summary || "") + "</p>";

  const description = data.description
    ? '<p class="summary">' + esc(data.description) + "</p>"
    : "";
  const parameters = (data.parameters || []).map((p) =>
    "<li><code>" + esc(p.name) + "</code> <small>(" + esc(p.in) + ")</small> " +
    "<small>" + esc(p.description || "") + "</small></li>").join("");
  const body = data.requestBody
    ? Object.entries(data.requestBody.content || {}).map(([mime, media]) =>
        "<li><code>" + esc(mime) + "</code>" + fieldList(media.schema, schemas) + "</li>",
      ).join("")
    : "";
  const responses = Object.entries(data.responses || {}).map(([status, response]) => {
    const schema = response.content?.["application/json"]?.schema;
    return "<tr><td><code>" + esc(status) + "</code></td><td>" + esc(response.description || "") +
      "</td><td>" + (schema ? esc(typeName(schema)) + fieldList(schema, schemas) : "") + "</td></tr>";
  }).join("");

  let html = '<details class="detail"><summary>details</summary>' + description;
  if (parameters) html += "<ul class=\\"fields\\">" + parameters + "</ul>";
  if (body) html += "<ul class=\\"fields\\">" + body + "</ul>";
  if (responses)
    html += "<table><thead><tr><th>status</th><th>when</th><th>body</th></tr></thead><tbody>" +
      responses + "</tbody></table>";
  html += "</details>";

  const box = document.createElement("article");
  box.className = "operation";
  box.innerHTML = header + html;
  return box;
}
`;

export const DOCS_PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Vértice — bots contract</title>
<style>${css}</style>
</head>
<body>
<header>
  <h1><span>Vértice</span> · bots contract</h1>
  <a href="/api/bots/openapi.json" download>openapi.json</a>
  <a href="/api/bots/asyncapi.json" download>asyncapi.json</a>
  <span id="version" style="color:var(--muted);font-size:12px"></span>
</header>
<main>
  <p class="hint">
    Generated from <code>server/bots/specification/</code>. To open it in Swagger Editor or
    Redoc, download <code>openapi.json</code>; the gateway is described in AsyncAPI.
    The <code>@vertice/bot-sdk</code> SDK consumes these same documents.
  </p>
  <h2>HTTP</h2>
  <div id="http"></div>
  <h2>Gateway (WebSocket)</h2>
  <p class="hint" id="gateway-hint"></p>
  <div id="gateway"></div>
  <h2>Close codes</h2>
  <div id="closings"></div>
</main>
<script>
${script}
(async () => {
  const [openapi, asyncapi] = await Promise.all([
    fetch("/api/bots/openapi.json").then((r) => r.json()),
    fetch("/api/bots/asyncapi.json").then((r) => r.json()),
  ]);
  const schemas = openapi.components?.schemas || {};
  $("version").textContent =
    "contract " + openapi.info.version + " · gateway " + asyncapi.info.version;

  const http = $("http");
  for (const [path, methods] of Object.entries(openapi.paths)) {
    for (const [method, data] of Object.entries(methods)) {
      if (method === "parameters") continue;
      http.append(operation(method, path, data, schemas));
    }
  }

  const heartbeat = asyncapi.info["x-heartbeat"] || {};
  $("gateway-hint").textContent =
    "Heartbeat every " + Math.round((heartbeat.intervaloMs || 30000) / 1000) +
    " s; with no signal for " + Math.round((heartbeat.semSinalFechaMs || 90000) / 1000) +
    " s the connection drops with 4009.";

  const mensagens = asyncapi.components?.messages || {};
  const sent = new Set();
  for (const op of Object.values(asyncapi.operations || {}))
    for (const ref of op.messages || [])
      sent.add(
        (op.action === "send" ? "sends:" : "receives:") + ref.$ref.split("/").pop(),
      );

  const rows = Object.entries(mensagens).map(([key, message]) => {
    const direction = sent.has("sends:" + key) ? "bot → server" : "server → bot";
    const body = message.payload
      ? fieldList(message.payload.properties?.d, asyncapi.components.schemas || {})
      : "";
    return (
      "<tr><td><code>" + esc(message["x-op"] ?? 0) + "</code></td>" +
      "<td><code>" + esc(message.name || key) + "</code></td>" +
      "<td><small>" + esc(direction) + "</small></td>" +
      "<td>" + esc(message.summary || "") + body + "</td></tr>"
    );
  }).join("");
  $("gateway").innerHTML =
    "<table><thead><tr><th>op</th><th>message</th><th>direction</th><th>what it is</th></tr></thead><tbody>" +
    rows + "</tbody></table>";

  const closings = Object.entries(asyncapi.info["x-closings"] || {})
    .map(([name, codigo]) =>
      "<tr><td><code>" + esc(codigo) + "</code></td><td>" + esc(name) + "</td></tr>",
    ).join("");
  $("closings").innerHTML =
    "<table><thead><tr><th>code</th><th>when</th></tr></thead><tbody>" +
    closings + "</tbody></table>";
})().catch((error) => {
  $("http").textContent = "Could not load the contracts: " + error.message;
});
</script>
</body>
</html>`;
