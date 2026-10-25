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
  <nav><button id="aba-logs" class="ativa">Logs</button><button id="aba-instaladores">Instaladores</button><button id="aba-bots">Bots</button></nav>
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
  <section id="bots-aba" hidden>
    <p style="color:var(--muted);font-size:12px;margin-top:0">Um bot é um programa seu (o SDK <code>@vertice/bot-sdk</code> cuida do gateway). Ele não é uma conta: não entra na gestão de membros, não recebe cargo e só vê os canais marcados aqui. O token aparece <strong>uma vez</strong>; quem perdeu, gira de novo.</p>
    <div id="bots-aviso" style="min-height:18px;margin-bottom:8px"></div>
    <p style="margin:0 0 10px;font-size:12px">
      Contrato para o SDK:
      <a href="/api/bots/docs" target="_blank" rel="noopener" style="color:var(--lime)">referência</a> ·
      <a href="/api/bots/openapi.json" download style="color:var(--lime)">openapi.json</a> ·
      <a href="/api/bots/asyncapi.json" download style="color:var(--lime)">asyncapi.json</a>
    </p>
    <table>
      <thead><tr><th>Bot</th><th>Login</th><th>Texto</th><th>Voz</th><th>Intents</th><th>Último uso</th><th></th></tr></thead>
      <tbody id="bots-lista"></tbody>
    </table>
    <fieldset>
      <legend>Novo bot</legend>
      <label>Nome <input id="b-nome" size="18" placeholder="Música"></label>
      <label>Exibição <input id="b-exibicao" size="14" placeholder="(o nome)"></label>
      <label>Login <input id="b-usuario" size="14" placeholder="(do nome)"></label>
      <label>Prefixo <input id="b-prefixo" size="4" placeholder="!"></label>
      <div style="margin-bottom:10px">
        <span style="color:var(--muted);font-size:12px">Intents:</span>
        <label style="flex-direction:row;align-items:center;gap:4px"><input type="checkbox" class="b-intent" value="MESSAGES" checked> mensagens</label>
        <label style="flex-direction:row;align-items:center;gap:4px"><input type="checkbox" class="b-intent" value="ROOMS" checked> salas</label>
        <label style="flex-direction:row;align-items:center;gap:4px"><input type="checkbox" class="b-intent" value="MEMBERS"> membros</label>
        <label style="flex-direction:row;align-items:center;gap:4px"><input type="checkbox" class="b-intent" value="PRESENCE"> presença</label>
      </div>
      <div><span style="color:var(--muted);font-size:12px">Canais de texto:</span> <span id="b-texto" style="font-size:12px"></span></div>
      <div style="margin-top:4px"><label style="flex-direction:row;align-items:center;gap:4px;color:var(--lime);font-size:12px"><input type="checkbox" id="b-texto-todos"> todos os canais de texto (inclusive os criados depois)</label></div>
      <div style="margin-top:6px"><span style="color:var(--muted);font-size:12px">Canais de voz:</span> <span id="b-voz" style="font-size:12px"></span></div>
      <div style="margin-top:4px"><label style="flex-direction:row;align-items:center;gap:4px;color:var(--lime);font-size:12px"><input type="checkbox" id="b-voz-todos"> todos os canais de voz (inclusive os criados depois)</label></div>
      <div style="margin-top:12px"><button class="acao" id="b-criar">Criar bot</button></div>
      <div id="b-saida" style="margin-top:10px"></div>
    </fieldset>
  </section>
