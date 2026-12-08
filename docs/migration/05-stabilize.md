# Phase 5 — Stabilize (first 2 weeks) + phase-2 modules

## Daily (first 14 days)

| Check | How |
|-------|-----|
| Sync healthy | POS sync indicator online; no growing pending queue |
| Stock variance | Investigate dump/correct outliers; optional mini stocktake |
| Print failures | Reprint from invoice history; fix device |
| Credit dues | Customer previous due matches expectations |
| Cash vs system | EOD Mart net sales ≈ physical settlements |

Log in `data/STABILIZE_LOG.md` (date, issue, resolution).

```bash
npm run migrate:stabilize-check
```

## After stable week 1–2 — phase-2 modules (ordered)

1. **Purchases / GRN** — stop adjusting stock only via dump; use purchase entry so cost/MRP/saleRate stay correct  
2. **Suppliers + payments** — opening balances manual if needed  
3. **Schemes** — recreate Must promotions in Mart schemes API/UI  
4. **HSN / GST cleanup** — fill product tax fields for reports  
5. **Web storefront / e‑com** — only after catalog quality is good  
6. **SMS / coupons / loyalty** — last  

## Archive legacy

After 2–4 weeks of stable Mart-only sales:

- [ ] Final legacy backup (DB + exports) stored offline
- [ ] Disable legacy write licenses / user logins
- [ ] Keep one read-only viewer for old bill disputes if available

## Success definition

- All Must features from [00-feature-inventory.md](00-feature-inventory.md) used daily on Mart  
- No dual-write for 14 consecutive days  
- Stock variance within store’s agreed %  
- Cashiers no longer need legacy for ordinary sales  
