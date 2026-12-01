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

fail() {
  echo "vertice-helper: $*" >&2
  [ "$tolerant" -eq 1 ] && return 0
  exit 1
}

tolerate() {
  if [ "$tolerant" -eq 1 ]; then "$@" >/dev/null 2>&1 || true; else "$@" || true; fi
}

[ -x /usr/bin/vertice-helper ] || fail "/usr/bin/vertice-helper not found"
install -d -m 0755 /etc/vertice
# The agent reads the port/token before reaching the helper; without the state
# file the socket-activated service would never start (chicken-and-egg).
/usr/bin/vertice-helper --init-state >/dev/null || fail "could not write /etc/vertice/helper.json"

has_systemd=0
if command -v systemctl >/dev/null 2>&1 && [ -d /run/systemd/system ]; then
  has_systemd=1
fi

if [ "$has_systemd" -eq 1 ]; then
  install -m 0644 "$here/vertice-helper.socket" /usr/lib/systemd/system/vertice-helper.socket ||
    fail "could not install vertice-helper.socket"
  install -m 0644 "$here/vertice-helper.service" /usr/lib/systemd/system/vertice-helper.service ||
    fail "could not install vertice-helper.service"
  tolerate systemctl daemon-reload
  tolerate systemctl enable vertice-helper.socket
  tolerate systemctl restart vertice-helper.socket
  echo "Vértice helper registered with systemd (socket 127.0.0.1:4648)"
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
  tolerate rc-update add vertice-helper default
  tolerate rc-service vertice-helper restart
  echo "Vértice helper registered with OpenRC (127.0.0.1:4648)"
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
  tolerate sv restart vertice-helper
  echo "Vértice helper registered with runit (127.0.0.1:4648)"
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
    echo "usage: $0 {start|stop|restart|status}" >&2
    exit 2
    ;;
esac
EOF
  chmod 0755 /etc/init.d/vertice-helper
  tolerate update-rc.d vertice-helper defaults
  tolerate /etc/init.d/vertice-helper restart
  echo "Vértice helper registered with sysvinit (127.0.0.1:4648)"
  exit 0
fi

# Last resort: keep it running now. The helper does not exit when it was not
# started by systemd socket activation, so a simple background process is
# enough until the next reboot.
if command -v nohup >/dev/null 2>&1; then
  pkill -f '/usr/bin/vertice-helper --foreground' 2>/dev/null || true
  nohup /usr/bin/vertice-helper --foreground >/var/log/vertice-helper.log 2>&1 &
  echo "Vértice helper started in the background (no init system; does not survive a reboot)"
  exit 0
fi

fail "no compatible init system found (systemd, OpenRC, runit or sysvinit)"
