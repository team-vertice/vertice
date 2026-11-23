#!/usr/bin/env bash
# Installs or updates the privileged TAP helper owned by Vértice.
#
# This script travels next to the binaries in the packaged app
# (resources/vpn/install-helper.sh) and in the repository
# (desktop/vpn/bin/linux/install-helper.sh).
#
#   sudo install-helper.sh [path-to-vertice-helper]
#
# It is a separate service from Nuuvia's helper: different binary, state file,
# port (4648) and systemd units. Installing it never replaces or stops
# /usr/bin/nuvia-helper, so the Nuuvia client keeps working on its own adapter.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

case "$(uname -m)" in
  aarch64|arm64) arch=arm64 ;;
  x86_64|amd64) arch=x64 ;;
  *)
    echo "arquitetura não suportada: $(uname -m) (suportadas: x86_64 e aarch64)" >&2
    exit 1
    ;;
esac

binary="${1:-$here/$arch/vertice-helper}"
target=/usr/bin/vertice-helper

if [ "$(id -u)" -ne 0 ]; then
  echo "execute com sudo: sudo $0 ${1:-}" >&2
  exit 1
fi

for file in "$binary" "$here/vertice-helper.socket" "$here/vertice-helper.service" "$here/setup-service.sh"; do
  if [ ! -f "$file" ]; then
    echo "arquivo ausente: $file" >&2
    exit 1
  fi
done

install -m 0755 "$binary" "$target"

# `setup-service.sh` stops nothing, so stop the previous instance first
# (whichever init system registered it) before replacing the binary.
if command -v systemctl >/dev/null 2>&1 && [ -d /run/systemd/system ]; then
  systemctl stop vertice-helper.service 2>/dev/null || true
  systemctl stop vertice-helper.socket 2>/dev/null || true
fi
if command -v rc-service >/dev/null 2>&1; then
  rc-service vertice-helper stop 2>/dev/null || true
fi
if command -v sv >/dev/null 2>&1; then
  sv stop vertice-helper 2>/dev/null || true
fi
if [ -x /etc/init.d/vertice-helper ] && ! command -v rc-service >/dev/null 2>&1; then
  /etc/init.d/vertice-helper stop 2>/dev/null || true
fi
# Also cover the nohup fallback (and a service manager that did not stop in
# time): the old process would keep port 4648 bound while we replace the file.
pkill -f '/usr/bin/vertice-helper --foreground' >/dev/null 2>&1 || true

bash "$here/setup-service.sh"
