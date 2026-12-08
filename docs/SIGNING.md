# Signing the PSP TV Port for a Samsung TV

## Current automated build

The GitHub Actions workflow **Build and sign PSP TV Port WGT** packages the standalone Tizen web app and signs it with the existing Samsung TV author and distributor certificates.

Required repository Actions secrets:

- `AUTHOR_P12_BASE64`
- `DISTRIBUTOR_P12_BASE64`
- `AUTHOR_P12_PASSWORD`
- `DISTRIBUTOR_P12_PASSWORD`

Never paste these values into chat, workflow source, or repository files.

The Linux runner is headless. Tizen's certificate profile stores password references through Linux Secret Service, so the workflow creates a temporary D-Bus session and unlocks a temporary GNOME keyring before creating the profile and signing. Profile creation and packaging run inside the same session. The original P12 files are validated and used without reissuing or changing their certificate identities.

The signed artifact is uploaded as `PSP-TV-Port-0.2.5-SIGNED`. CI checks the archive and the presence of both `META-INF/author-signature.xml` and `META-INF/signature1.xml`.

## Certificate handling

- Do not commit `author.p12`, `distributor.p12`, `.pwd`, `profiles.xml`, private keys, or passwords.
- Store certificate files only as encrypted GitHub Actions secrets.
- Keep the author and distributor passwords separate where they differ.
- The target TV must be registered in the Samsung distributor certificate (DUID); a successful package signature alone does not prove that this specific TV will accept installation.
- If a private certificate was ever committed to a public repository, deleting it from the current branch does not remove it from Git history or public clones. Treat it as exposed: purge the historical blobs and consider replacing/revoking the affected certificate before relying on it.

## What CI success does and does not prove

CI success proves that the workflow validated the project, loaded the supplied PKCS#12 files, created a Tizen signing profile, produced a signed WGT, and verified the signature files in the archive.

It does not prove:
- that Samsung's target TV accepts the package;
- that the distributor certificate contains the correct TV DUID and privilege level;
- that the app launches on the target TV;
- that USB enumeration, phone pairing, or controller input works on the real TV.

Complete the device test in `docs/DEVICE-TEST.md` after downloading the signed artifact.
