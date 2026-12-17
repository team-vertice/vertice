# Instruções do projeto

## Publicar uma release

O repositório de código é privado (`team-vertice/vertice`). Os instaladores, o
`info-release.yml` e o feed de atualização ficam no repositório público
`team-vertice/vertice-releases`.

### 1. Preparar a versão

1. Trabalhe a partir de `main` limpa e atualizada.
2. Atualize a versão **nos dois arquivos juntos**:
   - `package.json` (raiz)
   - `server/package.json`
   - Exemplo: `2.14.3` → `2.15.0` nos dois.
   - O `package.json` da raiz é lido pelo cliente, pelo Electron e pelo
     servidor em desenvolvimento. O `server/package.json` é o que vai no
     pacote de hospedagem (`vertice-server-<versão>.tar.gz`), onde a raiz não
     existe. Se ficarem diferentes, o servidor anuncia uma versão errada.
   - `minimumVersion` em ambos só deve subir quando houver quebra de
     compatibilidade com clientes antigos.
   - `shared/version.js` (`PROTOCOL`) só muda quando o protocolo quebrar.
3. Atualize `info-release.yml` na raiz do repositório com as novidades em
   **linguagem humana** (o texto que aparece no modal "O que há de novo"):
   - `version` precisa ser igual à versão do `package.json`, sem o `v`.
   - Listas `pt:`, `en:` e `es:`; uma frase por linha começando com `- `.
   - Fale do benefício para quem usa o app; **não** use texto técnico de commit,
     nomes de arquivos, refatoração, testes ou CI.
   - esse arquivo versionado é o fallback: no CI o release workflow tenta
     gerá-lo automaticamente a partir dos commits com o OpenCode; se o OpenCode
     falhar ou o resultado for inválido, o arquivo do repositório é mantido.
   - Valide localmente com `pnpm check:release-info`.
   - O `fetchWhatsNew` do cliente tenta primeiro o endpoint `/api/releases`
     do servidor conectado (cache em memória do servidor, que baixa e embute o
     `info-release.yml`); se o servidor for antigo/indisponível, tenta a API
     pública do GitHub. O corpo técnico da release no GitHub **não** é exibido
     no modal.
   - Mantenha também `WHATS_NEW_RELEASES` em
     `client/src/features/whats-new/news.ts` com as notas da nova versão: é o
     fallback offline quando o servidor e o GitHub não respondem (e o modal
     sempre mostra a versão instalada, mesmo sem notas embutidas).

### 2. Validar

```bash
pnpm check
pnpm check:release-info
pnpm test          # unit + desktop + server + admin + e2e
```

Se o ambiente local não tiver display/áudio para o e2e, rode pelo menos:

```bash
pnpm check
pnpm check:release-info
pnpm test:unit
pnpm test:desktop
pnpm test:server
pnpm test:admin
```

Corrija qualquer falha antes de criar a tag.

### 3. Criar a tag e publicar pelo CI

A tag precisa ser exatamente `v` + versão do `package.json` da raiz (o workflow
`release.yml` valida isso):

```bash
git add package.json server/package.json info-release.yml
git commit -m "release: vX.Y.Z"
git push origin main
git tag vX.Y.Z
git push origin vX.Y.Z
```

O push da tag dispara `.github/workflows/main.yml`:

1. `ci.yml` — `pnpm check`, build do cliente, `pnpm check:bundle` e suíte completa.
2. `build-linux.yml` — gera `.deb` e `.AppImage` x64/arm64, blockmaps e
   `latest-linux*.yml`.
3. `build-windows.yml` — gera `Vertice-Setup-X.Y.Z.exe`, `.exe.blockmap` e
   `latest.yml` (roda em Windows).
4. `release.yml` — publica/atualiza a release em `team-vertice/vertice-releases`
   com `--latest`.

No job `release.yml`, o CI:

- faz checkout com histórico completo (`fetch-depth: 0`);
- coleta os commits desde a tag anterior (`git log --no-merges`);
- instala o CLI `@opencode/cli`;
- executa `scripts/generate-release-info.sh vX.Y.Z`, que usa
  `opencode run --standalone --auto --model "$OPENCODE_MODEL"` para escrever
  `info-release.yml` em pt/en/es com base nos commits;
- valida com `scripts/check-release-info.mjs "$GITHUB_REF_NAME"`; se o OpenCode
  falhar ou gerar algo inválido, restaura o `info-release.yml` do repositório;
- anexa `info-release.yml` junto com os pacotes Linux e o instalador Windows.

Segredos e variáveis do job (environment `vertice`):

- `GH_TOKEN` — fine-grained PAT com **Contents: read/write** apenas em
  `team-vertice/vertice-releases`.
- `AI_TOKEN` — token usado pelo OpenCode; o workflow o injeta como
  `OPENCODE_API_KEY`. Já configurado no environment `vertice`.
- `OPENCODE_MODEL` (opcional, variable de repositório/environment) — modelo do
  OpenCode; padrão `opencode/deepseek-v4.1-flash-free`. Para usar outro modelo
  permitido pelo token, defina a variável.

