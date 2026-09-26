# Vertice Client — Feature Architecture

Estrutura reorganizada a partir do `app.js` original, mantendo o comportamento e a API interna do app vanilla.

```text
.
├── app/
│   ├── create-app.js
│   └── start-app.js
├── config/
│   ├── quality.js
│   └── server.js
├── features/
│   ├── auth/
│   │   └── auth.service.js
│   ├── audio/
│   │   └── audio.service.js
│   ├── presence/
│   │   ├── presence.service.js
│   │   └── ...
│   ├── rooms/
│   │   └── room.service.js
│   ├── rtc/
│   │   └── peer.service.js
│   ├── screen/
│   │   └── screen.service.js
│   ├── ui/
│   │   └── ui.service.js
│   ├── sharing/
│   │   └── share-picker.service.js
│   └── signaling/
│       └── signaling.service.js
├── infrastructure/
│   ├── desktop/
│   │   └── bridge.js
│   └── websocket/
│       └── socket.js
├── shared/
│   ├── state/
│   │   └── app-state.js
│   └── utils/
│       └── text.js
├── index.js
└── README.md
```

## Como usar

Se o HTML atualmente usa `app.js`, aponte o script para:

```html
<script type="module" src="./index.js"></script>
```

O `start-app.js` concentra apenas a composição dos eventos da interface e o bootstrap. As regras ficam nas features.

### Princípio

- `features/`: regras de negócio/domínio.
- `infrastructure/`: APIs externas ao domínio (WebSocket/Electron).
- `config/`: configuração técnica.
- `shared/`: contexto e utilidades realmente compartilhados.
- `app/`: composição e inicialização.
