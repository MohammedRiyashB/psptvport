---
title: CloudDeck Ubuntu Desktop
emoji: 🖥️
colorFrom: indigo
colorTo: blue
sdk: docker
app_port: 7860
pinned: true
license: mit
---

# CloudDeck — Ubuntu 24.04 Desktop

This repository is deployed **from its root** to the Hugging Face Space.

## Desktop
- Ubuntu 24.04 with XFCE.
- Firefox, terminal, file manager and text editor.
- 1280×800 browser desktop using noVNC.
- Access is controlled by the Hugging Face **Private Space**. No second OAuth login is required.
- VNC and WebSocket services listen only on container loopback; only the Space's HTTP endpoint is exposed.

## Deployment
GitHub Actions uploads this repository's root to:
https://huggingface.co/spaces/Earthaioa/virtualpc_1

The workflow runs on pushes to `main`. It uses the GitHub Actions repository secret `HF_TOKEN`, which must be a Hugging Face write token.

## Runtime limits
This is a desktop container in a Hugging Face Space, not a dedicated permanent VM. Compute, GPU, runtime lifetime, network and persistent storage depend on the Space plan/provider. Container files are ephemeral unless persistent storage is enabled. Back up important files.

## Access
Keep the Hugging Face Space **Private**. Only accounts with access to that private Space can open the desktop.
