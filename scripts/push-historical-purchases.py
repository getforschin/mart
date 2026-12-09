#!/usr/bin/env python3
"""History-only purchase import from CNP Mart Purchase report.csv.

Inserts DRAFT purchases + one synthetic summary line each.
Skips fishy suppliers / footer / unmatched names.
Does NOT touch stock, stock_movements, or supplier.outstandingDue.

Use --push-api to POST DRAFT purchases to Railway (recommended).
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
import uuid
from collections import Counter
from datetime import datetime
from pathlib import Path

TENANT_ID = "00000000-0000-0000-0000-000000000001"
FACILITY_ID = "00000000-0000-0000-0000-000000000002"
PURCHASE_NS = uuid.UUID("00000000-0000-4000-8000-00000000c030")
ITEM_NS = uuid.UUID("00000000-0000-4000-8000-00000000c031")
STUB_PRODUCT_ID = str(uuid.uuid5(PURCHASE_NS, "hist-purchase-summary-product"))
STUB_SKU = "HIST-PURCHASE-SUMMARY"

FISHY_NAMES = {
    "store",
    "cnp mart",
    "extra",
    "test",
    "abc",
    "dummy supplier",
    "amul",  # used store phone / internal in prior cleanup
}


def parse_args() -> argparse.Namespace:
    root = Path(__file__).resolve().parents[1]
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument(
        "--csv",
        type=Path,
        default=root / "data" / "CNP Mart Purchase report.csv",
    )
    p.add_argument(
        "--suppliers-json",
        type=Path,
        default=root / "data" / "suppliers-snapshot.json",
        help="JSON list of {id,name} from Railway suppliers",
    )
    p.add_argument(
        "--out-sql",
        type=Path,
        default=root / "data" / "historical-purchases-import.sql",
    )
    p.add_argument(
        "--report",
        type=Path,
        default=root / "data" / "historical-purchases-report.json",
    )
    p.add_argument("--dry-run", action="store_true")
    p.add_argument(
        "--push-api",
        action="store_true",
        help="POST DRAFT purchases to Railway parties/purchases APIs",
    )
    p.add_argument(
        "--api",
        default=os.environ.get(
            "RAILWAY_API_URL", "https://mart-production-cdeb28ec.up.railway.app"
        ),
    )
    return p.parse_args()


def api_json(
    method: str,
    url: str,
    body: dict | None = None,
    *,
    token: str | None = None,
    retries: int = 4,
) -> dict | list:
    data = None if body is None else json.dumps(body).encode("utf-8")
    headers = {
        "Content-Type": "application/json",
        "x-tenant-id": TENANT_ID,
    }
    if token:
        headers["Authorization"] = f"Bearer {token}"
    last_err: Exception | None = None
    for attempt in range(retries):
        req = urllib.request.Request(url, data=data, method=method, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=90) as resp:
                raw = resp.read().decode("utf-8")
                return json.loads(raw) if raw else {}
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="replace")
            if exc.code in {400, 401, 403, 404, 422}:
                raise RuntimeError(f"HTTP {exc.code} {url}: {detail}") from exc
            last_err = RuntimeError(f"HTTP {exc.code} {url}: {detail}")
        except Exception as exc:
            last_err = exc
        time.sleep(1.5 * (attempt + 1))
    assert last_err is not None
    raise last_err


def login(api: str) -> str:
    result = api_json(
        "POST",
        f"{api.rstrip('/')}/api/v1/auth/login",
        {"username": "admin", "password": "admin123"},
    )
    if not isinstance(result, dict) or not result.get("token"):
        raise RuntimeError(f"Login failed: {result}")
    return str(result["token"])


def ensure_stub_product(api: str, token: str) -> str:
    saved = api_json(
        "POST",
        f"{api.rstrip('/')}/api/v1/catalog/products?tenantId={TENANT_ID}",
        {
            "id": STUB_PRODUCT_ID,
            "name": "Historical purchase summary (no stock)",
            "sku": STUB_SKU,
            "baseBarcode": STUB_SKU,
            "unit": "PCS",
            "gstPercent": 0,
            "saleRate": 0,
            "mrp": 0,
            "purchaseRate": 0,
            "minStock": 0,
            "maxStock": 0,
            "showOnEcommerce": False,
            "isActive": True,
            "description": "Stub line for header-only historical purchase import",
        },
        token=token,
    )
    if not isinstance(saved, dict) or not saved.get("id"):
        raise RuntimeError(f"Stub product upsert failed: {saved}")
    return str(saved["id"])


def push_api(api: str, rows: list[dict]) -> tuple[int, int, int]:
    token = login(api)
    stub_id = ensure_stub_product(api, token)
    print(f"Stub product id={stub_id}", flush=True)

    existing = api_json(
        "GET",
        f"{api.rstrip('/')}/api/v1/purchases?tenantId={TENANT_ID}",
        token=token,
    )
    existing_invoices: set[str] = set()
    if isinstance(existing, list):
        for p in existing:
            inv = (p.get("invoiceNumber") or "").strip()
            if inv:
                existing_invoices.add(inv)
    print(f"Existing purchases with invoice #: {len(existing_invoices)}", flush=True)

    ok = skipped = failed = 0
    total = len(rows)
    for i, r in enumerate(rows, start=1):
        inv = r["invoice_number"]
        if inv in existing_invoices:
            skipped += 1
            if i % 50 == 0:
                print(f"  progress {i}/{total} (skipped existing)", flush=True)
            continue
        body = {
            "facilityId": FACILITY_ID,
            "supplierId": r["supplier_id"],
            "invoiceNumber": inv,
            "invoiceDate": r["invoice_date"],
            "gstMode": "NON_GST",
            "status": "DRAFT",
            "remark": r["remark"],
            "paidAmount": r["paid"],
            "paymentMode": r["payment_mode"] or "CASH",
            "items": [
                {
                    "productId": stub_id,
                    "productName": "Historical purchase summary (header-only import)",
                    "barcode": STUB_SKU,
                    "sku": STUB_SKU,
                    "quantity": r["line_qty"],
                    "purchaseRate": r["line_rate"],
                    "mrp": r["line_rate"],
                    "saleRate": r["line_rate"],
                    "gstPercent": 0,
                    "isNewProduct": False,
                }
            ],
        }
        try:
            api_json(
                "POST",
                f"{api.rstrip('/')}/api/v1/purchases?tenantId={TENANT_ID}",
                body,
                token=token,
            )
            ok += 1
            existing_invoices.add(inv)
            if ok % 25 == 0 or i == total:
                print(f"  [{i}/{total}] synced ok={ok} skipped={skipped} failed={failed}", flush=True)
            time.sleep(0.05)
        except Exception as exc:
            failed += 1
            print(f"  FAIL {inv} {r['supplier_name']}: {exc}", file=sys.stderr, flush=True)
            time.sleep(0.5)
    return ok, skipped, failed


def norm_name(s: str) -> str:
    s = (s or "").strip().lower()
    s = s.replace("&", " and ")
    s = re.sub(r"[^a-z0-9]+", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    # collapse common suffixes noise lightly
    s = re.sub(r"\b(pvt|ltd|limited|co|company|enterprises?|traders?|trading|agency|associates?)\b", "", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s


def fnum(x: str | None) -> float:
    try:
        return float(str(x or "0").replace(",", "").strip() or 0)
    except ValueError:
        return 0.0


def parse_date(d: str) -> str | None:
    d = (d or "").strip()
    for fmt in ("%d/%m/%Y", "%d-%m-%Y", "%Y-%m-%d"):
        try:
            return datetime.strptime(d, fmt).strftime("%Y-%m-%d")
        except ValueError:
            pass
    return None


def sql_str(value: str | None) -> str:
    if value is None:
        return "NULL"
    return "'" + value.replace("'", "''") + "'"


def sql_num(value: float) -> str:
    return f"{round(float(value), 2):.2f}"


def payment_status(paid: float, due: float) -> str:
    if due <= 0.009:
        return "PAID"
    if paid > 0:
        return "PARTIAL"
    return "UNPAID"


def load_suppliers(path: Path) -> dict[str, dict]:
    rows = json.loads(path.read_text(encoding="utf-8"))
    by_exact: dict[str, dict] = {}
    by_norm: dict[str, dict] = {}
    for s in rows:
        name = (s.get("name") or "").strip()
        if not name:
            continue
        by_exact[name.lower()] = s
        n = norm_name(name)
        # first wins; prefer longer original names already sorted outside
        by_norm.setdefault(n, s)
    return {"exact": by_exact, "norm": by_norm}


def match_supplier(name: str, indexes: dict) -> dict | None:
    raw = (name or "").strip()
    if not raw:
        return None
    if raw.lower() in indexes["exact"]:
        return indexes["exact"][raw.lower()]
    n = norm_name(raw)
    if n in indexes["norm"]:
        return indexes["norm"][n]
    return None


def build_rows(csv_path: Path, indexes: dict) -> tuple[list[dict], dict]:
    with csv_path.open(newline="", encoding="utf-8-sig") as f:
        records = list(csv.DictReader(f))

    stats = Counter()
    unmatched_names: Counter[str] = Counter()
    fishy_names: Counter[str] = Counter()
    out: list[dict] = []

    for rec in records:
        legacy_id = (rec.get("ID") or "").strip()
        if not legacy_id:
            stats["footer_or_blank"] += 1
            continue

        supplier_name = (rec.get("Supplier") or "").strip()
        n = norm_name(supplier_name)
        if not supplier_name or n in FISHY_NAMES or supplier_name.lower() in FISHY_NAMES:
            stats["fishy"] += 1
            fishy_names[supplier_name or "(blank)"] += 1
            continue

        supplier = match_supplier(supplier_name, indexes)
        if not supplier:
            stats["unmatched"] += 1
            unmatched_names[supplier_name] += 1
            continue

        invoice_date = parse_date(rec.get("Date") or "")
        if not invoice_date:
            stats["bad_date"] += 1
            continue

        gross = fnum(rec.get("Gross Pur. Price"))
        settled = max(0.0, fnum(rec.get("Settled Amount")))
        due_csv = fnum(rec.get("Due Amount"))
        qty = fnum(rec.get("Total Qty"))
        if gross < 0:
            stats["negative_gross"] += 1
            continue

        # Keep header economics: paid = settled capped to gross; due recomputed
        paid = min(settled, gross)
        due = round(gross - paid, 2)
        # If CSV due is negative weirdness, still trust paid/gross
        if due_csv < 0:
            stats["neg_due_clamped"] += 1

        remark_bits = [
            "HISTORICAL_IMPORT_NO_STOCK",
            f"legacyId={legacy_id}",
            f"ref={(rec.get('Ref. ID') or '').strip()}",
            f"headerQty={qty:g}",
        ]
        src_remark = (rec.get("Remark") or "").strip()
        if src_remark:
            remark_bits.append(src_remark[:200])
        remark = " | ".join(remark_bits)[:512]

        purchase_id = str(uuid.uuid5(PURCHASE_NS, f"cnp-pur-{legacy_id}"))
        item_id = str(uuid.uuid5(ITEM_NS, f"cnp-pur-item-{legacy_id}"))
        invoice_number = f"CNP-PUR-{legacy_id}"[:64]

        # Synthetic single line: qty=1, rate=gross (exact bill total)
        line_qty = 1.0
        line_rate = round(gross, 2)

        out.append(
            {
                "purchase_id": purchase_id,
                "item_id": item_id,
                "supplier_id": str(supplier["id"]),
                "supplier_name": supplier_name,
                "invoice_number": invoice_number,
                "invoice_date": invoice_date,
                "remark": remark,
                "subtotal": line_rate,
                "grand_total": line_rate,
                "paid": round(paid, 2),
                "due": due,
                "payment_status": payment_status(paid, due),
                "payment_mode": "CASH" if paid > 0 else None,
                "line_qty": line_qty,
                "line_rate": line_rate,
                "legacy_id": legacy_id,
            }
        )
        stats["importable"] += 1

    report = {
        "stats": dict(stats),
        "fishy_names": dict(fishy_names.most_common(30)),
        "unmatched_names": dict(unmatched_names.most_common(50)),
        "importable_count": len(out),
        "gross_sum": round(sum(r["grand_total"] for r in out), 2),
        "due_sum": round(sum(r["due"] for r in out), 2),
        "paid_sum": round(sum(r["paid"] for r in out), 2),
    }
    return out, report


def emit_sql(rows: list[dict], path: Path) -> None:
    lines: list[str] = []
    lines.append("-- Historical purchases import (DRAFT, no stock side effects)")
    lines.append("BEGIN;")
    lines.append(
        f"""
