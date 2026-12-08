# PSP TV Port

An experimental project to investigate running a PPSSPP-based PSP emulator on the Samsung Tizen TV model UA32T4310BKXXL, with an offline-first interface and PSP game files loaded from USB storage.

## Target device

- Samsung TV: UA32T4310BKXXL
- Reported firmware: T-KTS2UABC-2743.0
- Development device: Android phone with Termux (no PC available)
- Intended installation route: TizenBrew / compatible Tizen package workflow

## Goals

1. Start the app without an internet connection.
2. Show a local game library interface.
3. Investigate whether a Tizen TV web app can enumerate and read PSP ISO/CSO files from a USB drive on this exact firmware.
4. Evaluate a PPSSPP WebAssembly build for compatibility and performance on the TV.
5. Support local game saves and save states if the emulator port and storage APIs permit it.
6. Package a testable Tizen app only after the platform and emulator checks pass.

## Important status

This repository is an initial project scaffold, not a working emulator or installable WGT yet. Tizen WebAssembly support in general does not prove that a particular PPSSPP build will run well on this TV. USB filesystem access, controller input, audio, graphics, memory use, save persistence, and offline startup all require testing on the target device.

## Development stages

- [ ] Identify the TV's actual Tizen runtime/API level and available web-app capabilities.
- [ ] Build a minimal offline Tizen web-app test shell.
- [ ] Test local app startup with the TV disconnected from the internet.
- [ ] Test USB storage enumeration and reading a harmless test file.
- [ ] Evaluate PPSSPP WebAssembly build and licensing/redistribution requirements.
- [ ] Test graphics, audio, remote/controller input, memory and performance.
- [ ] Implement ISO/CSO selection and save-data persistence.
- [ ] Package and validate a WGT for this exact TV.

## Legal note

The app will not include copyrighted PSP game images. Use only game backups you are legally entitled to use.

## Contributions and reports

Please include the exact TV model, firmware version, test steps, and logs when reporting compatibility results. Never publish TV serial numbers, device IDs, passwords, or access tokens.
