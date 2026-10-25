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
  `*` no fim — é ele que cobre o que ainda não existe.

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

Envelope: `{ op, t, d, s }`.

| op | Nome | Direção | Conteúdo |
| --- | --- | --- | --- |
| 10 | `hello` | servidor → bot | `{ heartbeatMs }` |
| 2 | `identify` | bot → servidor | `{ sessao, intents: ["MESSAGES"], comandos: [{ nome, descricao }] }` |
| 0 | `dispatch` | servidor → bot | `t` = nome do evento, `s` = sequência |
| 1 | `heartbeat` | bot → servidor | `s` da última sequência recebida |
| 11 | `heartbeat_ack` | servidor → bot | `null` |
| 6 | `resume` | bot → servidor | `{ sessao, seq }` |
| 7 | `reconnect` | servidor → bot | `null` |

Eventos (`op 0`):

```json
{ "op": 0, "s": 7, "t": "ready",            "d": { "bot": {…}, "canais": {…}, "intents": […], "ouvindo": ["MURAL"], "iceServers": […], "sessao": "…" } }
{ "op": 0, "s": 8, "t": "message.created",  "d": { "id", "sala", "autor", "autorId", "autorBot", "tipo", "texto", "criadaEm", "arquivo": { "nome", "mime", "tamanho", "url" } } }
{ "op": 0, "s": 9, "t": "message.deleted",  "d": { "id", "sala" } }
{ "op": 0, "s": 10, "t": "voice.joined",    "d": { "code", "nome", "eu": "bot:<id>", "peers": [{ "id", "nome", "bot" }] } }
{ "op": 0, "s": 11, "t": "voice.left",      "d": { "code", "motivo": "pedido" } }
{ "op": 0, "s": 12, "t": "voice.signal",    "d": { "de", "signal": { "type", … } } }
{ "op": 0, "s": 13, "t": "voice.peer.joined", "d": { "id", "nome", "bot" } }
{ "op": 0, "s": 14, "t": "voice.peer.left",   "d": { "id" } }
{ "op": 0, "s": 15, "t": "mention",         "d": { "id", "sala", "autor", "autorId", "autorBot", "tipo", "texto", "criadaEm" } }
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

- **atravessa o prefixo**: num canal com `prefixo: "`, `message.created` só
  chega para o que começa com `!`; o `@bot` chega de qualquer jeito;
- **é aditivo**: se a mensagem tem prefixo *e* menção, vêm os dois eventos com o
  mesmo `id` — trate `mention` como aviso, não como uma segunda mensagem.

O bot não recebe `mention` das próprias mensagens.

Ações pelo gateway (mesmo canal, sem HTTP):

```json
{ "op": 4, "d": { "tipo": "mensagem", "code": "MUSICA", "texto": "oi" } }
{ "op": 4, "d": { "tipo": "comandos", "comandos": [{ "nome": "tocar" }] } }
{ "op": 4, "d": { "tipo": "voz.entrar", "code": "MUSICA" } }
{ "op": 4, "d": { "tipo": "voz.sair" } }
{ "op": 4, "d": { "tipo": "voice.signal", "para": "idDoPeer", "signal": { "type": "offer", "sdp": "…" } } }
```

Fecha a conexão com: `4000` outra conexão do mesmo bot assumiu · `4001` token
recusado (ou bot desativado) · `4002` sessão expirada (troque o token) · `4003`
intent não permitida · `4005` identify repetido · `4009` sessão encerrada (token
girado/revogado, bot desativado) ou batimento perdido.

Ao reconectar, `resume` com `{ sessao, seq }` reenvia o que passou daquela
sequência (as últimas 200); sem `seq`, o servidor manda `ready` de novo.

## Voz: o bot é mais um par da malha

O servidor **não** mistura áudio: ele repassa `signal` (oferta, resposta,
candidato) entre os sockets da mesma sala. O bot cumpre o mesmo contrato dos
clientes (`client/src/lib/webrtc/pares.ts`):

1. **Entrar é um pedido explícito** (`voz.entrar`, só em canal liberado no
   painel); sair é `voz.sair` — e cair o gateway também libera a vaga. O
   `voice.joined` traz `eu` (o id do bot na sala) e quem já estava lá;
   `voice.peer.joined/left` avisam das chegadas e saídas depois disso.
2. **Layout fixo:** `audio[0]` = microfone (é onde o bot fala), `audio[1]` = som
   da transmissão, `video[0]` = tela. O bot usa só `audio[0]`.
3. **Quem oferta cria os transceivers** — os três, `sendrecv`. **Quem responde**
   usa os do SDP recebido e força `sendrecv` antes de anexar a track.
4. **Quem entra oferta para todos**; em oferta cruzada, o id lexicograficamente
   menor faz rollback e o maior ignora.

O ICE vem do `ready` (`iceServers`): sem TURN, duas redes restritas não se
alcançam. O bot envia uma cópia por participante — é a malha, não um SFU.

## O que o bot nunca pode

Entrar fora dos canais permitidos, falar em canal sem `falar`, apagar mensagem
de outra pessoa, gerenciar sala, receber cargo ou aparecer na gestão de membros.
