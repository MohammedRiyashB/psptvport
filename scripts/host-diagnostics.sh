#!/usr/bin/env bash
set -u

echo "CloudDeck Linux host diagnostics"
echo "================================"
if [[ -r /etc/os-release ]]; then
  # shellcheck disable=SC1091
  source /etc/os-release
  printf 'OS: %s\n' "$PRETTY_NAME"
else
  echo "OS: unknown"
fi
printf 'Architecture: %s\n' "$(uname -m)"
printf 'Kernel: %s\n' "$(uname -r)"
printf 'User: %s\n' "$(id -un)"

echo
echo "Required commands:"
for cmd in steam tigervncserver websockify ssh; do
  if command -v "$cmd" >/dev/null 2>&1; then
    printf '  [found] %s -> %s\n' "$cmd" "$(command -v "$cmd")"
  else
    printf '  [missing] %s\n' "$cmd"
  fi
done

echo
echo "Services:"
for unit in ssh tigervncserver@:1.service clouddeck-novnc.service; do
  if systemctl is-active --quiet "$unit"; then
    printf '  [active] %s\n' "$unit"
  else
    printf '  [inactive] %s\n' "$unit"
  fi
done

echo
echo "Listening local ports:"
if command -v ss >/dev/null 2>&1; then
  ss -lntp 2>/dev/null | grep -E ':(22|5901|6080)\b' || echo "  No matching TCP listeners found."
else
  echo "  ss command not found."
fi

echo
echo "Graphics:"
if command -v lspci >/dev/null 2>&1; then
  lspci | grep -Ei 'vga|3d controller|display controller' || echo "  No PCI graphics controller reported."
fi
if command -v nvidia-smi >/dev/null 2>&1; then
  nvidia-smi || true
else
  echo "  nvidia-smi not found (normal on non-NVIDIA systems)."
fi
if [[ -e /dev/dri/renderD128 ]]; then
  echo "  /dev/dri/renderD128 exists."
else
  echo "  /dev/dri/renderD128 not found; hardware encoding may be unavailable."
fi

echo
echo "Security reminder: VNC/noVNC must listen on 127.0.0.1 and be reached through SSH/private VPN."
echo "This report does not verify provider firewall rules, Steam Remote Play ports, or GPU encoding support."
