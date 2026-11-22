#!/usr/bin/env bash
# Installs or updates the privileged TAP helper owned by Vértice.
#
# This script travels next to the binary in the packaged app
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
binary="${1:-$here/vertice-helper}"
target=/usr/bin/vertice-helper

if [ "$(id -u)" -ne 0 ]; then
  echo "execute com sudo: sudo $0 ${1:-}" >&2
  exit 1
fi

for file in "$binary" "$here/vertice-helper.socket" "$here/vertice-helper.service"; do
  if [ ! -f "$file" ]; then
    echo "arquivo ausente: $file" >&2
    exit 1
  fi
done

# Only the Vértice helper is restarted. A Nuuvia tunnel stays untouched.
systemctl stop vertice-helper.service 2>/dev/null || true
systemctl stop vertice-helper.socket 2>/dev/null || true

install -m 0755 "$binary" "$target"
install -d -m 0755 /etc/vertice
# The agent reads this file before it can reach the socket-activated service:
# without it the helper would never be started (chicken-and-egg). The helper
# owns the format and the random token, which stays stable across reinstalls.
"$target" --init-state >/dev/null
install -m 0644 "$here/vertice-helper.socket" /usr/lib/systemd/system/vertice-helper.socket
install -m 0644 "$here/vertice-helper.service" /usr/lib/systemd/system/vertice-helper.service

systemctl daemon-reload
systemctl enable vertice-helper.socket >/dev/null
systemctl restart vertice-helper.socket

echo "helper do Vértice instalado em $target"
systemctl --no-pager --lines=0 status vertice-helper.socket | sed -n '1,4p'
