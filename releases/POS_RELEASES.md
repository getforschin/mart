# POS releases — production OTA & store migration

## What shipped

- **Admin → POS Downloads** after login: Setup.exe, portable EXE, PDF, README, changelog, coming soon.
- **API** hosts artifacts at `/pos-releases/` and metadata at `GET /api/v1/pos/releases/latest`.
- **NSIS Setup** installs with the same Electron `appId` (`com.cnpmart.pos`) so `%APPDATA%\mart-pos-terminal` (local SQLite / bills) is reused.
- **OTA** via `electron-updater` against the generic feed `/pos-releases/latest.yml` (NSIS installs only).
- **Portable** still ships for USB/emergency; it shows a “new version” banner but does **not** auto-install.

## One-time migration for live store PCs (portable → Setup)

1. Publish **v1.4.0+** (or current) with `npm run pos:release:win:pack` then `npm run pos:release:publish -- <folder>`.
2. On each counter: open **Admin → POS Downloads** (or copy the release folder).
3. Close POS, run **Setup.exe**, install for this user (default).
4. Launch **CNP Mart POS** from the Start Menu / desktop shortcut.
5. Confirm login screen shows the new `vX.Y.Z · YYYY-MM-DD`.
6. Spot-check: last bills, stock, sync status. Do **not** delete `%APPDATA%\mart-pos-terminal`.

After this, updates download in the background. Cashiers see a banner; **Restart & update** only when no bill is open (or on normal quit).

## Build machine prerequisite (Linux → Windows Setup.exe)

NSIS needs **Wine including 32-bit** on Linux:

```bash
sudo dpkg --add-architecture i386
sudo apt-get update
sudo apt-get install -y wine wine64 wine32:i386
# If wine64 is missing after install:
sudo ln -sf /usr/bin/wine /usr/bin/wine64
wine --version
```

The pack script builds under `/tmp/cnp-mart-pos-winbuild` (no spaces). That avoids Wine
breaking on paths like `Documents/SELF MADE/...`.

If Wine still fails (`kernel32.dll` / exit 53), reset the dedicated prefix and rebuild:

```bash
rm -rf ~/.wine-cnp-mart-pos ~/.wine
npm run pos:release:win:pack
```

## Release checklist

1. Bump `desktop-app/package.json` `version` and `desktop-app/src/shared/app-meta.ts` together.
2. Edit `releases/CHANGELOG.md` (What’s new / Coming soon).
3. `npm run pos:release:win:pack`
4. Smoke-test Setup on a spare PC or VM with a **copy** of a store’s `%APPDATA%\mart-pos-terminal` if possible.
5. Deploy the API (chunked upload support) to Railway, then:
   `RELEASE_PUBLISH_SECRET=... PUBLIC_API_BASE_URL=https://… npm run pos:release:publish -- releases/windows/CNP-Mart-POS-v…`
   Large EXEs upload in 4 MB chunks (avoids Railway 502 on ~80 MB bodies).
6. Verify:
   - `GET /api/v1/pos/releases/latest`
   - `/pos-releases/latest.yml`
   - Admin Downloads links open the files

## Rollback

- Keep the previous release folder on the volume (or re-upload previous Setup).
- On the store PC: run the previous **Setup.exe** (or portable). Local DB remains under the same userData path.
- Optionally republish the previous `manifest.json` + `latest.yml` so OTA stops offering the bad build.

## Railway / volume

- Set `POS_RELEASES_DIR` to a mounted volume (e.g. `/data/pos-releases`).
- Set `PUBLIC_API_BASE_URL` to the public API origin.
- Set `RELEASE_PUBLISH_SECRET` (or reuse `IMPORT_SECRET`).
- Without a volume, files live under the container working directory and are lost on redeploy — use a volume in production.
- **Space:** each Setup + portable is ~160 MB. Keep only the latest build.
  - After API deploy: `RELEASE_PUBLISH_SECRET=… npm run pos:release:prune` (dry-run), then `… --apply`.
  - Publish already runs prune after upload.
  - Emergency (Railway shell on the API service):

```bash
cd "${POS_RELEASES_DIR:-/data/pos-releases}"
ls -lh
# Keep current OTA version only (example: 1.6.0). Adjust the version.
rm -f CNP-Mart-POS-v1.4.0-* CNP-Mart-POS-v1.5.0-* \
  CNP-Mart-POS-Installation-Guide-v1.5.0.pdf \
  CNP-Mart-POS-Feature-Guide-v1.5.0.pdf
ls -lh
```

## Code signing (ops follow-up)

Unsigned Windows builds may show SmartScreen warnings and are weaker for OTA trust. When an Authenticode cert is available:

- Enable signing in the Windows pack script (`signAndEditExecutable`).
- Rebuild and republish Setup + `latest.yml`.

Until then, train store staff to download only from Admin → POS Downloads.

## Smoke-test path

1. Install Setup for vN on a test PC.
2. Publish vN+1 to `/pos-releases`.
3. Open POS → wait for banner / download → **Restart & update**.
4. Confirm version label and that offline bills from before the restart still appear.
5. Repeat once with a **portable** build: banner should point to Admin download, not silent install.
