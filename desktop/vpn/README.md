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

O `postinst` detecta a arquitetura (`amd64`/`arm64`), instala o helper certo e
registra o serviço no init system disponível (systemd, OpenRC, runit ou
sysvinit). O `postrm` remove tudo apenas em `remove`/`purge`; atualização
preserva o serviço e o token.

```bash
sudo dpkg -i Vertice-2.8.18-amd64.deb   # ou ...-arm64.deb
```

### AppImage ou checkout de desenvolvimento

O AppImage é portátil e não instala serviços sozinho. Ao primeiro erro de VPN o
app copia o instalador para `/tmp/vertice-installer-*` e o chama via **polkit**
(`pkexec`) — o root não consegue ler o mount FUSE do AppImage. Se preferir (ou se
não houver polkit), rode uma vez:

```bash
# no repositório
sudo scripts/install-vpn-helper.sh

# AppImage: extraia primeiro (sudo/pkexec não lê o mount FUSE como root)
cd /tmp
/path/Vertice-*.AppImage --appimage-extract
sudo /tmp/squashfs-root/resources/vpn/install-helper.sh
```

O instalador escolhe `x64/` ou `arm64/` pelo `uname -m`. Confira:

```bash
systemctl status vertice-helper.socket --no-pager | head -4   # systemd
# OpenRC: rc-service vertice-helper status
# runit:  sv status vertice-helper
ip -brief addr show vertice0
```

### Windows

Depois de instalar o Vértice, rode como administrador:

```powershell
powershell -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\Programs\Vertice\resources\vpn\install-helper.ps1"
```

O driver TAP é o `tap-windows6` compartilhado. O pacote desktop já traz o
driver assinado em `resources/vpn/driver`; o `install-helper.ps1` instala o
driver **e** cria/renomeia um adaptador `vertice0` quando a máquina não tem um
adaptador TAP livre. Ele também copia o driver para
`C:\ProgramData\Vertice\driver`, para o serviço conseguir se auto-reparar.
Só é preciso `-DriverDir` para apontar para outra pasta.

## Requisitos do sistema

| Sistema | Situação |
|---|---|
| Windows 10 1809+ / 11 x64 | suportado; o pacote traz o driver `tap-windows6` e o helper (UAC) |
| Windows 11 ARM64 | o app x64 roda em emulação (chat, voz, tela); a VPN é escondida porque não existe driver TAP de kernel ARM64 |
| Linux x86_64 (glibc >= 2.25) | piso técnico do Electron 38 (Debian 10 / Ubuntu 18.04); recomendado Ubuntu 20.04+/Debian 11+; agente/helper estáticos (musl) |
| Linux ARM64 (glibc >= 2.25) | suportado pelo pacote/AppImage `arm64`; agente/helper estáticos |
| Linux com OpenRC, runit ou sysvinit | suportado: `setup-service.sh` registra o helper em vez de exigir systemd |
| Alpine/musl puro | o app Electron é glibc: não roda sem `gcompat`. O agente/helper estáticos funcionam quando o app roda |
| Linux 32-bit (ia32/armhf) | não suportado: o Electron 38 não publica esses binários |
| macOS | não suportado; a UI esconde a VPN |
| Navegador / mobile | sem VPN por design |

O helper é um serviço: o `.deb` instala no `postinst`; Windows e AppImage/dev
precisam do `install-helper` (UAC/root). O app tenta `sc start` antes de conectar
e, se o helper/TAP falhar, roda o instalador elevado (Windows) ou via `pkexec`
(Linux). Precisa de `/dev/net/tun` no host/container.

### Limites conhecidos (com alternativa)

- **AppImage**: precisa de FUSE 2; sem ele use `--appimage-extract-and-run` ou
  o `.deb`. No Ubuntu 24.04+ prefira o `.deb`, que instala o perfil AppArmor e
  o `chrome-sandbox` com as permissões certas.
- **Wayland**: captura de tela usa PipeWire via `xdg-desktop-portal`; atalhos
  globais usam o portal (`GlobalShortcutsPortal`). Sem o portal, os atalhos
  ficam no modo exclusivo do Electron.
- **Alpine/musl puro**: o Electron é glibc; precisa de `gcompat` ou de uma
  distro glibc. O agente/helper estáticos não têm essa limitação.
- **Linux ARM64**: atalhos globais usam o modo exclusivo porque o
  `uiohook-napi` 1.5.5 publica um binário x64 dentro de `prebuilds/linux-arm64`
  (bug upstream). O resto da VPN e da voz funciona.
- **Windows ARM64**: o app x64 roda em emulação, mas não há driver TAP de
  kernel ARM64; a VPN é escondida e o restante funciona.
- **Windows 7/8.1 e Linux 32-bit**: o Electron 38 não os suporta.

## Chave, fingerprint e réplicas

- `VERTICE_VPN_SECRET` (env) ou `/app/dados/vpn.key` (volume) é a chave mestra
  do servidor. Só as salas **públicas** dependem dela; salas com senha usam a
  própria senha como segredo.
- O `networkId` no relay é `vertice-<fingerprint da chave>-<CÓDIGO>`. O servidor
  loga `[vpn] network key fingerprint ...` no startup.
- **Mais de uma réplica**: todas precisam do **mesmo** `VERTICE_VPN_SECRET` (ou
  do mesmo volume). Fingerprints diferentes = peers nunca se encontram; o
  cliente 2.8.15+ para de reconectar e mostra `vpn.networkFlapping`.
