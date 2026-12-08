#!/usr/bin/env bash
# Upload a staged Windows release folder to the API /pos-releases volume.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
FOLDER="${1:-}"
API_BASE="${PUBLIC_API_BASE_URL:-${POS_API_BASE_URL:-https://mart-production-cdeb28ec.up.railway.app}}"
SECRET="${RELEASE_PUBLISH_SECRET:-${IMPORT_SECRET:-}}"

if [ -z "$FOLDER" ] || [ ! -d "$FOLDER" ]; then
  echo "Usage: RELEASE_PUBLISH_SECRET=... bash scripts/publish-pos-release.sh releases/windows/CNP-Mart-POS-vX.Y.Z-YYYYMMDD" >&2
  exit 1
fi
if [ -z "$SECRET" ]; then
  echo "Set RELEASE_PUBLISH_SECRET or IMPORT_SECRET" >&2
  exit 1
fi

API_BASE="${API_BASE%/}"
MANIFEST="$FOLDER/manifest.json"
if [ ! -f "$MANIFEST" ]; then
  echo "Missing $MANIFEST" >&2
  exit 1
fi

echo "▶ Publishing files from $FOLDER → $API_BASE/pos-releases"
shopt -s nullglob
for file in "$FOLDER"/*; do
  [ -f "$file" ] || continue
  name="$(basename "$file")"
  # manifest uploaded via JSON API after binaries
  if [ "$name" = "manifest.json" ]; then
    continue
  fi
  echo "  ↑ $name ($(wc -c <"$file") bytes)"
  curl -fsS -X PUT \
    -H "x-release-secret: $SECRET" \
    -H "Content-Type: application/octet-stream" \
    --data-binary @"$file" \
    "$API_BASE/api/v1/admin/releases/files/$(python3 -c "import urllib.parse,sys; print(urllib.parse.quote(sys.argv[1]))" "$name")" \
    >/dev/null
done
shopt -u nullglob

echo "▶ Publishing manifest.json"
curl -fsS -X POST \
  -H "Content-Type: application/json" \
  -H "x-release-secret: $SECRET" \
  --data @"$MANIFEST" \
  "$API_BASE/api/v1/admin/releases/manifest"

echo
echo "✓ Published. Check:"
echo "  $API_BASE/api/v1/pos/releases/latest"
echo "  $API_BASE/pos-releases/latest.yml"
