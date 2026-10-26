# Bots do Vértice — contrato

Este documento é a fronteira entre o servidor e o SDK (`@vertice/bot-sdk`, projeto
à parte, em `bot-service-sdk/`). Nada aqui depende de código do SDK: um bot escrito
à mão, com `curl` e um WebSocket, precisa conseguir seguir só o que está escrito.

**Versão do contrato:** `2026-10` · **versão do gateway:** `1`

**No ar:** token, sessão, descoberta, gateway de texto (`ready`,
`message.created`, `message.deleted`, ação `mensagem`), rotas de mensagens
(inclusive **áudio como mensagem de voz**), a **voz** (o bot entra na sala como
mais um par da malha), **menção com `@`** (que atravessa o prefixo do canal), **webhook de entrada**, o
painel administrativo, o selo **BOT** no cliente e o **autocompletar de comandos**
no compositor (o bot anuncia os comandos no `identify`).

## Sala fechada, senha e grupo: o bot entra

O bot **não é limitado pelas regras das salas**. Ele tem o mesmo passe do Dono:
`@all: negar`, exceção `conta:<idDoBot>` negando, sala que herda as permissões do
grupo, sala com senha — tudo isso vale para as pessoas, e não para ele.

A regra é uma só: **quem limita o bot é o token**, isto é, a lista de canais que
o painel deu a ele. O servidor filtra por ela a cada evento (só canal com
`escutar` vira `message.created`; ação só em canal com `falar`; `voz.entrar` só
em sala da lista), e a lista vale **na hora**, inclusive para quem já está
conectado: tirar a sala de `canaisVoz` tira o bot da voz no mesmo instante
(`voice.left { code, motivo: "acesso" }`, com o `peer.left` correspondente para
quem ficou), tirar o canal de texto para de entregar mensagem, e tirar uma
intent derruba a conexão com `4003`.

Por que assim: sem isso, toda sala com `@all: negar` precisaria de uma linha
`conta:<idDoBot>` — e esquecê-la fazia o bot “sumir” só naquela sala, sem nada
no painel explicando o motivo. O preço é que **exceção de sala não serve para
podar bot**: para isso, edite a lista no painel.

A implementação é `perfil.bot` em `podeNaSala` (o mesmo atalho de `dono` e
`administrador`), e a senha é ignorada para socket de bot — ele não tem como
digitar uma. O perfil sintético (`{ id, usuario, exibicao, bot: true, … }`)
continua aparecendo normalmente em `sala:pessoas`, menções e `autorVoz`.

## O contrato publicado (para o SDK não sair de sincronia)

Este README é a leitura humana. A versão de máquina é publicada em **dois lugares**,
com o mesmo conteúdo:

1. **na porta do painel administrativo** (a mesma do `VERTICE_ADMIN_PORT`, com a
   senha do painel — é documentação de operação, não da API do bot);
2. **versionada neste repositório**, em `openapi.json` e `asyncapi.json` — é o que
   o SDK consome no CI, sem depender de servidor no ar.

| Endereço (porta do painel) | O quê |
| --- | --- |
| `GET /api/bots/docs` | referência legível das duas (HTML, sem CDN) |
| `GET /api/bots/openapi.json` | **OpenAPI 3.1** do HTTP (descoberta, sessão, mensagens, webhook) |
| `GET /api/bots/asyncapi.json` | **AsyncAPI 3.1** do gateway (`{op,t,d,s}`, eventos, ações, fechamentos) |

A aba **Bots** do painel tem os três links prontos. No servidor principal essas
rotas **não existem**: `/api/bots/*` ali é só a API do bot (404 para o resto).

Os arquivos desta pasta são gerados de `especificacao/`:

```bash
npm run spec:bots     # regrava os dois .json a partir de server/bots/especificacao/
```

Validar as duas com as ferramentas oficiais (é o que o CI do SDK deve rodar):

```bash
npx --yes @redocly/cli lint --config server/bots/redocly.yaml server/bots/openapi.json
npx --yes @asyncapi/cli validate server/bots/asyncapi.json
```