- Trocar a chave rotaciona as salas públicas. O cliente 2.8.15+ percebe o novo
  `networkId` (estado da sala) e reconecta sozinho; clientes antigos precisam
  sair e entrar.
- `VERTICE_VPN_SECRET` com menos de 16 bytes é ignorado com aviso; o arquivo é
  usado.
- `/app/dados` precisa ser gravável pelo usuário do container (`node`). Se o
  `vpn.key` não puder ser gravado, a chave muda a cada restart.

## Relay e rede

- A VPN usa o relay do Nuuvia (`167.234.237.6:8443`, HTTP + UDP). Rede que
  bloqueia 8443/UDP, faz inspeção TLS ou só libera 443 não conecta com o relay
  padrão.
- O relay é configurável **no servidor** e viaja nas credenciais:

  ```bash
  VERTICE_VPN_RELAY=https://relay.exemplo      # HTTP (e host do UDP)
  VERTICE_VPN_UDP=relay.exemplo:443            # endpoint UDP explícito
  VERTICE_VPN_SUBNET=10.99.0.0/16              # base /16 da mesh
  ```

  `NUVIA_SERVER_URL`/`NUVIA_SERVER_UDP`/`NUVIA_MESH_BASE` também são aceitos
  como variáveis de ambiente do desktop. O agente reinicia sozinho quando
  qualquer uma muda.
- `VERTICE_VPN_UDP` é o que permite relay em **443/UDP** (ou qualquer porta):
  trocar só a URL HTTP não muda o UDP, que sem override continua em 8443.
- A mesh usa `10.240.0.0/16` por padrão. Se a LAN do cliente ou outra VPN já
  usa esse range, defina `VERTICE_VPN_SUBNET=10.99.0.0/16`; **todos os clientes**
  da sala precisam receber a mesma credencial (o servidor entrega).
- O Vértice **não** transporta o tráfego: o servidor só emite credenciais e
  conta os conectados.

## VPN local do desktop

O modo local não usa o servidor publicado: o host abre a aba **VPN** e cria uma
sala Nuuvia direto no mesh.

- nome: `<tag-da-identidade>[-porta].nuuvia.vpn`. A tag é os 8 primeiros bytes
  da chave pública do `identity.toml`; a porta é a do servidor embutido (sem
  sufixo quando 8080, porque Steam e outros programas costumam ocupar 8080).
- senha: opcional, definida pelo host; o joiner digita a mesma. A senha é o
  segredo da sala Nuuvia, não a senha de conta do servidor.
- o joiner entra com `create=false`: nome/senha errados falham em vez de criar
  uma sala fantasma.
- o app descobre o IP virtual do host casando a tag com o peer `tag` e aponta o
  signaling para `http://<ip-do-host>:<porta>`. A página continua sendo servida
  pelo servidor local; só a sinalização/chat vão pelo TAP.
- capacidade: 32 peers na sala Nuuvia. O agente envia `max_peers=32`; o relay
  precisa aceitar esse limite.
- a sala é persistida no `localStorage` para reconectar no boot; falha de boot
  cai no servidor local e pode ser tentada de novo pela aba VPN.

## TAP e porta

- O helper usa a porta **4648** e o adaptador **`vertice0`**. Outro serviço na
  porta ou um adaptador com nome diferente gera “helper is not installed” ou
  “unexpected TAP name”.
- No Windows o serviço é criado com `start= auto` (2.8.15+); o app também faz
  `sc start` antes de cada conexão.
- Ao sair da **última** sala, o agente fecha o link com o helper: o adaptador
  `vertice0` é removido na hora (no Windows o `tap-windows6` apaga a instância;
  no Linux o kernel remove a interface) e o `RouteGuard` devolve as rotas. O
  driver e o serviço continuam; a próxima conexão recria o adaptador. Fechar o
  app não é necessário.

## Atualizar os binários

Os binários são pinados no repositório Nuuvia (`crates/nuvia-agent` e
`crates/vertice-helper`) e copiados para `desktop/vpn/bin/<plataforma>/<arch>/`.

Os binários Linux são **estáticos (musl)**: não dependem da glibc da máquina de
build nem da do usuário. Isso cobre Debian 10, Ubuntu 18.04 e qualquer distro
com glibc >= 2.25 (o piso do Electron), além de ARM64.

```bash
# Linux x86_64 (estático, musl)
CC_x86_64_unknown_linux_musl=musl-gcc AR_x86_64_unknown_linux_musl=ar \
  cargo build --release --locked --target x86_64-unknown-linux-musl \
  -p nuvia-agent -p vertice-helper

# Linux ARM64 (estático, musl; toolchain cruzada em container)
docker run --rm -v "$PWD":/src -w /src -v /tmp/nuvia-arm64:/target \
  -e CARGO_TARGET_DIR=/target messense/rust-musl-cross:aarch64-musl \
  cargo build --release --locked -p nuvia-agent -p vertice-helper

# Windows x64 (host com mingw)
cargo build --release --locked -p nuvia-agent -p vertice-helper \
  --target x86_64-pc-windows-gnu
```

Copie os executáveis para `desktop/vpn/bin/linux/{x64,arm64}/` ou
`desktop/vpn/bin/win32/`, rode `npm run check` e gere os instaladores com
`npm run build:linux` (x64 + arm64) e `npm run build:windows`.

O agente aceita `--server=`, `--server-udp=`, `--subnet=` e `--identity=`; o
helper aceita `--foreground`/`--init-state` no Linux e
`--install-service`/`--uninstall-service`/`--service` no Windows.
