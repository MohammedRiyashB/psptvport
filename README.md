# PSP TV Port — Samsung Tizen

An experimental PSP emulator port for Samsung Tizen TV. Target device recorded for this project: **UA32T4310BKXXL**, firmware **T-KTS2UABC-2743.0**.

## Current feature branch

Branch: `ppsspp-tizen-wifi-controller`

This branch is an engineering prototype, not a finished emulator.

- TizenBrew app-module manifest and TV-side service.
- TV-side removable USB discovery for `.iso`, `.cso`, and `.pbp`.
- Bounded HTTP byte-range reads for large USB game files.
- Phone controller page served by the TV on the same local Wi-Fi/hotspot network.
- Six-digit pairing PIN displayed in the TV app.
- WebSocket input relay from phone to the TV app.
- Input-event adapter points for TV remote keys and USB gamepads.
- Separate GitHub Actions workflow for a Tizen 5.5 / Chromium M69 compatibility build of the community PPSSPP WebAssembly source.

## Add the experimental module in TizenBrew

1. Open TizenBrew on the TV.
2. Open **Module Manager** and choose **Add GitHub**.
3. Enter this repository and branch:

   `MohammedRiyashB/psptvport@ppsspp-tizen-wifi-controller`

4. Launch **PSP TV Port** from TizenBrew.

The service starts when TizenBrew loads the module. The TV screen should show a phone-controller URL and a six-digit pairing PIN if the local service started successfully.

## Phone controller over your hotspot

1. Turn on the phone's Wi-Fi hotspot.
2. Connect the Samsung TV to that hotspot.
3. Keep the phone on its own hotspot; Bluetooth pairing is not used.
4. Read the **PHONE CONTROLLER** address and **PAIR PIN** on the TV screen.
5. Open that address in the phone browser and enter the PIN.

Controller traffic stays on the local hotspot network. Mobile data and Internet access are not needed for the phone-to-TV input relay itself. This is still a Wi-Fi connection: the phone and TV must be on the same local network.

## USB game files

Put your legally obtained PSP backups on the USB drive. The prototype searches mounted removable storage for `.iso`, `.cso`, and `.pbp` files. The Tizen service exposes game-file byte ranges so a future PPSSPP WebAssembly filesystem adapter does not need to copy an entire multi-gigabyte ISO into browser memory.

USB discovery and range reads are not yet verified on the target TV. Samsung's Tizen Filesystem API requires the `http://tizen.org/privilege/filesystem.read` privilege. The current TizenBrew host manifest does not declare that privilege, and an app module cannot add a host-level Tizen privilege. The local Wi-Fi controller service can run independently, but USB scanning requires a TizenBrew host build that declares the filesystem privilege or another permitted USB-access route. The app also cannot boot a game until the PPSSPP runtime is integrated.

## PPSSPP build

The workflow **Build PPSSPP for Samsung Tizen 5.5** builds the community WebAssembly PPSSPP fork with an older-browser compatibility profile:

- SIMD disabled
- pthreads and pthread worker pool disabled
- WebAssembly BigInt imports disabled
- WebGL 2 / GLES 3 retained for the first device test
- 256 MiB initial memory and 1 GiB maximum memory

The build output is an experimental artifact. It is not yet integrated into the TizenBrew app. The next required work is to add a TV-tested Emscripten shell, map the TV's range-read USB endpoint into PPSSPP's virtual filesystem, connect the `psptv-input` events to PPSSPP input, and implement save-data persistence.

## Offline limitations

TizenBrew resolves module metadata and module assets through its module CDN. Therefore, offline cold launch after a restart is **not guaranteed** by this prototype. Once the app and runtime assets are locally available, gameplay and phone-controller traffic are designed to work without mobile data or Internet access. Offline cold launch still needs a separate cache/package solution and a real-TV test.

## Compatibility and validation status

| Feature | Current status |
|---|---|
| PSP game library UI | Implemented |
| TizenBrew module metadata/service | Added on feature branch |
| USB ISO/CSO/PBP discovery | Prototype; real-TV test pending |
| Large-file range reads | Prototype; real-TV test pending |
| Phone controller via hotspot Wi-Fi | Prototype; real-TV test pending |
| TV remote navigation | Basic UI navigation |
| USB gamepad input adapter | Added; device test pending |
| PPSSPP runtime | Build workflow added; not integrated yet |
| Save data / save states | Not implemented |
| Offline cold launch | Not guaranteed |
| Smooth full-speed gameplay | Not verified |

Do not describe this project as a working PSP emulator until a game is actually booted and tested on the target TV.

## Upstream and platform references

- PPSSPP WebAssembly community fork: https://github.com/root-hunter/ppsspp-wasm
- TizenBrew module format: https://github.com/reisxd/TizenBrew/blob/main/docs/MODULES.md
- Samsung Web Engine specifications: https://developer.samsung.com/smarttv/develop/specifications/web-engine-specifications.html
- Samsung WebAssembly guide: https://developer.samsung.com/smarttv/develop/extension-libraries/webassembly/webassembly.html
- Samsung filesystem API: https://developer.samsung.com/smarttv/develop/api-references/tizen-web-device-api-references/filesystem-api.html
- Samsung Gamepad API: https://developer.samsung.com/smarttv/develop/guides/user-interaction/gamepad.html

Use only game backups you are legally entitled to use. Do not commit TV serial numbers, TVkey Device IDs, passwords, certificates, private keys, or access tokens.