**Como a sincronia é garantida.** `contrato-api.test.js` compara o código com os
documentos e falha quando algo diverge: rota em `politicas.js` sem caminho no
OpenAPI, evento despachado pelo gateway sem mensagem no AsyncAPI (e o contrário),
ação do op 4 sem `x-tipo`, código de fechamento diferente de `FECHAMENTOS`, `$ref`
quebrado, ou `.json` versionado fora de sincronia com o módulo. Ou seja: mudar o
gateway sem atualizar a especificação **quebra a suíte**.

**Versionamento.** `info.version` do OpenAPI é a versão do contrato (`2026-10`);
a do AsyncAPI é a do gateway (`1`). Só sobe quando a mudança **quebra** quem já
está integrado — acrescentar campo é compatível e não muda número.

## O modelo

Um bot **não é uma conta**: tem tabela própria, token próprio e um perfil
sintético (`{ id, usuario, exibicao, bot: true, cargos: [], permissoes: [] }`).
Com isso ele entra nas mesmas regras de sala das pessoas — inclusive
`conta:<idDoBot>` nas exceções de acesso — sem aparecer na gestão de membros.

- **Token** (`vtb_…`): gerado no painel, mostrado **uma vez**, guardado como
  SHA-256. Um por bot, rotativo; girar ou revogar derruba as sessões abertas.
- **Sessão** (JWT HS256, audiência `vertice:bot`, 15 min): o que o SDK usa para
  abrir o gateway e chamar a API. O SDK renova trocando o token de novo.
- **Canais**: lista de canais de texto (com `escutar`, `falar`, `prefixo`) e
  lista de canais de voz permitidos. Em cada lista, `"*"` significa **todos** os
  canais daquele tipo — inclusive os criados depois (ver “Curinga” abaixo). O
  servidor **filtra**: eventos só de canal com `escutar`; ações só em canal com
  `falar`; entrar na voz só em canal da lista.
- **Intents**: `MESSAGES`, `MEMBERS`, `ROOMS`, `PRESENCE`. Pedir um intent que o
  bot não tem fecha a conexão com `4003`.

## HTTP

Todas as rotas aceitam `Authorization: Bot <token>`; as de sessão aberta também
aceitam `Authorization: Bearer <sessão>`.

### `GET /api/bots/gateway` — descoberta

```json
{
  "contrato": "2026-10",
  "bot": { "id": "…", "usuario": "musica", "exibicao": "Música" },
  "gateway": {
    "versao": 1,
    "url": "wss://host/bots/gateway",
    "heartbeatMs": 30000
  },
  "canais": {
    "texto": [{ "code": "MUSICA", "nome": "Música", "escutar": true, "falar": true, "prefixo": "!" }],
    "voz": [{ "code": "MUSICA", "nome": "Música" }]
  },
  "intents": ["MESSAGES", "ROOMS"],
  "iceServers": [{ "urls": ["stun:stun.l.google.com:19302"] }],
  "limites": { "mensagensPorMinuto": 30, "identifyPorMinuto": 1, "sessaoSegundos": 900 }
}
```

### `POST /api/bots/session`

```json
{ "sessao": "eyJ…", "expiraEm": 1730000000000, "gateway": { "url": "wss://…", "heartbeatMs": 30000, "versao": 1 } }
```
Erros: `401` token inválido/revogado, `403` bot desativado, `429` muitas partidas.

### `GET /api/bots/me`
Identidade, canais e intents resolvidos (para diagnóstico).

### Curinga: todos os canais de um tipo

`canaisTexto: [{ "code": "*", "falar": true, "escutar": true, "prefixo": "!" }]`
e `canaisVoz: ["*"]` liberam **todos** os canais daquele tipo. Regras:

- o canal **explícito vence** o curinga: dá para liberar tudo e tirar um canal
  (`{ "code": "MURAL", "falar": false }` junto do `*`);
- vale para salas criadas **depois**: o servidor reinscreve o bot quando uma sala
  de texto nasce, então ele recebe `message.created` dela sem reconectar;
- o prefixo continua valendo: com `prefixo: "`, mensagem sem `!` não vira
  evento — só `@bot` (menção) atravessa;
- `escutar`/`falar` do curinga são os do próprio item (dá para “ouvir tudo e não
  falar em nada”);
- na descoberta, `canais.texto` lista os canais que existem **agora** e mantém o
  `*` no fim — é ele que cobre o que ainda não existe;
