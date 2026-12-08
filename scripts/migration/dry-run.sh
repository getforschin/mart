#!/usr/bin/env bash
# Dry-run migration: validate → stock → customers → sales (optional) → acceptance.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

RAILWAY=0
STOCK=""
CUSTOMERS=""
SALES=""
SKIP_SALES=0
SKIP_ACCEPT=0

usage() {
  cat <<'EOF'
Usage: dry-run.sh [--railway] --stock PATH [--customers PATH] [--sales PATH]
                  [--skip-sales] [--skip-accept]

Order: validate → stock import → customers → sales history → acceptance SQL
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --railway) RAILWAY=1; shift ;;
    --stock) STOCK="${2:-}"; shift 2 ;;
    --customers) CUSTOMERS="${2:-}"; shift 2 ;;
    --sales) SALES="${2:-}"; shift 2 ;;
    --skip-sales) SKIP_SALES=1; shift ;;
    --skip-accept) SKIP_ACCEPT=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown arg: $1" >&2; usage; exit 2 ;;
  esac
done

if [[ -z "$STOCK" ]]; then
  echo "--stock is required" >&2
  exit 2
fi

VALIDATE_ARGS=(--stock "$STOCK")
[[ -n "$CUSTOMERS" ]] && VALIDATE_ARGS+=(--customers "$CUSTOMERS")
[[ -n "$SALES" && "$SKIP_SALES" -eq 0 ]] && VALIDATE_ARGS+=(--sales "$SALES")

echo "==> 1/5 Validate exports"
python3 "$ROOT/scripts/migration/validate-exports.py" "${VALIDATE_ARGS[@]}"

echo "==> 2/5 Import stock"
if [[ "$RAILWAY" -eq 1 ]]; then
  python3 "$ROOT/scripts/push-stock-to-railway.py" --xlsx "$STOCK"
else
  python3 "$ROOT/scripts/import-stock-sheet.py" --xlsx "$STOCK"
fi

if [[ -n "$CUSTOMERS" ]]; then
  echo "==> 3/5 Push customers"
  if [[ "$RAILWAY" -eq 1 ]]; then
    python3 "$ROOT/scripts/push-customers-to-railway.py" --xls "$CUSTOMERS"
  else
    python3 "$ROOT/scripts/push-customers-to-railway.py" \
      --api "${RAILWAY_API_URL:-http://127.0.0.1:3000}" \
      --xls "$CUSTOMERS"
  fi
else
  echo "==> 3/5 Skip customers (no --customers)"
fi

if [[ "$SKIP_SALES" -eq 0 && -n "$SALES" ]]; then
  echo "==> 4/5 Import sales history (no stock delta)"
  if [[ "$RAILWAY" -eq 1 ]]; then
    python3 "$ROOT/scripts/push-sales-to-railway.py" --xlsx "$SALES"
  else
    python3 "$ROOT/scripts/import-sales-report.py" --xlsx "$SALES"
  fi
else
  echo "==> 4/5 Skip sales history"
fi

if [[ "$SKIP_ACCEPT" -eq 0 ]]; then
  echo "==> 5/5 Acceptance totals"
  bash "$ROOT/scripts/migration/run-acceptance.sh" || {
    echo "Acceptance SQL skipped/failed — run manually when DB reachable." >&2
  }
else
  echo "==> 5/5 Skip acceptance"
fi

cat <<'EOF'

Dry-run import finished.
Next:
  1. Open POS (npm run pos:dev) and wait for sync pull
  2. Scan 20 high-volume SKUs — check MRP, Disc %, qty
  3. Follow docs/migration/02-dry-run.md manual drill
EOF
