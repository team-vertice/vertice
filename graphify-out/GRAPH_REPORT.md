# Graph Report - discord2  (2026-10-17)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 1405 nodes · 3005 edges · 116 communities (68 shown, 48 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 59 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `a1c88eb9`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- Community 0
- Community 1
- Community 2
- Community 3
- Community 4
- Community 5
- Community 6
- Community 7
- Community 8
- Community 9
- Community 10
- Community 11
- Community 12
- Community 13
- Community 14
- Community 15
- Community 16
- Community 17
- Community 18
- Community 19
- Community 20
- Community 21
- Community 22
- Community 23
- Community 24
- Community 25
- Community 26
- Community 27
- Community 28
- Community 29
- Community 30
- Community 31
- Community 32
- Community 33
- Community 34
- Community 35
- Community 36
- Community 37
- Community 38
- Community 39
- Community 40
- Community 41
- Community 42
- Community 43
- Community 44
- Community 45
- Community 46
- Community 47
- Community 48
- Community 49
- Community 50
- Community 51
- Community 52
- Community 53
- Community 54
- Community 55
- Community 56
- Community 57
- Community 58
- Community 59
- Community 60
- Community 61
- Community 62
- Community 63
- Community 64
- Community 65
- Community 66
- Community 67
- Community 68
- Community 69
- Community 70
- Community 71
- Community 72
- Community 73
- Community 74
- Community 75
- Community 76
- Community 77
- Community 78

## God Nodes (most connected - your core abstractions)
1. `vitest` - 46 edges
2. `scripts` - 45 edges
3. `useChamada` - 36 edges
4. `react` - 34 edges
5. `App()` - 32 edges
6. `useChat` - 27 edges
7. `useAudio` - 23 edges
8. `@testing-library/react` - 21 edges
9. `obterContexto()` - 20 edges
10. `PainelDeAudio()` - 19 edges

## Surprising Connections (you probably didn't know these)
- `png()` --calls--> `desenharIcone()`  [EXTRACTED]
  scripts/gerar-icones.mjs → desktop/icone.js
- `App()` --indirect_call--> `enderecoHttpDoServidor()`  [INFERRED]
  client/src/app/App.tsx → client/src/lib/signaling/cliente.ts
- `ItemDoChat()` --indirect_call--> `idDoYoutube()`  [INFERRED]
  client/src/features/chat/ItemDoChat.tsx → client/src/lib/chat/links.ts
- `resolveServer()` --calls--> `startVerticeServer()`  [EXTRACTED]
  desktop/electron-main.js → server/server.js
- `ClienteDeSinalizacao` --references--> `MensagemDoCliente`  [EXTRACTED]
  client/src/lib/signaling/cliente.ts → client/src/types/signaling.ts

## Import Cycles
- None detected.

## Communities (116 total, 48 thin omitted)

### Community 0 - "Community 0"
Cohesion: 0.05
Nodes (61): criarAdmin(), aoVivo(), atender(), enviar(), HOSTS_LOCAIS, igual(), json(), nomeDoHost() (+53 more)

### Community 1 - "Community 1"
Cohesion: 0.06
Nodes (42): AUDIO, CONEXAO, PADROES, PROTOCOLO, VERSAO, trocas, turn, iguais() (+34 more)

### Community 2 - "Community 2"
Cohesion: 0.07
Nodes (38): ARMAZENAMENTO, ACOES, ConfiguracaoDeAtalhos(), ConfiguracaoDoServidor(), EntradaModal(), Props, useAtalhosDeTeclado(), AcaoDeAtalho (+30 more)

### Community 3 - "Community 3"
Cohesion: 0.11
Nodes (32): createVerticeServer(), startVerticeServer(), fallbackIceServers, generateCloudflareTurnCredentials(), getIceServers(), clientRoot, defaultPort, handleAuthMessage() (+24 more)

### Community 4 - "Community 4"
Cohesion: 0.04
Nodes (46): author, email, name, dependencies, highlight.js, kysely, minio, pg (+38 more)

### Community 5 - "Community 5"
Cohesion: 0.04
Nodes (45): scripts, build, build:client, build:dir, build:docker, build:linux, build:process-loopback, build:server (+37 more)

### Community 6 - "Community 6"
Cohesion: 0.09
Nodes (10): ActivationHandler, AudioClientActivationParams, Blob, IActivateAudioInterfaceAsyncOperation, IActivateAudioInterfaceCompletionHandler, IAgileObject, ProcessLoopback, ProcessLoopbackParams (+2 more)

### Community 7 - "Community 7"
Cohesion: 0.11
Nodes (27): aplicarVolume(), chave(), conectarAudioRemoto(), definirVolumeGeral(), liberarReproducao(), removerParticipante(), alternarSoSom(), aplicarVolumesDe() (+19 more)

