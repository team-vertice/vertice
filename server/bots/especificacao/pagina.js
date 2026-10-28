// The contract reference page: a single file, without build and **without CDN**
// (the Vertex does not seek anything from outside). It reads both JSON that the server itself
// serves and assembles the list — the same design as the administrative panel.
//
// What is exported is a string: nothing here runs on the server, it's just HTML.
const css = `
:root{--canvas:#101312;--panel:#171a19;--line:#2a2f2d;--ink:#e9e9e2;--muted:#9aa09a;--lime:#c7f277;--azul:#9dc0ff}
*{box-sizing:border-box}
body{margin:0;font:14px/1.5 system-ui,sans-serif;background:var(--canvas);color:var(--ink)}
header{display:flex;flex-wrap:wrap;align-items:baseline;gap:12px;padding:14px 20px;border-bottom:1px solid var(--line)}
h1{margin:0;font-size:16px}h1 span{color:var(--lime)}
header a{color:var(--azul);text-decoration:none;font-size:12px}
main{padding:18px 20px;max-width:1000px}
h2{margin:26px 0 8px;font-size:15px;color:var(--lime)}
h2:first-child{margin-top:0}
p.dica{color:var(--muted);font-size:12px;margin:0 0 12px}
.operacao{border:1px solid var(--line);border-radius:10px;background:var(--panel);padding:12px 14px;margin:0 0 10px}
.linha{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.metodo{font:700 11px/1 ui-monospace,monospace;padding:4px 7px;border-radius:6px;background:var(--lime);color:var(--canvas)}
.metodo.post{background:var(--azul)}.metodo.delete{background:#ef806b;color:#1a1110}
.caminho{font:13px ui-monospace,monospace}
.resumo{color:var(--muted);font-size:12px;margin-top:6px;white-space:pre-wrap}
.detalhe{margin-top:8px;font-size:12px}
.detalhe summary{cursor:pointer;color:var(--azul)}
ul.campos{list-style:none;margin:6px 0 0;padding:0}
ul.campos li{padding:2px 0;border-bottom:1px solid #1f2321}
ul.campos code{color:var(--lime)}
ul.campos small{color:var(--muted)}
.badge{font:700 9px/1.6 ui-monospace,monospace;letter-spacing:.06em;padding:1px 5px;border-radius:4px;background:rgba(157,192,255,.16);color:var(--azul)}
table{width:100%;border-collapse:collapse;font-size:12px;margin-top:6px}
th,td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--line);vertical-align:top}
th{color:var(--muted);font-weight:500}
code{font-family:ui-monospace,Menlo,monospace}
`;

const roteiro = `
const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);

/** Nome do tipo de um schema, sem descer em $ref. */
function tipo(schema) {
  if (!schema) return "?";
  if (schema.$ref) return schema.$ref.split("/").pop();
  if (schema.oneOf) return schema.oneOf.map(tipo).join(" | ");
  if (Array.isArray(schema.type)) return schema.type.join(" | ");
  return schema.type || (schema.allOf ? "objeto" : "?");
}

/** Campos de um schema, resolvendo um nível de $ref/allOf. */
function campos(schema, schemas) {
  if (!schema) return [];
  if (schema.$ref) return campos(schemas[schema.$ref.split("/").pop()], schemas);
  if (schema.allOf) return schema.allOf.flatMap((parte) => campos(parte, schemas));
  const obrigatorios = new Set(schema.required || []);
  return Object.entries(schema.properties || {}).map(([nome, valor]) => ({
    nome,
    tipo: tipo(valor),
    obrigatorio: obrigatorios.has(nome),
    descricao: valor.description || "",
  }));
}

function listaDeCampos(schema, schemas) {
  const itens = campos(schema, schemas);
  if (!itens.length) return "";
  return "<ul class=\\"campos\\">" + itens.map((item) =>
    "<li><code>" + esc(item.nome) + "</code> " +
    (item.obrigatorio ? '<span class="badge">obrigatório</span> ' : "") +
    "<small>(" + esc(item.tipo) + ")</small> <small>" + esc(item.descricao) + "</small></li>",
  ).join("") + "</ul>";
}

function operacao(metodo, caminho, dados, schemas) {
  const cabecalho =
    '<div class="linha"><span class="metodo ' + metodo.toLowerCase() + '">' +
    metodo.toUpperCase() + '</span><span class="caminho">' + esc(caminho) + "</span></div>" +
    '<p class="resumo">' + esc(dados.summary || "") + "</p>";

  const descricao = dados.description
    ? '<p class="resumo">' + esc(dados.description) + "</p>"
    : "";
  const parametros = (dados.parameters || []).map((p) =>
    "<li><code>" + esc(p.name) + "</code> <small>(" + esc(p.in) + ")</small> " +
    "<small>" + esc(p.description || "") + "</small></li>").join("");
  const corpo = dados.requestBody
    ? Object.entries(dados.requestBody.content || {}).map(([mime, media]) =>
        "<li><code>" + esc(mime) + "</code>" + listaDeCampos(media.schema, schemas) + "</li>",
      ).join("")
    : "";
  const respostas = Object.entries(dados.responses || {}).map(([status, resposta]) => {
    const schema = resposta.content?.["application/json"]?.schema;
    return "<tr><td><code>" + esc(status) + "</code></td><td>" + esc(resposta.description || "") +
      "</td><td>" + (schema ? esc(tipo(schema)) + listaDeCampos(schema, schemas) : "") + "</td></tr>";
  }).join("");

  let html = '<details class="detalhe"><summary>detalhes</summary>' + descricao;
  if (parametros) html += "<ul class=\\"campos\\">" + parametros + "</ul>";
  if (corpo) html += "<ul class=\\"campos\\">" + corpo + "</ul>";
  if (respostas)
    html += "<table><thead><tr><th>status</th><th>quando</th><th>corpo</th></tr></thead><tbody>" +
      respostas + "</tbody></table>";
  html += "</details>";

  const caixa = document.createElement("article");
  caixa.className = "operacao";
  caixa.innerHTML = cabecalho + html;
  return caixa;
}
`;

