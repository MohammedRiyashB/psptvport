# PSP TV Port

An experimental offline-first PPSSPP port investigation for Samsung Tizen TVs. The initial UI targets the Samsung UA32T4310BKXXL supplied for this project.

## Target device

- TV model: UA32T4310BKXXL
- Firmware: T-KTS2UABC-2743.0
- Development device: Android phone with Termux (no PC available)
- Intended installation route: TizenBrew, subject to package compatibility

## Current build: 0.1.0 shell

- `config.xml` — Samsung TV profile, application ID, Tizen 5.0 minimum API and filesystem read privilege.
- `index.html` and `css/app.css` — locally bundled offline-first TV library screen.
- `js/app.js` — Tizen removable-storage enumeration, recursive ISO/CSO/PBP filename scan, and directional remote focus navigation.
- `docs/DEVICE-TEST.md` — first real-TV test checklist.
- `.github/workflows/build-tizen.yml` — GitHub Actions source validation and WGT archive packaging.

The app's current UI files are local; it does not load remote scripts, fonts, images, or web pages. Samsung documents `listStorages()` and `removable_...` roots for external storage. The app requests `filesystem.read` only and opens storage in read-only mode.

## Install through TizenBrew Installer (GitHub import)\n\nThe build workflow publishes a GitHub Release containing a `.wgt` asset. In the TV version of TizenBrew Installer, choose **Import from GitHub** and enter `MohammedRiyashB/psptvport`. The installer reads the latest GitHub Release and selects its first `.wgt` or `.tpk` asset.\n\n**Signing limitation:** the workflow currently publishes an unsigned WGT for packaging and installer-path testing. TizenBrew Installer can re-sign packages on Tizen 7+ when its Samsung author/distributor certificate setup is completed. On older Tizen versions it does not perform that re-signing step, so this unsigned package may be rejected. Do not treat a published release as proof of installability.\n\n## Build from an Android phone

1. Open the repository's **Actions** tab on GitHub.
2. Select **Build Tizen web package**.
3. Tap **Run workflow** on the `main` branch.
4. When the run completes, open it and download the artifact named `PSP-TV-Port-0.1.0-UNSIGNED`.

The workflow checks that required files exist, validates `config.xml` as XML, checks JavaScript syntax, creates a `.wgt` ZIP archive, and tests the archive.

**Important: the workflow artifact is unsigned. It is a packaging/test artifact, not guaranteed to install on a Samsung TV.** Samsung's normal TV SDK packaging flow signs WGT packages using a configured certificate profile. A valid author/distributor certificate and compatible signing toolchain are still needed for an installable package. Do not install this unsigned artifact unless the chosen TizenBrew workflow explicitly supports it and you understand its trust requirements.

## Signing

See [docs/SIGNING.md](docs/SIGNING.md) for the Samsung TV certificate requirements and the safe signing workflow. No Samsung certificate has been created or added to this repository; the current WGT remains unsigned.

## TizenBrew and offline requirements

See [docs/TIZENBREW-OFFLINE-LIMITS.md](docs/TIZENBREW-OFFLINE-LIMITS.md). TizenBrew app modules are server-served web pages, and USB access through the Tizen filesystem API is not guaranteed inside them. The TizenBrew route is experimental; do not claim fully offline launch or USB scanning until tested on the target TV. Keep the native local-asset WGT route as a separate path for testing direct Tizen filesystem access.

## Emulator status

This is not a working PSP emulator yet. Selecting a game currently displays a message because PPSSPP has not been integrated. USB listing must be tested on the actual TV and firmware. Loading multi-gigabyte ISO/CSO files into a WebAssembly runtime, graphics/audio performance, controller mapping, save data, and save states remain future engineering tasks.

The app shell is designed to open offline because its current assets are packaged locally. Real-TV offline launch and USB access remain unverified until tested on the target device.

## Development stages

- [x] Create offline-first local web-app UI.
- [x] Add Samsung Tizen TV config and filesystem read privilege.
- [x] Add USB storage enumeration and recursive PSP file-name scan.
- [x] Add basic directional remote focus navigation.
- [x] Add GitHub Actions validation and unsigned WGT archive build.
- [ ] Create or configure a valid Samsung/Tizen signing certificate profile.
- [ ] Build and validate a signed WGT for this TV.
- [ ] Test offline startup and HP USB detection on the target TV.
- [ ] Evaluate and integrate a compatible PPSSPP runtime.
- [ ] Implement file-backed game loading, save data and save states.
- [ ] Test audio, graphics, performance and controller mapping.

## Legal and security notes

The repository does not include PSP game images. Use only game backups you are legally entitled to use. Never commit TV serial numbers, TVkey Device IDs, passwords, signing certificates, private keys, or access tokens.
