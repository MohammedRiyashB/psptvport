# Why CloudDeck does not use Google Colab as its Steam host

The previous Colab experiment was a temporary Linux desktop/session, not a persistent PC.

## Runtime lifetime and policy

Google states that Colab-managed virtual machines are deleted after being idle and have a maximum lifetime. Its free runtime can run for at most 12 hours depending on availability and usage patterns; resources and limits are dynamic and not guaranteed.

Google's FAQ also lists file hosting, media serving, other web-service offerings unrelated to interactive compute, and connecting to remote proxies among restricted activities. Using a managed notebook as an always-on general-purpose VNC desktop and Steam game-streaming server is not a supported CloudDeck deployment.

Official source:
https://research.google.com/colaboratory/faq.html

## Steam Link needs a different network path

Steam lists these Remote Play ports:
- UDP local ports 27031 and 27036.
- TCP local ports 27036 and 27037.

Official source:
https://help.steampowered.com/en/faqs/view/0689-74B8-92AC-10F2

The browser port preview used for a notebook desktop is an HTTP/WebSocket path. It is not general UDP port forwarding for Steam Remote Play. Therefore, a desktop visible through a browser does not mean the same runtime can be used as a Steam Link host.

## What to use instead

Use a physical PC or an authorized Ubuntu VM with persistent disk, a supported display/GPU stack, and a network that permits Steam Remote Play. This repository installs the desktop, VNC access, and Steam client on that host.

A free Colab runtime or free Hugging Face Space should not be advertised as a permanent cloud PC. There is no guarantee of free, persistent GPU gaming compute.
