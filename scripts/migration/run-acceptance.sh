#!/usr/bin/env bash
# Print migration acceptance SQL totals against local docker or DATABASE_URL.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
SQL_FILE="$ROOT/scripts/migration/acceptance-checks.sql"

if [[ -n "${DATABASE_URL:-}" ]]; then
  echo "==> Acceptance via DATABASE_URL"
  docker run --rm -i postgres:15-alpine \
    psql "$DATABASE_URL" -v ON_ERROR_STOP=1 < "$SQL_FILE"
  exit 0
fi

if docker ps --format '{{.Names}}' 2>/dev/null | grep -qx 'mart-postgres'; then
  echo "==> Acceptance via local docker mart-postgres"
  docker exec -i mart-postgres \
    psql -U mart_admin -d mart_omnichannel -v ON_ERROR_STOP=1 < "$SQL_FILE"
  exit 0
fi

echo "No DATABASE_URL and mart-postgres container not running." >&2
echo "Set DATABASE_URL (Railway public URL) or: npm run infra:up" >&2
exit 1
