# Android connection guide

## Steam Link — recommended for the Steam Link app

1. Install the official [Steam Link app](https://play.google.com/store/apps/details?id=com.valvesoftware.steamlink).
2. On the host PC, start Steam and sign in to the account that owns the games.
3. In Steam, open **Settings → Remote Play** and enable Remote Play.
4. Keep the phone and PC on the same local network for the first pairing.
5. Open Steam Link on Android and follow its pairing test. Enter the PIN shown by the app on the host computer.
6. Run the network test. Start with balanced/automatic video quality; increase quality only when the network is stable.

Valve's setup guide requires a computer running Steam and recommends a strong 5 GHz wireless network for phones: https://help.steampowered.com/en/faqs/view/7112-CD02-7B57-59F8

## Moonlight + Sunshine — optional alternative

1. Install Sunshine on the host from the [official Sunshine project](https://github.com/LizardByte/Sunshine).
2. Complete Sunshine's first-run web setup on the host.
3. Install [Moonlight for Android](https://play.google.com/store/apps/details?id=com.limelight).
4. Pair the Moonlight client with the host using the displayed PIN.
5. Start Steam from the streamed desktop if you want to play Steam games.

Sunshine's official documentation: https://docs.lizardbyte.dev/projects/sunshine/latest/

## Which should I use?

- Already using Steam Link? Start with **Steam Link + Steam Remote Play**.
- Want the Sunshine host and Moonlight client ecosystem? Use **Moonlight + Sunshine**.
- Do not expect the Steam Link app to pair directly with Sunshine. They are different host/client systems.

## If the host is not found

- Confirm Steam is running and Remote Play is enabled.
- Test both devices on the same Wi-Fi/LAN first.
- Restart Steam Link and Steam, then repeat pairing.
- Check the host firewall and network isolation settings without opening all ports indiscriminately.
- For remote access outside the home, use a properly secured private network path and consult the official provider/app documentation.
