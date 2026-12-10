# Security policy

CloudDeck installs a Linux desktop, Steam client, VNC server, and a localhost-only noVNC gateway on a host that you own or are authorized to administer.

## Required safeguards

- Keep TigerVNC bound to localhost and keep the noVNC gateway on 127.0.0.1.
- Reach the desktop through SSH over a private VPN such as Tailscale. Do not publish ports 5901 or 6080 to the public internet.
- Never commit Steam passwords, Steam Guard codes, VNC passwords, VPN auth keys, SSH private keys, cloud credentials, or personal access tokens.
- Use a unique VNC password; do not reuse the Steam password. SSH tunnelling is the network security layer.
- Do not expose Sunshine's admin interface or remote desktop administration ports directly to the internet.
- Check the VM provider's terms and network firewall before enabling game streaming.
- Rotate any credential immediately if it is accidentally disclosed.

## Reporting

Do not post credentials, pairing PINs, private addresses, or host keys in GitHub issues. Remove the sensitive value from the repository and rotate the credential first.
