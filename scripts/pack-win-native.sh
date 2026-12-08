#!/usr/bin/env bash
# Cross-pack Windows POS from Linux with a real Win32 better-sqlite3 binary.
# Default electron-builder rebuilds for the *host* (Linux) and ships a Linux
# .node inside the Windows app → "not a valid Win32 application".
#
# Wine/NSIS also breaks on paths with spaces (this repo lives under "SELF MADE"),
# so packaging runs from a space-free work dir under /tmp and copies artifacts back.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DESKTOP="$ROOT/desktop-app"
WORK="${POS_WIN_PACK_DIR:-/tmp/cnp-mart-pos-winbuild}"

if command -v nvm >/dev/null 2>&1 || [ -s "$HOME/.nvm/nvm.sh" ]; then
  # shellcheck disable=SC1090
  source "$HOME/.nvm/nvm.sh"
  nvm use 20 >/dev/null
fi

cd "$DESKTOP"

ELECTRON_VER="$(node -p "require('electron/package.json').version")"
BSQL_DIR="node_modules/better-sqlite3"
NODE_FILE="$BSQL_DIR/build/Release/better_sqlite3.node"
VERSION="$(node -p "require('./package.json').version")"
PORTABLE_NAME="CNP-Mart-POS-v${VERSION}-Windows-x64.exe"
SETUP_NAME="CNP-Mart-POS-v${VERSION}-Setup.exe"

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

# Ensure app is built (caller usually runs npm run build first via pack:win).
if [ ! -f dist/main/index.js ] || [ ! -f dist/renderer/index.html ]; then
  echo "ERROR: dist/ missing — run npm run build in desktop-app first." >&2
  exit 1
fi

# OTA feed URL is package.json → build.publish (generic).
PUBLISH_URL="$(node -p "const b=require('./package.json').build||{}; const p=b.publish; const first=Array.isArray(p)?p[0]:p; (first&&first.url)||''")"
echo "▶ Packaging Windows NSIS + portable (npmRebuild=false)…"
echo "▶ OTA feed URL: ${PUBLISH_URL:-'(none in package.json build.publish)'}"
echo "▶ Wine-safe work dir (no spaces): $WORK"

# NSIS on Linux needs host Wine.
if [ ! -x /usr/bin/wine ] && [ ! -x /usr/local/bin/wine ] && [ ! -x /usr/bin/wine64 ]; then
  echo "ERROR: Wine is required to build Windows Setup.exe (NSIS) from Linux." >&2
  echo "Install:" >&2
  echo "  sudo dpkg --add-architecture i386" >&2
  echo "  sudo apt-get update && sudo apt-get install -y wine wine64 wine32:i386" >&2
  exit 1
fi
if [ -x /usr/bin/wine ] && [ ! -e /usr/bin/wine64 ]; then
  echo "▶ Tip: if builds fail, run: sudo ln -sf /usr/bin/wine /usr/bin/wine64" >&2
fi

# Fresh Wine prefix avoids broken kernel32 from earlier failed runs.
export WINEPREFIX="${WINEPREFIX:-$HOME/.wine-cnp-mart-pos}"
export WINEARCH="${WINEARCH:-win64}"
export WINEDLLOVERRIDES="${WINEDLLOVERRIDES:-winemenubuilder.exe=d}"
mkdir -p "$WINEPREFIX"
echo "▶ Using WINEPREFIX=$WINEPREFIX"

rm -rf "$WORK"
mkdir -p "$WORK"

# Minimal copy for electron-builder (avoid hauling whole monorepo + spaces path).
rsync -a \
  --exclude 'release' \
  --exclude 'node_modules' \
  --exclude '.git' \
  "$DESKTOP/" "$WORK/"

# Reuse host node_modules via symlink (no spaces in WORK path for wine cwd).
ln -sfn "$DESKTOP/node_modules" "$WORK/node_modules"

mkdir -p "$DESKTOP/release/dist"
mkdir -p "$WORK/release/dist"

cd "$WORK"
CSC_IDENTITY_AUTO_DISCOVERY=false npx electron-builder \
  --win nsis portable \
  --x64 \
  -c.win.signAndEditExecutable=false \
  -c.npmRebuild=false \
  --publish never

# Copy artifacts back into the real project tree.
mkdir -p "$DESKTOP/release/dist"
cp -f "$WORK/release/dist/$PORTABLE_NAME" "$DESKTOP/release/dist/" 2>/dev/null || true
cp -f "$WORK/release/dist/$SETUP_NAME" "$DESKTOP/release/dist/" 2>/dev/null || true
if [ -f "$WORK/release/dist/latest.yml" ]; then
  cp -f "$WORK/release/dist/latest.yml" "$DESKTOP/release/dist/"
fi
shopt -s nullglob
for bm in "$WORK/release/dist/"*.blockmap; do
  cp -f "$bm" "$DESKTOP/release/dist/"
done
# Keep win-unpacked for native-module verification
rm -rf "$DESKTOP/release/dist/win-unpacked"
if [ -d "$WORK/release/dist/win-unpacked" ]; then
  cp -a "$WORK/release/dist/win-unpacked" "$DESKTOP/release/dist/"
fi
shopt -u nullglob

cd "$DESKTOP"

if [ ! -f "release/dist/$PORTABLE_NAME" ]; then
  echo "ERROR: missing release/dist/$PORTABLE_NAME" >&2
  ls -la "$WORK/release/dist" || true
  exit 1
fi
if [ ! -f "release/dist/$SETUP_NAME" ]; then
  echo "ERROR: missing release/dist/$SETUP_NAME (NSIS failed)" >&2
  ls -la "$WORK/release/dist" || true
  exit 1
fi

SETUP_BYTES="$(wc -c <"release/dist/$SETUP_NAME")"
if [ "$SETUP_BYTES" -lt 1000000 ]; then
  echo "ERROR: $SETUP_NAME is only $SETUP_BYTES bytes — Wine/NSIS produced a stub, not a real installer." >&2
  exit 1
fi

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
echo "  Portable: release/dist/$PORTABLE_NAME"
echo "  Setup:    release/dist/$SETUP_NAME ($SETUP_BYTES bytes)"
