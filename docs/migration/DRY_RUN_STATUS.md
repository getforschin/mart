# Dry-run status (kit verification)

Recorded while implementing the migration kit.

## Export validation

| Export | Path | Result |
|--------|------|--------|
| Sales history | `sale_report_itemwise_sale_20261127152241.xlsx` | PASS (25 cols; ~5686 lines) |
| Stock sheet | `data/STOCK_ANALYSIS_SHEET_*.xlsx` | **Not in repo** — place before re-import |
| Customers | `data/er4u_CustomerReport*.xls` | **Not in repo** — place before customer push |

## Railway acceptance baseline

| Metric | Value |
|--------|------:|
| products_active | 9510 |
| lots_active | 9510 |
| qty_on_hand | 55640 |
| products_sale_below_mrp | 7245 |
| customers | 10 |
| invoices | 2151 |
| schemes_active | 0 |

Interpretation:

- Catalog/stock dry-load is **already present** on Railway (prior stock import).
- Customer count is low vs a full ER4U dump — **re-run** `push-customers-to-railway.py` when the customer export is available.
- Sales history already has ~2151 invoices; only re-import if you need a fresher window.
- Disc % can work for 7245 SKUs once POS sync pulls `saleRate`.

## POS sync + scan checks (operator)

After next stock/customer refresh:

1. `npm run pos:dev` → ensure online / sync pull completes  
2. Scan 20 high movers — MRP, Disc %, qty  
3. Rescan same barcode — qty++  
4. Cash / UPI / credit / return + print  

Checklist: [02-dry-run.md](02-dry-run.md)

## Re-run full dry-run when files arrive

```bash
npm run migrate:dry-run -- --railway \
  --stock data/STOCK_ANALYSIS_SHEET_….xlsx \
  --customers data/er4u_CustomerReport….xls \
  --sales sale_report_itemwise_sale_….xlsx
```
