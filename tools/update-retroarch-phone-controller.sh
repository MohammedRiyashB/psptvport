#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

BRANCH="feature/retroarch-ds-controller-smooth"
BASE_URL="https://raw.githubusercontent.com/MohammedRiyashB/psptvport/${BRANCH}/tools"
TARGET="${HOME}/retroarch-phone-controller"
TMP_DIR="$(mktemp -d "${HOME}/.retroarch-controller-update.XXXXXX")"

cleanup() {
  rm -rf "${TMP_DIR}"
}
trap cleanup EXIT

mkdir -p "${TARGET}"

echo "[1/4] Downloading updated RetroArch controller files..."
curl -fsSL --retry 3 "${BASE_URL}/retroarch-phone-controller.js" -o "${TMP_DIR}/server.js"
curl -fsSL --retry 3 "${BASE_URL}/retroarch-phone-controller.html" -o "${TMP_DIR}/retroarch-phone-controller.html"

echo "[2/4] Checking JavaScript syntax..."
node --check "${TMP_DIR}/server.js"

echo "[3/4] Backing up and installing files..."
if [ -f "${TARGET}/server.js" ]; then
  cp "${TARGET}/server.js" "${TARGET}/server.js.bak"
fi
if [ -f "${TARGET}/retroarch-phone-controller.html" ]; then
  cp "${TARGET}/retroarch-phone-controller.html" "${TARGET}/retroarch-phone-controller.html.bak"
fi
mv "${TMP_DIR}/server.js" "${TARGET}/server.js"
mv "${TMP_DIR}/retroarch-phone-controller.html" "${TARGET}/retroarch-phone-controller.html"

cd "${TARGET}"
if [ ! -f package.json ]; then
  npm init -y >/dev/null
fi
npm install ws

echo "[4/4] Update complete."
echo "Start the controller with:"
echo "cd ~/retroarch-phone-controller && node server.js"
