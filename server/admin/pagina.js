// A página do painel: um arquivo só, sem biblioteca nem build. Todo texto que
// vem do servidor (nomes de quem entrou, mensagens) entra por textContent,
// nunca como HTML.
export const PAGINA = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Vértice — painel</title>
<style>
  :root { --canvas:#101312; --panel:#171a19; --line:#2a2f2d; --ink:#e9e9e2; --muted:#9aa09a; --lime:#c7f277; --erro:#ef806b; --aviso:#f0c674; }
  * { box-sizing: border-box; }
  body { margin:0; font:14px/1.45 system-ui, sans-serif; background:var(--canvas); color:var(--ink); }
  header { display:flex; align-items:center; gap:16px; padding:12px 20px; border-bottom:1px solid var(--line); }
  h1 { margin:0; font-size:16px; } h1 span { color:var(--lime); }
  nav { display:flex; gap:4px; } nav button { padding:6px 14px; border:1px solid transparent; border-radius:8px; color:var(--muted); background:none; cursor:pointer; font:inherit; }
  nav button.ativa { color:var(--canvas); background:var(--lime); font-weight:600; }
  #estado { margin-left:auto; font-size:12px; color:var(--muted); } #estado.ok::before { content:"● "; color:var(--lime); } #estado.fora::before { content:"● "; color:var(--erro); }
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
  fieldset { border:1px solid var(--line); border-radius:10px; padding:14px; } legend { padding:0 6px; color:var(--lime); }
  fieldset label { display:inline-flex; flex-direction:column; gap:4px; margin:0 12px 10px 0; font-size:12px; color:var(--muted); }
  #progresso { width:200px; vertical-align:middle; } #aviso { min-height:20px; margin-top:8px; } #aviso.erro { color:var(--erro); } #aviso.ok { color:var(--lime); }
  .vazio { padding:20px; color:var(--muted); }
</style>
</head>
<body>
<header>
  <h1><span>Vértice</span> · painel</h1>
  <nav><button id="aba-logs" class="ativa">Logs</button><button id="aba-instaladores">Instaladores</button></nav>
  <span id="estado">conectando…</span>
</header>
<main>
  <section id="logs-aba">
    <div class="barra">
      <select id="nivel"><option value="info">Tudo</option><option value="aviso">Avisos e erros</option><option value="erro">Só erros</option></select>
      <input id="busca" type="search" placeholder="Buscar (nome, sala, mensagem…)" size="34">
      <label><input id="pausa" type="checkbox"> pausar</label>
      <button class="acao" id="limpar">Limpar a tela</button>
      <span id="contagem" style="color:var(--muted)"></span>
    </div>
    <div id="logs"></div>
  </section>
  <section id="instaladores-aba" hidden>
    <table>
      <thead><tr><th>Sistema</th><th>Rótulo</th><th>Versão</th><th>Arquivo</th><th>Tamanho</th><th>SHA-256</th><th>Enviado</th><th></th></tr></thead>
      <tbody id="lista"></tbody>
    </table>
    <fieldset>
      <legend>Enviar instalador</legend>
      <label>Sistema <select id="f-sistema"><option value="windows">Windows</option><option value="linux">Linux</option><option value="macos">macOS</option></select></label>
      <label>Rótulo (aparece para quem baixa) <input id="f-rotulo" size="22"></label>
      <label>Versão <input id="f-versao" placeholder="1.4.3" size="10"></label>
      <label>Arquivo <input id="f-arquivo" type="file"></label>
      <div><button class="acao" id="enviar">Enviar</button> <progress id="progresso" max="1" value="0" hidden></progress></div>
      <div id="aviso"></div>
      <div style="color:var(--muted);font-size:12px">Enviar com o mesmo sistema e rótulo substitui o arquivo anterior. Quem baixa recebe o link por /baixar/… no servidor principal.</div>
    </fieldset>
  </section>
</main>
<script>
(() => {
  const $ = (id) => document.getElementById(id);
  const CABECALHO = { "X-Vertice-Admin": "1" };
  const SUGESTAO = { windows: "Windows", linux: "Linux (.deb)", macos: "macOS" };

  // ---- abas
  const abas = { logs: ["aba-logs", "logs-aba"], instaladores: ["aba-instaladores", "instaladores-aba"] };
  for (const [nome, [botao, secao]] of Object.entries(abas))
    $(botao).onclick = () => {
      for (const [b, s] of Object.values(abas)) { $(b).classList.toggle("ativa", b === botao); $(s).hidden = s !== secao; }
      if (nome === "instaladores") listarInstaladores();
    };

  // ---- logs
  const NIVEIS = { info: 0, aviso: 1, erro: 2 };
  const caixa = $("logs");
  let linhas = 0;
  const hora = (t) => new Date(t).toLocaleTimeString("pt-BR");
  function linha(e) {
    const el = document.createElement("div");
    el.className = "ev " + e.nivel;
    for (const [classe, texto] of [["hora", hora(e.quando)], ["nivel", e.nivel], ["origem", e.origem], ["msg", e.mensagem]]) {
      const s = document.createElement("span"); s.className = classe; s.textContent = texto; el.append(s);
    }
    if (e.dados) {
      const d = document.createElement("pre"); d.className = "dados"; d.textContent = JSON.stringify(e.dados, null, 2);
      el.lastChild.append(d); el.onclick = () => el.classList.toggle("aberto");
    }
    return el;
  }
  const passa = (e) => NIVEIS[e.nivel] >= NIVEIS[$("nivel").value] &&
    (!$("busca").value || (e.origem + " " + e.mensagem + " " + JSON.stringify(e.dados)).toLowerCase().includes($("busca").value.toLowerCase()));
  function adicionar(e) {
    const noFim = caixa.scrollTop + caixa.clientHeight >= caixa.scrollHeight - 30;
    caixa.append(linha(e)); linhas++;
    while (caixa.childElementCount > 3000) { caixa.firstChild.remove(); linhas--; }
    $("contagem").textContent = linhas + " eventos";
    if (noFim) caixa.scrollTop = caixa.scrollHeight;
  }
  async function carregar() {
    const q = new URLSearchParams({ nivel: $("nivel").value, busca: $("busca").value, limite: "1000" });
    const r = await fetch("/api/logs?" + q);
    caixa.replaceChildren(); linhas = 0;
    (await r.json()).eventos.forEach(adicionar);
    caixa.scrollTop = caixa.scrollHeight;
  }
  $("nivel").onchange = carregar; $("busca").oninput = carregar; $("limpar").onclick = () => { caixa.replaceChildren(); linhas = 0; $("contagem").textContent = ""; };
  function ligar() {
    const fonte = new EventSource("/api/logs/ao-vivo");
    fonte.onopen = () => { $("estado").className = "ok"; $("estado").textContent = "ao vivo"; };
    fonte.onerror = () => { $("estado").className = "fora"; $("estado").textContent = "reconectando…"; };
    fonte.onmessage = (m) => { if (!$("pausa").checked) { const e = JSON.parse(m.data); if (passa(e)) adicionar(e); } };
  }

  // ---- instaladores
  const tamanho = (b) => b > 1048576 ? (b / 1048576).toFixed(1) + " MB" : Math.ceil(b / 1024) + " KB";
  async function listarInstaladores() {
    const { instaladores } = await (await fetch("/api/instaladores")).json();
    const corpo = $("lista"); corpo.replaceChildren();
    if (!instaladores.length) { const td = document.createElement("td"); td.colSpan = 8; td.className = "vazio"; td.textContent = "Nenhum instalador enviado ainda."; corpo.append(document.createElement("tr")); corpo.lastChild.append(td); return; }
    for (const i of instaladores) {
      const tr = document.createElement("tr");
      const celula = (texto, classe) => { const td = document.createElement("td"); td.textContent = texto; if (classe) td.className = classe; tr.append(td); };
      celula(i.sistema); celula(i.rotulo); celula(i.versao); celula(i.nome); celula(tamanho(i.tamanho)); celula(i.sha256.slice(0, 12) + "…", "hash"); celula(new Date(i.enviadoEm).toLocaleString("pt-BR"));
      const td = document.createElement("td"); const b = document.createElement("button");
      b.className = "acao perigo"; b.textContent = "Apagar";
      b.onclick = async () => { if (!confirm("Apagar " + i.rotulo + " " + i.versao + "?")) return; await fetch("/api/instaladores/" + i.id, { method: "DELETE", headers: CABECALHO }); listarInstaladores(); };
      td.append(b); tr.append(td); corpo.append(tr);
    }
  }
  const mensagem = (texto, classe) => { $("aviso").textContent = texto; $("aviso").className = classe || ""; };
  $("f-sistema").onchange = () => { $("f-rotulo").value = SUGESTAO[$("f-sistema").value]; }; $("f-rotulo").value = SUGESTAO.windows;
  $("enviar").onclick = () => {
    const arquivo = $("f-arquivo").files[0];
    if (!arquivo) return mensagem("Escolha o arquivo.", "erro");
    const q = new URLSearchParams({ sistema: $("f-sistema").value, rotulo: $("f-rotulo").value, versao: $("f-versao").value, nome: arquivo.name });
    const x = new XMLHttpRequest();
    x.open("POST", "/api/instaladores?" + q);
    x.setRequestHeader("X-Vertice-Admin", "1");
    $("progresso").hidden = false; $("enviar").disabled = true; mensagem("Enviando…");
    x.upload.onprogress = (e) => { if (e.lengthComputable) $("progresso").value = e.loaded / e.total; };
    x.onload = () => {
      $("progresso").hidden = true; $("enviar").disabled = false;
      const corpo = (() => { try { return JSON.parse(x.responseText); } catch { return {}; } })();
      if (x.status === 201) { mensagem("Enviado: " + corpo.instalador.nome, "ok"); $("f-arquivo").value = ""; listarInstaladores(); }
      else mensagem(corpo.erro || "Falhou (" + x.status + ").", "erro");
    };
    x.onerror = () => { $("progresso").hidden = true; $("enviar").disabled = false; mensagem("Conexão interrompida.", "erro"); };
    x.send(arquivo);
  };

  carregar().then(ligar);
})();
</script>
</body>
</html>`;
