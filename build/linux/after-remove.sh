#!/bin/bash

# Delete the link to the binary
# update-alternatives --remove <name> <path>: 'path' must be the registered alternative binary,
# not the generic symlink — see https://man7.org/linux/man-pages/man1/update-alternatives.1.html
if type update-alternatives >/dev/null 2>&1; then
    update-alternatives --remove '${executable}' '/opt/${sanitizedProductName}/${executable}'
else
    rm -f '/usr/bin/${executable}'
fi

APPARMOR_PROFILE_DEST='/etc/apparmor.d/${executable}'

# Remove and unload apparmor profile.
if [ -f "$APPARMOR_PROFILE_DEST" ]; then
  # Unload the profile from the running kernel before deleting the file so the
  # policy is not left enforced until the next reboot.  Mirror the chroot guard
  # used in the after-install script — live AppArmor operations are not
  # meaningful inside a chroot.
  # https://wiki.debian.org/AppArmor/HowToUse
  if apparmor_status --enabled > /dev/null 2>&1; then
    if ! { [ -x '/usr/bin/ischroot' ] && /usr/bin/ischroot; } && hash apparmor_parser 2>/dev/null; then
      apparmor_parser --remove "$APPARMOR_PROFILE_DEST" || true
    fi
  fi
  rm -f "$APPARMOR_PROFILE_DEST"
fi

# --- Vértice VPN helper ---------------------------------------------------
# Only on real removal/purge: an upgrade keeps the helper and its token.
case "$1" in
  remove|purge)
    if command -v systemctl >/dev/null 2>&1; then
      systemctl stop vertice-helper.service >/dev/null 2>&1 || true
      systemctl stop vertice-helper.socket >/dev/null 2>&1 || true
      systemctl disable vertice-helper.socket >/dev/null 2>&1 || true
    fi
    if command -v rc-service >/dev/null 2>&1; then
      rc-service vertice-helper stop >/dev/null 2>&1 || true
      rc-update del vertice-helper default >/dev/null 2>&1 || true
    fi
    if command -v sv >/dev/null 2>&1; then
      sv stop vertice-helper >/dev/null 2>&1 || true
    fi
    if command -v update-rc.d >/dev/null 2>&1; then
      update-rc.d -f vertice-helper remove >/dev/null 2>&1 || true
    fi
    # Fallback mode starts the helper with nohup; stop it before removing.
    pkill -f '/usr/bin/vertice-helper --foreground' >/dev/null 2>&1 || true
    rm -f /etc/init.d/vertice-helper
    rm -rf /etc/sv/vertice-helper /var/service/vertice-helper /etc/service/vertice-helper
    rm -f /usr/bin/vertice-helper
    rm -f /usr/lib/systemd/system/vertice-helper.socket
    rm -f /usr/lib/systemd/system/vertice-helper.service
    rm -rf /etc/vertice
    if command -v systemctl >/dev/null 2>&1; then
      systemctl daemon-reload >/dev/null 2>&1 || true
    fi
    ;;
esac
