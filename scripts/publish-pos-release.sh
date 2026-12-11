#!/usr/bin/env bash
# Upload a staged Windows release folder to the API /pos-releases volume.
# Large binaries are sent in chunks so Railway does not return 502.
set -euo pipefail

FOLDER="${1:-}"
API_BASE="${PUBLIC_API_BASE_URL:-${POS_API_BASE_URL:-https://mart-production-cdeb28ec.up.railway.app}}"
SECRET="${RELEASE_PUBLISH_SECRET:-${IMPORT_SECRET:-}}"
# Keep under typical reverse-proxy body limits
CHUNK_BYTES="${POS_RELEASE_CHUNK_BYTES:-4194304}" # 4 MiB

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

upload_file() {
  local file="$1"
  local name size encoded url
  name="$(basename "$file")"
  size="$(wc -c <"$file")"
  encoded="$(python3 -c "import urllib.parse,sys; print(urllib.parse.quote(sys.argv[1]))" "$name")"
  url="$API_BASE/api/v1/admin/releases/files/$encoded"

  echo "  ↑ $name ($size bytes)"

  if [ "$size" -le "$CHUNK_BYTES" ]; then
    curl -fsS --connect-timeout 30 --max-time 600 \
      -X PUT \
      -H "x-release-secret: $SECRET" \
      -H "Content-Type: application/octet-stream" \
      --data-binary @"$file" \
      "$url" >/dev/null
    return
  fi

  local total=$(( (size + CHUNK_BYTES - 1) / CHUNK_BYTES ))
  echo "    chunked: $total × ${CHUNK_BYTES} bytes"
  local tmpdir
  tmpdir="$(mktemp -d)"
  split -b "$CHUNK_BYTES" -a 4 "$file" "$tmpdir/part_"

  local index=0
  local part
  for part in "$tmpdir"/part_*; do
    [ -f "$part" ] || continue
    echo "    … chunk $((index + 1))/$total"
    local attempt=1
    while true; do
      if curl -fsS --connect-timeout 30 --max-time 600 \
        -X PUT \
        -H "x-release-secret: $SECRET" \
        -H "Content-Type: application/octet-stream" \
        -H "X-Chunk-Index: $index" \
        -H "X-Chunk-Total: $total" \
        --data-binary @"$part" \
        "$url" >/dev/null; then
        break
      fi
      if [ "$attempt" -ge 4 ]; then
        rm -rf "$tmpdir"
        echo "ERROR: failed uploading chunk $index of $name after $attempt tries" >&2
        exit 1
      fi
      echo "    retry chunk $index (attempt $attempt)…" >&2
      sleep $((attempt * 2))
      attempt=$((attempt + 1))
    done
    index=$((index + 1))
  done
  rm -rf "$tmpdir"
}

echo "▶ Publishing files from $FOLDER → $API_BASE/pos-releases"

declare -A SEEN=()
upload_list=()
shopt -s nullglob
for pattern in "*.yml" "*.txt" "*.pdf" "*.blockmap" "*-Setup.exe" "*-Windows-x64.exe" "*"; do
  for file in "$FOLDER"/$pattern; do
    [ -f "$file" ] || continue
    name="$(basename "$file")"
    [ "$name" = "manifest.json" ] && continue
    [ -n "${SEEN[$name]+x}" ] && continue
    SEEN[$name]=1
    upload_list+=("$file")
  done
done
shopt -u nullglob

for file in "${upload_list[@]}"; do
  upload_file "$file"
done

echo "▶ Publishing manifest.json"
curl -fsS --connect-timeout 30 --max-time 120 \
  -X POST \
  -H "Content-Type: application/json" \
  -H "x-release-secret: $SECRET" \
  --data @"$MANIFEST" \
  "$API_BASE/api/v1/admin/releases/manifest"

echo
echo "▶ Pruning older release files on volume (keep latest only)"
curl -fsS --connect-timeout 30 --max-time 120 \
  -X POST \
  -H "x-release-secret: $SECRET" \
  "$API_BASE/api/v1/admin/releases/prune" | python3 -c 'import sys,json; d=json.load(sys.stdin); print(f"  deleted {len(d.get(\"deleted\",[]))} files, freed {d.get(\"freedBytes\",0)/1024/1024:.1f} MB")' \
  || echo "  (prune skipped — deploy API with /admin/releases/prune first)"

echo
echo "✓ Published. Check:"
echo "  $API_BASE/api/v1/pos/releases/latest"
echo "  $API_BASE/pos-releases/latest.yml"