Em paralelo, `.github/workflows/docker.yml` roda para tags `v*` e publica a
imagem do servidor em `ghcr.io/team-vertice/vertice-server` com a tag
semver (`X.Y.Z`) e `latest`. Também pode ser disparado manualmente
(`workflow_dispatch`) com um input opcional `version`.

Acompanhar e conferir:

```bash
gh run list --workflow=main.yml --limit 5
gh run watch
gh release view vX.Y.Z --repo team-vertice/vertice-releases
```

### 4. Artefatos publicados manualmente

O workflow publica automaticamente os pacotes Linux, o instalador Windows e o
`info-release.yml`. Ainda não são gerados pelo CI e devem ser anexados
manualmente à mesma release em `team-vertice/vertice-releases`:

**Servidor (hospedagem):**

```bash
pnpm build:server
# gera dist/vertice-server-X.Y.Z.tar.gz (roda build:client antes)
```

Teste o tarball num diretório limpo (extraia, rode `npm install --omit=dev` e
suba; confira o handshake/versão) e envie:

```bash
gh release upload vX.Y.Z dist/vertice-server-X.Y.Z.tar.gz \
  --repo team-vertice/vertice-releases --clobber
```

**Android (APK):**

Requer JDK 21+ e Android SDK. O build usa `VITE_SERVIDOR` (padrão
`https://vertice.devcesar.com`; ajuste se necessário):

```bash
VITE_SERVIDOR=https://seu-servidor.exemplo pnpm build:android
# saída: android/app/build/outputs/apk/debug/app-debug.apk
cp android/app/build/outputs/apk/debug/app-debug.apk \
  dist/Vertice-X.Y.Z-android-debug.apk
gh release upload vX.Y.Z dist/Vertice-X.Y.Z-android-debug.apk \
  --repo team-vertice/vertice-releases --clobber
```

**Docker local (opcional):**

```bash
pnpm build:docker
# ou: docker build -t vertice-server .
```

O CI já publica a imagem no GHCR; só use o build local para testar.

### 5. Notas da release / modal "O que há de novo"

O modal lê o asset `info-release.yml` da release em
`team-vertice/vertice-releases`, não o corpo técnico da release. O caminho
normal é `GET /api/releases` no próprio servidor Vértice (cache com TTL e
`VERTICE_GITHUB_TOKEN` opcional); o cliente só usa o GitHub diretamente como
fallback:

```text
GET /api/releases
https://api.github.com/repos/team-vertice/vertice-releases/releases?per_page=20
```

- O asset `info-release.yml` é gerado pelo CI a partir dos commits (OpenCode)
  ou, em falha/ausência de token, é o arquivo versionado no repositório.
- O modal exibe as notas da versão instalada e as releases anteriores abaixo.
  Releases antigas sem `info-release.yml` aparecem só com versão/data e sem
  notas técnicas.
- A abertura automática acontece **somente quando muda o major ou o minor**
  (`x` ou `y` de `x.y.z`). Atualizações patch (`z`) não abrem o modal sozinhas;
  o usuário ainda pode abri-lo pelo ícone de jornal.
- Se a release precisar ser corrigida sem rodar o CI novamente, edite
  `info-release.yml` e suba com:
  `gh release upload vX.Y.Z info-release.yml --repo team-vertice/vertice-releases --clobber`
- O fallback offline do cliente fica em `WHATS_NEW_RELEASES` em
  `client/src/features/whats-new/news.ts`; inclua uma entrada para cada nova
  versão publicada.
- No painel admin, a aba **Servidor** mostra disponibilidade de atualização
  pelo `/v1/check` do Watchtower ou, em fallback, comparação da versão
  instalada com a última release; o botão aciona `/v1/update` no Watchtower.
- O corpo da release no GitHub pode continuar técnico; o workflow `release.yml`
  o define como `Vértice vX.Y.Z` e o modal não o usa.

### 6. Conferência final

- [ ] `package.json` e `server/package.json` com a mesma versão `X.Y.Z`.
- [ ] `info-release.yml` com `version: X.Y.Z` e textos humanos em pt/en/es.
- [ ] Tag `vX.Y.Z` enviada e workflow `main.yml` verde.
- [ ] Release `vX.Y.Z` em `team-vertice/vertice-releases` está `latest`.
- [ ] Assets Linux (AppImage/deb x64+arm64 e `latest-linux*.yml`), Windows
      (`Setup.exe` + blockmap + `latest.yml`), `info-release.yml`, servidor
      `.tar.gz` e APK presentes.
- [ ] Modal "O que há de novo" exibindo o `info-release.yml` da versão.
- [ ] Imagem `ghcr.io/team-vertice/vertice-server:X.Y.Z` e `:latest` publicadas.
- [ ] Tarball do servidor testado extraído; handshake confirma a versão.
- [ ] `vertice-server` não contém código-fonte do desktop nem testes.

Para corrigir um asset sem mudar a versão, use `gh release upload ... --clobber`
e confira o arquivo baixado. Evite mover uma tag já publicada; se a correção
mudar o código, prefira uma nova versão patch.
