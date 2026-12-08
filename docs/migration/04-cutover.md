# Phase 4 — Go-live cutover

Pick a quiet evening or early morning. **One write path only** after step 5.

## Timeline

| Step | Action | Owner |
|------|--------|-------|
| 1 | Freeze legacy for **new sales** (read-only / inquiry only) | Store manager |
| 2 | Finish or void any open legacy bills | Cashiers |
| 3 | Final exports: stock + customers (+ dues if needed) | Ops |
| 4 | `npm run migrate:validate` then final import | Ops |
| 5 | `npm run migrate:accept` — totals vs export | Ops |
| 6 | POS sync pull on **every** counter PC | Ops |
| 7 | Smoke: 3 live scans + 1 print per counter | Cashiers |
| 8 | Announce: Mart POS is live; legacy inquiry-only | Manager |
| 9 | Keep legacy online read-only 2–4 weeks | IT |

## Commands (final import)

```bash
export RAILWAY_API_URL=…
export IMPORT_SECRET=…

npm run migrate:cutover -- --railway \
  --stock data/STOCK_ANALYSIS_SHEET_FINAL.xlsx \
  --customers data/er4u_CustomerReport_FINAL.xls
```

Sales history is **not** re-imported on cutover night unless you intentionally need a refresh (it does not adjust stock).

## Rollback

If POS is critically unusable in the first hours:

1. Stop Mart sales immediately
2. Re-open legacy for new sales
3. Do **not** sell on both systems
4. Reconcile any Mart bills already taken (manual stock adjust / import later)

## Post-cutover day-1

- [ ] Hourly glance at sync status / failed pushes
- [ ] End-of-day: Mart sales total vs cash drawer / UPI
- [ ] Spot-check 10 random stock qtys vs shelf
