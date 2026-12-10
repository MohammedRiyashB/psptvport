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

Browser-accessible Ubuntu 24.04 XFCE desktop. Open the Space, sign in with Hugging Face, then use the desktop in your browser.

## Access control
The gateway requires Hugging Face OAuth and only authorizes the Space-owner account `Earthaioa`. VNC is bound to loopback; both desktop pages and WebSocket connections are checked against the signed login session. Do not remove OAuth or the username allow-list. For an additional layer, set the Space visibility to **Private** in Settings → Repository visibility.

## Included
- Ubuntu 24.04 with XFCE, terminal, file manager and Firefox.
- 1280×800 virtual desktop, browser access via noVNC on port 7860.
- VNC/WebSocket services remain internal; only the authenticated gateway is public.

## Limits
This is a desktop container inside a Hugging Face Space, not a dedicated full VM. Hardware, lifetime, persistence, GPU and network capabilities depend on the Space plan/provider. The filesystem is ephemeral unless persistent storage is separately enabled. Back up important files.
