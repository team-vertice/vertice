# Vértice Temas (extensão VS Code)

Extensão + repositório local de temas do Vértice. Ela mantém uma pasta por
tema com `styles.vertice-theme`, `images/`, `sounds/` e `index.json`, um painel
na barra lateral direita com as abas **Imagens** e **Sons**, sincronização ao
vivo com o Vértice e um MCP leve embutido (stdio) para agentes de IA.

## Instalação local (desenvolvimento)

Copie ou crie um symlink da pasta `extensions/vertice-themes` para a pasta de
extensões do VS Code, por exemplo:

```bash
ln -s "$PWD/extensions/vertice-themes" \
  ~/.vscode/extensions/team-vertice.vertice-themes-1.0.0
```

Depois recarregue o VS Code. A extensão é ativada pelo link
`vscode://team-vertice.vertice-themes/open?...` clicando em **Abrir no VS Code**
no card de um tema local do Vértice, ou pelos comandos `Vértice: Novo tema`,
`Vértice: Baixar tema predefinido` e `Vértice: Duplicar tema local`.

Configurações:

- `vertice.themesRepoPath` (padrão `~/VerticeThemes`): repositório de temas.
  Se existir uma pasta antiga `~/VerticeTemas`, ela é renomeada automaticamente
  na primeira ativação da extensão.
- `vertice.serverUrl` (padrão `http://127.0.0.1:8096`): endereço local da
  ponte de temas hospedada pelo processo principal do app desktop Vértice
  (Electron). O app escolhe uma porta livre entre 8096 e 8105 e a extensão
  procura nessa faixa. A edição local não depende do servidor Vértice.

## Estrutura

```text
vertice-themes/
  .vscode/settings.json      # associa *.vertice-theme -> css
  .vscode/mcp.json           # MCP embutido na extensão (gerado)
  .vertice-editor/           # estado interno (defaults, buffer, marcador MCP)
  <slug>-<id>/
    styles.vertice-theme
    images/
    sounds/                  # 10 slots: join, move, leave, micOn, ...
    index.json
```

O painel abre na Secondary Sidebar (barra lateral direita). O watcher mantém
`index.json` em dia: novas imagens entram no próximo índice, renomear preserva
índice/`assetId`, remover reindexa e reescreve `url([n])` no CSS (`none` quando
removida). Na aba **Imagens**, o botão **Converter Base64 em imagens** extrai
cada `data:image/...;base64` do CSS para um arquivo em `images/`, atualiza
`index.json` e troca a referência por `url([n])`. Sons: MP3, OGG, WAV, WebM ou M4A até 2 MB por slot; dois arquivos
para o mesmo slot geram erro. Imagens: PNG, JPEG, WebP, AVIF ou GIF até 30 MB.

## Autocomplete no CSS

Em `styles.vertice-theme` a extensão contribui com um provedor de autocomplete
para o CSS do app: classes (`.sidebar`, `.panel`, ...), custom properties
(`--lime`, `--theme-*`, `var(--...)`), `url([n])` com as imagens indexadas do
tema, snippets de `@keyframes vt-theme-*`/`@media`/`@supports` e nomes de
animações. O catálogo fica em `lib/css-reference.json` e é gerado a partir dos
CSS do app com `pnpm generate:theme-css`.

## Sincronização

- Edição manual em `styles.vertice-theme`: prévia ao vivo com debounce +
  diagnostics de CSS inválido (chaves/parênteses/strings/comentários,
  seletores, declarações, valores, `@keyframes`, `@media` e `@supports`);
  **Ctrl+S/Cmd+S** salva no Vértice. Fechar sem salvar descarta o draft.
- Mudanças em `images/`, `sounds/` e no painel atualizam `index.json` e a
  prévia; confirme com Ctrl+S ou pelo botão **Salvar**.
- **Novo tema**, **Baixar predefinido** (apenas catálogo interno do app e
  variantes) e **Duplicar local** aplicam e salvam na hora.
- MCP: alterações válidas são gravadas atomicamente, incrementam a revisão e
  são aplicadas/salvas imediatamente; conflitos de revisão ou de buffer sujo
  são recusados.

## MCP

O repositório recebe `.vscode/mcp.json` apontando para `mcp/server.js` dentro
da extensão (stdio, sem CLI separado). Ferramentas:

`vertice_list_themes`, `vertice_read_theme`, `vertice_validate_theme`,
`vertice_update_css`, `vertice_add_image`, `vertice_remove_image`,
`vertice_set_sound`, `vertice_reset_sound`, `vertice_open_theme`.
