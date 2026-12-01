#!/bin/bash

if type update-alternatives >/dev/null 2>&1; then
    # Remove previous link if it doesn't use update-alternatives
    if [ -L '/usr/bin/${executable}' -a -e '/usr/bin/${executable}' -a "`readlink '/usr/bin/${executable}'`" != '/etc/alternatives/${executable}' ]; then
        rm -f '/usr/bin/${executable}'
    fi
    update-alternatives --install '/usr/bin/${executable}' '${executable}' '/opt/${sanitizedProductName}/${executable}' 100 || ln -sf '/opt/${sanitizedProductName}/${executable}' '/usr/bin/${executable}'
else
    ln -sf '/opt/${sanitizedProductName}/${executable}' '/usr/bin/${executable}'
fi

# Check if user namespaces are supported by the kernel and working with a quick test:
if ! { [[ -L /proc/self/ns/user ]] && unshare --user true; }; then
    # Use SUID chrome-sandbox only on systems without user namespaces:
    chmod 4755 '/opt/${sanitizedProductName}/chrome-sandbox' || true
else
    chmod 0755 '/opt/${sanitizedProductName}/chrome-sandbox' || true
fi

if hash update-mime-database 2>/dev/null; then
    update-mime-database /usr/share/mime || true
fi

if hash update-desktop-database 2>/dev/null; then
    update-desktop-database /usr/share/applications || true
fi

# Install apparmor profile. (Ubuntu 24+)
# First check if the version of AppArmor running on the device supports our profile.
# This is in order to keep backwards compatibility with Ubuntu 22.04 which does not support abi/4.0.
# In that case, we just skip installing the profile since the app runs fine without it on 22.04.
#
# Those apparmor_parser flags are akin to performing a dry run of loading a profile.
# https://wiki.debian.org/AppArmor/HowToUse#Dumping_profiles
#
# Unfortunately, at the moment AppArmor doesn't have a good story for backwards compatibility.
# https://askubuntu.com/questions/1517272/writing-a-backwards-compatible-apparmor-profile
if apparmor_status --enabled > /dev/null 2>&1; then
  APPARMOR_PROFILE_SOURCE='/opt/${sanitizedProductName}/resources/apparmor-profile'
  APPARMOR_PROFILE_TARGET='/etc/apparmor.d/${executable}'
  if apparmor_parser --skip-kernel-load --debug "$APPARMOR_PROFILE_SOURCE" > /dev/null 2>&1; then
    cp -f "$APPARMOR_PROFILE_SOURCE" "$APPARMOR_PROFILE_TARGET"

    # Updating the current AppArmor profile is not possible and probably not meaningful in a chroot'ed environment.
    # Use cases are for example environments where images for clients are maintained.
    # There, AppArmor might correctly be installed, but live updating makes no sense.
    if ! { [ -x '/usr/bin/ischroot' ] && /usr/bin/ischroot; } && hash apparmor_parser 2>/dev/null; then
      # Extra flags taken from dh_apparmor:
      # > By using '-W -T' we ensure that any abstraction updates are also pulled in.
      # https://wiki.debian.org/AppArmor/Contribute/FirstTimeProfileImport
      apparmor_parser --replace --write-cache --skip-read-cache "$APPARMOR_PROFILE_TARGET"
    fi
  else
    echo "Skipping the installation of the AppArmor profile as this version of AppArmor does not seem to support the bundled profile"
  fi
fi

# --- Vértice VPN helper ---------------------------------------------------
# Separate service from Nuuvia's helper: own binary, state, port and units.
HELPER_SRC="/opt/${sanitizedProductName}/resources/vpn"
HELPER_DST="/usr/bin/vertice-helper"
# The package carries a static bundle for both architectures; pick the one this
# dpkg/rootfs actually runs instead of assuming amd64.
case "$(dpkg --print-architecture 2>/dev/null || uname -m)" in
  arm64|aarch64) HELPER_ARCH=arm64 ;;
  *) HELPER_ARCH=x64 ;;
esac
HELPER_BIN="$HELPER_SRC/$HELPER_ARCH/vertice-helper"
if [ -x "$HELPER_BIN" ]; then
  install -m 0755 "$HELPER_BIN" "$HELPER_DST"
  install -d -m 0755 /etc/vertice
  # The agent reads this file before it can reach the socket-activated service:
  # without it the helper would never be started (chicken-and-egg). The helper
  # owns the format and the random token, which stays stable across reinstalls.
  "$HELPER_DST" --init-state >/dev/null || true
  # Registers systemd, OpenRC, runit or sysvinit, depending on the machine.
  # --package keeps a chroot/image build from failing the install.
  if [ -f "$HELPER_SRC/setup-service.sh" ]; then
    bash "$HELPER_SRC/setup-service.sh" --package || true
  else
    install -m 0644 "$HELPER_SRC/vertice-helper.socket" /usr/lib/systemd/system/vertice-helper.socket || true
    install -m 0644 "$HELPER_SRC/vertice-helper.service" /usr/lib/systemd/system/vertice-helper.service || true
    if command -v systemctl >/dev/null 2>&1; then
      systemctl daemon-reload >/dev/null 2>&1 || true
      systemctl enable vertice-helper.socket >/dev/null 2>&1 || true
      systemctl restart vertice-helper.socket >/dev/null 2>&1 || true
    fi
  fi
else
  echo "vertice: componente de rede ausente em $HELPER_BIN; a LAN virtual fica indisponível até instalar o vertice-helper."
fi
