# Phase 2 — Dry-run import

Load order is fixed: **stock → customers → sales history → POS sync**. Do not reverse.

## Prerequisites

- Node 20, Python 3, Docker (local) **or** Railway `DATABASE_URL` / API URL
- Export files validated: `npm run migrate:validate -- …`
- Feature inventory signed off: [00-feature-inventory.md](00-feature-inventory.md)

## Commands

### A) Local Postgres + optional POS SQLite

```bash
# from repo root
nvm use 20
npm run infra:up
npm run backend:seed   # if empty DB

npm run migrate:dry-run -- \
  --stock data/STOCK_ANALYSIS_SHEET_YYYYMMDD.xlsx \
  --customers data/er4u_CustomerReportYYYYMMDD.xls \
  --sales sale_report_itemwise_sale_YYYYMMDD.xlsx
```

### B) Railway (API push — preferred for cloud)

```bash
export RAILWAY_API_URL=https://your-api.up.railway.app
export IMPORT_SECRET=…   # must match server IMPORT_SECRET

npm run migrate:dry-run -- --railway \
  --stock data/STOCK_ANALYSIS_SHEET_YYYYMMDD.xlsx \
  --customers data/er4u_CustomerReportYYYYMMDD.xls \
  --sales sale_report_itemwise_sale_YYYYMMDD.xlsx
```

### C) Manual step-by-step (same order)

```bash
# 1 stock
npm run import:stock:railway-api -- --xlsx data/STOCK_ANALYSIS_SHEET_….xlsx
# or local: npm run import:stock -- --xlsx …

# 2 customers
python3 scripts/push-customers-to-railway.py --xls data/er4u_CustomerReport….xls

# 3 sales history (no stock delta)
npm run import:sales:railway-api -- --xlsx sale_report_itemwise_sale_….xlsx
# or: npm run import:sales -- --xlsx …

# 4 POS pull — open POS, ensure online, wait for sync; or restart pos:dev
```

## Acceptance checks

Automated (printed by dry-run / SQL file):

```bash
npm run migrate:accept   # needs DATABASE_URL or local docker mart-postgres
```

Manual POS drill (required before parallel run):

1. Login cashier / manager
2. Scan 20 high-volume barcodes — MRP, Disc %, Sale, stock qty look right
3. Rescan same item — quantity increments
4. Multi-MRP product — lot modal appears
5. Cash + UPI + credit (with customer) + return — one each
6. Print receipt on counter printer
7. Confirm invoice appears on API/dashboard after sync

## Current Railway baseline (reference)

Captured during migration kit setup:

| Metric | Approx |
|--------|--------|
| Active products / lots | ~9510 |
| Qty on hand | ~55640 |
| Customers | low (re-push full ER4U file if needed) |
| Invoices | ~2150 (history already present) |
| Schemes | 0 (phase 2) |

Re-run `migrate:accept` after each dry-run and keep the printed totals next to the legacy export totals (± agreed tolerance).
