#!/usr/bin/env python3
"""Push CNP stock sheet to Railway via /api/v1/admin/import-stock (uses internal DB)."""

from __future__ import annotations

import argparse
import csv
import json
import math
import os
import sys
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}


def parse_args() -> argparse.Namespace:
    root = Path(__file__).resolve().parents[1]
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument(
        "--api",
        default=os.environ.get("RAILWAY_API_URL", "https://mart-production-cdeb28ec.up.railway.app"),
    )
    p.add_argument(
        "--secret",
        default=os.environ.get("IMPORT_SECRET", "cnp-import-2026"),
        help="Must match Railway API service env IMPORT_SECRET",
    )
    p.add_argument(
        "--xlsx",
        type=Path,
        default=None,
        help="STOCK_ANALYSIS_SHEET_*.xlsx (legacy ER4U export)",
    )
    p.add_argument(
        "--csv",
        type=Path,
        default=None,
        help="CNP Mart.csv stock snapshot (Actual Cls Stock → qty)",
    )
    p.add_argument("--batch-size", type=int, default=150)
    p.add_argument(
        "--clear",
        action="store_true",
        help="Clear CNP catalog before first batch (fails if order_items still reference lots)",
    )
    args = p.parse_args()
    if args.xlsx is None and args.csv is None:
        # Prefer newest known stock file under data/
        csv_default = root / "data" / "CNP Mart.csv"
        xlsx_default = root / "data" / "STOCK_ANALYSIS_SHEET_20261126143124.xlsx"
        if csv_default.exists():
            args.csv = csv_default
        else:
            args.xlsx = xlsx_default
    return args


def _pick(rec: dict, *names: str):
    """Case/spacing-tolerant column lookup (handles NBSP in headers)."""
    normalized = {"".join(k.split()).replace("\xa0", "").lower(): v for k, v in rec.items()}
    for name in names:
        key = "".join(name.split()).replace("\xa0", "").lower()
        if key in normalized and normalized[key] not in (None, ""):
            return normalized[key]
    for name in names:
        key = "".join(name.split()).replace("\xa0", "").lower()
        if key in normalized:
            return normalized[key]
    return None


def to_float(value, default: float = 0.0) -> float:
    if value is None or value == "":
        return default
    s = str(value).strip().replace(",", "")
    if not s or s.lower() in ("nan", "none", "null", "inf", "infinity", "-inf", "-infinity"):
        return default
    while s.endswith("."):
        s = s[:-1]
    try:
        parsed = float(s)
    except (TypeError, ValueError):
        return default
    if not math.isfinite(parsed):
        return default
    return parsed


def record_to_item(rec: dict) -> dict | None:
    raw_id = _pick(rec, "Item_ID", "Item_Id", "Item Id")
    name = str(_pick(rec, "Item Name") or "").strip()
    if raw_id is None or not name:
        return None
    try:
        item_id = int(float(str(raw_id).strip()))
    except (TypeError, ValueError):
        return None

    qty_raw = _pick(rec, "Closing Qty", "Actual  Cls Stock", "Actual Cls Stock", "Software  Cls Stock")
    qty = max(0, int(round(to_float(qty_raw))))
    mrp = to_float(_pick(rec, "MRP"))
    rate = to_float(_pick(rec, "Rate"), mrp)
    avg = to_float(_pick(rec, "AVG Closing Purchase Value", "Software AVG Closing Pur. Value"))
    closing_val = to_float(
        _pick(
            rec,
            "Closing Purchase Value",
            "Closing Stock Pur. Value",
            "Software Total Closing Pur. Value",
        )
    )
    if avg <= 0 and qty > 0 and closing_val > 0:
        avg = closing_val / qty
    barcode = str(_pick(rec, "Barcode") or "").strip() or f"CNP-{item_id}"
    if len(barcode) > 32:
        barcode = f"CNP-{item_id}"

    brand = _pick(rec, "Brand")
    size = _pick(rec, "Size")
    color = _pick(rec, "Colour", "Color")
    return {
        "itemId": item_id,
        "name": name[:512],
        "barcode": barcode,
        "brand": (str(brand).strip() if brand and str(brand).strip() not in ("0",) else None),
        "size": (str(size).strip() if size and str(size).strip() not in ("0",) else None),
        "color": (str(color).strip() if color and str(color).strip() not in ("0",) else None),
        "mrp": round(mrp, 2),
        "saleRate": round(rate if rate > 0 else mrp, 2),
        "costPrice": round(max(0.0, avg), 2),
        "quantityOnHand": qty,
    }


