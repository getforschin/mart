# Phase 1 — Legacy export → Mart column map

Scripts expect **CNP / ER4U-style** sheet headers (exact names below). If your export uses different names, rename columns or extend the parser before import.

## Stock analysis sheet → catalog + lots + stock

Source: `STOCK_ANALYSIS_SHEET_*.xlsx` (header row = Excel row 2).  
Importers: [`scripts/import-stock-sheet.py`](../../scripts/import-stock-sheet.py), [`scripts/push-stock-to-railway.py`](../../scripts/push-stock-to-railway.py).

| Legacy column | Mart target | Transform |
|---------------|-------------|-----------|
| `Item_ID` | `products.sku` = `CNP-{Item_ID}`; stable UUIDs via uuid5 | Required; skip if missing |
| `Item Name` | `products.name` | Required; trim ≤512 |
| `Barcode` | `products.baseBarcode` | Empty → `CNP-{Item_ID}`; too long → same |
| `MRP` | `products.mrp`, `product_lots.mrp` | float |
| `Rate` | `products.saleRate` | If ≤0 → MRP. **Drives POS Disc %** |
| `Closing Qty` | `lot_inventory_stock.quantityOnHand` | int; `--stock-only` skips 0 |
| `AVG Closing Purchase Value` | `products.purchaseRate`, `product_lots.costPrice` | Else Closing Purchase Value / qty |
| `Closing Purchase Value` | cost fallback | |
| `Brand` | `products.company` / brand | |
| `Size` | `products.size` | |
| `Colour` | `products.color` | |
| *(synthetic)* | `product_lots.batchNumber` = `OPENING-{Item_ID}` | |
| *(synthetic)* | `product_lots.lotBarcode` = `LOT-CNP-{Item_ID}` | |
| *(synthetic)* | facility / tenant seed IDs | See scripts constants |

**Discount mapping:** Mart does **not** store a discount column on stock. At billing:

`Disc% = (MRP − saleRate) / MRP × 100` when saleRate &lt; MRP.

## Customer report → `customers`

Source: ER4U customer TSV (often named `.xls`).  
Importer: [`scripts/push-customers-to-railway.py`](../../scripts/push-customers-to-railway.py).

| Legacy column | Mart target | Transform |
|---------------|-------------|-----------|
| `Custid` | deterministic `customers.id` (uuid5) | Fallback mobile |
| `Customer Name` | `name` | Required |
| `Mobile No` | `mobile` | Digits only; required; unique key |
| `Email` | `email` | Optional |
| `Address` | `address` | Optional |
| `City` | `city` or `pincode` if numeric | |
| `State` | `state` | |
| `GSTIN` | `gstin` | |
| `Cust.Wise Disc` | `discountPercent` | Not used as bill discount in POS |

**Not auto-imported today:** outstanding due / credit balance — capture separately if credit sales are Must.

## Itemwise sale report → historical invoices

Source: `sale_report_itemwise_sale_*.xlsx`.  
Importer: [`scripts/import-sales-report.py`](../../scripts/import-sales-report.py) (does **not** change stock).

| Legacy column | Mart target | Transform |
|---------------|-------------|-----------|
| `Bill_Number` | `order_invoices.invoiceNumber` | Group key |
| `Bill_Date` | `createdAt` / bill date | Parsed IST |
| `Customer_Name` | customer display / link | Walk-in default |
| `Customer_Mobile` | customer mobile match | |
| `Item_Name` | line match / stub name | |
| `Barcode` | match `products.baseBarcode` | Else match name; else stub product |
| `Qty` | `order_items.quantity` | |
| `Saleprice` | `order_items.unitPrice` | |
| `Mrp` | `order_items.mrp` | Default Saleprice |
| `Net_Amount` | line net / totals | |

Match order: barcode → normalized name → create stub product (qty 0 stock).

## Mart billing fields (post-migration runtime)

| Concept | Field | Rule |
|---------|-------|------|
| List price | cart `unitPrice` = MRP | |
| Line Disc % | `discountPercent` | Prefill from MRP vs `saleRate` |
| Aggregate Disc ₹ | sum line discounts | No bill discount |
| Aggregate Disc % | Disc ₹ / Total MRP × 100 | |
| Net | MRP total − Disc ₹ (+ round off) | |

## ID / tenant constants (importers)

| Constant | UUID |
|----------|------|
| Tenant | `00000000-0000-0000-0000-000000000001` |
| Facility (store) | `00000000-0000-0000-0000-000000000002` |
| Cashier | `00000000-0000-0000-0000-000000000003` |
