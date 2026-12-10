# Hugging Face: free hosting versus a gaming PC

This repo is configured as a **Static Space** so the CloudDeck dashboard can be hosted without a running compute machine.

## Use these settings for the dashboard

- SDK: **Static**
- App file: `index.html`
- Visibility: Public is fine for this dashboard because it contains no secrets.
- Storage Bucket: not required for the static dashboard.

## What the free options mean

- Static Spaces are free and host static assets such as HTML, CSS and JavaScript.
- Gradio and Docker Spaces that run compute require a paid plan in the current Spaces documentation, subject to documented account-specific ZeroGPU exceptions.
- ZeroGPU is intended for supported request-based AI/ML workloads. It is not a general-purpose persistent VM for Steam, Sunshine or games.
- Storage Buckets are separate object storage. They do not turn a Space into a VM or provide RAM/CPU/GPU. Buckets have a free allowance, and usage above the allowance is billed.
- The documented free-account private storage allowance is 100 GB total across applicable Hub storage; public storage is best-effort and subject to policy.

Check the live official pages before relying on a limit, because pricing and eligibility can change:
- Spaces overview: https://huggingface.co/docs/hub/spaces-overview
- Manage a Space: https://huggingface.co/docs/huggingface_hub/guides/manage-spaces
- Storage Buckets: https://huggingface.co/docs/hub/storage-buckets
- Storage limits: https://huggingface.co/docs/hub/storage-limits

## Recommendation

Use Hugging Face Static Space or GitHub Pages for this dashboard only. Do not attach a paid Bucket for the dashboard unless you actually need persistent files. A gaming host must be a separate PC or VM with the required graphics, display and networking support.
