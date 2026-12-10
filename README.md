---
title: CloudDeck Ubuntu Desktop
emoji: 🖥️
colorFrom: indigo
colorTo: blue
sdk: docker
app_port: 7860
pinned: true
license: mit
hf_oauth: true
hf_oauth_expiration_minutes: 480
---

# CloudDeck — Ubuntu 24.04 Desktop

This GitHub repository is deployed **from its root** to the Hugging Face Space. Sign in with Hugging Face to access the browser desktop.

## Desktop
- Ubuntu 24.04 with XFCE.
- Firefox, terminal, file manager and text editor.
- 1280×800 browser desktop using noVNC.
- Hugging Face OAuth gateway allows only the Space owner account `Earthaioa`.
- VNC and WebSocket services are bound to container loopback and protected by the gateway.

## Deployment
The GitHub Actions workflow uploads this repository's root to:
https://huggingface.co/spaces/Earthaioa/virtualpc_1

Add a Hugging Face **write** token as the GitHub Actions repository secret `HF_TOKEN`. The workflow runs on pushes to `main` and can also be started manually from Actions.

## Runtime limits
This is a desktop container in a Hugging Face Space, not a dedicated permanent VM. Compute, GPU, runtime lifetime, network and persistent storage depend on the Space plan/provider. Container files are ephemeral unless persistent storage is enabled. Back up important files.

## Access
The Space is intended to be private. Only accounts granted access to the private Space can open it; the desktop gateway additionally checks the Hugging Face OAuth account allow-list.
