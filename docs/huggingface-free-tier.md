# Hugging Face is no longer the CloudDeck host

The former Hugging Face Space was only a dashboard. It did not run a Linux PC, install Steam, provide persistent GPU compute, or host Steam Remote Play.

CloudDeck no longer deploys a dashboard to Hugging Face. The repository now contains an Ubuntu host installer and Android connection instructions.

A Hugging Face Static Space can host static web files, but static hosting is not a virtual machine. ZeroGPU is request-based compute for supported workloads, not a persistent general-purpose Steam host. Storage Buckets store files; they do not provide a running CPU, desktop, or GPU.

Official documentation:
- https://huggingface.co/docs/hub/spaces-overview
- https://huggingface.co/docs/hub/storage-buckets

Use a separate physical PC or authorized VM for the Linux desktop and Steam client.
