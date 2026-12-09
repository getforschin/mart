# Warehouse bulk → packing → store barcodes

Operator flow for self-packing (rice, dal, spices, etc.).

## One-liner

Buy **bulk** into **Warehouse** → **Pack** into barcode packs → **Transfer** packs to **Store** → **Sell** by scanning pack barcode.

## Catalog (rice example)

| Role | SKU example | Unit | Barcode | Sell at POS? |
| --- | --- | --- | --- | --- |
| Bulk | `RICE-V1-BULK` — Rice Variety 1 (bulk) | KG | optional / internal | No |
| Pack | `RICE-V1-500G` | PCS | e.g. `8901000005001` | Yes |
| Pack | `RICE-V1-1KG` | PCS | e.g. `8901000001001` | Yes |
| Pack | `RICE-V1-2KG` | PCS | e.g. `8901000002001` | Yes |

Same pattern for Variety 2 (`RICE-V2-*`).

On **Products**:

1. Create bulk product: Kind = **Bulk**, Unit = `KG`.
2. Create each pack: Kind = **Pack**, set **bulk input**, **KG per pack** (0.5 / 1 / 2), optional wastage %.

## End-to-end example

Supplier delivers Variety 1 rice **50 kg** and Variety 2 rice **50 kg**. You pack V1 into **40 × 1 kg** and **20 × 500 g**, then send packs to the store.

### 1. Receive bulk

- **Purchases** with facility = **Warehouse**.
- Lines: `RICE-V1-BULK` qty 50 (KG), `RICE-V2-BULK` qty 50.
- Warehouse stock shows 50 KG each. Store still has 0 of the pack barcodes.

### 2. Pack

- **Packing** → warehouse facility → bulk `RICE-V1-BULK`.
- Outputs: 40 × `RICE-V1-1KG`, 20 × `RICE-V1-500G` → **Post packing conversion**.
- System consumes 50 KG bulk, creates pack lots with rolled cost, posts `CONVERSION` movements.
- Packs remain in **warehouse** until transferred.

### 3. Transfer to store

- **Stock → Transfer** → From Warehouse → To Store.
- Select each pack lot and quantity → Transfer.
- Store now has stock for the pack barcodes.

### 4. Sell

- Cashier scans pack `baseBarcode` at the store facility.
- Bulk never appears on POS (unless you later mark bulk sellable).

## APIs

- `POST /api/v1/stock/packing` — create packing conversion
- `GET /api/v1/stock/packing` — packing history
- `POST /api/v1/stock/transfers` — warehouse → store
- Product fields: `productKind`, `packInputProductId`, `packInputQtyPerOutput`, `packWastagePercent`

## Related

- Non-packing back stock (soup 100/20, Diwali seasonal): [WAREHOUSE_LOCATIONS.md](./WAREHOUSE_LOCATIONS.md)
