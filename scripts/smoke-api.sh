#!/usr/bin/env bash
set -euo pipefail

API_BASE="${API_BASE:-http://localhost:3000}"
TENANT_ID="${TENANT_ID:-00000000-0000-0000-0000-000000000001}"
FACILITY_ID="${FACILITY_ID:-00000000-0000-0000-0000-000000000002}"
DEVICE_KEY="${SYNC_DEVICE_KEY:-mart-dev-device-key-change-me}"

echo "== health =="
curl -fsS "$API_BASE/api/v1/health" | head -c 400
echo

echo "== login =="
LOGIN=$(curl -fsS -X POST "$API_BASE/api/v1/auth/login" \
  -H 'Content-Type: application/json' \
  -d '{"username":"admin","password":"admin123"}')
TOKEN=$(node -e 'const d=JSON.parse(process.argv[1]); if(!d.token) process.exit(1); process.stdout.write(d.token)' "$LOGIN")
echo "token ok (${#TOKEN} chars)"

echo "== barcode (public) =="
curl -fsS -H "X-Tenant-Id: $TENANT_ID" \
  "$API_BASE/api/v1/barcode/resolve/8901234567890?tenantId=$TENANT_ID&facilityId=$FACILITY_ID" \
  | head -c 400
echo

echo "== expiry (jwt) =="
curl -fsS -H "X-Tenant-Id: $TENANT_ID" -H "Authorization: Bearer $TOKEN" \
  "$API_BASE/api/v1/analytics/expiry/$TENANT_ID" | head -c 400
echo

echo "== sync pull (device key) =="
curl -fsS -X POST "$API_BASE/api/v1/sync/pull" \
  -H "Content-Type: application/json" \
  -H "X-Tenant-Id: $TENANT_ID" \
  -H "X-Device-Key: $DEVICE_KEY" \
  -d "{\"tenantId\":\"$TENANT_ID\",\"facilityId\":\"$FACILITY_ID\",\"deviceId\":\"smoke\",\"since\":null}" \
  | head -c 400
echo

echo "SMOKE OK"
