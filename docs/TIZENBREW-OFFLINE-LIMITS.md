# TizenBrew route: offline and USB limitations

## Verified architecture notes

TizenBrew application modules are web pages served from a module source; they are not installed as standalone native Tizen applications. The TizenBrew module documentation describes an application module as a web page and requires a `package.json` with `packageType: "app"`, `appName`, and `appPath`.

Reference: https://github.com/reisxd/TizenBrew/blob/main/docs/MODULES.md

A community TizenBrew module guide also documents that module pages do not expose the TV's `tizen` / `webapis` JavaScript APIs. This means the current scanner in `js/app.js`, which depends on `window.tizen.filesystem.listStorages()`, cannot be assumed to work inside a TizenBrew application module.

Reference: https://github.com/OpusLearning/tizenbrew-catalogue

## Consequences for this project

- A TizenBrew module may need an internet connection to retrieve its module files. Offline launch after first use is not guaranteed by the module format.
- USB discovery through the current Tizen filesystem scanner is not available unless a supported local bridge/API is demonstrated on the target TV.
- A normal browser file picker is not a proven replacement for recursive USB scanning on this Samsung TV.
- Do not label the TizenBrew build as fully offline or USB-compatible until both are tested on the actual TV.

## Safe development decision

Keep the current local-asset WGT shell as the native Tizen path for investigating direct filesystem access. Treat a TizenBrew module as a separate experimental UI path only. Do not remove the native WGT path.

## Acceptance tests before claiming success

1. Open the TizenBrew module once while online.
2. Disconnect the TV from the internet and relaunch the module from TizenBrew.
3. Confirm whether the complete interface opens without network access.
4. Connect the HP USB drive and verify whether the module can enumerate it.
5. Confirm that a PSP filename can be read without uploading the file or contacting a remote server.

Until all tests pass, status remains **not verified**.