- para a **voz**, a regra do outro lado é a mesma: `*` quer dizer “qualquer
  sala”, então um código fora da lista continua valendo e quem confere é o
  servidor, na hora de entrar. Vale a pena implementar assim no seu bot: a
  descoberta é a foto da conexão, e uma sala criada depois **não está nela**.

### Ações (fase 4)

Todas com `Authorization: Bot …` ou `Bearer <sessão>`.

| Rota | O quê |
| --- | --- |
| `POST /api/bots/channels/:code/messages` | `{ "content": "…" }` → `201 { mensagem }` |
| `POST /api/bots/channels/:code/messages` (áudio) | corpo **cru**, `Content-Type: audio/wav` (ou outro), `X-Vertice-Nome`, `X-Vertice-Tipo: voz` → `201 { mensagem }` com `tipo: "voz"` e `arquivo.url` assinada |
| `GET /api/bots/channels/:code/messages?antesDe=` | `{ sala, mensagens, temMais }` |
| `DELETE /api/bots/messages/:id?canal=CODE` | só o que o **próprio** bot mandou → `204` |

### Comandos no autocompletar

O `identify` (e o `resume`) aceitam `comandos: [{ nome, descricao? }]` — até 25,
nome `[a-z0-9_-]{1,24}` (o `!` do prefixo não vai no nome) e descrição de até 80
caracteres. Registrar comando depois de conectar não exige reconectar: manda
`{ "op": 4, "d": { "tipo": "comandos", "comandos": [...] } }` e a lista troca.

O que o servidor faz com isso é só publicidade: ele guarda os nomes enquanto a
conexão está de pé e responde `sala:comandos` a quem está na sala, para o
compositor do cliente completar `!to` → `!tocar`. **Quem executa é o bot** — o
servidor não interpreta comando.

### Áudio como mensagem de voz

O corpo vai **cru** (nada de multipart), com o tipo no `Content-Type` e dois
cabeçalhos — o mesmo desenho do upload do chat:

```bash
curl -X POST https://host/api/bots/channels/MURAL/messages   -H "Authorization: Bot vtb_…"   -H "Content-Type: audio/wav"   -H "X-Vertice-Nome: recado.wav"   -H "X-Vertice-Tipo: voz"   --data-binary @recado.wav
```

Resposta: `201 { mensagem }` com `tipo: "voz"` e `arquivo: { nome, mime,
 tamanho, url }` (URL assinada, que o `<audio>` do cliente usa direto).
`X-Vertice-Tipo: voz` é o que faz o item aparecer como mensagem de voz; sem ele
vira anexo comum. O limite de tamanho é o do chat (`VERTICE_CHAT_MAX_MB`, 100 MB
por padrão) e o teto de mensagens por minuto vale igual.

### `sala:comandos` (protocolo do cliente, não do bot)

```json
{ "type": "sala:comandos", "code": "MURAL" }
→ { "type": "sala:comandos", "code": "MURAL", "bots": [{ "id", "usuario", "exibicao", "prefixo": "!", "comandos": [{ "nome", "descricao" }] }] }
```

Só entra bot que **escreve** no canal (`falar`), com gateway conectado e que
tenha anunciado ao menos um comando. Bot que só ouve a sala não aparece.

### Webhook de entrada (sem processo rodando)

`POST /api/bots/webhook/<segredo>?canal=CODE` — o segredo vai na URL, como no
Slack e no Discord: é a credencial, então não há header de bot. Corpo: texto
puro (`curl --data "oi"`) ou `{ "content": "…" }`; resposta `201 { mensagem }`,
idêntica à da rota autenticada.

- O segredo (`vtw_…`) é gerado no painel (aba Bots → **Criar webhook**) e
  mostrado **uma vez**; o banco guarda só o SHA-256. Gerar outro invalida o
  anterior.
- As regras do canal valem igual: precisa existir e estar com `falar`;
  `escutar` não importa aqui.
- Bot desativado derruba o webhook. **Girar o token do gateway não mexe nele** —
  são credenciais separadas (uma para o bot se conectar, outra para alguém
  publicar em nome dele).
- Mesma rajada de 30 mensagens por minuto.

```bash
curl -X POST "https://host/api/bots/webhook/vtw_…?canal=MURAL" --data "deploy verde"
```

