#!/usr/bin/env bash
set -Eeuo pipefail

# CloudDeck host installer.
# Supported: Ubuntu 22.04/24.04, amd64. Run as the normal desktop/server user.

if (( EUID == 0 )); then
  echo "Run as your normal Linux user, not root." >&2
  exit 1
fi

if [[ ! -r /etc/os-release ]]; then
  echo "Cannot identify the operating system." >&2
  exit 1
fi
# shellcheck disable=SC1091
source /etc/os-release

if [[ "$ID" != "ubuntu" ]]; then
  echo "Ubuntu is required (detected: $PRETTY_NAME)." >&2
  exit 1
fi

case "$VERSION_ID" in
  22.04|24.04) ;;
  *)
    echo "Supported releases are Ubuntu 22.04 and 24.04 (detected: $VERSION_ID)." >&2
    exit 1
    ;;
esac

if [[ "$(dpkg --print-architecture)" != "amd64" ]]; then
  echo "This installer currently targets amd64/x86-64 Ubuntu." >&2
  exit 1
fi

CURRENT_USER="$(id -un)"
CURRENT_GROUP="$(id -gn)"
CURRENT_HOME="$HOME"

cat <<'NOTICE'
CloudDeck will install:
  - XFCE desktop
  - TigerVNC virtual desktop :1
  - noVNC browser gateway, bound to localhost only
  - OpenSSH server
  - Steam client from Ubuntu multiverse
  - Steam XFCE autostart entry

It does not create or pay for a VM, install games, create a GPU, or open public firewall ports.
Use a persistent Ubuntu host that you own or are authorized to administer.
NOTICE

if [[ "${CLOUDDECK_AUTO_CONFIRM:-0}" != "1" ]]; then
  read -r -p "Continue? [y/N] " answer
  case "$answer" in
    y|Y|yes|YES) ;;
    *) echo "Cancelled."; exit 0 ;;
  esac
fi

sudo -v
sudo apt-get update
sudo apt-get install -y software-properties-common ca-certificates curl

sudo dpkg --add-architecture i386
sudo add-apt-repository -y universe
sudo add-apt-repository -y multiverse
sudo apt-get update

sudo apt-get install -y \
  xfce4 xfce4-goodies dbus-x11 xterm \
  tigervnc-standalone-server tigervnc-tools \
  novnc python3-websockify \
  openssh-server \
  steam-installer steam-devices \
  mesa-utils pciutils

if [[ ! -x /usr/bin/websockify ]]; then
  echo "websockify was not installed at /usr/bin/websockify." >&2
  exit 1
fi
if [[ ! -f /usr/share/novnc/vnc.html ]]; then
  echo "noVNC web files were not found at /usr/share/novnc." >&2
  exit 1
fi
if ! systemctl cat tigervncserver@:1.service >/dev/null 2>&1; then
  echo "TigerVNC systemd template tigervncserver@:1.service is missing." >&2
  exit 1
fi

# Preserve any previous per-user TigerVNC configuration before setting CloudDeck defaults.
install -d -m 700 "$CURRENT_HOME/.vnc"
if [[ -f "$CURRENT_HOME/.vnc/config" ]]; then
  cp -n "$CURRENT_HOME/.vnc/config" "$CURRENT_HOME/.vnc/config.clouddeck-backup" || true
fi

cat > "$CURRENT_HOME/.vnc/config" <<'VNC_CONFIG'
session=xfce
geometry=1280x720
localhost
alwaysshared
securitytypes=VncAuth
VNC_CONFIG
chmod 600 "$CURRENT_HOME/.vnc/config"

# TigerVNC's session script starts a complete XFCE desktop in display :1.
if [[ -f "$CURRENT_HOME/.vnc/Xtigervnc-session" ]]; then
  cp -n "$CURRENT_HOME/.vnc/Xtigervnc-session" "$CURRENT_HOME/.vnc/Xtigervnc-session.clouddeck-backup" || true
fi
cat > "$CURRENT_HOME/.vnc/Xtigervnc-session" <<'VNC_SESSION'
#!/bin/sh
unset SESSION_MANAGER
unset DBUS_SESSION_BUS_ADDRESS
exec dbus-launch --exit-with-session startxfce4
VNC_SESSION
chmod 700 "$CURRENT_HOME/.vnc/Xtigervnc-session"
chown -R "$CURRENT_USER:$CURRENT_GROUP" "$CURRENT_HOME/.vnc"

