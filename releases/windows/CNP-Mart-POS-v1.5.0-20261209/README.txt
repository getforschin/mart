CNP Mart POS — Windows x64
Version: 1.5.0
Build date: 2026-12-09

SEND THIS WHOLE FOLDER TO THE MART PC (or use Admin → Downloads).

RECOMMENDED (automatic updates)
--------------------------------
1. Open: CNP-Mart-POS-Installation-Guide-v1.5.0.pdf
2. Run:  CNP-Mart-POS-v1.5.0-Setup.exe
3. Keep the same store login (cashier / manager). Local bills stay on this PC
   because the installer uses the same app id as the portable build.
4. After Setup, the POS can update itself when a new version is published.

FEATURE GUIDE (all modules)
---------------------------
Open: CNP-Mart-POS-Feature-Guide-v1.5.0.pdf
Or after login: Left menu → Help (search any feature).

EMERGENCY / USB (no auto-update)
--------------------------------
Run: CNP-Mart-POS-v1.5.0-Windows-x64.exe
Portable builds do NOT receive OTA. Use Admin Downloads when a new version ships.

Login: cashier / admin123   OR   manager / manager123

On the login screen you MUST see:
  CNP Mart POS v1.5.0 · 2026-12-09

If you see a different version, you are running an old file — delete it and use this one.

SUPPORT LOGS (when something breaks on that PC)
-----------------------------------------------
Ask the store to click "Export support logs" on the login screen
(or after login: status bar "Export logs", or Printers → Support diagnostics).

They choose a folder (Desktop is fine). The app creates:
  CNP-Mart-POS-logs-YYYYMMDD-HHMMSS

Zip that folder and send it to CNP Mart IT / support.
It includes pos.log (verbose, rotates over time), pos-errors.log,
and system-info.json (OS / RAM / sync / printer settings — no passwords).

Live logs also stay under: %APPDATA%\mart-pos-terminal\logs
