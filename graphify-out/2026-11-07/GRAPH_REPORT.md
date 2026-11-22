# Graph Report - discord2  (2026-10-22)

## Corpus Check
- 309 files · ~123,472 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 1653 nodes · 3470 edges · 140 communities (86 shown, 54 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 75 edges (avg confidence: 0.83)
- Token cost: 32,600 input · 7,900 output

## Community Hubs (Navigation)
- Configuração de atalhos e ajustes
- Servidor modular (app e config)
- Scripts do package.json
- App e classes do body
- Mix-minus do áudio
- Captura WASAPI no Windows
- server.js e bootstrap
- Captura de áudio do sistema
- Config do Vite e áudio do sistema
- Ícones e cartão de prévia
- Runtime do cliente
- Processo principal do Electron
- Argumentos e lançamento do Electron
- Store e cartões do chat
- Assinatura de URLs e testes do chat
- Screen shake e efeitos
- Documentação de arquitetura
- Componentes de base (botão, modal)
- Gaveta e botão do chat
- Compositor de mensagens
- Renderização de texto e links
- Build do process-loopback
- Ícones e palco de voz
- Testes de atalhos e ícones
- Migração de efeitos para MinIO
- Aviso do app
- Sons e saídas de áudio
- Metadados do package.json
- Dependências do servidor
- Catálogo de instaladores
- Painel de áudio
- Testes do painel de áudio
- Grafo de áudio
- Configuração do TypeScript
- Teste de batimento
- Testes dos efeitos
- Gerenciador de pares WebRTC
- Controles da chamada e seletor de tela
- Ponte do desktop
- Avisos e notificações
- Bandeja do sistema
- Handlers de sala e sessão
- App e controles da chamada
- Detecção de quem fala
- Pares de vídeo e qualidade
- Efeitos e trechos de áudio
- Microfone e portão de sensibilidade
- Prévia de links e DNS
- Editor de trecho
- Configuração e sinalização
- Ações de áudio
- Teste de grupos
- Teste de transmissão surda
- DevDependencies do projeto
- Painel administrativo HTTP
- Teste de chamada
- Persistência administrativa
- CI/CD e empacotamento
- Painel de volume
- Painel de efeitos
- Proteção anti-eco
- Gravador de áudio
- Cliente de sinalização
- Camada SQL (kysely)
- Prévia local de tela
- Dependências de produção
- Teste de retorno
- Ponte IPC do desktop
- Notificações do desktop
- Teste de controles
- Teste de salas com senha
- Teste da tela de setup
- Teste de sinalização
- Arraste do botão
- Teste da marca de fala
- Teste de layout mobile
- Teste de reconexão
- Janela e configuração inicial
- Teste de varredura
- Teste de qualidade de voz
- Efeitos sonoros do cliente
- Atalhos globais
- Preloads do Electron
- Teste de áudio do sistema
- Dispositivos de mídia
- Vídeo remoto
- Saída de áudio escolhida
- Ajustes de SDP (legado)
- Smoke test
- Process-loopback no Windows
- Teste do aviso do app
- XHR falso dos testes
- Palco de vídeo
- Bandeja (Tray)
- Listener (package.json)
- Interruptor
- Slider
- Tipos do Vite
- Script de build

## God Nodes (most connected - your core abstractions)
1. `vitest` - 52 edges
2. `scripts` - 46 edges
3. `useChamada` - 39 edges
4. `react` - 36 edges
5. `useAudio` - 34 edges
6. `useChat` - 29 edges
7. `obterPonte()` - 24 edges
8. `@testing-library/react` - 24 edges
9. `App()` - 22 edges
10. `GerenciadorDePares` - 18 edges

## Surprising Connections (you probably didn't know these)
- `Prompt Caveman` --semantically_similar_to--> `Vértice`  [INFERRED] [semantically similar]
  .continue/prompts/caveman.md → README.md
- `Ponto de montagem #raiz do cliente` --semantically_similar_to--> `Cartão de notificação desktop`  [INFERRED] [semantically similar]
  client/index.html → desktop/notificacao.html
- `Cartão de notificação desktop` --conceptually_related_to--> `Vértice`  [INFERRED]
  desktop/notificacao.html → README.md
- `png()` --calls--> `desenharIcone()`  [EXTRACTED]
  scripts/gerar-icones.mjs → desktop/icone.js
- `resolveServer()` --calls--> `startVerticeServer()`  [EXTRACTED]
  desktop/electron-main.js → server/server.js

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Caminho da mídia no Vértice** — readme_sfu_mediasoup, desenvolvimento_sfu_migracao, desenvolvimento_mapa_audio, desenvolvimento_audio_sistema_linux, desenvolvimento_audio_sistema_windows [INFERRED 0.80]
- **Ciclo de testes do Vértice** — readme_testes_e2e, desenvolvimento_superficie_teste, readme_ci_releases, desenvolvimento_pendencias [EXTRACTED 0.90]
- **Pipeline de release do Vértice** — _github_workflows_main_build, _github_workflows_ci_ci, _github_workflows_build_linux_buildlinux, _github_workflows_build_windows_buildwindows, _github_workflows_release_publish [EXTRACTED 0.95]
- **Entrega do cliente no desktop** — electron_builder_empacotamento_empacotamento, electron_builder_asarunpack_asarexecao, pnpm_workspace_allowbuilds_allowbuilds, desktop_setup_html_configuracao [INFERRED 0.75]

## Communities (140 total, 54 thin omitted)

### Community 0 - "Configuração de atalhos e ajustes"
Cohesion: 0.08
Nodes (37): ACOES, ConfiguracaoDeAtalhos(), ConfiguracaoDoServidor(), EntradaModal(), Props, useAtalhosDeTeclado(), AcaoDeAtalho, ACOES_DE_ATALHO (+29 more)

### Community 1 - "Servidor modular (app e config)"
Cohesion: 0.11
Nodes (32): createVerticeServer(), startVerticeServer(), fallbackIceServers, generateCloudflareTurnCredentials(), getIceServers(), clientRoot, defaultPort, handleAuthMessage() (+24 more)

### Community 2 - "Scripts do package.json"
Cohesion: 0.04
Nodes (46): scripts, build, build:client, build:dir, build:docker, build:linux, build:process-loopback, build:server (+38 more)

### Community 3 - "App e classes do body"
Cohesion: 0.10
Nodes (28): useClassesDoCorpo(), Aviso(), Props, AvisoDeIncompatibilidade(), FAIXAS, MedidorDePing(), Props, Topo() (+20 more)

### Community 4 - "Mix-minus do áudio"
Cohesion: 0.07
Nodes (18): MixMinus, CaminhoDoEco, estimarCaminhoDoEco(), fft(), cena(), ruido(), ContextoFalso, NoFalso (+10 more)

### Community 5 - "Captura WASAPI no Windows"
Cohesion: 0.09
Nodes (10): ActivationHandler, AudioClientActivationParams, Blob, IActivateAudioInterfaceAsyncOperation, IActivateAudioInterfaceCompletionHandler, IAgileObject, ProcessLoopback, ProcessLoopbackParams (+2 more)

### Community 6 - "server.js e bootstrap"
Cohesion: 0.09
Nodes (31): abrirAdmin(), caminhoDoArquivo(), createVerticeServer(), defaultPort, defaultRooms, fallbackIceServers, getIceServers(), iniciarChat() (+23 more)

### Community 7 - "Captura de áudio do sistema"
Cohesion: 0.12
Nodes (28): createSystemAudioCapture(), unsupportedAudio, canExcludeSelf(), canTeeStreams(), espelhadosNaSessao, ignoradosNaSessao, isAvailable(), isOwnProcess() (+20 more)

### Community 8 - "Config do Vite e áudio do sistema"
Cohesion: 0.09
Nodes (19): { version }, currentDir, @vitejs/plugin-react, ws, { app, BrowserWindow, session }, { join }, { readFileSync }, app (+11 more)

### Community 9 - "Ícones e cartão de prévia"
Cohesion: 0.14
Nodes (22): caminhos, Icone(), Nome, Props, CartaoDePrevia(), EmbedDoYoutube(), Anexo(), ItemDoChat() (+14 more)

### Community 10 - "Runtime do cliente"
Cohesion: 0.12
Nodes (25): acoesDeAtencao, acoesDeAudio, acoesDeTransmissao, ajustarVolumeDoParticipante, anunciarPresenca(), aplicarVolumesDe(), atualizarTransmissoes(), avisar() (+17 more)

### Community 11 - "Processo principal do Electron"
Cohesion: 0.12
Nodes (28): ACOES_DE_ATALHO, arquivoDeConfigDoUsuario(), arquivosDeConfig(), atalhosRegistrados, avisoDaNotificacao, cachedSources, currentDir, explicarFalha() (+20 more)

### Community 12 - "Argumentos e lançamento do Electron"
Cohesion: 0.09
Nodes (23): electronArgs(), args, child, env, forwarded, projectRoot, require, resolveElectron() (+15 more)

### Community 13 - "Store e cartões do chat"
Cohesion: 0.11
Nodes (19): AbaDoChat, EstadoDoChat, Historico, juntar(), LADOS, lerPosicao(), Pendente, porCriacao() (+11 more)

### Community 14 - "Assinatura de URLs e testes do chat"
Cohesion: 0.10
Nodes (9): criarAssinador(), abertos, esvaziarPostgres(), montar(), criarChat(), criarRepositorio(), criarServicoDeChat(), lerPrevia() (+1 more)

### Community 15 - "Screen shake e efeitos"
Cohesion: 0.12
Nodes (18): ActiveShake, createScreenShake(), playSound(), shake(), stop(), defaults, ScreenShakeController, ScreenShakeOptions (+10 more)

### Community 16 - "Documentação de arquitetura"
Cohesion: 0.11
Nodes (21): Prompt Caveman, Ponto de montagem #raiz do cliente, Armadilhas aprendidas na marra, Áudio do sistema por exclusão na origem (pw-link), WASAPI process-loopback (Windows), Mapa do áudio (grafo, microfone, proteção), Pendências conhecidas, Aperto de mão do protocolo (+13 more)

### Community 17 - "Componentes de base (botão, modal)"
Cohesion: 0.14
Nodes (10): Aparencia, Props, Modal(), Props, Props, CriarSalaModal(), Props, SenhaDaSalaModal() (+2 more)

### Community 18 - "Gaveta e botão do chat"
Cohesion: 0.19
Nodes (15): BotaoDoChat(), doisDigitos(), Fixados(), GavetaDoChat(), Mensagens(), nomeDoColado(), Pendentes(), abrirCom() (+7 more)

### Community 19 - "Compositor de mensagens"
Cohesion: 0.17
Nodes (18): Compositor(), gravar(), terminar(), extensaoDe(), abrirMicrofone(), CanalDoChat, carregarMaisAntigas(), deixarDeEspiar() (+10 more)

### Community 20 - "Renderização de texto e links"
Cohesion: 0.15
Nodes (18): BlocoDeCodigo(), TextoDaMensagem(), TrechoDoTexto(), trechosDe(), colorir(), HOSTS_DO_YOUTUBE, idDoYoutube(), linksDoTexto() (+10 more)

### Community 21 - "Build do process-loopback"
Cohesion: 0.10
Nodes (16): compilador, compiladores, projectRoot, arquivo, destino, projectRoot, alvo, projectRoot (+8 more)

### Community 22 - "Ícones e palco de voz"
Cohesion: 0.15
Nodes (16): MicIcon(), MicIconProps, cores, descrever(), EfeitoNoCard(), modos, PalcoDeVoz(), Props (+8 more)

### Community 23 - "Testes de atalhos e ícones"
Cohesion: 0.14
Nodes (10): COD, abertos, marca, pastas, subir(), criarRegistro(), descarregar(), registrar() (+2 more)

### Community 24 - "Migração de efeitos para MinIO"
Cohesion: 0.16
Nodes (15): simular, ArquivoGrandeDemais, criarArmazenamentoS3(), contrato(), fluxo(), pastas, CORS, criarRotasDeArquivo() (+7 more)

### Community 25 - "Aviso do app"
Cohesion: 0.19
Nodes (15): AvisoDoApp(), jaMostrado(), marcarMostrado(), Props, SISTEMA_DO_DESKTOP, buscarDownloads(), DownloadsDoServidor, escolhaInicial() (+7 more)

### Community 26 - "Sons e saídas de áudio"
Cohesion: 0.15
Nodes (9): cacheDeSons(), obterVozes(), saidasDeReproducao(), ganhoDoPortao(), RelatorioDoCancelador, raiz, expor(), ui (+1 more)

### Community 27 - "Metadados do package.json"
Cohesion: 0.10
Nodes (19): author, email, name, description, desktopName, homepage, main, name (+11 more)

### Community 28 - "Dependências do servidor"
Cohesion: 0.10
Nodes (19): dependencies, kysely, minio, pg, ws, description, engines, node (+11 more)

### Community 29 - "Catálogo de instaladores"
Cohesion: 0.16
Nodes (14): catalogoEmArquivo(), compararVersoes(), criarInstaladores(), ErroDeInstalador, invalido(), limparNome(), ORDEM, partes() (+6 more)

### Community 30 - "Painel de áudio"
Cohesion: 0.20
Nodes (15): descreverSensibilidade(), escolhaVisivel(), PainelDeAudio(), Props, SeletorDeDispositivo(), useNivelDoMicrofone(), ajustarGanhoDoMicrofone, ajustarSensibilidade (+7 more)

### Community 31 - "Testes do painel de áudio"
Cohesion: 0.21
Nodes (13): trocas, turn, ConfiguracaoDeNotificacoes(), EstadoDoAudio, guardar(), guardarOuApagar(), lerJson(), lerNumero() (+5 more)

### Community 32 - "Grafo de áudio"
Cohesion: 0.15
Nodes (15): aplicarSaida(), aplicarVolume(), chave(), ComSaida, conectarAudioRemoto(), dadosDoContexto(), definirSaida(), definirVolumeGeral() (+7 more)

### Community 33 - "Configuração do TypeScript"
Cohesion: 0.11
Nodes (17): compilerOptions, isolatedModules, jsx, lib, module, moduleResolution, noEmit, noFallthroughCasesInSwitch (+9 more)

### Community 34 - "Teste de batimento"
Cohesion: 0.12
Nodes (11): antigo, checagens, projectRoot, servidor, vivo, app, env, limite (+3 more)

### Community 35 - "Testes dos efeitos"
Cohesion: 0.18
Nodes (12): montar(), pastas, CORS, criarEfeitos(), entregar(), receber(), iconeValido(), lerCorpo() (+4 more)

### Community 37 - "Controles da chamada e seletor de tela"
Cohesion: 0.22
Nodes (9): sala, bitrates, quadros, resolucoes, SeletorDeTela(), lerModo(), lerQualidade(), useTransmissao (+1 more)

### Community 38 - "Ponte do desktop"
Cohesion: 0.15
Nodes (10): ControlesDaJanela, DiagnosticoDeAudio, RespostaDeFontes, RespostaDePreparo, RespostaDeSaidas, Window, EstadoDaTransmissao, FonteDeCaptura (+2 more)

### Community 39 - "Avisos e notificações"
Cohesion: 0.21
Nodes (9): avisarSeNecessario(), Notificacao, tocarAviso, tocarSom(), deveNotificar(), escapar(), mencionaVoce(), MensagemParaAvisar (+1 more)

### Community 40 - "Bandeja do sistema"
Cohesion: 0.19
Nodes (12): criarBandeja(), ANEL, BARRAS, dentroDaBarra(), dentroDoQuadrado(), dentroDoSimbolo(), desenharIcone(), FUNDO (+4 more)

### Community 41 - "Handlers de sala e sessão"
Cohesion: 0.32
Nodes (16): announceRooms(), broadcast(), chamarAtencao(), createRoom(), encerrarSessao(), handleClientMessage(), handleConnection(), joinRoom() (+8 more)

### Community 42 - "App e controles da chamada"
Cohesion: 0.22
Nodes (13): App(), MicIconProps, PhoneIcon(), ControlesDaChamada(), Props, situacoes, abrirSeletorDeTela, alternarMicrofone (+5 more)

### Community 43 - "Detecção de quem fala"
Cohesion: 0.26
Nodes (12): AUDIO, iguais(), useQuemFala(), esquecerQuemFalava(), EU, quemEstaFalando(), microfone, nivelRemoto (+4 more)

### Community 44 - "Pares de vídeo e qualidade"
Cohesion: 0.24
Nodes (11): VIDEO, SaidaDeParticipante, OpcoesDosPares, Par, TracksLocais, ajustar(), aplicarQualidadeDeEnvio(), bandaMaxima() (+3 more)

### Community 45 - "Efeitos e trechos de áudio"
Cohesion: 0.23
Nodes (15): Novo(), escolherArquivo(), escolherImagem(), esquecerAudio(), gravar(), ouvir(), salvar(), terminar() (+7 more)

### Community 46 - "Microfone e portão de sensibilidade"
Cohesion: 0.19
Nodes (10): aplicarPreferencias(), atualizarPortao(), Cadeia, Captura, capturaDoNavegador(), capturarDispositivo(), encerrar(), processar() (+2 more)

### Community 47 - "Prévia de links e DNS"
Cohesion: 0.21
Nodes (9): corte(), criarBuscadorDePrevia(), pedir(), decodificar(), enderecoPublico(), INTERNOS, meta(), servidores (+1 more)

### Community 48 - "Editor de trecho"
Cohesion: 0.38
Nodes (11): EditorDeTrecho(), arrastar(), teclar(), Props, entre(), moverFim(), moverInicio(), moverTrecho() (+3 more)

### Community 49 - "Configuração e sinalização"
Cohesion: 0.24
Nodes (9): ARMAZENAMENTO, CONEXAO, PADROES, PROTOCOLO, VERSAO, enderecoDoServidor(), enderecoHttpDoServidor(), EstadoDaSinalizacao (+1 more)

### Community 50 - "Ações de áudio"
Cohesion: 0.19
Nodes (5): criarAcoesDeAudio(), alternarMicrofone(), alternarSurdez(), pararMicrofone(), trocarMicrofone()

### Community 51 - "Teste de grupos"
Cohesion: 0.17
Nodes (10): pessoa(), checagens, env, pessoas, processos, projectRoot, resultados, roteiro() (+2 more)

### Community 52 - "Teste de transmissão surda"
Cohesion: 0.18
Nodes (11): anfitriao, detector, doAnfitriao, encerrar(), env, matar(), moduloNulo, prazoDoOuvinte (+3 more)

### Community 53 - "DevDependencies do projeto"
Cohesion: 0.15
Nodes (13): devDependencies, electron, electron-builder, jsdom, @testing-library/jest-dom, @testing-library/react, @testing-library/user-event, @types/react (+5 more)

### Community 54 - "Painel administrativo HTTP"
Cohesion: 0.26
Nodes (10): criarAdmin(), aoVivo(), atender(), enviar(), HOSTS_LOCAIS, igual(), json(), nomeDoHost() (+2 more)

### Community 55 - "Teste de chamada"
Cohesion: 0.17
Nodes (12): electronBinary, env, finish(), host, hostResult, killGroup(), listener, listenerDir (+4 more)

### Community 56 - "Persistência administrativa"
Cohesion: 0.23
Nodes (7): migracoes, abrirPersistencia(), abertas, contrato(), entrada(), evento(), montar()

### Community 57 - "CI/CD e empacotamento"
Cohesion: 0.24
Nodes (12): Composite action setup-project, Workflow Build Linux packages, Workflow Build Windows installer, Workflow CI, Workflow Build (orquestrador), Workflow Publish release, Superfície de inspeção ?teste=1, Empacotamento Electron (AppImage, deb, nsis) (+4 more)

### Community 58 - "Painel de volume"
Cohesion: 0.27
Nodes (7): AlvoDoVolume, PainelDeVolume(), Props, ancora, Painel(), usePainelFlutuante(), temCanalDeTransmissao()

### Community 59 - "Painel de efeitos"
Cohesion: 0.21
Nodes (9): PainelDeEfeitos(), Props, SUGESTOES, ancora, cliente, DURACAO_MAXIMA_S, TAMANHO_MAXIMO, removerEfeito() (+1 more)

### Community 60 - "Proteção anti-eco"
Cohesion: 0.38
Nodes (10): obterContexto(), obterMaster(), atualizarPortao(), cancelamentoAtivo(), encerrarProtecao(), Estado, iniciarCancelamento(), iniciarPortao() (+2 more)

### Community 61 - "Gravador de áudio"
Cohesion: 0.20
Nodes (5): comecarGravacao(), formatoDeGravacao(), FORMATOS, Gravacao, GravadorFalso

### Community 63 - "Camada SQL (kysely)"
Cohesion: 0.23
Nodes (7): kysely, pg, abrirBanco(), adaptarNodeSqlite(), dialetoPostgres(), dialetoSqlite(), migracoes

### Community 64 - "Prévia local de tela"
Cohesion: 0.25
Nodes (5): PreviaLocal(), fluxo, pause, play, useJanelaEmFoco()

### Community 65 - "Dependências de produção"
Cohesion: 0.18
Nodes (11): dependencies, highlight.js, kysely, minio, pg, react, react-dom, react-icons (+3 more)

### Community 66 - "Teste de retorno"
Cohesion: 0.18
Nodes (6): a, b, checagens, env, projectRoot, tocador

### Community 68 - "Notificações do desktop"
Cohesion: 0.31
Nodes (8): areaDeTrabalho(), fecharNotificacao(), mostrarNotificacao(), reposicionarNotificacoes(), MAXIMO_NA_PILHA, posicaoDaPilha(), area, tamanho

### Community 69 - "Teste de controles"
Cohesion: 0.22
Nodes (8): checagens, env, host, limite, listener, matar(), projectRoot, require

### Community 70 - "Teste de salas com senha"
Cohesion: 0.22
Nodes (7): checagens, dono, env, linhaDoDono, matar(), matarTudo(), projectRoot

### Community 71 - "Teste da tela de setup"
Cohesion: 0.22
Nodes (8): app, env, impostor, limite, matar(), portaDoImpostor, projectRoot, servidor

### Community 72 - "Teste de sinalização"
Cohesion: 0.24
Nodes (7): client(), failed, ids, login(), results, url, wait()

### Community 73 - "Arraste do botão"
Cohesion: 0.25
Nodes (5): bordaMaisProxima(), Soltura, useArrasteDoBotao(), aoLevantar(), LadoDoChat

### Community 74 - "Teste da marca de fala"
Cohesion: 0.22
Nodes (5): checagens, env, falante, observador, projectRoot

### Community 75 - "Teste de layout mobile"
Cohesion: 0.22
Nodes (8): checagens, env, essenciais, medidas, projectRoot, require, servidor, tamanhos

### Community 76 - "Teste de reconexão"
Cohesion: 0.22
Nodes (5): a, b, checagens, env, raiz

### Community 77 - "Janela e configuração inicial"
Cohesion: 0.39
Nodes (8): abrirConfiguracaoInicial(), configureSession(), createWindow(), fail(), log(), obterIconeDaJanela(), runDevHooks(), stopServer()

### Community 78 - "Teste de varredura"
Cohesion: 0.25
Nodes (7): app, checagens, env, morreu, naoAbriram, projectRoot, r

### Community 79 - "Teste de qualidade de voz"
Cohesion: 0.25
Nodes (5): checagens, env, falante, ouvinte, projectRoot

### Community 80 - "Efeitos sonoros do cliente"
Cohesion: 0.48
Nodes (6): buffers, carregar(), criarEfeito(), ligarEfeitos(), paraBase64(), tocarSom()

### Community 81 - "Atalhos globais"
Cohesion: 0.33
Nodes (6): atalhoDoTeclado(), atalhoGlobalValido(), criarEscutaPassiva(), MODIFICADORES, NOME_DO_CODIGO, TECLAS

### Community 82 - "Preloads do Electron"
Cohesion: 0.29
Nodes (4): { contextBridge, ipcRenderer }, { contextBridge, ipcRenderer }, { contextBridge, ipcRenderer }, electron

### Community 83 - "Teste de áudio do sistema"
Cohesion: 0.29
Nodes (4): app, player, projectRoot, timer

### Community 84 - "Dispositivos de mídia"
Cohesion: 0.40
Nodes (5): APELIDOS, Dispositivo, Dispositivos, separar(), useDispositivos()

### Community 85 - "Vídeo remoto"
Cohesion: 0.47
Nodes (3): Props, fluxo, VideoRemoto()

### Community 86 - "Saída de áudio escolhida"
Cohesion: 0.53
Nodes (4): grafo, Player(), useSaidaEscolhida(), conectarMidiaDoChat()

### Community 88 - "Smoke test"
Cohesion: 0.33
Nodes (4): child, projectRoot, timeoutMs, timer

### Community 94 - "Listener (package.json)"
Cohesion: 0.50
Nodes (3): main, name, version

## Knowledge Gaps
- **16 isolated node(s):** `kysely`, `minio`, `pg`, `ws`, `uiohook-napi` (+11 more)
  These have ≤1 connection - possible missing edges. (Counts symbols only; 689 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **54 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `vitest` connect `Mix-minus do áudio` to `Configuração de atalhos e ajustes`, `App e classes do body`, `Config do Vite e áudio do sistema`, `Ícones e cartão de prévia`, `Store e cartões do chat`, `Screen shake e efeitos`, `Componentes de base (botão, modal)`, `Gaveta e botão do chat`, `Compositor de mensagens`, `Renderização de texto e links`, `Aviso do app`, `Metadados do package.json`, `Testes do painel de áudio`, `Controles da chamada e seletor de tela`, `Avisos e notificações`, `Detecção de quem fala`, `Pares de vídeo e qualidade`, `Microfone e portão de sensibilidade`, `Editor de trecho`, `Configuração e sinalização`, `Painel de volume`, `Painel de efeitos`, `Gravador de áudio`, `Prévia local de tela`, `Vídeo remoto`, `Saída de áudio escolhida`, `Ajustes de SDP (legado)`, `Teste do aviso do app`, `Palco de vídeo`?**
  _High betweenness centrality (0.240) - this node is a cross-community bridge._
- **What connects `kysely`, `minio`, `pg` to the rest of the system?**
  _16 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Configuração de atalhos e ajustes` be split into smaller, more focused modules?**
  _Cohesion score 0.08295625942684766 - nodes in this community are weakly interconnected._
- **Why does `ws` connect `Config do Vite e áudio do sistema` to `Servidor modular (app e config)`, `Teste de batimento`, `server.js e bootstrap`, `Teste de sinalização`, `Processo principal do Electron`, `Metadados do package.json`?**
  _High betweenness centrality (0.124) - this node is a cross-community bridge._
- **Should `Servidor modular (app e config)` be split into smaller, more focused modules?**
  _Cohesion score 0.10693877551020409 - nodes in this community are weakly interconnected._
- **Why does `react` connect `Componentes de base (botão, modal)` to `Configuração de atalhos e ajustes`, `App e classes do body`, `Ícones e cartão de prévia`, `Gaveta e botão do chat`, `Compositor de mensagens`, `Renderização de texto e links`, `Aviso do app`, `Sons e saídas de áudio`, `Metadados do package.json`, `Painel de áudio`, `Detecção de quem fala`, `Editor de trecho`, `Painel de volume`, `Painel de efeitos`, `Prévia local de tela`, `Arraste do botão`, `Dispositivos de mídia`, `Vídeo remoto`, `Saída de áudio escolhida`?**
  _High betweenness centrality (0.076) - this node is a cross-community bridge._
- **Should `Scripts do package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.043478260869565216 - nodes in this community are weakly interconnected._