### Community 8 - "Community 8"
Cohesion: 0.10
Nodes (17): AvisoDoApp(), jaMostrado(), marcarMostrado(), Props, SISTEMA_DO_DESKTOP, links, montar(), PonteDoDesktop (+9 more)

### Community 9 - "Community 9"
Cohesion: 0.14
Nodes (25): ARQUIVOS, cache, cacheDeSons(), carregar(), soundsName, contexto, tocarAviso(), obterContexto() (+17 more)

### Community 10 - "Community 10"
Cohesion: 0.12
Nodes (28): createSystemAudioCapture(), unsupportedAudio, canExcludeSelf(), canTeeStreams(), espelhadosNaSessao, ignoradosNaSessao, isAvailable(), isOwnProcess() (+20 more)

### Community 11 - "Community 11"
Cohesion: 0.10
Nodes (13): criarArmazenamentoS3(), cliente(), criarAssinador(), abrirBanco(), adaptarNodeSqlite(), dialetoPostgres(), dialetoSqlite(), abertos (+5 more)

### Community 12 - "Community 12"
Cohesion: 0.16
Nodes (20): caminhos, Icone(), Nome, Props, BotaoDoChat(), doisDigitos(), Fixados(), GavetaDoChat() (+12 more)

### Community 13 - "Community 13"
Cohesion: 0.11
Nodes (19): CartaoDePrevia(), AUDIO, IMAGEM, VIDEO, AbaDoChat, EstadoDoChat, Historico, juntar() (+11 more)

### Community 14 - "Community 14"
Cohesion: 0.14
Nodes (25): atalhoGlobalValido(), ACOES_DE_ATALHO, arquivoDeConfigDoUsuario(), arquivosDeConfig(), atalhosRegistrados, cachedSources, currentDir, explicarFalha() (+17 more)

### Community 15 - "Community 15"
Cohesion: 0.14
Nodes (15): VIDEO, SaidaDeParticipante, OpcoesDosPares, Par, TracksLocais, ajustar(), aplicarQualidadeDeEnvio(), bandaMaxima() (+7 more)

### Community 16 - "Community 16"
Cohesion: 0.16
Nodes (20): descreverSensibilidade(), escolhaVisivel(), PainelDeAudio(), Props, SeletorDeDispositivo(), APELIDOS, Dispositivo, Dispositivos (+12 more)

### Community 17 - "Community 17"
Cohesion: 0.10
Nodes (16): compilador, compiladores, projectRoot, arquivo, destino, projectRoot, alvo, projectRoot (+8 more)

### Community 18 - "Community 18"
Cohesion: 0.11
Nodes (13): { version }, { contextBridge, ipcRenderer }, { contextBridge, ipcRenderer }, currentDir, electron, @vitejs/plugin-react, { app, BrowserWindow, session }, { join } (+5 more)

### Community 19 - "Community 19"
Cohesion: 0.25
Nodes (14): App(), useClassesDoCorpo(), AvisoDeIncompatibilidade(), Props, Topo(), BarraDeTitulo(), GlifoDeJanela(), BarraLateral() (+6 more)

### Community 20 - "Community 20"
Cohesion: 0.17
Nodes (13): Props, EmbedDoYoutube(), Anexo(), Midia(), tipoDeMidia(), grafo, Player(), useSaidaEscolhida() (+5 more)

### Community 21 - "Community 21"
Cohesion: 0.16
Nodes (10): Aviso(), Props, Modal(), Props, sala, CriarSalaModal(), Props, criarSala() (+2 more)

### Community 22 - "Community 22"
Cohesion: 0.15
Nodes (16): catalogoEmArquivo(), compararVersoes(), criarInstaladores(), ErroDeInstalador, invalido(), limparNome(), ORDEM, partes() (+8 more)

### Community 23 - "Community 23"
Cohesion: 0.10
Nodes (19): dependencies, kysely, minio, pg, ws, description, engines, node (+11 more)

### Community 24 - "Community 24"
Cohesion: 0.17
Nodes (14): apagar(), CanalDoChat, carregarMaisAntigas(), fixar(), Ligacao, ligarChat(), pedirHistorico(), sala (+6 more)

### Community 25 - "Community 25"
Cohesion: 0.15
Nodes (10): COD, abertos, marca, pastas, subir(), criarRegistro(), descarregar(), registrar() (+2 more)

### Community 26 - "Community 26"
Cohesion: 0.11
Nodes (17): compilerOptions, isolatedModules, jsx, lib, module, moduleResolution, noEmit, noFallthroughCasesInSwitch (+9 more)

