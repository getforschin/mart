#!/usr/bin/env bash
# Cutover-night helper: validate + final stock + customers (no sales re-import by default).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

RAILWAY=0
STOCK=""
CUSTOMERS=""
YES=0

usage() {
  cat <<'EOF'
Usage: cutover.sh [--railway] [--yes] --stock PATH --customers PATH

Runs final validate → stock → customers → acceptance.
Does NOT re-import sales history (avoids noise on cutover night).
See docs/migration/04-cutover.md

Pass --yes (or CONFIRM_CUTOVER=YES) to skip the interactive confirm.
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --railway) RAILWAY=1; shift ;;
    --yes) YES=1; shift ;;
    --stock) STOCK="${2:-}"; shift 2 ;;
    --customers) CUSTOMERS="${2:-}"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown arg: $1" >&2; usage; exit 2 ;;
  esac
done

if [[ -z "$STOCK" || -z "$CUSTOMERS" ]]; then
  echo "--stock and --customers are required for cutover" >&2
  exit 2
fi

echo "=== CUTOVER — ensure legacy sales are FROZEN before continuing ==="
if [[ "$YES" -eq 1 || "${CONFIRM_CUTOVER:-}" == "YES" ]]; then
  echo "Confirmation provided via --yes / CONFIRM_CUTOVER."
else
  read -r -p "Type YES to continue: " confirm
  if [[ "$confirm" != "YES" ]]; then
    echo "Aborted."
    exit 1
  fi
fi

ARGS=(--stock "$STOCK" --customers "$CUSTOMERS" --skip-sales)
[[ "$RAILWAY" -eq 1 ]] && ARGS=(--railway "${ARGS[@]}")

bash "$ROOT/scripts/migration/dry-run.sh" "${ARGS[@]}"

cat <<'EOF'

Cutover import done.
  - Sync pull on EVERY counter POS
  - 3 live scans + 1 print per counter
  - Mart is the only write path; legacy read-only
  - Rollback: stop Mart sales, reopen legacy, never dual-write
EOF
