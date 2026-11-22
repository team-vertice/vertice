# Correção da atualização no Windows

Este documento explica o erro que impedia atualizar o Vértice 2.8.7 no Windows,
a causa raiz e as correções aplicadas no projeto.

## Sintoma

Ao executar o instalador por cima da versão já instalada, o instalador abria a
seguinte mensagem e abortava:

```text
Falha ao desinstalar os arquivos do aplicativo antigo.
Por favor, tente iniciar o instalador novamente.: 2
```

O `: 2` é o código de saída do **desinstalador da versão antiga**. O instalador
novo chama esse desinstalador antes de copiar os arquivos; como ele falha, a
atualização não continua.

## Causa raiz

A versão 2.8.7 incluía o pacote `@capacitor/android` inteiro dentro de
`app.asar.unpacked`. Esse pacote contém um template Android com caminhos muito
profundos, chegando a **252 caracteres**:

```text
C:\Users\<usuario>\AppData\Local\Programs\Vertice\resources\app.asar.unpacked\node_modules\@capacitor\android\capacitor\...
```

O desinstalador do electron-builder não apaga os arquivos diretamente: ele
**move** cada arquivo para uma pasta temporária antes de removê-la:

```text
%TEMP%\nsXXXX.tmp\old-install\...
```

Esse destino acrescenta cerca de 13 caracteres ao caminho. Os 252 caracteres
passam de **260**, o `MAX_PATH` do Windows. O `Rename` falha, o desinstalador
aborta com código `2` e o instalador mostra a mensagem acima.

### Por que o `vertice-cleanup.ps1` não detectava

O script de limpeza testa se cada arquivo pode ser renomeado **no mesmo
diretório**:

```text
arquivo.exe -> arquivo.exe.vtl
```

Isso acrescenta apenas 4 caracteres e ainda cabe nos 260. O problema só aparece
quando o destino é a pasta `old-install` do `%TEMP%`, que acrescenta mais
caracteres. Por isso o log dizia “no locked files” e o desinstalador falhava
depois.

## Correções aplicadas

### 1. `@capacitor` fora do pacote desktop

`electron-builder.yml` passou a excluir o pacote mobile do instalador desktop:

```yaml
- "!**/node_modules/@capacitor/**/*"
```

O app desktop nunca carrega esses arquivos; eles só são usados no build Android.
Além de eliminar os caminhos longos, o instalador ficou menor.

### 2. Remoção da pasta antiga antes do desinstalador

`build/installer.nsh` ganhou a macro `RemoveLegacyCapacitor`, executada dentro de
`VpnStopProcesses` **depois de fechar o app** e **antes do desinstalador
antigo**:

```nsis
!macro RemoveLegacyCapacitor
  ${If} ${FileExists} "$INSTDIR\resources\app.asar.unpacked\node_modules\@capacitor\*.*"
    RMDir /r "$INSTDIR\resources\app.asar.unpacked\node_modules\@capacitor"
  ${EndIf}
!macroend
```

Assim, quem ainda está na 2.8.7 consegue atualizar para o build corrigido: o
instalador novo apaga a pasta problemática antes de chamar o desinstalador
antigo, que deixa de encontrar os caminhos longos.

### 3. Endereço do servidor preservado nas atualizações

O instalador apagava `resources\app-config.json` em atualização silenciosa. Sem
esse arquivo, o app voltava para o servidor embutido (`localhost:8080`) e o feed
de atualização passava a não ter releases.

Agora:

- `customInit` faz backup do `app-config.json` antes do desinstalador antigo.
- `customInstall` restaura o backup quando a execução é uma atualização
  (`${isUpdated}`).
- `customUnInstall` não apaga mais o arquivo quando `${isUpdated}` é verdadeiro.

### 4. Feed de atualização usa o servidor configurado

`desktop/electron-main.js` passou a calcular o feed assim:

```js
const feed = servidorConfigurado() ?? appUrl;
```

Se existe um servidor configurado, o updater consulta `<servidor>/updates`
mesmo quando o app caiu temporariamente no servidor local. Antes, o fallback
local fazia o app consultar `http://localhost:8080/updates` e reportar “sem
feed”.

