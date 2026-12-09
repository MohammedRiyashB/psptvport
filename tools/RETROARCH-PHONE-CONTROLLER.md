# RetroArch Phone Controller (Samsung Tizen)

A small Android/Termux web controller for the RetroArch app already installed on a Samsung Tizen TV.

## How it works

The Termux server connects to Samsung's local remote-control WebSocket API (port 8001, then 8002 fallback). The phone browser sends button presses to Termux; Termux forwards them as Samsung TV remote-key events. The first connection may show an Allow/Accept prompt on the TV. The TV pairing token is saved locally in the Termux home directory, not in this repository.

This is not Bluetooth HID and does not create a real USB/Bluetooth gamepad. RetroArch must receive the relevant TV remote keys. Bind the coloured and number keys in RetroArch under Settings → Input → RetroPad Binds → Port 1 Controls if the defaults do not match the game.

## Run on Android / Termux

    mkdir -p ~/retroarch-phone-controller
    cd ~/retroarch-phone-controller
    curl -L https://raw.githubusercontent.com/MohammedRiyashB/psptvport/feature/retroarch-phone-controller/tools/retroarch-phone-controller.js -o server.js
    curl -L https://raw.githubusercontent.com/MohammedRiyashB/psptvport/feature/retroarch-phone-controller/tools/retroarch-phone-controller.html -o retroarch-phone-controller.html
    npm init -y
    npm install ws
    node server.js

Then open http://localhost:8788 in Chrome on the same phone. The default TV IP is 10.73.17.198; change it if the TV's hotspot IP changes. Keep Termux running.

## Mapped buttons

- D-pad: KEY_UP, KEY_DOWN, KEY_LEFT, KEY_RIGHT
- A/B/X/Y: KEY_RED, KEY_GREEN, KEY_BLUE, KEY_YELLOW
- L/R: KEY_1, KEY_3
- Select: KEY_2
- Start/OK: KEY_ENTER
- Menu: KEY_PLAYPAUSE

The mapping is sent as Samsung TV remote keys. Use RetroArch's input-bind menu to map those keys to the RetroPad buttons used by each core.

## Compatibility notes

- Phone and TV must be on the same Wi-Fi hotspot/network.
- TV network remote control must be enabled and allowed by the TV.
- melonDS can use the basic D-pad and face buttons, but this page does not provide a DS touchscreen/stylus pointer.
- The Core Downloader list shown in this conversation did not include a Nintendo 3DS core; this controller cannot add 3DS emulation.
- A successful WebSocket pairing proves TV remote access only. It does not guarantee every key is mapped by the installed RetroArch build or every core.
- This helper does not install or download ROMs or emulator cores.
