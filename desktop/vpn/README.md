# Rede local do Vértice (agente + helper)

A LAN virtual usa o mesh/relay do Nuuvia, mas **sem** a GUI do Nuuvia. Dois
processos e um serviço privilegiado:

| peça | onde roda | o que faz |
|---|---|---|
| `nuvia-agent` | processo separado, sem privilégios | mesh, relay, identidade e protocolo JSON por stdio com o Electron |
| `vertice-helper` | serviço root/Administrador | cria o adaptador `vertice0`, IP/rotas e firewall; entrega os quadros ao agente |
| `agent.js` | processo principal do Electron | inicia o agente, fala JSON e reemite eventos para o renderer |

O helper do Vértice é **separado** do helper do Nuuvia:

| | Nuuvia | Vértice |
|---|---|---|
| binário | `/usr/bin/nuvia-helper` | `/usr/bin/vertice-helper` |
| serviço | `nuvia-helper` | `vertice-helper` |
| estado/token | `/etc/nuvia/helper.json` | `/etc/vertice/helper.json` |
| porta loopback | 4647 | 4648 |
| adaptador | `nuvia0` / `nuvia-vpn0` | `vertice0` |
| regras de firewall (Windows) | `nuvia-*` | `vertice-*` |

Assim o cliente Nuuvia pode continuar instalado e conectado: nenhum dos dois
substitui, para ou reconfigura o outro. Para descoberta de LAN (Minecraft), use
uma VPN por vez — as rotas multicast são do kernel.

## Entrar na VPN

A sala **não tem limite de pessoas**; o limite de 2–8 vale só para quem está
conectado à VPN. A entrada é explícita: o botão **VPN** ao lado do nome da sala
manda `sala:rede:entrar` e só então o servidor entrega as credenciais (e recusa
se a VPN estiver cheia). Cada cliente reporta o IP do mesh em
`sala:rede:conexao`; a badge ao lado do nome, na sala e no canto do card do
palco, mostra IP e ping do agente (copiável).

## Firewall global

A aba **VPN** da configuração controla uma única política para todas as salas
deste computador (como a política global do GUI do Nuuvia): `all`, `games`,
`block` ou `custom:tcp:25565,udp:19132-19133,icmp`. O renderer persiste a
escolha no `localStorage`, envia em cada `connect` e, com a VPN conectada,
manda `firewall` ao agente; ele aplica na hora em todos os meshes ativos pelo
canal `watch`, sem reconectar.

No modo personalizado, o botão **APPS** lista os processos com portas TCP/UDP
em escuta neste computador (comando `apps` do agente, via `nuvia-core::apps`)
e importa/remove as portas de cada app como regras.

## Instalação

### Debian/Ubuntu (`.deb`)

O `postinst` instala o helper, as units e habilita `vertice-helper.socket`. O
`postrm` remove tudo apenas em `remove`/`purge`; atualização preserva o serviço
e o token.

```bash
sudo dpkg -i Vertice-2.8.0-amd64.deb
```

### AppImage ou checkout de desenvolvimento

O AppImage é portátil e não instala serviços sozinho. Rode o instalador que
acompanha o binário uma vez:

```bash
# no repositório
sudo scripts/install-vpn-helper.sh

# dentro de um AppImage em execução
sudo /tmp/.mount_Vertice*/resources/vpn/install-helper.sh
```

Confira:

```bash
systemctl status vertice-helper.socket --no-pager | head -4
ip -brief addr show vertice0
```

### Windows

Depois de instalar o Vértice, rode como administrador:

```powershell
powershell -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\Programs\Vertice\resources\vpn\install-helper.ps1"
```

O driver TAP é o `tap-windows6` compartilhado. Em máquina sem driver, passe
`-DriverDir` com `OemVista.inf` e `devcon.exe`.

## Atualizar os binários

Os binários são pinados no repositório Nuuvia (`crates/nuvia-agent` e
`crates/vertice-helper`) e copiados para `desktop/vpn/bin/<plataforma>/`:

```bash
cargo build --release -p nuvia-agent -p vertice-helper
cargo build --release -p nuvia-agent -p vertice-helper --target x86_64-pc-windows-gnu
```

Depois copie os executáveis, rode `npm run check` e gere os instaladores com
`npm run build:linux` e `npm run build:windows`.
