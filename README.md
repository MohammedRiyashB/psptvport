# CloudDeck Ubuntu Desktop

**A browser-accessible Ubuntu 24.04 XFCE desktop hosted in your Hugging Face Space.**

This repository contains the Docker Space source in `space/`. It is designed for Android Chrome access through noVNC with Hugging Face OAuth sign-in.

## Your desktop

- Ubuntu 24.04 + XFCE desktop
- Firefox, terminal, file manager and text editor
- 1280×800 browser desktop through noVNC
- Hugging Face OAuth login; only the Space owner account `Earthaioa` is authorized
- VNC and WebSocket services stay on container loopback and are gated by the authenticated web gateway

Space: https://huggingface.co/spaces/Earthaioa/virtualpc_1

## Automatic deployment

The workflow `.github/workflows/deploy-space.yml` uploads `space/` to the Hugging Face Space whenever files under `space/` change on `main`.

One-time requirement:

1. Create a Hugging Face access token with **write** permission for `Earthaioa/virtualpc_1`.
2. In GitHub, open **Settings → Secrets and variables → Actions → New repository secret**.
3. Name the secret exactly `HF_TOKEN` and paste the token value.
4. Run the **Deploy CloudDeck Space** workflow once, or push a change under `space/`.

The token is stored only as a GitHub Actions secret. Never commit it to this repository.

## Important platform limits

This is an Ubuntu desktop container running inside a Hugging Face Space, not a dedicated permanent VM. Runtime lifetime, CPU/GPU resources, network capability and persistent storage depend on the Space plan/provider. The container filesystem is ephemeral unless persistent storage is separately enabled. Back up important files.

The current Space repository is public, but desktop control is protected by Hugging Face OAuth and an account allow-list. For an additional layer, change the Space visibility to **Private** in Hugging Face Space Settings → Repository visibility.

## Layout

- `space/Dockerfile` — Ubuntu desktop image.
- `space/auth_server.py` — Hugging Face OAuth session and account allow-list.
- `space/nginx.conf` — authenticated HTTP and WebSocket gateway.
- `space/supervisord.conf` — desktop and service startup.
- `.github/workflows/deploy-space.yml` — GitHub-to-Hugging-Face deployment.
