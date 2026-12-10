# CloudDeck architecture and host requirements

## What the project is

CloudDeck is a static setup dashboard plus scripts for a separate Linux host. The GitHub repository and a Hugging Face Static Space can publish the instructions and dashboard; neither one runs the game PC.

## Supported connection paths

### A. Steam Link (the requested Steam route)

```text
Android Steam Link app
        │ Steam Remote Play
        ▼
PC / cloud VM running Steam
        │
        └── Linux desktop + game + display/encoder
```

The host must have Steam installed, be signed in, and have Steam Remote Play enabled. Leave Steam and the host session running while connecting.

### B. Moonlight + Sunshine (optional alternative)

```text
Android Moonlight app
        │ GameStream-compatible protocol
        ▼
Sunshine on the host PC
        │
        └── Linux desktop + game + display/encoder
```

Moonlight is not the Steam Link app. Steam can be launched from the streamed desktop, but the client and pairing flow are different.

## Host requirements

For a usable gaming stream, choose a host with:
- A supported desktop OS and an actual interactive desktop session.
- A CPU with enough performance for the chosen games.
- A supported AMD, Intel or NVIDIA GPU/encoder, or accept slower software encoding.
- Working audio, display capture, input/controller support and stable network connectivity.
- Enough disk space for Steam, game installations, shader caches and saves.

A CPU-only container or 2-vCPU web app is suitable for a web dashboard or light development, not a good gaming PC. A GPU VM may cost money even when the dashboard is free.

## No-cost services versus a real PC

| Service | What it can do | What it cannot do for this project |
|---|---|---|
| GitHub repository / Pages | Store code and host static HTML | Run Steam, Linux desktop or games |
| Hugging Face Static Space | Host the CloudDeck web dashboard | Provide persistent compute, GPU, or a Steam host |
| Hugging Face ZeroGPU | Run supported request-based ML workloads | Act as a persistent general-purpose gaming VM |
| Storage Bucket | Keep files within its storage allowance | Provide CPU, RAM, GPU or a running desktop |
| Real PC / graphics-capable VM | Run Steam and stream the desktop | It must be supplied and paid for/owned separately |

## Network recommendations

- For home streaming, connect the host to the router using Ethernet if possible and use 5 GHz Wi-Fi or better for the phone.
- For off-site streaming, use a private VPN overlay such as WireGuard or Tailscale where possible.
- Do not expose Sunshine's web configuration interface or remote desktop ports directly to the public internet.
- Do not assume a public cloud VM can receive inbound UDP traffic or provide hardware video encoding; check the provider's network and GPU documentation first.

## Device fit

An Android phone can act as the client. The phone does not become the gaming host; the host performs the game rendering and encodes the video stream. A controller can be paired to the Android phone, subject to app/game support.
