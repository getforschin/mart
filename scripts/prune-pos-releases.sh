#!/usr/bin/env bash
# Keep only the latest POS release artifacts on the Railway volume.
# Usage:
#   RELEASE_PUBLISH_SECRET=... bash scripts/prune-pos-releases.sh          # dry-run
#   RELEASE_PUBLISH_SECRET=... bash scripts/prune-pos-releases.sh --apply  # delete
set -euo pipefail

API_BASE="${PUBLIC_API_BASE_URL:-${POS_API_BASE_URL:-https://mart-production-cdeb28ec.up.railway.app}}"
SECRET="${RELEASE_PUBLISH_SECRET:-${IMPORT_SECRET:-}}"
APPLY=0
if [ "${1:-}" = "--apply" ]; then
  APPLY=1
fi

if [ -z "$SECRET" ]; then
  echo "Set RELEASE_PUBLISH_SECRET or IMPORT_SECRET" >&2
  exit 1
fi

API_BASE="${API_BASE%/}"
QUERY=""
if [ "$APPLY" -eq 0 ]; then
  QUERY="?dryRun=true"
  echo "▶ Dry-run prune (pass --apply to delete)"
else
  echo "▶ Pruning old POS release files on $API_BASE"
fi

curl -fsS --connect-timeout 30 --max-time 120 \
  -X POST \
  -H "x-release-secret: $SECRET" \
  "$API_BASE/api/v1/admin/releases/prune$QUERY" | python3 -m json.tool

echo
if [ "$APPLY" -eq 0 ]; then
  echo "Re-run with --apply to delete the listed files."
else
  echo "✓ Volume pruned to latest release artifacts."
fi
