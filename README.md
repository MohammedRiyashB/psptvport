# PSP TV Port

An experimental offline-first PPSSPP port investigation for Samsung Tizen TVs. The initial UI targets the Samsung UA32T4310BKXXL supplied by the project owner.

## Target device

- TV model: UA32T4310BKXXL
- Firmware: T-KTS2UABC-2743.0
- Development device: Android phone with Termux (no PC available)
- Intended install/test route: TizenBrew, subject to package compatibility

## Current build: 0.1.0 shell

The repository now contains a local Tizen web-app shell:

- `config.xml` — Samsung TV profile, application ID, Tizen 5.0 minimum API and filesystem read privilege.
- `index.html` and `css/app.css` — locally bundled, offline-first TV library screen.
- `js/app.js` — Tizen removable-storage enumeration, recursive ISO/CSO/PBP filename scan, and directional remote focus navigation.
- `docs/DEVICE-TEST.md` — first real-TV test checklist.

The UI and scan code do not load remote websites, scripts, fonts, or images. Samsung documents the TV Filesystem API for listing mounted removable USB storage; removable storage labels use the `removable_` prefix. The code uses the read-only filesystem mode and requests only the `filesystem.read` privilege.

## Important status and limitations

This is a source-level development shell, **not yet a signed, installable WGT and not a working PSP emulator**. A selected game currently displays a message because the PPSSPP runtime has not been integrated. USB listing must still be tested on the actual TV and firmware. Loading multi-gigabyte ISO/CSO files into a WebAssembly runtime, graphics/audio performance, gamepad/remote mapping, saves, and save states are future engineering tasks.

The app shell is designed to open offline because all current UI assets are packaged locally. Real-TV offline launch and USB access remain unverified until tested on the target device.

## Development stages

- [x] Create offline-first local web-app UI.
- [x] Add Samsung Tizen TV config and filesystem read privilege.
- [x] Add USB storage enumeration and recursive PSP file-name scan.
- [x] Add basic directional remote focus navigation.
- [ ] Test offline startup on the target TV.
- [ ] Test HP USB detection and file listing on the target TV.
- [ ] Build and validate a signed WGT package for this TV.
- [ ] Evaluate and integrate a compatible PPSSPP WebAssembly/native runtime.
- [ ] Implement file-backed game loading, save data and save states.
- [ ] Test audio, graphics, performance and controller mapping.

## Legal note

The repository does not include PSP game images. Use only game backups you are legally entitled to use.

## Security

Never commit TV serial numbers, TVkey Device IDs, passwords, signing certificates, private keys, or access tokens.
