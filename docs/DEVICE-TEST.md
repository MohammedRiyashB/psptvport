# First device test: Samsung UA32T4310BKXXL

Target information supplied for this project:

- Model: UA32T4310BKXXL
- Firmware: T-KTS2UABC-2743.0
- Installation route: install the signed standalone WGT through the supported Samsung TV developer workflow; the distributor certificate must include this TV's DUID. The TizenBrew module is a separate variant, not the installer for this WGT.

Do not publish the TV serial number or TVkey Device ID in this repository.

## What this build should test

1. The app opens from its installed local package with the TV disconnected from the internet.
2. The home screen appears without loading a website or downloading external assets.
3. With the HP USB drive connected, **Scan USB** lists the mounted removable storage.
4. The scanner finds filenames ending in `.iso`, `.cso`, or `.pbp`, including files in subfolders.
5. Directional keys move focus between controls and game cards; OK selects a card.

## Prepare the USB drive

- Do not format the drive for this test.
- Keep the existing files intact.
- Place one legally obtained PSP backup file in the USB root or a folder such as `PSP/GAME/`.
- This build only lists supported filenames. It does not start games yet.

## Expected current limitation

The PPSSPP emulator runtime is not part of this first shell. Selecting a listed game will show a message that the emulator core is still pending. This is deliberate: USB discovery must be verified on the real TV before connecting the emulator runtime.

## Report back

Send:
- Whether the app opens with Wi-Fi disconnected.
- The exact message shown under **USB STORAGE**.
- The number shown under **GAMES FOUND**.
- Any error displayed after selecting **Scan USB**.

Do not send serial numbers, TVkey IDs, passwords, or certificates.
