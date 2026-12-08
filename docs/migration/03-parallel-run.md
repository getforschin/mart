# Phase 3 — Parallel run (3–7 days)

**Live sales stay on the legacy system.** Mart is for training + reconciliation only until cutover.

## Daily loop

1. Morning: export closing stock (or delta) from legacy
2. Validate: `npm run migrate:validate -- --stock …`
3. Re-import stock to Mart (Railway API or local)
4. POS sync pull on training counters
5. Cashiers run **training bills only** (save then void/clear — do not treat as live revenue)
6. Log gaps in `data/PARALLEL_ISSUES.md` (create if missing)

## Gap triage (fix before cutover)

| Symptom | Likely cause | Fix |
|---------|--------------|-----|
| Disc % always 0 | `saleRate` = MRP in local SQLite | Re-sync after stock import with `Rate` column |
| Scan not found | Missing / remapped barcode | Fix sheet; re-import; sync |
| Multi-MRP modal unexpected | Multiple lots | Expected; train cashiers |
| Printer blank / wrong | Device not selected | Printers module; test print |
| Credit sale blocked | Customer not saved | Push customers; lookup by mobile first |
| Qty mismatch vs legacy | Stale import / sales on both systems | Re-export closing; import; never sell on both |

## Exit criteria (all must pass)

- [ ] Scan → bill → print → sync works on every go-live counter
- [ ] 20 SKU spot-check: MRP, Disc %, qty within tolerance
- [ ] Customer mobile lookup OK for credit testers
- [ ] No open Must bugs in `PARALLEL_ISSUES.md`
- [ ] Staff sign-off recorded (name + date) in `data/PARALLEL_SIGNOFF.md`

```bash
npm run migrate:parallel-check
```

Prints this checklist and verifies export/signoff files exist.