### Community 27 - "Community 27"
Cohesion: 0.12
Nodes (11): antigo, checagens, projectRoot, servidor, vivo, app, env, limite (+3 more)

### Community 28 - "Community 28"
Cohesion: 0.20
Nodes (11): sala, bitrates, quadros, resolucoes, SeletorDeTela(), EstadoDaTransmissao, lerModo(), lerQualidade() (+3 more)

### Community 29 - "Community 29"
Cohesion: 0.21
Nodes (13): abrirMicrofone(), Compositor(), gravar(), terminar(), extensaoDe(), capturarDispositivo(), enviarArquivo(), enviarTexto() (+5 more)

### Community 30 - "Community 30"
Cohesion: 0.24
Nodes (6): MixMinus, Mensagem, Processador, Relatorio, ruido(), simular()

### Community 31 - "Community 31"
Cohesion: 0.24
Nodes (11): HOSTS_DO_YOUTUBE, idDoYoutube(), linksDoTexto(), ParteDoTexto, partesDoTexto(), blocoDeCodigoAberto(), ENFASES, interpretar() (+3 more)

### Community 33 - "Community 33"
Cohesion: 0.19
Nodes (11): ANEL, BARRAS, dentroDaBarra(), dentroDoQuadrado(), dentroDoSimbolo(), desenharIcone(), FUNDO, LIMAO (+3 more)

### Community 34 - "Community 34"
Cohesion: 0.21
Nodes (10): cores, descrever(), modos, PalcoDeVoz(), Props, Props, fluxo, VideoRemoto() (+2 more)

### Community 35 - "Community 35"
Cohesion: 0.24
Nodes (10): BlocoDeCodigo(), TextoDaMensagem(), TrechoDoTexto(), trechosDe(), colorir(), linguagemConhecida(), LINGUAGENS, Bloco (+2 more)

### Community 36 - "Community 36"
Cohesion: 0.17
Nodes (10): pessoa(), checagens, env, pessoas, processos, projectRoot, resultados, roteiro() (+2 more)

### Community 37 - "Community 37"
Cohesion: 0.18
Nodes (11): anfitriao, detector, doAnfitriao, encerrar(), env, matar(), moduloNulo, prazoDoOuvinte (+3 more)

### Community 38 - "Community 38"
Cohesion: 0.17
Nodes (12): electronBinary, env, finish(), host, hostResult, killGroup(), listener, listenerDir (+4 more)

### Community 39 - "Community 39"
Cohesion: 0.23
Nodes (7): migracoes, abrirPersistencia(), abertas, contrato(), entrada(), evento(), montar()

### Community 40 - "Community 40"
Cohesion: 0.27
Nodes (9): AlvoDoVolume, PainelDeVolume(), Props, ancora, Painel(), usePainelFlutuante(), temCanalDeTransmissao(), ajustarVolumeDoParticipante() (+1 more)

### Community 41 - "Community 41"
Cohesion: 0.27
Nodes (10): ControlesDaChamada(), Props, situacoes, abrirSeletorDeTela(), anunciarPresenca(), criarFluxoProcessLoopback(), deveIgnorarSomProprio(), iniciarTransmissao() (+2 more)

### Community 42 - "Community 42"
Cohesion: 0.27
Nodes (8): FAIXAS, MedidorDePing(), Props, EstadoDaChamada, SituacaoDaConexao, Participante, Sala, SalaResumo

### Community 43 - "Community 43"
Cohesion: 0.25
Nodes (6): PreviaLocal(), fluxo, pause, play, useJanelaEmFoco(), fluxoDaMinhaTela()

### Community 44 - "Community 44"
Cohesion: 0.18
Nodes (6): a, b, checagens, env, projectRoot, tocador

### Community 45 - "Community 45"
Cohesion: 0.24
Nodes (8): aplicarSaida(), ComSaida, conectarMidiaDoChat(), dadosDoContexto(), definirSaida(), midiasDoChat, obterVozes(), saidas

### Community 46 - "Community 46"
Cohesion: 0.22
Nodes (4): criarBandeja(), Tray, montarBandeja(), mostrarJanela()

### Community 47 - "Community 47"
Cohesion: 0.36
Nodes (4): ArquivoGrandeDemais, contrato(), fluxo(), pastas

### Community 48 - "Community 48"
Cohesion: 0.22
Nodes (8): checagens, env, host, limite, listener, matar(), projectRoot, require

### Community 49 - "Community 49"
Cohesion: 0.22
Nodes (7): checagens, dono, env, linhaDoDono, matar(), matarTudo(), projectRoot

### Community 50 - "Community 50"
Cohesion: 0.22
Nodes (8): app, env, impostor, limite, matar(), portaDoImpostor, projectRoot, servidor

