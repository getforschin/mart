# Warehouse + store location stock

Same **product and barcode**, stock split by **facility** (Warehouse vs Store).

POS sells only from the **Store**. Warehouse holds back stock and seasonal overflow.

## Soup example (100 buy → 20 on shelf)

1. **Purchases** → Receive into **Warehouse** → buy **100** soup.
   - Locations: Warehouse **100**, Store **0**, Total **100**.
2. **Stock → Locations** → **Put on shelf** **20**.
   - Warehouse **80**, Store **20**, Total **100**.
3. Cashier sells from store until low → Put on shelf another **20** from warehouse.
4. Never create a second soup product for warehouse vs store.

## Diwali lights / candles

1. Before festival: purchase into **Warehouse**, then put display qty on shelf (Store).
2. During festival: sell from Store; refill from Warehouse via **Put on shelf**.
3. After Diwali: **Return to WH** leftover store qty so the counter stays clear and stock is safe in warehouse until next year.

## Where in the app

| Action | Screen |
| --- | --- |
| Receive goods into WH or Store | Purchases → **Receive into** |
| See WH vs Store vs Total | Stock → **Locations** |
| Move WH → Store | Locations → **Put on shelf** |
| Move Store → WH | Locations → **Return to WH** |
| Manual any-facility move | Stock → **Transfer** |

## Related

- Packing (bulk KG → pack barcodes): [WAREHOUSE_PACKING.md](./WAREHOUSE_PACKING.md)
