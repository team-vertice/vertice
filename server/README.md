# Servidor do Vértice

Sinalização WebSocket, salas com permissões, chat, efeitos e entrega do cliente.
**O servidor não retransmite mídia**: áudio e vídeo vão direto de um navegador
para o outro (WebRTC em malha), e daqui saem apenas as mensagens de oferta,
resposta e candidato. O `server/package.json` só lista o que precisa existir na
hospedagem (`ws`, `kysely`, `pg`, `minio`, `jose`) e pede Node 22.5+.

```
server/
├── server.js        ENTRYPOINT — é isto que `node server.js` executa
├── package.json     dependências da hospedagem (npm install --omit=dev)
├── chat/            mensagens, anexos, prévias de link, validade
├── efeitos/         efeitos sonoros do painel
├── contas/          contas, JWT, Google, convidados, cargos, identidade, políticas
├── salas/           persistência das salas, grupos e herança de permissões
├── config/          resolução do modo local/servidor (accounts.js)
├── admin/           painel administrativo (Basic auth, porta separada)
└── *.test.js        testes de unidade e de integração (node --test)
```

## Como as peças se ligam

`server.js` é o dono do mapa de salas, dos sockets e da presença. Os módulos
abaixo dele não importam uns aos outros: recebem **portas** (funções) e
devolvem ganchos. É o que permite testar cada um sem subir o servidor.

- `chat/` recebe a porta `salas` (`salaDe`, `membros`, `enviar`, …) mais
  `podeAcessar`, `podeConversar`, `podeModerar`, `podeFixar` e o gancho
  `mencionar` (usado para avisar quem foi marcado, em qualquer sala).
- `efeitos/` recebe a mesma ideia de permissões (`podeRemover`, `podeAdicionar`).
- `contas/` conhece só a porta `conexoes` (`enviar`, `todos`, `aoDeslogar`,
  `aoTrocarNome`, `anunciarSalas`, `anunciarSalasPara`) e devolve `aoMensagem`,
  `pode`, `socketPorAcesso`, `cargoPrincipalDe`, `perfisDasContas` e
  `membrosPublicos`. Só existe no modo publicado.
- `salas/` guarda o que precisa sobreviver a um reinício: as salas, o layout de
  grupos e a coluna `herda_grupo`. A resolução de permissões em si
  (`inheritance.js`, `groups.js`) é pura.
- `bots/` (`server/bots/`) é o único módulo que fala WebSocket por conta
  própria: o upgrade de `/bots/gateway` é roteado para ele antes da sinalização.
  Recebe `contas` (para o login do bot não colidir com gente), `chat` (o bot lê e
  escreve por ele), `resolverSala` e `iceServers`; devolve `aoHttp`
  (`/api/bots/*`), `aoUpgrade`, `servico` (token, sessão, descoberta) e
  `perfilDe`. O contrato inteiro está em `bots/README.md`.
- `admin/` sobe numa porta própria e não compartilha sessão com o app. A aba
  **Bots** é a única forma de criar um bot: o token aparece uma vez ali.

O contrato dos bots é servido **na porta do painel** (não na pública):
`GET /api/bots/docs` (referência), `/api/bots/openapi.json` e
`/api/bots/asyncapi.json`, atrás do Basic auth do painel. A aba **Bots** já traz
os links. Os mesmos documentos ficam versionados em `bots/openapi.json` e
`bots/asyncapi.json`, gerados de `bots/specification/` com `npm run spec:bots` — é
o que o SDK consome no CI.

## Rodar

```bash
node server.js                        # porta 8080, cliente em ../client/dist
PORT=9000 node server.js              # outra porta
node --env-file=../.env server.js     # como o `pnpm start:deploy` faz
```

Sem `DATABASE_URL` o servidor roda em **modo local**: contas em memória, sem
JWT e sem cargos. Com `DATABASE_URL` (Postgres) entra no **modo publicado**:
contas, cargos, salas e chat no banco. `VERTICE_AUTH=local|servidor` força um
dos dois.

Variáveis mais usadas (a lista completa, comentada, está em `../.env.example`):

| Variável | Para quê |
| --- | --- |
| `PORT`, `HTTPS_KEY`, `HTTPS_CERT` | porta e TLS direto (sem proxy) |
| `VERTICE_CLIENT_DIR` | pasta do cliente, se não estiver ao lado |
| `ICE_SERVERS_JSON` / `TURN_URL`+`TURN_USER`+`TURN_PASSWORD` | STUN/TURN entregues ao navegador |
| `CLOUDFLARE_TURN_KEY_ID` + `CLOUDFLARE_TURN_API_TOKEN` | credenciais temporárias de TURN |
| `DATABASE_URL`, `VERTICE_JWT_SEGREDO`, `GOOGLE_CLIENT_ID` | modo publicado |
| `VERTICE_DONO`, `VERTICE_CONVIDADOS`, `VERTICE_SENHA_MINIMA` | entrada |
| `VERTICE_ACESSO_MIN`, `VERTICE_REFRESH_DIAS`, `VERTICE_CONVIDADO_HORAS` | sessões |
| `VERTICE_TROCAR_USUARIO_DIAS` | intervalo entre trocas de login (30; `0` = livre) |
| `VERTICE_CHAT_DIAS`, `VERTICE_CHAT_MAX_MB`, `VERTICE_CHAT_DADOS`, `VERTICE_CHAT_S3_*` | chat e anexos |
| `VERTICE_PING_MS`, `VERTICE_RETOMADA_MS` | batimento e tempo de retomada da vaga |
| `VERTICE_ADMIN_PORT`, `VERTICE_ADMIN_SENHA`, `VERTICE_LOG_DIAS` | painel administrativo |

## Testes

```bash
pnpm test:server    # node --test em server/**/*.test.js (unidade e integração)
pnpm test:admin     # node --test em server/admin
pnpm check          # sintaxe dos arquivos JS + tipos do cliente
```

Os testes de unidade usam SQLite em memória e portas falsas; os
`*.integration.test.js` sobem o servidor de verdade (`startVerticeServer`) com
`VERTICE_AUTH=servidor` e falam WebSocket como um cliente.

## Pacote de hospedagem

`pnpm build:server` gera `dist/vertice-server-<versão>.tar.gz` com
`server/server.js`, `server/package.json`, os módulos vivos (`chat`, `efeitos`,
`admin`, `bots`, `contas`, `config`, `salas`) e `client/dist`. No destino:

```bash
tar xzf vertice-server-<versão>.tar.gz
cd server && npm install --omit=dev && node server.js
```

## A árvore `app/` + `features/` + `infrastructure/` + `shared/` é legada

Esses diretórios (e o `index.js` daqui) são sobra de um refactor revertido e
**não são carregados por nada**: `node server.js`, o desktop e os testes usam
`server/server.js`. Eles não têm aperto de mão, salas com senha, chat nem
contas, e ficam de fora do pacote de hospedagem de propósito. Não acrescente
nada ali — o lugar de código novo é o módulo correspondente (`chat/`,
`contas/`, `salas/`, …) ou o próprio `server.js`.
