#!/usr/bin/env bash
# Development entry point for the Vértice helper installer.
#
# The real installer travels with the packaged app, next to the binary and the
# systemd units. This wrapper only points it at the repository copy.
#
#   sudo scripts/install-vpn-helper.sh
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="$(dirname "$here")"
exec "$root/desktop/vpn/bin/linux/install-helper.sh" "$@"