def cell_value(cell, shared):
    t = cell.get("t")
    v = cell.find("m:v", NS)
    if v is None or v.text is None:
        return None
    if t == "s":
        return shared[int(v.text)]
    try:
        if "." in v.text:
            return float(v.text)
        return int(v.text)
    except ValueError:
        return v.text


def row_cells(row, shared):
    out = {}
    for cell in row.findall("m:c", NS):
        ref = cell.get("r", "")
        col = "".join(ch for ch in ref if ch.isalpha())
        out[col] = cell_value(cell, shared)
    return out


def load_items_xlsx(xlsx: Path) -> list[dict]:
    with zipfile.ZipFile(xlsx) as zf:
        shared = []
        for si in ET.fromstring(zf.read("xl/sharedStrings.xml")).findall("m:si", NS):
            shared.append(
                "".join(
                    t.text or ""
                    for t in si.iter("{http://schemas.openxmlformats.org/spreadsheetml/2006/main}t")
                )
            )
        rows = ET.fromstring(zf.read("xl/worksheets/sheet1.xml")).findall("m:sheetData/m:row", NS)

    header_cells = row_cells(rows[1], shared)
    cols = sorted(header_cells.keys(), key=lambda x: (len(x), x))
    headers = {c: str(header_cells[c]) for c in cols}

    items = []
    for row in rows[2:]:
        cells = row_cells(row, shared)
        if not cells:
            continue
        rec = {headers[c]: cells.get(c) for c in cols}
        item = record_to_item(rec)
        if item:
            items.append(item)
    return items


def load_items_csv(csv_path: Path) -> list[dict]:
    items = []
    with csv_path.open(newline="", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        for rec in reader:
            item = record_to_item(rec)
            if item:
                items.append(item)
    return items


def load_items(path: Path) -> list[dict]:
    suffix = path.suffix.lower()
    if suffix == ".csv":
        return load_items_csv(path)
    if suffix in (".xlsx", ".xlsm"):
        return load_items_xlsx(path)
    raise SystemExit(f"Unsupported stock file type: {path}")


def api_json(method: str, url: str, secret: str, body: dict | None = None) -> dict:
    data = None if body is None else json.dumps(body).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=data,
        method=method,
        headers={
            "Content-Type": "application/json",
            "x-import-secret": secret,
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=180) as resp:
            raw = resp.read().decode("utf-8")
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"HTTP {exc.code} {url}: {detail}") from exc


def main() -> int:
    args = parse_args()
    source = args.csv or args.xlsx
    if source is None or not source.exists():
        print(f"Missing stock file: {source}", file=sys.stderr)
        return 1

    print(f"API: {args.api}")
    print(f"Source: {source}")
    print("Bootstrapping tenant…")
    boot = api_json("POST", f"{args.api.rstrip('/')}/api/v1/admin/bootstrap", args.secret, {})
    print(boot)

    items = load_items(source)
    total_qty = sum(i["quantityOnHand"] for i in items)
    print(f"Loaded {len(items)} items (qty={total_qty}); uploading in batches of {args.batch_size}…")

    for start in range(0, len(items), args.batch_size):
        batch = items[start : start + args.batch_size]
        # Default: upsert by deterministic UUIDs. Full clear breaks when
        # historical order_items still reference LOT-CNP / CNP-* rows.
        clear = bool(args.clear) and start == 0
        result = api_json(
            "POST",
            f"{args.api.rstrip('/')}/api/v1/admin/import-stock",
            args.secret,
            {"clearExisting": clear, "items": batch},
        )
        print(
            f"  batch {start // args.batch_size + 1}: "
            f"imported={result.get('imported')} stats={result.get('stats')}"
        )

    stats = api_json("GET", f"{args.api.rstrip('/')}/api/v1/admin/import-stats", args.secret)
    print("Final:", stats)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
