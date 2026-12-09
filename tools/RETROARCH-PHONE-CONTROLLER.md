# RetroArch Network RetroPad Phone Controller

A touch controller for RetroArch on Samsung Tizen TV. It sends native RetroArch Network RetroPad input over UDP from the Android phone through the local Termux server. It does not use Samsung TV Remote WebSocket ports 8001/8002 or Bluetooth HID.

## RetroArch TV setup

On the TV, in RetroArch:

1. Settings → Network → enable **Network RetroPad**.
2. Enable the Network RetroPad receiver for **User 1** (Port 1).
3. Set **Network RetroPad Base Port** to `55400`.
4. Enable **Network Commands** if you want the on-screen RetroArch Menu button to send `MENU_TOGGLE`. Its default UDP port is `55355`.

The Network RetroPad input port is separate from Netplay TCP port `55435`. Do not use the Netplay port for this controller.

## Run on Android / Termux

    mkdir -p ~/retroarch-phone-controller
    cd ~/retroarch-phone-controller

    curl -fsSL https://raw.githubusercontent.com/MohammedRiyashB/psptvport/feature/retroarch-ds-controller-smooth/tools/retroarch-phone-controller.js -o server.js
    curl -fsSL https://raw.githubusercontent.com/MohammedRiyashB/psptvport/feature/retroarch-ds-controller-smooth/tools/retroarch-phone-controller.html -o retroarch-phone-controller.html

    test -f package.json || npm init -y
    npm install ws
    node server.js

Open `http://localhost:8788` in Chrome on the same phone. Keep Termux open. Phone and TV must stay on the same Wi-Fi hotspot.

Default TV IP: `10.73.17.198`. Enter the TV's current IP in the controller page if it changes.

Optional environment variables:

- `TV_IP`: default TV address.
- `RETROPAD_PORT`: default `55400` (User 1).
- `NETWORK_COMMAND_PORT`: default `55355`.

## Button mapping

| Touch control | RetroPad input |
|---|---|
| D-pad | Up / Down / Left / Right |
| A | RetroPad A |
| B | RetroPad B |
| X | RetroPad X |
| Y | RetroPad Y |
| L / R | L / R |
| Select | Select |
| Start | Start |
| RetroArch Menu | `MENU_TOGGLE` over Network Commands |

The server sends RetroArch's `remote_joypad_message` datagram format to the TV: player port 0 (User 1), joypad device, index 0, button ID and pressed/released state. Held buttons send explicit press and release states. The menu button uses the separate Network Commands interface.

## Important limitations

- UDP has no connection handshake or acknowledgement. The page can confirm that it is configured to send to the selected TV IP, but only a button test in RetroArch can confirm that the TV is receiving input.
- This is a physical RetroPad button controller. It does not currently send Nintendo DS touchscreen/stylus coordinates.
- If input does not appear, verify that Network RetroPad and its User 1 receiver are enabled on the TV, the TV IP is correct, and the TV and phone are on the same hotspot.
