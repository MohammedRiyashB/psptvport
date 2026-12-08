# Signing the PSP TV Port for a Samsung TV

This project currently produces an **unsigned WGT archive for validation only**. It is not ready to install on a Samsung TV.

## Why signing is required

Samsung's TV application documentation states that applications must be signed with a valid certificate profile before installation or execution. A Samsung TV certificate profile contains:

- An author certificate
- A Samsung distributor certificate
- The target TV's Device Unique ID (DUID) registered in the distributor certificate

A generic self-signed/local Tizen certificate is not a substitute for a Samsung TV certificate.

Official references:
- https://developer.samsung.com/smarttv/develop/tools/additional-tools/vscode/creating-certificates.html
- https://developer.samsung.com/tizen/certificate-signing/creating-certificate.html
- https://developer.samsung.com/smarttv/develop/getting-started/using-sdk/command-line-interface.html

## Certificate setup (official route)

1. Install Tizen Studio and the Samsung TV Extension / Samsung Certificate Extension on a supported computer.
2. Open **Tools > Certificate Manager** and create a **Samsung > TV** certificate profile.
3. Create or select the author certificate. Keep its password and backup private.
4. Create the distributor certificate, select the privilege level required by the app's APIs, and register the target TV's DUID.
5. Finish the profile and use it when packaging the WGT, for example:
   `tizen package -t wgt -s <certificate-profile-name> -- <project-directory>`
6. Install the signed WGT using the supported Tizen installation workflow.

The exact DUID must belong to the TV that will install the package. Do not guess it or substitute a SmartThings UUID.

## Protect certificate material

Never commit any of the following to this public repository:
- `author.p12`, `distributor.p12`, certificate profile files, or private keys
- Certificate passwords
- Samsung account credentials
- Unredacted device identifiers

If automated signing is added to GitHub Actions later, certificate files and passwords must be stored as encrypted repository or environment secrets, never as tracked files or workflow literals. Only use an automation flow after verifying that it uses Samsung-issued TV certificates and the correct registered DUID.

## Current project status

- The GitHub Actions artifact is an **unsigned WGT ZIP**.
- The current workflow validates the web app files and packages them; it does not create Samsung certificates or sign the WGT.
- TizenBrew is an app distribution/management route, not evidence that an unsigned package can bypass Samsung's package-signing checks.
- Do not attempt installation of the unsigned artifact as if it were a signed release.
- No signed package or successful installation on the target TV has been verified yet.

## Next required input

To proceed with a real signing setup, the owner must create or obtain a Samsung TV certificate profile for the target TV. Do not send private certificate files or passwords in chat or commit them to this repository. Once the profile exists, we can plan a secure signing workflow using private GitHub Actions secrets.