INSERT INTO products (
  id, "tenantId", sku, "baseBarcode", name, unit,
  "gstPercent", "saleRate", mrp, "purchaseRate",
  "minStock", "maxStock", "showOnEcommerce", "isActive",
  "createdAt", "updatedAt"
) VALUES (
  '{STUB_PRODUCT_ID}', '{TENANT_ID}', '{STUB_SKU}', '{STUB_SKU}',
  'Historical purchase summary (no stock)', 'PCS',
  0, 0, 0, 0, 0, 0, false, true, now(), now()
)
ON CONFLICT ("tenantId", sku) DO UPDATE
SET name = EXCLUDED.name, "updatedAt" = now();
""".strip()
    )

    # Resolve stub id in case conflict kept different id — use SKU lookup in items via subquery
    for r in rows:
        paid_mode = sql_str(r["payment_mode"])
        lines.append(
            f"""
INSERT INTO purchases (
  id, "tenantId", "facilityId", "supplierId", "invoiceNumber", "invoiceDate",
  "gstMode", status, remark, subtotal, "taxTotal", "otherCharges", "grandTotal",
  "paidAmount", "dueAmount", "paymentStatus", "paymentMode", "createdAt", "updatedAt"
) VALUES (
  '{r["purchase_id"]}', '{TENANT_ID}', '{FACILITY_ID}', '{r["supplier_id"]}',
  {sql_str(r["invoice_number"])}, '{r["invoice_date"]}',
  'NON_GST', 'DRAFT', {sql_str(r["remark"])},
  {sql_num(r["subtotal"])}, 0, 0, {sql_num(r["grand_total"])},
  {sql_num(r["paid"])}, {sql_num(r["due"])}, '{r["payment_status"]}', {paid_mode},
  now(), now()
)
ON CONFLICT (id) DO NOTHING;
""".strip()
        )
        lines.append(
            f"""
