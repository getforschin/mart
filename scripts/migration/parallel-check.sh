#!/usr/bin/env bash
# Parallel-run exit criteria helper.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
DATA="$ROOT/data"
mkdir -p "$DATA"

echo "=== Parallel-run exit criteria ==="
echo "See docs/migration/03-parallel-run.md"
echo

checks=(
  "Scan → bill → print → sync works on every go-live counter"
  "20 SKU spot-check: MRP, Disc %, qty within tolerance"
  "Customer mobile lookup OK for credit testers"
  "No open Must bugs in data/PARALLEL_ISSUES.md"
  "Staff sign-off recorded in data/PARALLEL_SIGNOFF.md"
)

i=1
for c in "${checks[@]}"; do
  echo "[ ] $i. $c"
  i=$((i + 1))
done

echo
if [[ ! -f "$DATA/PARALLEL_ISSUES.md" ]]; then
  cat > "$DATA/PARALLEL_ISSUES.md" <<'EOF'
# Parallel-run issues

| Date | Symptom | Severity (Must/Nice) | Fix | Status |
|------|---------|----------------------|-----|--------|
| | | | | open |
EOF
  echo "Created data/PARALLEL_ISSUES.md template"
else
  echo "Found data/PARALLEL_ISSUES.md"
fi

if [[ ! -f "$DATA/PARALLEL_SIGNOFF.md" ]]; then
  cat > "$DATA/PARALLEL_SIGNOFF.md" <<'EOF'
# Parallel-run sign-off

| Role | Name | Date | OK? |
|------|------|------|-----|
| Store manager | | | |
| Cashier lead | | | |
| Ops / IT | | | |

Notes:
EOF
  echo "Created data/PARALLEL_SIGNOFF.md template"
else
  echo "Found data/PARALLEL_SIGNOFF.md"
fi

echo
echo "Stop parallel run only when all boxes are checked and sign-off is filled."