export const PAGINA_DE_DOCS = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Vértice — contrato dos bots</title>
<style>${css}</style>
</head>
<body>
<header>
  <h1><span>Vértice</span> · contrato dos bots</h1>
  <a href="/api/bots/openapi.json" download>openapi.json</a>
  <a href="/api/bots/asyncapi.json" download>asyncapi.json</a>
  <span id="versao" style="color:var(--muted);font-size:12px"></span>
</header>
<main>
  <p class="dica">
    Gerado a partir de <code>server/bots/especificacao/</code>. Para abrir no Swagger Editor ou no
    Redoc, baixe o <code>openapi.json</code>; o gateway é descrito em AsyncAPI.
    O SDK <code>@vertice/bot-sdk</code> consome estes mesmos documentos.
  </p>
  <h2>HTTP</h2>
  <div id="http"></div>
  <h2>Gateway (WebSocket)</h2>
  <p class="dica" id="gateway-dica"></p>
  <div id="gateway"></div>
  <h2>Códigos de fechamento</h2>
  <div id="fechamentos"></div>
</main>
<script>
${roteiro}
(async () => {
  const [openapi, asyncapi] = await Promise.all([
    fetch("/api/bots/openapi.json").then((r) => r.json()),
    fetch("/api/bots/asyncapi.json").then((r) => r.json()),
  ]);
  const schemas = openapi.components?.schemas || {};
  $("versao").textContent =
    "contrato " + openapi.info.version + " · gateway " + asyncapi.info.version;

  const http = $("http");
  for (const [caminho, metodos] of Object.entries(openapi.paths)) {
    for (const [metodo, dados] of Object.entries(metodos)) {
      if (metodo === "parameters") continue;
      http.append(operacao(metodo, caminho, dados, schemas));
    }
  }

  const heartbeat = asyncapi.info["x-heartbeat"] || {};
  $("gateway-dica").textContent =
    "Batimento a cada " + Math.round((heartbeat.intervaloMs || 30000) / 1000) +
    " s; sem sinal por " + Math.round((heartbeat.semSinalFechaMs || 90000) / 1000) +
    " s a conexão cai com 4009.";

  const mensagens = asyncapi.components?.messages || {};
  const enviadas = new Set();
  for (const op of Object.values(asyncapi.operations || {}))
    for (const ref of op.messages || [])
      enviadas.add(
        (op.action === "send" ? "envia:" : "recebe:") + ref.$ref.split("/").pop(),
      );

  const linhas = Object.entries(mensagens).map(([chave, mensagem]) => {
    const direcao = enviadas.has("envia:" + chave) ? "bot → servidor" : "servidor → bot";
    const corpo = mensagem.payload
      ? listaDeCampos(mensagem.payload.properties?.d, asyncapi.components.schemas || {})
      : "";
    return (
      "<tr><td><code>" + esc(mensagem["x-op"] ?? 0) + "</code></td>" +
      "<td><code>" + esc(mensagem.name || chave) + "</code></td>" +
      "<td><small>" + esc(direcao) + "</small></td>" +
      "<td>" + esc(mensagem.summary || "") + corpo + "</td></tr>"
    );
  }).join("");
  $("gateway").innerHTML =
    "<table><thead><tr><th>op</th><th>mensagem</th><th>direção</th><th>o que é</th></tr></thead><tbody>" +
    linhas + "</tbody></table>";

  const fechamentos = Object.entries(asyncapi.info["x-fechamentos"] || {})
    .map(([nome, codigo]) =>
      "<tr><td><code>" + esc(codigo) + "</code></td><td>" + esc(nome) + "</td></tr>",
    ).join("");
  $("fechamentos").innerHTML =
    "<table><thead><tr><th>código</th><th>quando</th></tr></thead><tbody>" +
    fechamentos + "</tbody></table>";
})().catch((erro) => {
  $("http").textContent = "Não consegui carregar os contratos: " + erro.message;
});
</script>
</body>
</html>`;
