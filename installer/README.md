# PSP-TV-Port Installer

A local Node.js web UI that uses the Samsung Device Manager (SDB) command-line tool to detect an authorized Tizen TV, query its DUID, transfer a WGT, and invoke the TV-side `vd_appinstall` command.

## Requirements

- Node.js 18+
- Samsung SDB CLI installed and available as `sdb` on PATH (or set `SDB_PATH`)
- Samsung TV Developer Mode enabled, with the host IP authorized
- TV and installer host reachable over the network (commonly TCP 26101)
- A WGT already signed with a certificate accepted by the target TV

## Run

From this directory:

```sh
npm install
npm start
```

Open `http://127.0.0.1:8787`. Use **Refresh devices**, select the TV, **Connect**, choose the signed `.wgt`, then **Install WGT**.

For a network-connected TV that is not listed by `sdb devices`, first pair/connect using the SDB CLI, e.g. `sdb connect TV_IP:26101`, then refresh.

## Important signing limitation

This first installer version detects and displays the DUID but does **not** mint Samsung author/distributor certificates or bypass Samsung signing rules. The package must already be signed for the target device/profile. Certificate creation requires Samsung-authorized credentials and must be handled separately. A DUID mismatch or invalid signature will be reported by the TV's installer.

## Security

The server binds only to `127.0.0.1`, accepts only SDB serial identifiers (not arbitrary shell commands), limits uploads to 300 MB, validates that the uploaded archive contains `config.xml`, and removes its temporary package after the install attempt. Do not expose this service directly to the public internet.
