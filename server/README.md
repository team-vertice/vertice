# Vértice Server — estrutura por features

Esta versão separa o servidor original por responsabilidades, seguindo uma organização inspirada no Bulletproof React, mas sem introduzir camadas desnecessárias.

## Estrutura

- `app/` — composição e inicialização do servidor
- `config/` — configuração de porta, cliente e ICE/TURN
- `features/auth/` — autenticação e convidados
- `features/rooms/` — salas e membros
- `features/presence/` — estado de presença
- `features/signaling/` — sinalização WebRTC
- `contas/` — contas, JWT, Google, convidados e cargos (modo publicado)
- `infrastructure/http/` — servidor HTTP e arquivos estáticos
- `infrastructure/websocket/` — conexões e mensagens WebSocket
- `shared/` — utilitários sem regra de negócio

> O entrypoint em uso é `server/server.js`. A árvore `server/app/` +
> `server/features/` é legada e não é carregada por `npm start`, pelo desktop nem
> pelos testes. Os módulos vivos seguem o padrão de `server/chat/`,
> `server/efeitos/` e `server/contas/` (ligados por portas no `server.js`).

## Layout esperado

A pasta do servidor deve continuar sendo irmã da pasta `client/`:

```text
project/
├── client/
└── server/
    ├── app/
    ├── config/
    ├── features/
    ├── infrastructure/
    ├── shared/
    └── index.js
```

O caminho padrão do cliente continua equivalente ao `../client/` usado pelo `server.js` original.

## Variáveis de ambiente

As mesmas variáveis continuam sendo suportadas:

- `PORT`
- `VERTICE_CLIENT_DIR`
- `VERTICE_CHAT_*` (ver `.env.example`)
- `VERTICE_AUTH`, `VERTICE_JWT_SEGREDO`, `GOOGLE_CLIENT_ID`
- `VERTICE_DONO`, `VERTICE_CONVIDADOS`, `VERTICE_SENHA_MINIMA`
- `VERTICE_ACESSO_MIN`, `VERTICE_REFRESH_DIAS`, `VERTICE_CONVIDADO_HORAS`
- `ICE_SERVERS_JSON`
- `TURN_URL`
- `TURN_USER`
- `TURN_PASSWORD`
- `HTTPS_KEY`
- `HTTPS_CERT`

## Compatibilidade

O entrypoint exporta:

```js
import {
  createVerticeServer,
  startVerticeServer,
} from "./index.js";
```

A lógica de autenticação, salas, presença, WebRTC signaling, HTTP estático, ICE/TURN, HTTPS e fallback de porta foi mantida.