### Community 51 - "Community 51"
Cohesion: 0.33
Nodes (9): CORS, criarRotasDeArquivo(), entregar(), receber(), faixaPedida(), nomeSeguro(), responder(), TIPO_PELA_EXTENSAO (+1 more)

### Community 52 - "Community 52"
Cohesion: 0.22
Nodes (3): criarServicoDeChat(), lerPrevia(), RAJADA

### Community 53 - "Community 53"
Cohesion: 0.25
Nodes (5): bordaMaisProxima(), Soltura, useArrasteDoBotao(), aoLevantar(), LadoDoChat

### Community 55 - "Community 55"
Cohesion: 0.25
Nodes (7): args, child, env, forwarded, projectRoot, require, resolveElectron()

### Community 56 - "Community 56"
Cohesion: 0.28
Nodes (6): client(), failed, login(), results, url, wait()

### Community 57 - "Community 57"
Cohesion: 0.25
Nodes (8): anfitriao, dadosDoTeste, env, matar(), ouvinte, projectRoot, relogio, require

### Community 58 - "Community 58"
Cohesion: 0.22
Nodes (5): checagens, env, falante, observador, projectRoot

### Community 59 - "Community 59"
Cohesion: 0.22
Nodes (8): checagens, env, essenciais, medidas, projectRoot, require, servidor, tamanhos

### Community 60 - "Community 60"
Cohesion: 0.22
Nodes (5): a, b, checagens, env, raiz

### Community 61 - "Community 61"
Cohesion: 0.39
Nodes (8): abrirConfiguracaoInicial(), configureSession(), createWindow(), fail(), log(), obterIconeDaJanela(), runDevHooks(), stopServer()

### Community 62 - "Community 62"
Cohesion: 0.25
Nodes (7): checagens, env, janela, linha, projectRoot, require, servidor

### Community 63 - "Community 63"
Cohesion: 0.25
Nodes (7): app, checagens, env, morreu, naoAbriram, projectRoot, r

### Community 64 - "Community 64"
Cohesion: 0.25
Nodes (5): checagens, env, falante, ouvinte, projectRoot

### Community 65 - "Community 65"
Cohesion: 0.48
Nodes (5): CaminhoDoEco, estimarCaminhoDoEco(), fft(), cena(), ruido()

### Community 66 - "Community 66"
Cohesion: 0.29
Nodes (4): app, player, projectRoot, timer

### Community 67 - "Community 67"
Cohesion: 0.40
Nodes (5): atalhoDoTeclado(), criarEscutaPassiva(), MODIFICADORES, NOME_DO_CODIGO, TECLAS

### Community 68 - "Community 68"
Cohesion: 0.33
Nodes (4): child, projectRoot, timeoutMs, timer

### Community 74 - "Community 74"
Cohesion: 0.50
Nodes (3): main, name, version

## Knowledge Gaps
- **15 isolated node(s):** `kysely`, `minio`, `pg`, `ws`, `kysely` (+10 more)
  These have ≤1 connection - possible missing edges. (Counts symbols only; 609 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **48 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `vitest` connect `Community 21` to `Community 1`, `Community 2`, `Community 4`, `Community 7`, `Community 8`, `Community 9`, `Community 12`, `Community 13`, `Community 15`, `Community 18`, `Community 19`, `Community 20`, `Community 24`, `Community 28`, `Community 29`, `Community 30`, `Community 31`, `Community 34`, `Community 35`, `Community 40`, `Community 41`, `Community 42`, `Community 43`, `Community 54`, `Community 65`?**
  _High betweenness centrality (0.317) - this node is a cross-community bridge._
- **What connects `kysely`, `minio`, `pg` to the rest of the system?**
  _15 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Community 0` be split into smaller, more focused modules?**
  _Cohesion score 0.054773082942097026 - nodes in this community are weakly interconnected._
- **Why does `electron` connect `Community 18` to `Community 33`, `Community 4`, `Community 38`, `Community 14`, `Community 55`?**
  _High betweenness centrality (0.116) - this node is a cross-community bridge._
- **Should `Community 1` be split into smaller, more focused modules?**
  _Cohesion score 0.059907834101382486 - nodes in this community are weakly interconnected._
- **Why does `react` connect `Community 20` to `Community 1`, `Community 2`, `Community 34`, `Community 35`, `Community 4`, `Community 72`, `Community 8`, `Community 42`, `Community 43`, `Community 12`, `Community 13`, `Community 40`, `Community 73`, `Community 16`, `Community 19`, `Community 21`, `Community 53`, `Community 29`?**
  _High betweenness centrality (0.054) - this node is a cross-community bridge._
- **Should `Community 2` be split into smaller, more focused modules?**
  _Cohesion score 0.07062146892655367 - nodes in this community are weakly interconnected._