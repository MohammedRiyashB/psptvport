# PSP TV Installer

A single-purpose local browser installer for **Samsung UA32T4310BKXXL · Tizen 5.5**. The interface is inspired by PPSSPP's visual hierarchy, focus behavior, screen-state model and theme system. It does not copy PPSSPP source code or include an emulator.

## User experience

The browser page asks for the Samsung TV's IPv4 address, then provides **Connect to TV**, **Install PSP TV Port**, and a separate **Install RetroTV** action. Each app has its own signed-package status, checksum verification and installation result. It does not scan the network. The local service connects only to the IP entered by the user on SDB TCP port 26101, reads the TV DUID, and checks the latest published signed WGT release.

The install action downloads the project's fixed release assets, verifies SHA-256, checks Tizen package metadata and the DUID embedded in the Samsung distributor certificate, transfers the WGT over SDB, and invokes the TV-side package installer. There is no GitHub import control and no local package picker.

## Architecture

- `server.js` — local Node/Express host, bounded manual-IP connection, direct SDB protocol client, separate PSP and RetroTV release lookups, package verification and install orchestration.
- `ui/index.html` — single-screen installer surface.
- `ui/style.css` — responsive navy/cyan visual system with large focusable controls.
- `ui/app.js` — independent PSP and RetroTV button state, progress and result rendering.
- `server.test.js` — parser and bounded subnet unit tests.

The server binds to `127.0.0.1` and serves a distinct URL: `http://127.0.0.1:8795/psp-installer`. It does not expose arbitrary shell arguments or a package upload endpoint.

## Termux

Requirements: Node.js 18.17+ and network access to the TV. The installer uses the pure-JavaScript `adbhost` SDB protocol transport (the same direct-host transport pattern used by TizenBrew Installer), so a separate `sdb` executable is not required.

```sh
cd ~/psptvport/installer
npm install
npm start
```

Open `http://127.0.0.1:8795/psp-installer` in the phone browser.

The TV and phone must be on the same phone hotspot. On the TV, enable Developer Mode, enter the phone's hotspot IP as the Host PC IP, and restart the TV. In the browser installer, enter the TV's IP shown in the phone hotspot's connected-device list and tap **Connect to TV**. Accept the TV authorization prompt if shown.

The installer speaks the SDB transport directly over TCP port 26101 through `adbhost`; it does not call an external shell binary. The actual handshake, DUID command, file push and TV install command still need validation against your physical TV.

## Signing and publishing

The existing `.github/workflows/build-tizen.yml` continues to sign using the already-configured `RiyashTV` author and distributor certificate secrets. This installer does not mint Samsung certificates or access Samsung credentials.

The PSP Tizen build workflow publishes:
- `PSP-TV-Port-0.2.5-SIGNED.wgt`
- `PSP-TV-Port-0.2.5-SIGNED.wgt.sha256`

The new `.github/workflows/build-retrotv.yml` fetches a pinned RetroTV source revision, packages its Tizen web app, and signs it with the same `RiyashTV` profile. It refuses to publish if the distributor certificate SAN does not contain the configured TV DUID. When successful, it publishes `RetroTV-0.1.0-SIGNED.wgt` and its `.sha256` file under release tag `retrotv-v0.1.0`.\n\nThe RetroTV button remains disabled until that signed release exists. The distributor certificate must already contain the TV DUID. If the TV identity is absent from that certificate, Samsung-authorized certificate issuance/update is required before a matching WGT can be signed. This is controlled by Samsung's signing process, not something an installer can safely bypass.

## Security and limitations

- Localhost-only server; no public-network binding.
- The browser can connect only to a private IPv4 address entered by the user; it does not scan the LAN.
- Only fixed SDB service commands are sent over the direct protocol connection; the browser cannot supply remote shell commands.
- Package size is capped at 300 MB and SHA-256 is checked before installation.
- The distributor certificate DUID must match the TV detected at install time for both apps. RetroTV's upstream README reports proof-of-concept testing on a Tizen 6.0 AU7700; the upstream config targets Tizen 5.0+, but operation on your Tizen 5.5 model still needs an actual TV test.
- TV Developer Mode, same-LAN connectivity, a published signed release and TV authorization are required.
- Installation is not reported as successful until the TV installer returns a success-like response. Actual installation still needs a real-TV test.

**Emulator status:** the PSP TV Port app repository currently documents that the PPSSPP WASM runtime is not integrated or tested on the TV. Installing this app does not yet mean PSP games can be launched.

## Checks

```sh
npm install
npm run check
npm test
```
