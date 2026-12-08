# PPSSPP on Samsung Tizen: implementation notes

## Current status

This repository's original WGT is a PSP file-library shell, not an emulator. It scans for `.iso`, `.cso` and `.pbp` files but did not contain PPSSPP code. This branch adds a TizenBrew application-module manifest and an experimental TV-side service bridge. The bridge is not a substitute for the PPSSPP runtime.

## Target TV

The target model recorded for this project is Samsung UA32T4310BKXXL. Samsung's TV model-year table maps 2020 TVs to Tizen 5.5 / Chromium M69. Samsung documents WebAssembly support from Tizen 5.5, so a WebAssembly port is a plausible route; it still needs on-device testing.

## Why the current PPSSPP Web build cannot simply be copied

The community `root-hunter/ppsspp-wasm` branch is an unofficial Emscripten build. Its current CMake settings enable WebGL 2, pthreads, WebAssembly SIMD, BigInt integration, and a 512 MiB initial / 4 GiB maximum linear memory. The TV's M69-based browser is much older than modern Chromium, so the current build must not be assumed compatible.

The Tizen-targeted build should be a separate compatibility profile:
- keep the PPSSPP source and its GPL license notices intact;
- disable pthreads and SIMD first, and do not require SharedArrayBuffer;
- disable WebAssembly BigInt imports unless the TV test proves they work;
- lower the initial and maximum WASM memory settings for the TV;
- keep a WebGL 2 render path only after a runtime capability test; otherwise investigate a GLES2/WebGL1 renderer build;
- test boot, menu, ISO load, audio, 2D and 3D rendering, save states, and sustained frame pacing on the actual TV.

A successful CI build is not proof that the TV can run it smoothly.

## Local phone controller design

The TizenBrew service bridge listens on TCP port 8765 on the TV's LAN interface. With the TV connected to the phone's hotspot, the phone opens `http://<TV-IP>:8765/controller` and enters the short pairing PIN displayed by the TV page. Input is relayed over a local WebSocket connection. No Bluetooth or internet access is required while both devices remain on the same hotspot network.

The Wi-Fi hotspot is still a Wi-Fi connection; it is simply a local network and does not need mobile data. The bridge is experimental until tested on the user's TV and phone.

## USB game files

The Tizen-side service uses the Tizen Filesystem API to enumerate mounted removable storage and provides bounded byte-range reads. This avoids copying a complete multi-gigabyte ISO into JavaScript memory. The eventual PPSSPP WebAssembly integration must mount/read those byte ranges through an Emscripten-compatible virtual filesystem; that integration is not yet complete.

## TizenBrew module loading and offline caveat

A TizenBrew app module is fetched through TizenBrew's module service. Initial module metadata and app assets are fetched from jsDelivr/GitHub, so this module should not be described as guaranteed to cold-launch offline. The goal is to cache the emulator assets and prove offline launch separately. Local gameplay and phone-controller traffic are designed to stay on the hotspot LAN.

## Test checklist

- Confirm TizenBrew launches this GitHub module and starts `tizen-service.js`.
- Confirm `/api/info` reports the TV's hotspot-side IPv4 address.
- Confirm mounted USB storage appears in `/api/games`.
- Verify HTTP range reads on a real ISO without loading it all into RAM.
- Pair a phone from the same hotspot; check button press/release latency and disconnect recovery.
- Confirm USB gamepads through Samsung's Gamepad API and the TV remote through key events.
- Only after the above, integrate and test the Tizen-compatible PPSSPP WASM build.

## Upstream and platform references

- Samsung Smart TV WebAssembly support: https://developer.samsung.com/smarttv/develop/extension-libraries/webassembly/webassembly.html
- Samsung Web engine versions and feature table: https://developer.samsung.com/smarttv/develop/specifications/web-engine-specifications.html
- Samsung TV USB filesystem API: https://developer.samsung.com/smarttv/develop/api-references/tizen-web-device-api-references/filesystem-api.html
- Samsung TV Gamepad API: https://developer.samsung.com/smarttv/develop/guides/user-interaction/gamepad.html
- Community PPSSPP WebAssembly fork: https://github.com/root-hunter/ppsspp-wasm
- TizenBrew module documentation: https://github.com/reisxd/TizenBrew/blob/main/docs/MODULES.md
