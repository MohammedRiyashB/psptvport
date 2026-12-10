# Android connection guide

You need the official Android apps and a private route to the Ubuntu host.

## Browser desktop (noVNC)

1. Install Tailscale on Android and on the Ubuntu host. Sign in to the same tailnet.
2. Install Termux and OpenSSH:

       pkg update
       pkg install openssh

3. In Termux, start a local SSH tunnel. Replace the sample Linux username and Tailscale IP:

       ssh -N -L 6080:127.0.0.1:6080 linuxuser@100.x.y.z

4. Keep Termux open and the tunnel running.
5. In Chrome, open:

       http://127.0.0.1:6080/vnc.html?autoconnect=true&resize=scale

6. Enter the VNC password created during installation.

If the page does not load, check that both services are running on the host:

    sudo systemctl status tigervncserver@:1.service
    sudo systemctl status clouddeck-novnc.service

Do not publish port 6080 or 5901. Keep the SSH tunnel and private VPN.

## Steam Link

Install Steam Link from Google Play:

https://play.google.com/store/apps/details?id=com.valvesoftware.steamlink

On the host desktop:
- Wait for Steam to launch.
- Sign in and complete Steam Guard.
- Enable **Settings → Remote Play**.

On Android:
- Open Steam Link and sign in to the same Steam account.
- Follow the pairing process and confirm the PIN in the host's Steam desktop.
- If the remote host is not discovered, use the app's manual/other-computer connection option if available and try the host's private VPN IP.

Steam Link and noVNC are independent. The noVNC page is for desktop administration; Steam Link is for Remote Play game streaming. A successful SSH/noVNC connection does not prove that Steam's UDP stream will work.

Steam's official Remote Play ports are UDP 27031 and 27036, and TCP 27036 and 27037. Check the cloud provider firewall and network terms before using a VM as a streaming host:
https://help.steampowered.com/en/faqs/view/0689-74B8-92AC-10F2

## If Steam Link connects but the display is black or slow

- Check that a desktop is running on display :1.
- Check whether the host has a supported GPU and hardware video encoder.
- Try a lower streaming resolution and bitrate in Steam Link.
- A CPU-only VM may display the desktop through VNC but perform poorly or fail to stream games.
- Do not install fake GPU drivers or expose management ports publicly.
