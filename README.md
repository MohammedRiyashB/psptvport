# CloudDeck Linux Host

**A self-hosted Ubuntu desktop with VNC access and an installed Steam client, controlled from Android.**

This repository is now a host setup kit. It is not a web dashboard, a Hugging Face app, or a free VM provider.

## What the installer configures

- XFCE Linux desktop at 1280×720.
- TigerVNC virtual desktop on display :1, started automatically by systemd.
- noVNC browser client on localhost only, bridged to the VNC server.
- SSH server for secure tunnelling; the VNC/noVNC ports are not exposed publicly.
- Steam client installed from Ubuntu's multiverse repository and added to XFCE autostart.
- Steam login and Steam Guard are completed by you inside the desktop. No credentials are stored in this repository.

## Important: choose a real host

The installer targets **Ubuntu 22.04 or 24.04, x86-64** on a physical PC or a VM that you own or are authorized to administer.

A Google Colab runtime or Hugging Face Space is not a permanent general-purpose cloud PC. Colab runtimes are temporary, and its normal notebook web proxy is not a general UDP port-forwarding service for Steam Remote Play. Do not use Colab as an always-on VNC/Steam gaming server. See [the Colab limitations](docs/colab-limitations.md).

A usable gaming host also needs adequate CPU/GPU performance, an X display that Steam can capture, storage for games, and network paths that support Steam Remote Play. Installing Steam does not create a GPU or make a CPU-only VM suitable for modern games.

## Automatic deployment through GitHub Actions

GitHub Actions can deploy this setup to a **persistent Ubuntu machine that you control** by using a self-hosted runner. GitHub-hosted runners are temporary and are not a persistent VM or cloud PC.

1. Prepare an Ubuntu 22.04/24.04 x86-64 machine with a GitHub self-hosted Actions runner.
2. Register that runner with the additional label `clouddeck-host` and ensure its runner account has passwordless sudo for the installer.
3. In this repository, add an Actions secret named `CLOUDDECK_VNC_PASSWORD` containing a unique VNC password.
4. Push changes to `main` or manually run **Deploy CloudDeck to Ubuntu host** from the Actions tab.

The workflow installs/upgrades XFCE, TigerVNC, noVNC, SSH and Steam on that runner machine, then checks that the services are active. It does not create or rent the Ubuntu machine. Never add VNC, Steam, SSH or VPN credentials to repository files.

## Install on the Ubuntu host

Review the script before executing it. Run it as your normal Linux user, not root:

    sudo apt-get update
    sudo apt-get install -y git
    git clone https://github.com/MohammedRiyashB/psptvport.git
    cd psptvport
    chmod +x scripts/install-ubuntu-host.sh
    ./scripts/install-ubuntu-host.sh

The installer asks you to create a separate VNC password. Use a unique password; do not reuse your Steam password. VNC is bound to loopback and should be reached through SSH over a private network/VPN.

## Open the desktop from Android

1. Install and sign in to Tailscale on the Ubuntu host and on Android. Keep both devices in the same private tailnet.
2. In Termux, install OpenSSH:

       pkg update
       pkg install openssh

3. Start the SSH tunnel, replacing the Linux username and Tailscale IP:

       ssh -N -L 6080:127.0.0.1:6080 linuxuser@100.x.y.z

4. Keep that Termux command running. Open this address in Android Chrome:

       http://127.0.0.1:6080/vnc.html?autoconnect=true&resize=scale

5. Enter the VNC password. The XFCE desktop should appear. Steam is configured to start automatically inside that desktop.

This is a secure tunnel workflow: noVNC listens only on 127.0.0.1 on the host. Do not change it to 0.0.0.0 or publish port 6080/5901 to the internet.

## Connect Steam Link

1. In the VNC desktop, wait for Steam to open. Sign in to your own Steam account and complete Steam Guard.
2. In Steam, open **Settings → Remote Play** and enable Remote Play.
3. Install/open the official Steam Link app on Android, sign in to the same Steam account, and pair with the host.
4. If automatic discovery does not find a cloud host, use Steam Link's manual/other-computer flow if offered by your client and enter the host's private VPN address.
5. Keep the Ubuntu host and its desktop session running while streaming.

Steam Link is separate from VNC. VNC displays the Linux desktop; Steam Link streams games using Steam Remote Play. Remote Play needs its network ports and may be blocked by the VM provider or network. Review [Steam's official port list](https://help.steampowered.com/en/faqs/view/2EA8-4D75-DA21-31EB) and [Remote Play help](https://help.steampowered.com/en/faqs/view/0689-74B8-92AC-10F2).

## Check services

    sudo systemctl status tigervncserver@:1.service
    sudo systemctl status clouddeck-novnc.service
    sudo systemctl status ssh

View VNC logs:

    ls -lah ~/.vnc/
    tail -n 100 ~/.vnc/*.log

Run diagnostics:

    ./scripts/host-diagnostics.sh

## Stop / start

    sudo systemctl stop clouddeck-novnc.service tigervncserver@:1.service
    sudo systemctl start tigervncserver@:1.service clouddeck-novnc.service

The Steam client remains installed on the host disk. Whether its login remains active depends on Steam security checks and the host's persistent home directory.

## Security

- Never commit Steam passwords, Steam Guard codes, VNC passwords, VPN auth keys, SSH private keys, or cloud tokens.
- Keep VNC/noVNC loopback-only. Use SSH over Tailscale or another trusted private VPN.
- Do not expose the Sunshine admin interface or VNC/noVNC ports directly to the public internet.
- Revoke and rotate any credential accidentally published.

## Project status

- [x] Replace the old dashboard with a Linux host setup kit.
- [x] Install XFCE, TigerVNC, noVNC, SSH and Steam on supported Ubuntu hosts.
- [x] Configure VNC/noVNC services to start at boot and keep host ports loopback-only.
- [x] Start Steam automatically after the desktop session begins.
- [x] Document Android access and Steam Link pairing.
- [ ] Validate on a real Ubuntu host with a compatible GPU and network.
