#!/usr/bin/env bash
# Build Windows NSIS + portable POS and stage a shareable folder + PDF + OTA manifest.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DESKTOP="$ROOT/desktop-app"
CHANGELOG_FILE="$ROOT/releases/CHANGELOG.md"

if command -v nvm >/dev/null 2>&1 || [ -s "$HOME/.nvm/nvm.sh" ]; then
  # shellcheck disable=SC1090
  source "$HOME/.nvm/nvm.sh"
  nvm use 20 >/dev/null
fi

NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
if [ "$NODE_MAJOR" -ge 23 ]; then
  echo "Use Node 20 LTS: nvm use 20" >&2
  exit 1
fi

VERSION="$(node -p "require('$DESKTOP/package.json').version")"
BUILD_DATE="$(node -e "
  const fs=require('fs');
  const t=fs.readFileSync('$DESKTOP/src/shared/app-meta.ts','utf8');
  const m=t.match(/APP_BUILD_DATE = '([^']+)'/);
  if(!m) process.exit(1);
  process.stdout.write(m[1]);
")"
STAMP="${BUILD_DATE//-/}"
FOLDER_NAME="CNP-Mart-POS-v${VERSION}-${STAMP}"
OUT_DIR="$ROOT/releases/windows/$FOLDER_NAME"
PORTABLE_NAME="CNP-Mart-POS-v${VERSION}-Windows-x64.exe"
SETUP_NAME="CNP-Mart-POS-v${VERSION}-Setup.exe"
PDF_NAME="CNP-Mart-POS-Installation-Guide-v${VERSION}.pdf"
FEATURES_PDF_NAME="CNP-Mart-POS-Feature-Guide-v${VERSION}.pdf"
API_BASE="${PUBLIC_API_BASE_URL:-https://mart-production-cdeb28ec.up.railway.app}"

echo "▶ Version $VERSION  Build date $BUILD_DATE"
echo "▶ Output $OUT_DIR"

cd "$DESKTOP"
# Clean previous windows artifacts for this version so we never ship leftovers
rm -rf release/dist/win-unpacked
rm -f "release/dist/${PORTABLE_NAME}" \
      "release/dist/${SETUP_NAME}" \
      "release/dist/CNP-Mart-POS-${VERSION}-Portable.exe" \
      "release/dist/CNP-Mart-POS-${VERSION}-Setup.exe" \
      "release/dist/latest.yml" \
      "release/dist/"*.blockmap 2>/dev/null || true

echo "▶ Building app + Windows NSIS + portable…"
npm run pack:win

PORTABLE_SRC="release/dist/${PORTABLE_NAME}"
SETUP_SRC="release/dist/${SETUP_NAME}"
if [ ! -f "$PORTABLE_SRC" ]; then
  echo "Missing $PORTABLE_SRC" >&2
  ls -la release/dist || true
  exit 1
fi
if [ ! -f "$SETUP_SRC" ]; then
  echo "Missing $SETUP_SRC (NSIS Setup required for OTA)" >&2
  ls -la release/dist || true
  exit 1
fi

# Hard-check the unpacked Windows native module before shipping
NODE_WIN="release/dist/win-unpacked/resources/app.asar.unpacked/node_modules/better-sqlite3/build/Release/better_sqlite3.node"
if [ -f "$NODE_WIN" ]; then
  echo "▶ Verify packaged native module:"
  file "$NODE_WIN"
  if file "$NODE_WIN" | grep -qi 'ELF\|Linux'; then
    echo "ERROR: packaged better_sqlite3.node is Linux — aborting release." >&2
    exit 1
  fi
  if ! od -An -tx1 -N2 "$NODE_WIN" | grep -qi '4d 5a'; then
    echo "ERROR: packaged better_sqlite3.node is not a Windows PE binary." >&2
    exit 1
  fi
  echo "▶ Packaged better_sqlite3.node is Windows PE — OK"
fi

rm -rf "$OUT_DIR"
mkdir -p "$OUT_DIR"
cp -f "$PORTABLE_SRC" "$OUT_DIR/$PORTABLE_NAME"
cp -f "$SETUP_SRC" "$OUT_DIR/$SETUP_NAME"

# OTA metadata from electron-builder
if [ -f "release/dist/latest.yml" ]; then
  cp -f "release/dist/latest.yml" "$OUT_DIR/latest.yml"
fi
shopt -s nullglob
for bm in release/dist/*.blockmap; do
  cp -f "$bm" "$OUT_DIR/"
done
shopt -u nullglob

echo "▶ Writing VERSION.txt…"
cat > "$OUT_DIR/VERSION.txt" <<EOF
Product: CNP Mart POS
Version: $VERSION
Build date: $BUILD_DATE
Platform: Windows x64
Server: $API_BASE
Packaged: $(date -u +%Y-%m-%dT%H:%M:%SZ)
Portable: $PORTABLE_NAME
Setup (OTA): $SETUP_NAME
EOF

echo "▶ Generating installation guide PDF…"
python3 "$ROOT/scripts/generate-pos-install-pdf.py" \
  --out "$OUT_DIR/$PDF_NAME" \
  --version "$VERSION" \
  --build-date "$BUILD_DATE" \
  --exe-name "$SETUP_NAME"

echo "▶ Generating full feature guide PDF…"
python3 "$ROOT/scripts/generate-pos-features-pdf.py" \
  --out "$OUT_DIR/$FEATURES_PDF_NAME" \
  --version "$VERSION" \
  --build-date "$BUILD_DATE"

echo "▶ Writing README.txt…"
cat > "$OUT_DIR/README.txt" <<EOF
CNP Mart POS — Windows x64
Version: $VERSION
Build date: $BUILD_DATE

SEND THIS WHOLE FOLDER TO THE MART PC (or use Admin → Downloads).

RECOMMENDED (automatic updates)
--------------------------------
1. Open: $PDF_NAME
2. Run:  $SETUP_NAME
3. Keep the same store login (cashier / manager). Local bills stay on this PC
   because the installer uses the same app id as the portable build.
4. After Setup, the POS can update itself when a new version is published.

FEATURE GUIDE (all modules)
---------------------------
Open: $FEATURES_PDF_NAME
Or after login: Left menu → Help (search any feature).

EMERGENCY / USB (no auto-update)
--------------------------------
Run: $PORTABLE_NAME
Portable builds do NOT receive OTA. Use Admin Downloads when a new version ships.

Login: cashier / admin123   OR   manager / manager123

On the login screen you MUST see:
  CNP Mart POS v${VERSION} · ${BUILD_DATE}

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

Live logs also stay under: %APPDATA%\\mart-pos-terminal\\logs
EOF

echo "▶ Writing manifest.json…"
node "$ROOT/scripts/write-pos-release-manifest.js" \
  "$OUT_DIR" \
  "$VERSION" \
  "$BUILD_DATE" \
  "$SETUP_NAME" \
  "$PORTABLE_NAME" \
  "$PDF_NAME" \
  "$CHANGELOG_FILE" \
  "$FEATURES_PDF_NAME"

echo "✓ Release folder ready: $OUT_DIR"
ls -lh "$OUT_DIR"
echo
echo "Next: publish to API volume with:"
echo "  bash scripts/publish-pos-release.sh \"$OUT_DIR\""
