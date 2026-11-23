#!/usr/bin/env bash
# Registers the Vértice TAP helper with whatever init system the machine uses.
#
#   sudo setup-service.sh [--package]
#
# Expects /usr/bin/vertice-helper to be installed and the .service/.socket
# files to live next to this script (resources/vpn in the packaged app).
# `--package` makes control-command failures non-fatal, which is what a .deb
# postinst needs when it runs inside a chroot or an image build.
set -uo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
tolerant=0
[ "${1:-}" = "--package" ] && tolerant=1

falhar() {
  echo "vertice-helper: $*" >&2
  [ "$tolerant" -eq 1 ] && return 0
  exit 1
}

tolerar() {
  if [ "$tolerant" -eq 1 ]; then "$@" >/dev/null 2>&1 || true; else "$@" || true; fi
}

[ -x /usr/bin/vertice-helper ] || falhar "/usr/bin/vertice-helper não encontrado"
install -d -m 0755 /etc/vertice
# The agent reads the port/token before reaching the helper; without the state
# file the socket-activated service would never start (chicken-and-egg).
/usr/bin/vertice-helper --init-state >/dev/null || falhar "não foi possível gravar /etc/vertice/helper.json"

tem_systemd=0
if command -v systemctl >/dev/null 2>&1 && [ -d /run/systemd/system ]; then
  tem_systemd=1
fi

if [ "$tem_systemd" -eq 1 ]; then
  install -m 0644 "$here/vertice-helper.socket" /usr/lib/systemd/system/vertice-helper.socket ||
    falhar "não foi possível instalar vertice-helper.socket"
  install -m 0644 "$here/vertice-helper.service" /usr/lib/systemd/system/vertice-helper.service ||
    falhar "não foi possível instalar vertice-helper.service"
  tolerar systemctl daemon-reload
  tolerar systemctl enable vertice-helper.socket
  tolerar systemctl restart vertice-helper.socket
  echo "helper do Vértice registrado no systemd (socket 127.0.0.1:4648)"
  exit 0
fi

if command -v openrc-run >/dev/null 2>&1 || [ -x /sbin/openrc-run ]; then
  cat >/etc/init.d/vertice-helper <<'EOF'
#!/sbin/openrc-run
name="vertice-helper"
description="Vértice privileged TAP helper"
command="/usr/bin/vertice-helper"
command_args="--foreground"
command_background="true"
pidfile="/run/vertice-helper.pid"
output_log="/var/log/vertice-helper.log"
error_log="/var/log/vertice-helper.log"

depend() {
  need net
}
EOF
  chmod 0755 /etc/init.d/vertice-helper
  tolerar rc-update add vertice-helper default
  tolerar rc-service vertice-helper restart
  echo "helper do Vértice registrado no OpenRC (127.0.0.1:4648)"
  exit 0
fi

if [ -d /etc/sv ] && command -v sv >/dev/null 2>&1; then
  install -d -m 0755 /etc/sv/vertice-helper
  cat >/etc/sv/vertice-helper/run <<'EOF'
#!/bin/sh
exec /usr/bin/vertice-helper --foreground 2>&1
EOF
  chmod 0755 /etc/sv/vertice-helper/run
  if [ -d /var/service ]; then
    ln -sfn /etc/sv/vertice-helper /var/service/vertice-helper
  elif [ -d /etc/service ]; then
    ln -sfn /etc/sv/vertice-helper /etc/service/vertice-helper
  fi
  tolerar sv restart vertice-helper
  echo "helper do Vértice registrado no runit (127.0.0.1:4648)"
  exit 0
fi

if [ -d /etc/init.d ] && command -v update-rc.d >/dev/null 2>&1; then
  cat >/etc/init.d/vertice-helper <<'EOF'
#!/bin/sh
### BEGIN INIT INFO
# Provides:          vertice-helper
# Required-Start:    $network $local_fs
# Required-Stop:     $network $local_fs
# Default-Start:     2 3 4 5
# Default-Stop:      0 1 6
# Short-Description: Vértice privileged TAP helper
### END INIT INFO
DAEMON=/usr/bin/vertice-helper
PIDFILE=/run/vertice-helper.pid
LOGFILE=/var/log/vertice-helper.log
case "$1" in
  start)
    start-stop-daemon --start --quiet --background --make-pidfile \
      --pidfile "$PIDFILE" --exec "$DAEMON" -- --foreground >/dev/null 2>&1
    ;;
  stop)
    start-stop-daemon --stop --quiet --pidfile "$PIDFILE" --retry TERM/5/KILL/5
    rm -f "$PIDFILE"
    ;;
  restart|force-reload)
    "$0" stop
    sleep 1
    "$0" start
    ;;
  status)
    start-stop-daemon --status --pidfile "$PIDFILE"
    ;;
  *)
    echo "uso: $0 {start|stop|restart|status}" >&2
    exit 2
    ;;
esac
EOF
  chmod 0755 /etc/init.d/vertice-helper
  tolerar update-rc.d vertice-helper defaults
  tolerar /etc/init.d/vertice-helper restart
  echo "helper do Vértice registrado no sysvinit (127.0.0.1:4648)"
  exit 0
fi

# Last resort: keep it running now. The helper does not exit when it was not
# started by systemd socket activation, so a simple background process is
# enough until the next reboot.
if command -v nohup >/dev/null 2>&1; then
  pkill -f '/usr/bin/vertice-helper --foreground' 2>/dev/null || true
  nohup /usr/bin/vertice-helper --foreground >/var/log/vertice-helper.log 2>&1 &
  echo "helper do Vértice iniciado em segundo plano (sem init system; não sobrevive ao reboot)"
  exit 0
fi

falhar "nenhum init system compatível encontrado (systemd, OpenRC, runit ou sysvinit)"
