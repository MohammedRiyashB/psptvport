# CloudDeck architecture

## Goal

CloudDeck configures a real Ubuntu host so an Android phone can access its desktop over a secure tunnel and use Steam Link for game streaming.

    Android phone
      ├── Chrome + noVNC (through SSH tunnel) ──> XFCE desktop
      └── Steam Link app ── Steam Remote Play ──> Steam host

    Ubuntu 22.04/24.04 x86-64 host
      ├── TigerVNC virtual display :1
      ├── XFCE desktop
      ├── Steam client (auto-started in XFCE)
      ├── SSH server
      └── noVNC WebSocket gateway (127.0.0.1 only)

## Two separate connections

### Desktop access

The installer runs an XFCE session in TigerVNC display :1. noVNC provides the browser client. Its WebSocket gateway listens on 127.0.0.1:6080 and connects to VNC on 127.0.0.1:5901. Android uses an SSH local-forward tunnel over a private VPN:

    ssh -N -L 6080:127.0.0.1:6080 linuxuser@TAILSCALE_IP

Chrome then opens:

    http://127.0.0.1:6080/vnc.html?autoconnect=true&resize=scale

The VNC server and noVNC gateway are not exposed to public network interfaces. Do not remove the loopback binding.

### Steam game streaming

Steam Link is not a VNC client. It signs into Steam and uses Steam Remote Play to reach the Steam client on the host. After signing in on the XFCE desktop, enable **Steam → Settings → Remote Play** and pair the Android Steam Link app.

Steam's documented Remote Play ports include UDP 27031 and 27036 and TCP 27036 and 27037. Provider firewalls, NAT, network policy, or unavailable UDP paths can prevent a successful stream. A browser-based VNC tunnel does not forward these Steam UDP ports.

## Host requirements

- Ubuntu 22.04 or 24.04, amd64.
- Persistent disk space for the OS, Steam client, game installs, and user data.
- Enough CPU and RAM for the chosen workload.
- For gaming, a compatible GPU/encoder and display capture path are strongly recommended. A virtual VNC display does not create a physical GPU.
- A stable network that permits Steam Remote Play traffic.
- A private VPN such as Tailscale for SSH access from the phone.

## What this is not

- Not a Google Colab setup, always-on free VM, or Hugging Face Space.
- Not a GPU provider.
- Not a method to bypass cloud-provider network rules.
- Not a game library or game download service.
- Not a way to store Steam credentials in GitHub.

Colab is limited to temporary notebook runtimes and restricts unrelated remote services. See [Colab limitations](colab-limitations.md).