### 5. `.blockmap` realmente utilizado

O painel admin já aceitava `.blockmap` e o servidor já sabia servir
`/baixar/<id>/<arquivo>.blockmap`, mas o `latest.yml` nunca incluía
`blockMapSize`. Resultado: o electron-updater sempre baixava o `.exe` inteiro e
ignorava o blockmap.

`server/updates.js` agora:

- associa o `.blockmap` ao `.exe` de mesmo nome e versão;
- emite `blockMapSize` no `latest.yml`.

O `.blockmap` continua opcional: sem ele, a atualização baixa o `.exe` completo
e funciona normalmente.

### 6. Caminho do NSIS no Windows

Ao compilar no Windows, o NSIS não resolveu o caminho misturado:

```nsis
${BUILD_RESOURCES_DIR}/vertice-cleanup.ps1
```

O erro era:

```text
File: "...\build/vertice-cleanup.ps1" -> no files found.
```

Foi trocado por:

```nsis
${BUILD_RESOURCES_DIR}\vertice-cleanup.ps1
```

## Validação

Build feito com Node.js 22.23.5, pnpm 10.34.9, Electron 38.8.6 e
electron-builder 26.15.3.

| Teste | Resultado |
| --- | --- |
| Instalador com pasta `@capacitor` artificial de 255 caracteres | `exit 0` em 17,8 s; pasta removida |
| Atualização com `--updated /S` e `app-config.json` existente | `exit 0` em 19,2 s; arquivo preservado |
| `@capacitor` no `app.asar.unpacked` | 0 arquivos |
| Maior caminho no pacote | 142 caracteres |
| Módulos nativos desempacotados | somente `uiohook-napi` |

Instalador gerado:

```text
dist\Vertice-Setup-2.8.7.exe
Tamanho: 128.762.415 bytes
SHA-256: 113F1C6D866E50AF0213C5D22CDD62D82DB8107DC188A7B346D9304388755BC3
```

O instalador não é assinado digitalmente; o SmartScreen do Windows pode exibir
aviso.

## Como atualizar uma máquina ainda na 2.8.7 quebrada

O instalador novo já remove a pasta problemática sozinho. Se for necessário usar
o instalador antigo, uma das alternativas é remover a pasta antes:

```powershell
Remove-Item "$env:LOCALAPPDATA\Programs\Vertice\resources\app.asar.unpacked\node_modules\@capacitor" -Recurse -Force
```

Outra alternativa é rodar o instalador antigo com um `TEMP` curto:

```powershell
New-Item -ItemType Directory -Force "$env:USERPROFILE\Vt" | Out-Null
$env:TEMP="$env:USERPROFILE\Vt"
$env:TMP="$env:USERPROFILE\Vt"
& "C:\caminho\Vertice-Setup-2.8.7.exe"
```

## Como gerar o instalador

```bash
pnpm install
pnpm build:client
pnpm build:windows -- --publish never
```

O resultado fica em `dist\Vertice-Setup-<versao>.exe` e
`dist\Vertice-Setup-<versao>.exe.blockmap`.

O build com `--publish never` não gera `latest.yml`. Ao usar o painel admin,
basta enviar o `.exe` e o `.blockmap`; o painel gera o `latest.yml`.

## Auto-update e versão

O build gerado continua sendo **2.8.7**. Ele serve para instalação manual e para
substituir o instalador quebrado, mas clientes que já estão na 2.8.7 **não**
recebem essa versão como atualização automática, porque a versão é a mesma.

Para o auto-update:

1. Suba a versão do app em `package.json` (por exemplo, para `2.8.8`).
2. Gere um novo `build:windows`.
3. Envie o novo `.exe` e o `.blockmap` no painel admin, com a mesma versão.
4. Garanta que o servidor público esteja com o `server/updates.js` atualizado
   para anunciar `blockMapSize`.

## Arquivos alterados

```text
electron-builder.yml
build/installer.nsh
desktop/electron-main.js
server/updates.js
server/updates.test.js
```

As correções de código foram publicadas no commit `70963bc`.