## Gateway — `wss://host/bots/gateway`

Uma conexão por bot, identificada pela sessão. É o **único** caminho de tempo
real: o HTTP serve para descobrir, abrir sessão e publicar sob demanda; eventos
(mensagens, menções, voz) só chegam aqui.

```
servidor                                     bot
   │  hello   {op:10, d:{heartbeatMs, versao}}  │   (na abertura, sempre)
   │ ◄───────────────────────────────────────── │
   │  identify {op:2, d:{sessao, intents, comandos}}   │
   │ ─────────────────────────────────────────► │
   │  ready    {op:0, t:"ready", s:1, d:{canais, ouvindo, comandos, iceServers}} │
   │ ◄───────────────────────────────────────── │
   │                                            │
   │  ◄─ heartbeat {op:1, d:<último s>}          │  a cada heartbeatMs
   │  ─ heartbeat_ack {op:11} ─────────────────► │
   │                                            │
   │  ─ dispatch {op:0, t, s} ─────────────────► │  message.created, mention, voice.*, error
   │  ◄─ ação {op:4, d:{tipo, …}} ─────────────── │  mensagem, comandos, voz.entrar/sair, voice.signal
```

Envelope: `{ op, t, d, s }` — `t` e `s` só existem em `dispatch` (op 0).

| op | Nome | Direção | Conteúdo |
| --- | --- | --- | --- |
| 10 | `hello` | servidor → bot | `{ heartbeatMs, versao }` |
| 2 | `identify` | bot → servidor | `{ sessao, intents: ["MESSAGES"], comandos: [{ nome, descricao }] }` |
| 0 | `dispatch` | servidor → bot | `t` = nome do evento, `s` = sequência |
| 1 | `heartbeat` | bot → servidor | `s` da última sequência recebida |
| 11 | `heartbeat_ack` | servidor → bot | `null` |
| 6 | `resume` | bot → servidor | `{ sessao, seq, comandos? }` |
| 4 | `ação` | bot → servidor | `{ tipo, … }` (ver “Ações”) |

**Estados e regras.**

- Antes do `identify` só `hello` acontece. Qualquer outro op fecha com `4001`.
- `identify` com sessão vencida fecha com `4002`; com token recusado/bot
  desativado, `4001`; pedindo intent que o painel não deu, `4003`; repetindo o
  `identify` na mesma conexão, `4005`.
- **Uma conexão por bot**: identificar de novo derruba a anterior com `4000`. O
  SDK trata isso como definitivo (não reconecta) — dois processos com o mesmo
  token brigariam para sempre.
- Sem nada do bot por **90 s** (três batimentos), o servidor fecha com `4009`.
- Girar/revogar o token ou desativar o bot fecha com `4009` **na hora**.
- A sequência (`s`) é por bot, não por conexão: é o que o `resume` usa.

Eventos (`op 0`):

```json
{ "op": 0, "s": 7, "t": "ready",            "d": { "bot": {…}, "canais": {…}, "intents": […], "ouvindo": ["MURAL"], "iceServers": […], "sessao": "…" } }
{ "op": 0, "s": 8, "t": "message.created",  "d": { "id", "sala", "autor", "autorId", "autorBot", "autorVoz": { "code", "nome" } | null, "tipo", "texto", "criadaEm", "arquivo": { "nome", "mime", "tamanho", "url" } } }
{ "op": 0, "s": 9, "t": "message.deleted",  "d": { "id", "sala" } }
{ "op": 0, "s": 10, "t": "voice.joined",    "d": { "code", "nome", "eu": "bot:<id>", "peers": [{ "id", "nome", "bot" }] } }
{ "op": 0, "s": 11, "t": "voice.left",      "d": { "code", "motivo": "pedido" } }
{ "op": 0, "s": 12, "t": "voice.signal",    "d": { "de", "signal": { "type", … } } }
{ "op": 0, "s": 13, "t": "voice.peer.joined", "d": { "id", "nome", "bot" } }
{ "op": 0, "s": 14, "t": "voice.peer.left",   "d": { "id" } }
{ "op": 0, "s": 15, "t": "mention",         "d": { "id", "sala", "autor", "autorId", "autorBot", "autorVoz": { "code", "nome" } | null, "tipo", "texto", "criadaEm" } }
{ "op": 0, "s": 16, "t": "error",           "d": { "codigo": "canal|intent|limite|chat|acao|voz", "mensagem": "…" } }
```

