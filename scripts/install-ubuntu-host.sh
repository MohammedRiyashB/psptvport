#!/usr/bin/env bash
set -Eeuo pipefail

# CloudDeck host installer for Ubuntu 22.04/24.04 x86-64.
# Review this script before running. It does not provision a cloud VM.

if [[ "${EUID}" -eq 0 ]]; then
  echo "Run this script as your normal user; it will request sudo when needed." >&2
  exit 1
fi

if [[ ! -r /etc/os-release ]]; then
  echo "Cannot identify the operating system." >&2
  exit 1
fi
# shellcheck disable=SC1091
source /etc/os-release

if [[ "${ID:-}" != "ubuntu" ]]; then
  echo "This installer currently supports Ubuntu only (detected: ${PRETTY_NAME:-unknown})." >&2
  exit 1
fi

if [[ "$(dpkg --print-architecture)" != "amd64" ]]; then
  echo "This installer currently targets x86-64 (amd64) Ubuntu hosts." >&2
  exit 1
fi

if [[ "${VERSION_ID:-}" != "22.04" && "${VERSION_ID:-}" != "24.04" ]]; then
  echo "Use Ubuntu 22.04 or 24.04. Detected: ${VERSION_ID:-unknown}" >&2
  exit 1
fi

echo "This installs the Steam client and optionally Sunshine."
echo "It does not install games, create a cloud VM, or open internet-facing ports."
read -r -p "Continue? [y/N] " answer
case "${answer}" in
  y|Y|yes|YES) ;;
  *) echo "Cancelled."; exit 0 ;;
esac

sudo -v
sudo apt-get update
sudo apt-get install -y software-properties-common ca-certificates curl flatpak
sudo dpkg --add-architecture i386
sudo add-apt-repository -y multiverse
sudo apt-get update

echo "Installing Steam from Ubuntu's enabled repositories..."
sudo apt-get install -y steam-installer

echo
read -r -p "Also install Sunshine for the optional Moonlight route? [y/N] " sunshine_answer
case "${sunshine_answer}" in
  y|Y|yes|YES)
    flatpak remote-add --user --if-not-exists flathub https://flathub.org/repo/flathub.flatpakrepo
    flatpak install --user --noninteractive flathub dev.lizardbyte.app.Sunshine
    echo
    echo "Sunshine is installed. Run its required permission/setup helper once:"
    echo "  flatpak run --command=additional-install.sh dev.lizardbyte.app.Sunshine"
    echo "Then launch it from your desktop app menu or run:"
    echo "  flatpak run dev.lizardbyte.app.Sunshine"
    ;;
  *)
    echo "Skipped Sunshine. Steam Link uses Steam Remote Play and does not need Sunshine."
    ;;
esac

cat <<'EOF'

Installation commands completed.

Next:
  1. Start Steam from the desktop menu and sign in.
  2. In Steam: Settings -> Remote Play -> Enable Remote Play.
  3. On Android, open the official Steam Link app and pair the host.
  4. Keep the host running while streaming.

For Moonlight, complete the Sunshine setup helper and use the Moonlight Android app.
EOF
