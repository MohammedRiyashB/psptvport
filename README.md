---
title: CloudDeck PC
emoji: 🎮
colorFrom: blue
colorTo: indigo
sdk: static
app_file: index.html
pinned: false
short_description: Static dashboard and setup guide for a self-hosted Steam streaming PC.
---

# CloudDeck PC

**A phone-friendly dashboard and setup kit for connecting Android to a real PC running Steam.**

CloudDeck is the new project replacing the PSP/Tizen files in this repository. It is a **setup and dashboard project, not a free cloud-compute provider**.

## Important reality check

- A Hugging Face **Static Space** can host this dashboard for free. It does not run Windows, Linux desktop sessions, Steam, games, Sunshine, or a GPU workload.
- Hugging Face **ZeroGPU** is request-based GPU compute for supported ML/Gradio workloads. It is not a persistent gaming VM and cannot be treated as a Steam host.
- A Storage Bucket stores files. It does not provide CPU, RAM, a graphics card, or an always-on desktop.
- Steam Link needs a separate computer/VM that is powered on and running Steam. For gaming, that host needs enough CPU/GPU performance and a supported display/encoder stack.

Do not enter Steam passwords, pairing PINs, API tokens, or server credentials into this static page or commit them to GitHub.

## How it works

```text
Android phone
  ├── Steam Link app ──> Steam Remote Play on the host PC
  └── Moonlight app  ──> Sunshine host on the PC (optional route)

Host PC / graphics-capable VM
  ├── Linux desktop session
  ├── Steam client + your owned games
  └── Optional Sunshine streaming host

GitHub / Hugging Face Static Space
  └── Hosts this guide and dashboard only; it is not the gaming machine
```

Steam Link and Moonlight are different clients/protocols:
- **Steam Link:** install Steam on the host, enable Steam Remote Play, then pair the Android Steam Link app.
- **Moonlight:** install Sunshine on the host, then pair the Android Moonlight app.

## Start here

1. Read [the architecture and requirements](docs/architecture.md).
2. On a compatible Ubuntu 22.04/24.04 x86-64 host, review and run [the host installer](scripts/install-ubuntu-host.sh).
3. Follow [the Android connection guide](docs/android-clients.md).
4. Run [host diagnostics](scripts/host-diagnostics.sh) if the stream is slow or the host is not detected.
5. Check [Hugging Face free-tier limits](docs/huggingface-free-tier.md) before creating a Space or Bucket.

## Ubuntu host installer

Review the script before running it. It installs Steam from Ubuntu's enabled repositories and offers Sunshine as an optional Moonlight host:

```bash
git clone https://github.com/MohammedRiyashB/psptvport.git
cd psptvport
chmod +x scripts/*.sh
./scripts/install-ubuntu-host.sh
```

The installer does not install games, download game ROMs, configure a public internet tunnel, or open router/firewall ports. Steam sign-in and streaming pairing are completed manually on the host.

## Project status

- [x] New project identity and static dashboard
- [x] Clear separation between free static hosting and the actual gaming host
- [x] Ubuntu host installation and diagnostic scripts
- [x] Android Steam Link / Moonlight setup instructions
- [ ] Validate on a real graphics-capable host
- [ ] Add optional authenticated host-management features only after a secure backend exists

**No host is provisioned by this repository.** A separate physical PC or graphics-capable cloud VM must be running before the phone can connect.
