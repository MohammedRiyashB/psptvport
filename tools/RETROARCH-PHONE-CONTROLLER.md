# RetroArch Network RetroPad Phone Controller

A phone touch controller for RetroArch on Samsung Tizen TV. The Android phone sends native RetroArch Remote RetroPad messages over UDP through a small local Termux web server. It does not use Samsung TV Remote WebSocket ports 8001/8002, Bluetooth HID, or Netplay.

## TV setup

On the TV, in RetroArch:

1. Open **Settings → Network**.
2. Turn **Network RetroPad** ON.
3. Enable the **User 1** Network RetroPad receiver (Port 1).
4. Set **Network RetroPad Base Port** to `55400`. User 1 is zero-based index 0, so its actual listening port is Base Port + 0 = UDP `55400`.
5. Turn **Network Commands** ON only if you want the controller's RetroArch Menu button. Its default UDP port is `55355`.

Keep Netplay TCP port `55435` separate. It is not used by this phone controller. Do not set the Network Commands port to the RetroPad port: they are separate UDP interfaces.

**Device Index / Device Name = N/A is not the Network RetroPad receiver.** Those Port 1 Controls fields describe a locally attached physical controller. RetroArch merges Network RetroPad input into User 1 separately, so a physical Device Index does not need to be selected for this network controller.

If the optional **Network RetroPad: First Sender Only** setting exists, leave it OFF for initial testing. When ON, the first sender's IP address is remembered until RetroArch restarts.

## Update and run on Android / Termux

The updater downloads the latest server and web page from this branch, keeps the old files as `.bak` backups, checks the Node.js syntax, and installs the existing `ws` dependency.

Run this single command in Termux:

    curl -fsSL https://raw.githubusercontent.com/MohammedRiyashB/psptvport/feature/retroarch-ds-controller-smooth/tools/update-retroarch-phone-controller.sh | bash

Then start the controller:

    cd ~/retroarch-phone-controller && node server.js

Open `http://localhost:8788` in Chrome on the same phone. Keep Termux open while playing. The phone and TV must remain on the same Wi-Fi hotspot.

Default TV IP: `10.73.17.198`. Enter the TV's current IP on the page if it changes.

## Ports shown in the phone page

- **RetroPad Base UDP Port:** `55400` by default. This is the receiver for User 1.
- **Network Commands UDP Port:** `55355` by default. Used only by the RetroArch Menu button.
- **Netplay TCP port:** not used by this controller.

Both UDP ports can be changed in the phone page to match the TV's actual settings. Do not confuse the Netplay TCP port with either UDP port.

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

The server sends the 20-byte little-endian RetroArch remote message: player/user index 0, joypad device, index 0, button ID, pressed/released state, and the required trailing structure padding. It sends press and release states separately. Held controls are released when the browser input connection closes or the server is stopped.

## Important limits and troubleshooting

- UDP is fire-and-forget: it has no connection handshake or acknowledgement. **TARGET SET** means the phone has selected the TV address and ports; it does not prove the TV received a packet. Test a button while a game is running.
- To confirm receipt on the TV, open **Information → Input Information** after pressing a phone button. The Network RetroPad User 1 entry should show that it has heard from the phone and show the sender address; the listening port should be `55400`.
- If buttons do not work, check the correct TV IP, the shared hotspot, Network RetroPad ON, and User 1 receiver ON. Also verify the Base Port shown on the page matches the TV.
- The Menu button uses Network Commands, not the RetroPad UDP port. If only the Menu button fails, check Network Commands ON and its UDP port.
- This controller currently sends physical RetroPad buttons only. Nintendo DS touchscreen/stylus coordinates and analog-stick gestures are not implemented in this build.
