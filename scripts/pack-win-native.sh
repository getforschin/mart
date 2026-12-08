#!/usr/bin/env bash
# Cross-pack Windows POS from Linux with a real Win32 better-sqlite3 binary.
# Default electron-builder rebuilds for the *host* (Linux) and ships a Linux
# .node inside the Windows app → "not a valid Win32 application".
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DESKTOP="$ROOT/desktop-app"
cd "$DESKTOP"

if command -v nvm >/dev/null 2>&1 || [ -s "$HOME/.nvm/nvm.sh" ]; then
  # shellcheck disable=SC1090
  source "$HOME/.nvm/nvm.sh"
  nvm use 20 >/dev/null
fi

ELECTRON_VER="$(node -p "require('electron/package.json').version")"
BSQL_DIR="node_modules/better-sqlite3"
NODE_FILE="$BSQL_DIR/build/Release/better_sqlite3.node"

echo "▶ Electron $ELECTRON_VER — fetching better-sqlite3 Win32/x64 prebuild…"

rm -rf node_modules/@mart
rm -rf "$BSQL_DIR/build"

# Download official Windows binary (no cross-compiler required).
(
  cd "$BSQL_DIR"
  npx --yes prebuild-install \
    -r electron \
    -t "$ELECTRON_VER" \
    --platform win32 \
    --arch x64 \
    --verbose
)

if [ ! -f "$NODE_FILE" ]; then
  echo "Missing $NODE_FILE after prebuild-install" >&2
  exit 1
fi

FILE_OUT="$(file "$NODE_FILE" || true)"
echo "▶ Native module: $FILE_OUT"
if echo "$FILE_OUT" | grep -qi 'ELF\|Linux'; then
  echo "ERROR: better_sqlite3.node is still a Linux binary — refusing to pack Windows." >&2
  exit 1
fi
if ! od -An -tx1 -N2 "$NODE_FILE" | grep -qi '4d 5a'; then
  echo "ERROR: $NODE_FILE does not look like a Windows PE (MZ) binary." >&2
  exit 1
fi
echo "▶ PE MZ header OK (Windows binary)"

UPDATE_URL="${POS_UPDATE_BASE:-https://mart-production-cdeb28ec.up.railway.app}/pos-releases"
echo "▶ Packaging Windows NSIS + portable (npmRebuild=false)…"
echo "▶ OTA feed URL: $UPDATE_URL"
CSC_IDENTITY_AUTO_DISCOVERY=false npx electron-builder \
  --win nsis portable \
  --x64 \
  -c.win.signAndEditExecutable=false \
  -c.npmRebuild=false \
  -c.publish[0].provider=generic \
  -c.publish[0].url="$UPDATE_URL"

# Verify what actually landed in the Windows package
PACKED="release/dist/win-unpacked/resources/app.asar.unpacked/node_modules/better-sqlite3/build/Release/better_sqlite3.node"
if [ -f "$PACKED" ]; then
  echo "▶ Packaged module: $(file "$PACKED")"
  if file "$PACKED" | grep -qi 'ELF\|Linux'; then
    echo "ERROR: packaged better_sqlite3.node is Linux — aborting." >&2
    exit 1
  fi
  if ! od -An -tx1 -N2 "$PACKED" | grep -qi '4d 5a'; then
    echo "ERROR: packaged better_sqlite3.node is not Windows PE." >&2
    exit 1
  fi
fi

# Restore Linux native module so local `pos:dev` keeps working.
echo "▶ Restoring Linux better-sqlite3 for local development…"
rm -rf "$BSQL_DIR/build"
(
  cd "$BSQL_DIR"
  npx --yes prebuild-install -r electron -t "$ELECTRON_VER" --platform linux --arch x64 >/dev/null
) || npx --yes @electron/rebuild -f -w better-sqlite3 --only-modules better-sqlite3 --version "$ELECTRON_VER" >/dev/null

echo "✓ Windows pack complete"