`error` não fecha a conexão: é uma ação recusada (canal fora do escopo, sem
intent, rajada estourada, chat recusando). Fechar é só para o que impede
continuar (ver os códigos no fim).

O `message.created` do próprio bot também chega: filtrar por `autorBot` (e por
`autorId`) é o que evita laço de resposta.

**`mention`** é o canal de "me chamaram". Ele vem quando alguém escreve
`@login` ou `@nome de exibição` (sem diferenciar caixa nem acento) e o bot tem
o canal com `escutar`. Duas regras que valem a pena saber:

- **atravessa o prefixo**: num canal com `prefixo: "!"`, `message.created` só
  chega para o que começa com `!`; o `@bot` chega de qualquer jeito;
- **é aditivo**: se a mensagem tem prefixo *e* menção, vêm os dois eventos com o
  mesmo `id` — trate `mention` como aviso, não como uma segunda mensagem.

O bot não recebe `mention` das próprias mensagens.

**`autorVoz`** vem no `message.created` e no `mention`: é a sala de **voz** em que
quem escreveu está **naquele momento** (`null` = fora da voz). Serve para o caso
clássico de `!tocar` escrito de dentro de uma chamada — o bot já sabe para onde
entrar, sem perguntar nada:

```ts
bot.command("tocar", async ({ mensagem, responder }) => {
  const sala = mensagem.autorVoz?.code ?? "PATIO";
  await voz.entrar(sala);
  await responder(`no ar em ${sala}`);
});
```

É um retrato do instante da mensagem, não do histórico: a rota de histórico não
traz esse campo (ele não é gravado). Visitante também é resolvido — pelo nome.


### Ações (op 4)

Mesmo canal, sem HTTP — é por aqui que o bot responde e entra na voz:

```json
{ "op": 4, "d": { "tipo": "mensagem", "code": "MUSICA", "texto": "oi" } }
{ "op": 4, "d": { "tipo": "comandos", "comandos": [{ "nome": "tocar" }] } }
{ "op": 4, "d": { "tipo": "botoes", "botoes": [{ "action": "tocar", "Icone": "<svg…>", "actionText": "Tocar" }] } }
{ "op": 4, "d": { "tipo": "voz.entrar", "code": "MUSICA" } }
{ "op": 4, "d": { "tipo": "voz.sair" } }
{ "op": 4, "d": { "tipo": "voz.presenca", "transmitindo": true } }
{ "op": 4, "d": { "tipo": "voice.signal", "para": "idDoPeer", "signal": { "type": "offer", "sdp": "…" } } }
```

| `tipo` | Campos | Quando |
| --- | --- | --- |
| `mensagem` | `code`, `texto` | publica no canal (mesmas regras do HTTP, inclusive a rajada) |
| `comandos` | `comandos: [{ nome, descricao }]` | troca a lista anunciada, sem reconectar |
| `botoes` | `botoes: [{ action, Icone?, texto?, actionText?, styles? }]` | troca os botões do card (ver “Botões no card do bot”) |
| `voz.entrar` | `code` | entra na sala de voz (o bot vira mais um par da malha) |
| `voz.sair` | — | sai da sala de voz |
| `voz.presenca` | `transmitindo: boolean` | anuncia a transmissão de vídeo (ver “Vídeo”) |
| `voice.signal` | `para`, `signal` | repassa oferta/resposta/candidato a um par da mesma sala |

Ação recusada responde `error` (op 0) e **não** fecha a conexão — fechar é só para
os códigos abaixo. A exceção é mandar ação sem ter identificado: `4001`.

Fecha a conexão com: `4000` outra conexão do mesmo bot assumiu · `4001` token
recusado (ou bot desativado) · `4002` sessão expirada (troque o token) · `4003`
intent não permitida · `4005` identify repetido · `4009` sessão encerrada (token
girado/revogado, bot desativado) ou batimento perdido.

Ao reconectar, `resume` com `{ sessao, seq }` reenvia o que passou daquela
sequência (as últimas 200); sem `seq`, o servidor manda `ready` de novo.

## Botões no card do bot

