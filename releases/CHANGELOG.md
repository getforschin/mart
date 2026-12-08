# CNP Mart POS changelog

Edit this file before each Windows release. `package-windows-release.sh` embeds
**What’s new** and **Coming soon** into `manifest.json`.

## Unreleased / next (1.4.0)

### What’s new
- NSIS Setup installer with automatic OTA updates (`electron-updater`)
- Admin portal Downloads page (Setup, portable, PDF, README)
- In-app update banner that never interrupts an open bill
- Public release feed at `/pos-releases` + `/api/v1/pos/releases/latest`

### Coming soon
- Windows Authenticode code signing (SmartScreen trust)
- Staged rollouts / mandatory security updates
- Linux AppImage auto-update for warehouse PCs

## 1.3.0 — 2026-12-07

### What’s new
- Offline-first billing and sync for store counters
- Support log export from login and status bar
- Windows portable package for USB / Drive install
