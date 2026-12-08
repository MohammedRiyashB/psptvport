# PSP TV Installer

A single-purpose local browser installer for **Samsung UA32T4310BKXXL · Tizen 5.5**. The interface is inspired by PPSSPP's visual hierarchy, focus behavior, screen-state model and theme system. It does not copy PPSSPP source code or include an emulator.

## User experience

The browser page has one primary action: **Install the App**. On page load the local service:

1. Checks current SDB connections.
2. If no TV is connected, scans private local IPv4 networks (bounded to at most /24 per interface) for Samsung SDB TCP port 26101 and connects to a responding TV.
3. Reads the connected TV DUID.
4. Checks for the latest published signed WGT release.

The install action downloads the project's fixed release assets, verifies SHA-256, checks Tizen package metadata and the DUID embedded in the Samsung distributor certificate, transfers the WGT over SDB, and invokes the TV-side package installer. There is no GitHub import control and no local package picker.

## Architecture

- `server.js` — local Node/Express host, bounded LAN discovery, direct SDB protocol client, release lookup, package verification and install orchestration.
- `ui/index.html` — single-screen installer surface.
- `ui/style.css` — responsive navy/cyan visual system with large focusable controls.
- `ui/app.js` — UI state rendering and installation progress polling.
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

The TV and phone must be on the same Wi-Fi. On the TV, enable Developer Mode, enter the phone's LAN IP as the Host PC IP, and restart the TV. Accept the TV authorization prompt if shown.

The installer speaks the SDB transport directly over TCP port 26101 through `adbhost`; it does not call an external shell binary. The actual handshake, DUID command, file push and TV install command still need validation against your physical TV.

## Signing and publishing

The existing `.github/workflows/build-tizen.yml` continues to sign using the already-configured `RiyashTV` author and distributor certificate secrets. This installer does not mint Samsung certificates or access Samsung credentials.

The Tizen build workflow publishes:
- `PSP-TV-Port-0.2.5-SIGNED.wgt`
- `PSP-TV-Port-0.2.5-SIGNED.wgt.sha256`

The distributor certificate must already contain the TV DUID. If the TV identity is absent from that certificate, Samsung-authorized certificate issuance/update is required before a matching WGT can be signed. This is controlled by Samsung's signing process, not something an installer can safely bypass.

## Security and limitations

- Localhost-only server; no public-network binding.
- LAN discovery is bounded to at most a /24 per private IPv4 interface.
- SDB is invoked with `execFile`, not an interpolated shell command.
- Package size is capped at 300 MB and SHA-256 is checked before installation.
- The distributor certificate DUID must match the TV detected at install time.
- A real SDB executable, TV Developer Mode, same-LAN connectivity, a published signed release and TV authorization are required.
- Installation is not reported as successful until the TV installer returns a success-like response. Actual installation still needs a real-TV test.

**Emulator status:** the PSP TV Port app repository currently documents that the PPSSPP WASM runtime is not integrated or tested on the TV. Installing this app does not yet mean PSP games can be launched.

## Checks

```sh
npm install
npm run check
npm test
```