</main>
<script>
(() => {
  const $ = (id) => document.getElementById(id);
  const CABECALHO = { "X-Vertice-Admin": "1" };
  const SUGESTAO = { windows: "Windows", linux: "Linux (.deb)", macos: "macOS" };

  // ---- abas
  const abas = { logs: ["aba-logs", "logs-aba"], instaladores: ["aba-instaladores", "instaladores-aba"], bots: ["aba-bots", "bots-aba"] };
  for (const [nome, [botao, secao]] of Object.entries(abas))
    $(botao).onclick = () => {
      for (const [b, s] of Object.values(abas)) { $(b).classList.toggle("ativa", b === botao); $(s).hidden = s !== secao; }
      if (nome === "instaladores") listarInstaladores();
      if (nome === "bots") listarBots();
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

  // ---- bots
  const marcar = (caixa, valores, aoMudar) => {
    caixa.replaceChildren();
    if (!valores.length) { caixa.textContent = "nenhum canal criado ainda."; return; }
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
  /** "Todos": desliga os individuais (o asterisco já cobre) e desabilita a lista. */
  const ligarTodos = (idCaixa, idTodos) => {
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
  ligarTodos("b-texto", "b-texto-todos");
  ligarTodos("b-voz", "b-voz-todos");
  /** Canais para enviar: o asterisco quando "todos" está marcado. */
  const canaisEscolhidos = (idCaixa, idTodos) =>
    $(idTodos).checked ? ["*"] : escolhidos($(idCaixa));
  let salasDoPainel = [];
  let botsDoPainel = [];

  async function listarBots() {
    const r = await fetch("/api/bots");
    const corpo = await r.json();
    const aviso = $("bots-aviso");
    if (!r.ok) { aviso.textContent = corpo.erro || "Não consegui listar os bots."; aviso.className = "erro"; return; }
    aviso.textContent = ""; aviso.className = "";
    botsDoPainel = corpo.bots; salasDoPainel = corpo.salas;
    marcar($("b-texto"), salasDoPainel.filter((s) => s.tipo === "texto"));
    marcar($("b-voz"), salasDoPainel.filter((s) => s.tipo !== "texto"));

    const corpoTabela = $("bots-lista"); corpoTabela.replaceChildren();
    if (!botsDoPainel.length) {
      const tr = document.createElement("tr"); const td = document.createElement("td");
      td.colSpan = 7; td.className = "vazio"; td.textContent = "Nenhum bot ainda.";
      tr.append(td); corpoTabela.append(tr); return;
    }
    for (const bot of botsDoPainel) {
      const tr = document.createElement("tr");
      const celula = (texto, classe) => { const td = document.createElement("td"); td.textContent = texto; if (classe) td.className = classe; tr.append(td); };
      celula(bot.exibicao + (bot.desativadoEm ? " (desativado)" : ""));
      celula("@" + bot.usuario);
      celula(bot.canaisTexto.map((c) => (c.code === "*" ? "todos" : c.code) + (c.escutar ? "" : " (só falar)") + (c.falar ? "" : " (só ouvir)") + (c.prefixo ? " " + c.prefixo : "")).join(", ") || "—");
      celula(bot.canaisVoz.map((code) => (code === "*" ? "todos" : code)).join(", ") || "—");
      celula(bot.intents.join(", "));
      celula(bot.ultimoUsoEm ? new Date(bot.ultimoUsoEm).toLocaleString("pt-BR") : "nunca");
      const td = document.createElement("td");
      const botao = (texto, classe, aoClicar) => {
        const b = document.createElement("button"); b.className = "acao " + (classe || ""); b.textContent = texto;
        b.style.marginRight = "6px"; b.onclick = aoClicar; td.append(b);
      };
      botao("Girar token", "", async () => {
        if (!confirm("Girar o token de @" + bot.usuario + "? O programa atual perde a conexão.")) return;
        const resposta = await fetch("/api/bots/" + bot.id + "/token", { method: "POST", headers: CABECALHO });
        const dados = await resposta.json();
        if (!resposta.ok) return mostrarToken(dados.erro || "Falhou.", null);
        mostrarToken("Token novo de @" + bot.usuario + " (aparece uma vez só):", dados.token);
        listarBots();
      });
      botao(bot.webhook ? "Webhook" : "Criar webhook", "", async () => {
        if (bot.webhook && !confirm("Gerar outro segredo de webhook para @" + bot.usuario + "? O anterior para de funcionar.")) return;
        const resposta = await fetch("/api/bots/" + bot.id + "/webhook", { method: "POST", headers: CABECALHO });
        const dados = await resposta.json();
        if (!resposta.ok) return mostrarToken(dados.erro || "Falhou.", null);
        mostrarWebhook(dados);
        listarBots();
      });
      if (bot.webhook)
        botao("Remover webhook", "perigo", async () => {
          if (!confirm("Remover o webhook de @" + bot.usuario + "?")) return;
          await fetch("/api/bots/" + bot.id + "/webhook", { method: "DELETE", headers: CABECALHO });
          listarBots();
        });
      botao("Revogar", "perigo", async () => {
        if (!confirm("Revogar o token de @" + bot.usuario + "? Fica sem acesso até girar outro.")) return;
        await fetch("/api/bots/" + bot.id + "/token", { method: "DELETE", headers: CABECALHO });
        listarBots();
      });
      botao(bot.desativadoEm ? "Ativar" : "Desativar", "", async () => {
        await fetch("/api/bots/" + bot.id + "/" + (bot.desativadoEm ? "ativar" : "desativar"), { method: "POST", headers: CABECALHO });
        listarBots();
      });
      botao("Apagar", "perigo", async () => {
        if (!confirm("Apagar @" + bot.usuario + " de vez?")) return;
        await fetch("/api/bots/" + bot.id, { method: "DELETE", headers: CABECALHO });
        listarBots();
      });
      tr.append(td); corpoTabela.append(tr);
    }
  }

  function mostrarToken(titulo, token) {
    const caixa = $("b-saida"); caixa.replaceChildren();
    const tituloEl = document.createElement("div"); tituloEl.textContent = titulo; caixa.append(tituloEl);
    if (!token) { caixa.className = "erro"; return; }
    caixa.className = "ok";
    const codigo = document.createElement("code");
    codigo.textContent = token;
    codigo.style.cssText = "display:block;padding:8px;margin:6px 0;background:var(--canvas);border:1px solid var(--line);border-radius:6px;overflow-wrap:anywhere";
    const copiar = document.createElement("button"); copiar.className = "acao"; copiar.textContent = "Copiar";
    copiar.onclick = () => navigator.clipboard.writeText(token).then(() => { copiar.textContent = "Copiado"; setTimeout(() => { copiar.textContent = "Copiar"; }, 1500); });
    caixa.append(codigo, copiar);
  }

  /** O webhook é uma URL com segredo: mostre uma vez e diga como usar. */
  function mostrarWebhook({ caminho }) {
    const caixa = $("b-saida");
    mostrarToken(
      "Webhook criado. O segredo não aparece de novo:",
      location.origin + caminho + "?canal=PATIO",
    );
    const dica = document.createElement("div");
    dica.style.cssText = "margin-top:8px;color:var(--muted);font-size:12px";
    dica.textContent =
      "Troque o endereço pelo do servidor e o canal por um liberado (falar). " +
      "O corpo do POST é o texto da mensagem.";
    caixa.append(dica);
  }

  $("b-criar").onclick = async () => {
    const intents = [...document.querySelectorAll(".b-intent:checked")].map((i) => i.value);
    const canaisTexto = canaisEscolhidos("b-texto", "b-texto-todos").map((code) => ({ code, escutar: true, falar: true, prefixo: $("b-prefixo").value.trim() || null }));
    const corpo = {
      nome: $("b-nome").value, exibicao: $("b-exibicao").value, usuario: $("b-usuario").value,
      prefixo: $("b-prefixo").value, intents, canaisTexto, canaisVoz: canaisEscolhidos("b-voz", "b-voz-todos"),
    };
    const resposta = await fetch("/api/bots", { method: "POST", headers: { "Content-Type": "application/json", ...CABECALHO }, body: JSON.stringify(corpo) });
    const dados = await resposta.json();
    if (!resposta.ok) return mostrarToken(dados.erro || "Não consegui criar.", null);
    mostrarToken("Bot criado. Guarde o token agora — ele não aparece de novo:", dados.token);
    $("b-nome").value = ""; $("b-exibicao").value = ""; $("b-usuario").value = "";
    listarBots();
  };

})();
</script>
</body>
</html>`;
