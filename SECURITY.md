# Security policy

CloudDeck is a static dashboard and host setup guide. It must not collect or store Steam credentials, pairing PINs, API tokens, private keys, cloud-provider credentials or remote-host passwords.

## Safe use

- Keep the repository public only while it contains public code and documentation.
- Never commit `.env`, passwords, SSH private keys, Steam Guard codes, pairing PINs or cloud credentials.
- Keep the Sunshine / host administration UI on a trusted private network.
- Do not expose remote desktop or streaming administration ports directly to the public internet as a shortcut.
- Use a private VPN and strong account authentication for remote access.
- Revoke any token or key immediately if it is accidentally published.

## Reporting

Do not post credentials or private connection details in GitHub issues. Remove sensitive data from the repository and rotate the exposed credential first.
