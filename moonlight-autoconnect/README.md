# Moonlight AutoConnect

A phone-friendly Hugging Face Docker dashboard and Windows host bootstrap for Moonlight + Sunshine.

## Install on Windows

Run in elevated PowerShell:

    iwr -useb https://raw.githubusercontent.com/MohammedRiyashB/psptvport/main/moonlight-autoconnect/install.ps1 | iex

The script downloads the latest official LizardByte Sunshine Windows x64 MSI, verifies the published SHA-256 digest when available, launches the installer, and adds Sunshine streaming firewall rules. It does not open RDP 3389 or Sunshine admin port 47990.

After installation, open https://localhost:47990 on Windows, create a strong Sunshine admin login, add the public IP in Moonlight, pair with Moonlight's PIN in Sunshine > PIN, then launch Desktop.

TCP ports: 47984, 47989, 48010.
UDP ports: 47998, 47999, 48000, 48002, 48010.

The VPS provider must also allow these inbound ports. Keep TCP 47990 private.

Limits: Hugging Face cannot bypass VPS NAT/firewall; Moonlight pairing remains user-confirmed; the VPS needs an interactive desktop and usable video encoder; Samsung Tizen needs a compatible Moonlight Tizen client separately.

Official docs: https://github.com/LizardByte/Sunshine and https://github.com/moonlight-stream/moonlight-docs/wiki/Setup-Guide
