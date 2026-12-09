# DS Link Controller — Samsung Tizen / RetroArch

A phone touch controller for RetroArch on a Samsung Tizen TV. It uses the TV's local Samsung remote-control WebSocket API, not Bluetooth HID.

## Low-latency changes

- The browser opens one persistent WebSocket to the local Termux server at /input.
- Button events use that connection; the page no longer sends an HTTP request for every press.
- The old 150 ms repeat timer and 1-second status polling loop are removed.
- D-pad, A/B/X/Y and L/R send explicit Press and Release events.
- Select, Start and RetroArch Menu send a single Click.
- Connection status is pushed to the browser over the same local WebSocket.
- If the browser disconnects while a key is held, the server releases that key.

## Run on Android / Termux

    mkdir -p ~/retroarch-phone-controller
    cd ~/retroarch-phone-controller

    curl -fsSL https://raw.githubusercontent.com/MohammedRiyashB/psptvport/feature/retroarch-ds-controller-smooth/tools/retroarch-phone-controller.js -o server.js
    curl -fsSL https://raw.githubusercontent.com/MohammedRiyashB/psptvport/feature/retroarch-ds-controller-smooth/tools/retroarch-phone-controller.html -o retroarch-phone-controller.html

    test -f package.json || npm init -y
    npm install ws
    node server.js

Open http://localhost:8788 in Chrome on the same phone. Keep Termux open. The phone and TV must remain on the same Wi-Fi hotspot.

Default TV IP: 10.73.17.198. Change it on the page if the TV's address changes.

## Button mapping

| Touch control | Samsung TV key |
|---|---|
| D-pad | KEY_UP, KEY_DOWN, KEY_LEFT, KEY_RIGHT |
| A / B / X / Y | KEY_RED / KEY_GREEN / KEY_BLUE / KEY_YELLOW |
| L / R | KEY_1 / KEY_3 |
| Select | KEY_2 |
| Start | KEY_ENTER |
| RetroArch Menu | KEY_PLAYPAUSE |

If the keys are not mapped by the installed RetroArch build, open Settings → Input → RetroPad Binds → Port 1 Controls and bind the TV keys. A TV remote WebSocket connection does not guarantee every remote key is mapped by RetroArch.

## Limits

- Nintendo DS touchscreen/stylus coordinates are not sent by Samsung's remote-key API. This page provides the physical DS button set, not a stylus digitizer.
- The skin is an original responsive DS-style layout using common DS control placement. No proprietary DraStic source code or app artwork is bundled.
- The exact ds.zip mentioned by the project owner was not present in this repository branch or as an attached file during this update. A separate ZIP needs to be added to the repository or its GitHub URL provided before its exact assets can be matched.