echo
echo "Create a unique VNC password now. Do not reuse your Steam password."
echo "Classic VNC password authentication may use only the first 8 characters."
if [[ -n "${CLOUDDECK_VNC_PASSWORD:-}" ]]; then
  if command -v tigervncpasswd >/dev/null 2>&1; then
    printf '%s\\n%s\\nn\\n' "$CLOUDDECK_VNC_PASSWORD" "$CLOUDDECK_VNC_PASSWORD" | tigervncpasswd
  elif command -v vncpasswd >/dev/null 2>&1; then
    printf '%s\\n%s\\nn\\n' "$CLOUDDECK_VNC_PASSWORD" "$CLOUDDECK_VNC_PASSWORD" | vncpasswd
  else
    echo "No TigerVNC password utility was found." >&2
    exit 1
  fi
else
  if command -v tigervncpasswd >/dev/null 2>&1; then
    tigervncpasswd
  elif command -v vncpasswd >/dev/null 2>&1; then
    vncpasswd
  else
    echo "No TigerVNC password utility was found." >&2
    exit 1
  fi
fi

# Map display :1 to the current non-root account for the packaged systemd unit.
sudo install -d -m 755 /etc/tigervnc
sudo touch /etc/tigervnc/vncserver.users
sudo sed -i '/^:1=/d' /etc/tigervnc/vncserver.users
printf ':1=%s\n' "$CURRENT_USER" | sudo tee -a /etc/tigervnc/vncserver.users >/dev/null

# Start Steam automatically when the XFCE desktop session starts.
install -d -m 755 "$CURRENT_HOME/.config/autostart"
cat > "$CURRENT_HOME/.config/autostart/steam.desktop" <<'STEAM_AUTOSTART'
[Desktop Entry]
Type=Application
Name=Steam
Comment=Start Steam when the CloudDeck desktop opens
Exec=steam -silent
Terminal=false
X-GNOME-Autostart-enabled=true
STEAM_AUTOSTART
chown -R "$CURRENT_USER:$CURRENT_GROUP" "$CURRENT_HOME/.config"

# noVNC is a loopback-only web client. Remote access must use an SSH tunnel/private VPN.
sudo tee /etc/systemd/system/clouddeck-novnc.service >/dev/null <<SERVICE
[Unit]
Description=CloudDeck noVNC localhost gateway
After=network.target tigervncserver@:1.service
Requires=tigervncserver@:1.service

[Service]
Type=simple
User=$CURRENT_USER
ExecStart=/usr/bin/websockify --web=/usr/share/novnc 127.0.0.1:6080 127.0.0.1:5901
Restart=on-failure
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true

[Install]
WantedBy=multi-user.target
SERVICE

sudo systemctl enable --now ssh
sudo systemctl daemon-reload
sudo systemctl enable --now tigervncserver@:1.service
sudo systemctl enable --now clouddeck-novnc.service

echo
echo "CloudDeck host installation finished."
echo
echo "Service status:"
sudo systemctl --no-pager --full status tigervncserver@:1.service || true
sudo systemctl --no-pager --full status clouddeck-novnc.service || true

cat <<'CLOUDDECK_INSTRUCTIONS_END'

NEXT STEPS
1. Install Tailscale on this Ubuntu host and your Android phone; sign in to the same private tailnet.
2. In Termux, install OpenSSH and start this tunnel (replace values):
     ssh -N -L 6080:127.0.0.1:6080 linuxuser@100.x.y.z
3. Open Chrome on the phone:
     http://127.0.0.1:6080/vnc.html?autoconnect=true&resize=scale
4. Enter the VNC password. Steam should launch automatically in XFCE.
5. Sign in to Steam manually, complete Steam Guard, then enable Settings -> Remote Play.
6. Pair the Android Steam Link app with the host.

SECURITY
- VNC :5901 and noVNC :6080 are bound to localhost. Keep them that way.
- Do not expose ports 5901 or 6080 to the public internet.
- Use SSH over a private VPN; do not paste Steam/VPN credentials into GitHub.
CLOUDDECK_INSTRUCTIONS_END
