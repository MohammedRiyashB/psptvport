# EmuTV

A new Samsung Tizen TV web-app project targeting Tizen 5.5.

## Current starter
- TV-friendly home screen and remote-focusable controls.
- EmulatorJS loader integration for selected emulator cores.
- Local game-file picker; the user supplies their own legally obtained game files.
- No ROMs or BIOS files are bundled.

## Important testing notes
- This is an experimental starter, not a tested signed TV package.
- USB file-picker access depends on the Samsung TV firmware and must be tested on the target TV.
- EmulatorJS is loaded from its public CDN, so an internet connection is required.
- Core availability and performance vary by Tizen browser/hardware.
- The app still needs a Tizen TV icon, packaging, signing with the owner's certificate profile, installation, and on-device testing.

## Build target
Samsung Tizen TV 5.5 web application (.wgt).