O bot pode pôr botões embaixo do próprio nome, no palco de voz. Ele anuncia a
lista no `identify` (`botoes`) e troca quando quiser com a ação `botoes` — a
troca vale na hora: quem está na sala recebe `peer-updated` com a lista nova.

```json
[
  { "action": "tocar", "Icone": "<svg viewBox=\"0 0 24 24\">…</svg>", "actionText": "Tocar",
    "styles": "background:#1f2937;color:#c7f277" },
  {
    "texto": "[a1] texto exemplo que vai dentro [a2] de um pop [a3]",
    "Icone": "<svg …>",
    "label": "Pedir música",
    "actions": {
      "a1": { "action": "pedir", "Icone": "<svg …>", "actionText": "Pedir" },
      "a2": { "action": "fechar", "actionText": "Fechar", "styles": "border-color:#ef806b" },
      "a3": { "action": "abrir", "Icone": "<svg …>" }
    }
  }
]
```

Dois formatos no mesmo array:

- **ícone**: `{ action, Icone, actionText?, styles? }` — botão redondo na linha da
  base do card, e o clique dispara a `action` direto;
- **texto**: `{ texto, actions }` — o card mostra o `texto` (cada `[chave]`
  aparece pelo rótulo da ação, como pista) e o **popup** repete o mesmo texto
  trocando cada `[chave]` pelo **botão** daquela chave. É no popup que a ação é
  disparada, cada chave com a sua.

`Icone` e `label` no item de texto trocam **o que aparece no card**: só ícone
(botão redondo), só rótulo (pílula), os dois juntos, ou nenhum dos dois — aí o
card mostra o `texto` com as chaves como pista. Em todos os casos o clique abre
o popup, que é sempre o `texto` completo com os botões no lugar das chaves.

A chave da marca é comparada **sem caixa, sem acento e sem espaço sobrando**:
`[Abrir Música]`, `[abrir musica]` e `[ ABRIR MÚSICA ]` casam com a mesma chave
de `actions`. Ação repetida **dentro do texto** vale (duas chaves podem disparar a
mesma `action`); o que não se repete é o item de ícone, que é um por ação.

Limites e defesa (`limparBotoes`, em `contrato.js`): até 6 botões, `action`
única no bot inteiro (`[a-z0-9_.-]{1,32}`) — inclusive entre as chaves de
`actions`, porque é a `action` que identifica o botão no clique — `texto` até
**5000** caracteres (quebras de linha preservadas, o popup rola por dentro) com
no máximo 3 chaves válidas, `actions` até 6 entradas, `actionText` até 24, e
cada ação precisa mostrar algo (**ícone ou rótulo**): sem isso o item (ou a
chave) é descartado. Chave marcada no texto sem entrada em `actions` continua
texto, com os colchetes.

No `styles` (objeto **ou** string, `"background:#111;color:#fff"`), `url()`,
`expression` e `javascript:` não entram. O `Icone` só passa se for
`<svg …>`, curto e sem `<script`, `on*=`, `<foreignObject` ou `href` externo — e
o cliente ainda sanitiza antes de virar DOM.

**O clique.** O cliente manda `{ "type":"bot:acao", "bot", "sala", "action" }`.
O servidor exige que quem clicou esteja **na sala** do bot (e com `acessar`) e
que a ação esteja na lista atual; então entrega ao bot:

```json
{ "op": 0, "t": "interaction.created", "s": 12, "d": {
  "id": "int_…", "sala": "PATIO", "action": "tocar", "actionText": "Tocar",
  "texto": null, "autor": "maicon", "autorId": "…",
  "autorVoz": { "code": "PATIO", "nome": "Pátio" } } }
```

Quem clicou recebe `bot:acao:resultado` com `ok` e, quando falha, o motivo (bot
fora do ar, ação que ele não tem mais, sala errada). O bot não precisa responder
nada: se quiser falar, é `mensagem` como sempre.

## Voz: o bot é mais um par da malha

O servidor **não** mistura áudio: ele repassa `signal` (oferta, resposta,
candidato) entre os sockets da mesma sala. O bot cumpre o mesmo contrato dos
clientes (`client/src/lib/webrtc/pares.ts`):

