#!/usr/bin/env bash
# Stabilize phase daily checklist + phase-2 reminder.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
DATA="$ROOT/data"
mkdir -p "$DATA"

echo "=== Stabilize (first 14 days) ==="
echo "See docs/migration/05-stabilize.md"
echo
echo "Daily:"
echo "[ ] Sync healthy (POS online, pending queue not growing)"
echo "[ ] Stock variance reviewed"
echo "[ ] Print failures resolved"
echo "[ ] Credit dues spot-check"
echo "[ ] Cash / UPI vs Mart EOD"
echo

if [[ ! -f "$DATA/STABILIZE_LOG.md" ]]; then
  cat > "$DATA/STABILIZE_LOG.md" <<'EOF'
# Stabilize log

| Date | Issue | Resolution | Owner |
|------|-------|------------|-------|
| | | | |
EOF
  echo "Created data/STABILIZE_LOG.md"
else
  echo "Found data/STABILIZE_LOG.md"
fi

echo
echo "Phase-2 order after stable week:"
echo "  1. Purchases/GRN"
echo "  2. Suppliers + payments"
echo "  3. Schemes"
echo "  4. HSN/GST cleanup"
echo "  5. Web storefront / e-com"
echo "  6. SMS / coupons / loyalty"
echo
echo "Archive legacy after 2–4 weeks Mart-only sales (backup + disable writes)."
