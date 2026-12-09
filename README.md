# PSP TV Port — Samsung Tizen

Target TV: Samsung UA32T4310BKXXL, Tizen 5.5 / firmware T-KTS2UABC-2743.0.

This repository contains an experimental standalone Tizen WGT and a TizenBrew web-module variant. It is not yet a working PSP emulator: the PPSSPP WebAssembly runtime has not been integrated or tested on the TV.

## Important architecture

A TizenBrew web module cannot add Tizen privileges to the already-installed TizenBrew host application. The TizenBrew host manifest currently does not declare filesystem.read or externalstorage, so its module service cannot be relied on to enumerate a USB drive.

For USB support, install the standalone WGT built by this repository. Its own config.xml declares filesystem.read, externalstorage, internet and Samsung public network privileges. The WGT also declares its own Tizen service (tizen-service.js) so the HTTP bridge runs in the app service context. The GitHub Actions workflow signs the WGT using the existing Samsung author/distributor certificates supplied as encrypted Actions secrets. Linux signing runs inside a temporary unlocked Secret Service keyring because Tizen stores certificate-password references there. Never commit `.p12`, `.pwd`, `profiles.xml`, private keys, or passwords to this public repository.

## Standalone WGT build

GitHub Actions workflow Build and sign PSP TV Port WGT creates the `PSP-TV-Port-0.2.5-SIGNED.wgt` artifact after XML/JavaScript validation, certificate checks, Tizen signing, and signature-file verification. A successful CI signature does not prove installation or USB access on the actual TV; the artifact still needs a real-TV test.

## USB library

The standalone service uses the Tizen Filesystem API to enumerate mounted removable storage and search for .iso, .cso and .pbp files. The scan has depth, directory and result limits. The service exposes bounded byte-range reads for future PPSSPP integration. Samsung's API requires filesystem read access and the external-storage privilege for removable drives.

## Phone controller

The TV service provides a local HTTP controller page on port 8765. The TV app displays the TV's LAN address and a six-digit pairing PIN. The phone and TV must be connected to the same Wi-Fi hotspot/network. The controller uses HTTP polling, not Bluetooth or WebSockets, to maintain compatibility with the older Tizen 5.5 browser engine. After the controller page is loaded, input traffic stays on the local network; mobile data is not required.

## Experimental RetroArch Network RetroPad controller

A separate Termux-hosted phone touch controller is available under `tools/`. It sends RetroArch User 1 RetroPad input over UDP (default base port `55400`) and sends the RetroArch Menu command over the separate Network Commands UDP port (default `55355`). It does not use the Samsung TV remote WebSocket or Bluetooth.

This helper is independent of the WGT's HTTP controller on port `8765`; do not mix the two services or their ports. The helper's setup, one-command Termux updater, port notes and current limitations are documented in [RETROARCH-PHONE-CONTROLLER.md](tools/RETROARCH-PHONE-CONTROLLER.md). Update files with [update-retroarch-phone-controller.sh](tools/update-retroarch-phone-controller.sh).

The phone helper is an experimental integration and has not yet been verified end-to-end on the target TV. It currently provides DS-style digital RetroPad buttons; Nintendo DS touchscreen/stylus input and analog-stick gestures are not included.

## Emulator status

PPSSPP is not integrated. An experimental WebAssembly build workflow exists, but its artifact is not a usable emulator in this app yet. Remaining work includes integrating a TV-tested PPSSPP build, connecting the USB byte-range reader to its virtual filesystem, mapping remote/controller input and implementing persistent save data. Do not expect a game to boot until these steps are complete and tested on the target TV.

## Offline status

The standalone WGT contains its UI and service assets locally. Once installed and launched, local USB library and phone-controller traffic are designed to work without mobile data or Internet access. Actual offline cold-start behavior still requires a TV test.

## References

- TizenBrew module format: https://github.com/reisxd/TizenBrew/blob/main/docs/MODULES.md
- Samsung Filesystem API: https://developer.samsung.com/smarttv/develop/api-references/tizen-web-device-api-references/filesystem-api.html
- Samsung USB storage guide: https://developer.samsung.com/smarttv/develop/guides/data-handling/handling-usb-storages.html
- Samsung Web Engine specifications: https://developer.samsung.com/smarttv/develop/specifications/web-engine-specifications.html
- PPSSPP WebAssembly community fork: https://github.com/root-hunter/ppsspp-wasm

Use only game backups you are legally entitled to use. Never commit TV serial numbers, device IDs, passwords, certificates, private keys or access tokens.
