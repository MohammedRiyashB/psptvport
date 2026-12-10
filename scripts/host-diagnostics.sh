#!/usr/bin/env bash
set -u

echo "CloudDeck host diagnostics"
echo "=========================="
printf 'OS: '; . /etc/os-release 2>/dev/null && echo "${PRETTY_NAME:-unknown}" || echo "unknown"
printf 'Architecture: '; uname -m
printf 'Kernel: '; uname -r
printf 'Session type: %s\n' "${XDG_SESSION_TYPE:-unknown}"
printf 'DISPLAY: %s\n' "${DISPLAY:-not set}"
printf 'WAYLAND_DISPLAY: %s\n' "${WAYLAND_DISPLAY:-not set}"

echo
echo "Desktop / streaming tools:"
for cmd in steam sunshine flatpak; do
  if command -v "$cmd" >/dev/null 2>&1; then
    printf '  [found] %s -> %s\n' "$cmd" "$(command -v "$cmd")"
  else
    printf '  [missing] %s\n' "$cmd"
  fi
done

echo
echo "Graphics devices:"
if command -v lspci >/dev/null 2>&1; then
  lspci | grep -Ei 'vga|3d controller|display controller' || echo "  No PCI graphics device reported."
else
  echo "  lspci is not installed; install pciutils to inspect PCI devices."
fi

echo
echo "GPU / encoder tools:"
if command -v nvidia-smi >/dev/null 2>&1; then
  nvidia-smi || true
else
  echo "  nvidia-smi not found (this is normal on non-NVIDIA hosts)."
fi
if [[ -e /dev/dri/renderD128 ]]; then
  echo "  /dev/dri/renderD128 exists."
else
  echo "  /dev/dri/renderD128 not found; hardware video encoding may be unavailable."
fi

echo
echo "Network summary:"
if command -v ip >/dev/null 2>&1; then
  ip -brief address 2>/dev/null || true
else
  echo "  ip command not found."
fi

echo
echo "This report does not test public reachability or open firewall ports."
echo "Do not publish this output if it contains private addresses or machine identifiers."
