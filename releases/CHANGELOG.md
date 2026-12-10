# CNP Mart POS changelog

Edit this file before each Windows release. `package-windows-release.sh` embeds
**What’s new** and **Coming soon** into `manifest.json`.

## Unreleased / next (1.6.0)

### What’s new
- Returns on POS billing with clearer return handling in cart and sync
- Sale rate on stock / catalog (billing and Stock page)
- Faster item search (local + online) and improved customer search
- Receipt printing updates: format sync, connection settings, print reliability
- Sales filtering improvements for ERP/POS reporting views
- Stocktake / packing desk refinements and catalog warmup for quicker open
- Login and invoice error feedback; dark mode polish across POS UI
- Role / help content updates shared with Admin MartApp

### Coming soon
- Windows Authenticode code signing (SmartScreen trust)
- Staged rollouts / mandatory security updates
- Linux AppImage auto-update for warehouse PCs

## 1.5.0 — 2026-12-09

### What’s new
- Full feature guide PDF for cashiers and managers (every module: sell, stock, packing, reports)
- CNP Mart branding across POS and Admin (logo mark + clearer navigation)
- Faster customer entry: Indian mobile normalize, name/mobile search, WhatsApp opt-in
- In-app Help with search (What / Why / How / Open screen)
- Packing desk: bulk KG → barcode packs, then transfer Warehouse → Store
- Stock Locations (put on shelf / return to warehouse) and physical count filters
- Unused items (dead stock) hide/bring-back from billing
- Support tickets from Admin; support log export still on POS login
- Bill amend (manager), barcode lookup, clearer sync status / error feedback
- OTA Setup installer line continues from 1.4.0 (Admin → POS Downloads)

## 1.4.0 — 2026-12-08

### What’s new
- NSIS Setup installer with automatic OTA updates (`electron-updater`)
- Admin portal Downloads page (Setup, portable, PDF, README)
- In-app update banner that never interrupts an open bill
- Public release feed at `/pos-releases` + `/api/v1/pos/releases/latest`

## 1.3.0 — 2026-12-07

### What’s new
- Offline-first billing and sync for store counters
- Support log export from login and status bar
- Windows portable package for USB / Drive install