1. **Entrar é um pedido explícito** (`voz.entrar`, só em canal liberado no
   painel); sair é `voz.sair` — e cair o gateway também libera a vaga. O
   `voice.joined` traz `eu` (o id do bot na sala) e quem já estava lá;
   `voice.peer.joined/left` avisam das chegadas e saídas depois disso.
2. **Layout fixo:** `audio[0]` = microfone (é onde o bot fala), `audio[1]` = som
   da transmissão, `video[0]` = tela. O bot usa `audio[0]` e, quando transmite,
   também a `video[0]` (ver “Vídeo” abaixo).
3. **Quem oferta cria os transceivers** — os três, `sendrecv`. **Quem responde**
   usa os do SDP recebido e força `sendrecv` antes de anexar a track.
4. **Quem entra oferta para todos**; em oferta cruzada, o id lexicograficamente
   menor faz rollback e o maior ignora.

**A sequência, do ponto de vista do bot:**

1. `{ op:4, d:{ tipo:"voz.entrar", code } }` → `voice.joined` com `eu` e `peers`.
2. Para **cada** par de `peers`, cria a conexão e manda `voice.signal` com
   `{ type:"offer", sdp }`.
3. Recebe `voice.signal` de cada par: `offer` → responde com `answer`;
   `answer` → fecha a negociação; `candidate` → `addIceCandidate`.
4. `voice.peer.joined` quando alguém entra depois — ofereça para ele também
   (em oferta cruzada, o maior id ignora).
5. `voice.sair` (ou cair o gateway) → `voice.left` para quem pediu e `peer-left`
   para o resto da sala.

O ICE vem do `ready` (`iceServers`): sem TURN, duas redes restritas não se
alcançam. O bot envia uma cópia por participante — é a malha, não um SFU.

## Vídeo: a m-line já existe, o anúncio é obrigatório

O vídeo do bot é o mesmo caminho da voz — mídia de par a par, o servidor só
repassa `voice.signal`. A `video[0]` já é negociada desde a primeira oferta (sem
track, ela não manda nada), então publicar **não** precisa de m-line nova:

1. o bot põe a track na `video[0]` e manda `{ op:4, d:{ tipo:"voz.presenca",
   transmitindo:true } }`;
2. o servidor guarda em `socket.presence` e avisa a sala (`peer-updated`) e a
   barra lateral (`rooms`) — é o mesmo caminho da mensagem `presence` das
   pessoas;
3. o cliente monta o painel de vídeo **só com a presença**
   (`client/src/lib/webrtc/palco.ts`): track sem anúncio chega e não aparece;
4. para parar: `transmitindo:false` (e a track sai da m-line).

`voz.presenca` fora de uma sala de voz responde `error` (não fecha a conexão).
Entrar de novo na sala zera a presença: se o bot já estava transmitindo, anuncie
outra vez depois do `voice.joined` — o SDK faz isso sozinho em
`voz.transmitir(...)`.

O que o servidor **não** faz: contar quadro, medir banda, gravar, transcodificar.
Uma cópia do vídeo por participante é a malha — sala cheia pede resolução baixa.

**Política de mídia: o bot publica, não consome.** Ele é surdo e cego em relação
às pessoas — nunca recebe microfone, som de tela nem tela de ninguém:

| m-line | bot envia | bot recebe |
| --- | --- | --- |
| `audio[0]` microfone | ✅ (`sendonly`) | ❌ |
| `audio[1]` som da tela | ❌ (`inactive`) | ❌ |
| `video[0]` tela | ✅ quando transmite | ❌ |

O bot escreve isso na **oferta e na resposta**, e é o SDP que manda: quem
compartilha ajusta o outro lado e não envia nada para ele. Na outra ponta, o
cliente faz o mesmo por conta própria (`direcaoDoPar` em
`client/src/lib/webrtc/pares.ts`): com par **bot**, as três m-lines ficam
`recvonly` e nenhuma track local é anexada — então nem um bot que peça
`sendrecv` recebe áudio ou tela. `aoReceberTrack` do SDK continua existindo por
compatibilidade, mas não é chamado.

## O que o bot nunca pode

Entrar fora dos canais permitidos, falar em canal sem `falar`, apagar mensagem
de outra pessoa, gerenciar sala, receber cargo ou aparecer na gestão de membros.