INSERT INTO purchase_items (
  id, "purchaseId", "productId", "lotId", "productName", barcode,
  quantity, "purchaseRate", mrp, "saleRate", "gstPercent", "lineTotal"
)
SELECT
  '{r["item_id"]}', '{r["purchase_id"]}', p.id, NULL,
  'Historical purchase summary (header-only import)', '{STUB_SKU}',
  {sql_num(r["line_qty"])}, {sql_num(r["line_rate"])}, {sql_num(r["line_rate"])},
  {sql_num(r["line_rate"])}, 0, {sql_num(r["line_rate"])}
FROM products p
WHERE p."tenantId" = '{TENANT_ID}' AND p.sku = '{STUB_SKU}'
  AND NOT EXISTS (SELECT 1 FROM purchase_items pi WHERE pi.id = '{r["item_id"]}');
""".strip()
        )

    lines.append("COMMIT;")
    path.write_text("\n\n".join(lines) + "\n", encoding="utf-8")


def main() -> int:
    args = parse_args()
    if not args.csv.exists():
        print(f"Missing CSV: {args.csv}", file=sys.stderr)
        return 1
    if not args.suppliers_json.exists():
        print(
            f"Missing suppliers snapshot: {args.suppliers_json}\n"
            "Write data/suppliers-snapshot.json as [{id,name}, ...] first.",
            file=sys.stderr,
        )
        return 1

    indexes = load_suppliers(args.suppliers_json)
    rows, report = build_rows(args.csv, indexes)
    args.report.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report["stats"], indent=2))
    print(
        f"importable={report['importable_count']} "
        f"gross={report['gross_sum']} paid={report['paid_sum']} due={report['due_sum']}"
    )
    print(f"report → {args.report}")
    emit_sql(rows, args.out_sql)
    print(f"sql → {args.out_sql} ({args.out_sql.stat().st_size} bytes)")

    if args.dry_run:
        print("Dry-run only — not pushing.")
        return 0

    if not args.push_api:
        print("No --push-api flag; SQL ready for manual apply.")
        return 0

    if not rows:
        print("Nothing to push.", file=sys.stderr)
        return 1

    print(f"\nPushing {len(rows)} DRAFT purchases (no stock)…", flush=True)
    ok, skipped, failed = push_api(args.api, rows)
    print(f"Done ok={ok} skipped={skipped} failed={failed}")
    return 0 if failed == 0 else 2


if __name__ == "__main__":
    raise SystemExit(main())
