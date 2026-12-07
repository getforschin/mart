#!/usr/bin/env bash
# Build Windows portable POS (with Win32 native module) and stage a shareable folder + PDF.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DESKTOP="$ROOT/desktop-app"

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
EXE_NAME="CNP-Mart-POS-v${VERSION}-Windows-x64.exe"

echo "▶ Version $VERSION  Build date $BUILD_DATE"
echo "▶ Output $OUT_DIR"

cd "$DESKTOP"
# Clean previous windows artifacts for this version so we never ship leftovers
rm -rf release/dist/win-unpacked
rm -f "release/dist/CNP-Mart-POS-v${VERSION}-Windows-x64.exe" \
      "release/dist/CNP-Mart-POS-${VERSION}-Portable.exe" \
      "release/dist/CNP-Mart-POS-${VERSION}-Setup.exe" 2>/dev/null || true

echo "▶ Building app + Windows native pack…"
npm run pack:win

EXE_SRC="release/dist/${EXE_NAME}"
if [ ! -f "$EXE_SRC" ]; then
  echo "Missing $EXE_SRC" >&2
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
cp -f "$EXE_SRC" "$OUT_DIR/$EXE_NAME"

echo "▶ Writing VERSION.txt…"
cat > "$OUT_DIR/VERSION.txt" <<EOF
Product: CNP Mart POS
Version: $VERSION
Build date: $BUILD_DATE
Platform: Windows x64
Server: https://mart-production-cdeb28ec.up.railway.app
Packaged: $(date -u +%Y-%m-%dT%H:%M:%SZ)
File: $EXE_NAME
EOF

echo "▶ Generating installation guide PDF…"
python3 "$ROOT/scripts/generate-pos-install-pdf.py" \
  --out "$OUT_DIR/CNP-Mart-POS-Installation-Guide-v${VERSION}.pdf" \
  --version "$VERSION" \
  --build-date "$BUILD_DATE" \
  --exe-name "$EXE_NAME"

cat > "$OUT_DIR/README.txt" <<EOF
CNP Mart POS — Windows x64
Version: $VERSION
Build date: $BUILD_DATE

SEND THIS WHOLE FOLDER TO THE MART PC.

1. Open: CNP-Mart-POS-Installation-Guide-v${VERSION}.pdf
2. Run:  $EXE_NAME
3. Login: cashier / admin123   OR   manager / manager123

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

echo "✓ Release folder ready: $OUT_DIR"
ls -lh "$OUT_DIR"
