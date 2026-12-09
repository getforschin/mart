# Phase 0 — Feature inventory (Must / Nice / Drop)

Use this list when cutting over from the legacy retail system (CNP / ER4U-style) into Mart.
Mark store-specific overrides in the "Notes" column during the kickoff meeting.

**Decision rule:** anything not **Must** for go-live week stays on the old system as read-only archive.

## Master & catalog

| Capability | Priority | Mart status | Notes |
|------------|----------|-------------|-------|
| Products (name, SKU) | Must | Ready — catalog + stock import | |
| Barcode (`baseBarcode`) | Must | Ready — EAN-13 / generic / `LOT-…` | Empty barcodes filled as `CNP-{Item_ID}` |
| MRP | Must | Ready | |
| Sale rate (Rate) | Must | Ready — drives Disc % | |
| Purchase / cost rate | Must | Ready — AVG Closing Purchase Value | |
| Brand / company, size, colour | Nice | Ready on import | |
| HSN / GST % | Nice | Fields exist; often blank on legacy import | Fill before GST reporting |
| Multi-MRP lots per SKU | Nice | Ready — lot picker on scan | Opening import uses 1 lot/SKU |
| Schemes / BOGO | Drop (phase 2) | API exists; empty in prod | Keep old system for schemes until rebuilt |
| Label / sticker printing | Nice | POS printers module | Verify printer on cutover week |

## Stock

| Capability | Priority | Mart status | Notes |
|------------|----------|-------------|-------|
| Closing qty on hand | Must | Ready — `lot_inventory_stock` | |
| Dump / correction | Must | Ready — Stock page | |
| Stocktake (physical count) | Nice | Ready | |
| Batch / expiry | Nice | Synthetic `OPENING-{id}` + far expiry on import | Replace on real purchases |
| Inter-facility transfer | Nice | Ready — Stock → Transfer UI + packing flow | Warehouse → store for packs |
| Bulk → pack conversion | Nice | Ready — Packing page + CONVERSION movements | See docs/WAREHOUSE_PACKING.md |
| Dead / discard workflow | Nice | Ready | |

## Parties

| Capability | Priority | Mart status | Notes |
|------------|----------|-------------|-------|
| Customers (name + mobile) | Must | Ready — parties API / customer push | Mobile is unique key |
| Customer outstanding due | Must (if credit used) | Partial — import dues if present | Confirm ER4U field before go-live |
| Customer-wise disc % | Nice | Stored; POS uses MRP→sale Disc % | Legacy Cust.Wise Disc imported but not auto-applied as bill disc |
| Suppliers + payments | Nice | Ready in app | Migrate after sales cutover |
| Supplier opening balances | Drop (phase 2) | Manual entry | |

## Sales / billing

| Capability | Priority | Mart status | Notes |
|------------|----------|-------------|-------|
| Cash / Card / UPI sale | Must | Ready — POS + web | |
| Credit sale | Must (if used) | Ready — requires saved customer | |
| Returns | Must | Ready | |
| Barcode scan → cart | Must | Ready — add / qty++ | |
| Item Disc % (MRP vs sale) | Must | Ready | |
| Bill-level discount | Drop | Removed from POS/web UI | Use item Disc % only |
| Historical bills (reports) | Nice | Ready — sales import (no stock move) | |
| Open / held bills on old POS | Must | Manual — finish or void on old before freeze | Do not migrate mid-bill |
| Coupons / redeem | Nice | Web has stubs | Phase 2 |
| Receipt print | Must | Ready — POS print service | Test every counter |

## Purchases & finance

| Capability | Priority | Mart status | Notes |
|------------|----------|-------------|-------|
| Purchase entry (GRN) | Nice | Ready | Day-2 after cutover |
| Open POs from legacy | Drop | Finish on old or re-enter | |
| Expenses / P&amp;L | Nice | Ready | |
| Accounts heads | Drop (phase 2) | Ready but optional | |

## Ops & channels

| Capability | Priority | Mart status | Notes |
|------------|----------|-------------|-------|
| Offline POS + sync | Must | Ready | |
| Web billing | Nice | Ready | |
| Admin expiry dashboard | Nice | Ready | |
| E‑commerce / storefront | Drop (phase 2) | App exists | |
| SMS | Drop (phase 2) | API exists | |
| Legacy reports (exact formats) | Drop | Use Mart reports + Excel exports | Keep old read-only 2–4 weeks |

---

## Export snapshot checklist (night before dry-run / cutover)

Place files under `data/` (gitignored) or pass explicit paths to scripts.

| # | Export from legacy | Suggested filename | Used by |
|---|--------------------|--------------------|---------|
| 1 | Item master + closing stock (MRP, Rate, qty) | `data/STOCK_ANALYSIS_SHEET_*.xlsx` | `scripts/import-stock-sheet.py`, `scripts/push-stock-to-railway.py` |
| 2 | Customer report (name, mobile, optional due/disc) | `data/er4u_CustomerReport*.xls` (TSV) | `scripts/push-customers-to-railway.py` |
| 3 | Itemwise sale history (3–12 months) | `sale_report_itemwise_sale_*.xlsx` | `scripts/import-sales-report.py`, `scripts/push-sales-to-railway.py` |
| 4 | Open credit dues / supplier balances (if needed day 1) | `data/OPENING_DUES.xlsx` or CSV | Manual / parties update |
| 5 | List of counter PCs + printers | `data/COUNTERS.md` | Cutover ops |

Validate exports before import:

```bash
npm run migrate:validate -- --stock data/STOCK_ANALYSIS_SHEET_….xlsx --customers data/er4u_CustomerReport….xls --sales sale_report_itemwise_sale_….xlsx
```
