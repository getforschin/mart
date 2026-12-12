#!/usr/bin/env bash
# Run this before every deploy. Exits non-zero if anything is wrong.
#   QA_API_BASE=http://localhost:3000 [QA_ADMIN_URL=http://localhost:5173] bash qa/predeploy.sh
# Needs a LOCAL or STAGING backend (never the shop's live data). See qa/README.md.
set -euo pipefail
cd "$(dirname "$0")/.."

echo "== 1/4 definitions valid =="
node qa/src/run.mjs --validate

echo "== 2/4 harness self-test (the checker itself must catch planted bugs) =="
node qa/test/selftest.mjs

echo "== 3/4 backend health =="
BASE="${QA_API_BASE:-http://localhost:3000}"
node -e "fetch(process.argv[1]+'/api/v1/health',{signal:AbortSignal.timeout(10000)}).then(r=>process.exit(r.ok?0:1),()=>process.exit(1))" "$BASE" || { echo "Backend at $BASE is not answering - it may be crashing on start."; exit 1; }
echo "backend answers at $BASE"

echo "== 4/4 requirement scenarios + random shop days =="
node qa/src/run.mjs --fuzz "${QA_FUZZ_DAYS:-20}" --seed "${QA_SEED:-$(date +%j)}"
echo "QA PASSED - report: qa/reports/latest.html"
