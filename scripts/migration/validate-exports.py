#!/usr/bin/env python3
"""Validate legacy export files against expected CNP/ER4U column headers."""

from __future__ import annotations

import argparse
import sys
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}

STOCK_REQUIRED = {"Item_ID", "Item Name", "MRP", "Rate", "Closing Qty"}
STOCK_RECOMMENDED = {"Barcode", "Brand", "AVG Closing Purchase Value", "Closing Purchase Value"}
SALES_REQUIRED = {"Bill_Number", "Bill_Date", "Item_Name", "Qty", "Saleprice"}
SALES_RECOMMENDED = {"Barcode", "Mrp", "Net_Amount", "Customer_Name", "Customer_Mobile"}
CUSTOMER_REQUIRED = {"Customer Name", "Mobile No"}
CUSTOMER_RECOMMENDED = {"Custid", "Cust.Wise Disc", "Email", "Address"}


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--stock", type=Path, help="STOCK_ANALYSIS_SHEET xlsx")
    p.add_argument("--customers", type=Path, help="ER4U customer TSV (.xls)")
    p.add_argument("--sales", type=Path, help="Itemwise sale xlsx")
    return p.parse_args()


def cell_value(cell: ET.Element, shared: list[str]):
    t = cell.get("t")
    v = cell.find("m:v", NS)
    if v is None or v.text is None:
        return None
    if t == "s":
        return shared[int(v.text)]
    return v.text


def row_cells(row: ET.Element, shared: list[str]) -> dict[str, object]:
    out: dict[str, object] = {}
    for cell in row.findall("m:c", NS):
        ref = cell.get("r", "")
        col = "".join(ch for ch in ref if ch.isalpha())
        out[col] = cell_value(cell, shared)
    return out


def load_xlsx_rows(path: Path) -> list[ET.Element]:
    with zipfile.ZipFile(path) as zf:
        shared: list[str] = []
        if "xl/sharedStrings.xml" in zf.namelist():
            shared_root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in shared_root.findall("m:si", NS):
                texts = [
                    t.text or ""
                    for t in si.iter(
                        "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}t"
                    )
                ]
                shared.append("".join(texts))
        sheet = ET.fromstring(zf.read("xl/worksheets/sheet1.xml"))
        rows = sheet.findall("m:sheetData/m:row", NS)
    return rows, shared


def headers_from_row(row: ET.Element, shared: list[str]) -> set[str]:
    cells = row_cells(row, shared)
    return {str(v).strip() for v in cells.values() if v is not None and str(v).strip()}


def check_set(label: str, found: set[str], required: set[str], recommended: set[str]) -> bool:
    missing = required - found
    warn = recommended - found
    ok = not missing
    status = "OK" if ok else "FAIL"
    print(f"[{status}] {label}")
    print(f"  columns found: {len(found)}")
    if missing:
        print(f"  missing REQUIRED: {sorted(missing)}")
    if warn:
        print(f"  missing recommended: {sorted(warn)}")
    return ok


def validate_stock(path: Path) -> bool:
    if not path.is_file():
        print(f"[FAIL] stock file not found: {path}")
        return False
    rows, shared = load_xlsx_rows(path)
    if len(rows) < 3:
        print(f"[FAIL] stock sheet too short: {path}")
        return False
    # importer uses row index 1 as header (second row)
    headers = headers_from_row(rows[1], shared)
    ok = check_set("stock sheet", headers, STOCK_REQUIRED, STOCK_RECOMMENDED)
    data_rows = max(0, len(rows) - 2)
    print(f"  approx data rows: {data_rows}")
    return ok


def validate_sales(path: Path) -> bool:
    if not path.is_file():
        print(f"[FAIL] sales file not found: {path}")
        return False
    rows, shared = load_xlsx_rows(path)
    header_idx = None
    headers: set[str] = set()
    for i, row in enumerate(rows):
        vals = headers_from_row(row, shared)
        if "Bill_Number" in vals and "Item_Name" in vals:
            header_idx = i
            headers = vals
            break
    if header_idx is None:
        print("[FAIL] sales sheet: could not find Bill_Number / Item_Name header row")
        return False
    ok = check_set("sales sheet", headers, SALES_REQUIRED, SALES_RECOMMENDED)
    print(f"  header row index: {header_idx}; trailing rows: {len(rows) - header_idx - 1}")
    return ok


def validate_customers(path: Path) -> bool:
    if not path.is_file():
        print(f"[FAIL] customers file not found: {path}")
        return False
    text = path.read_text(encoding="utf-8", errors="replace").strip()
    lines = [ln for ln in text.splitlines() if ln.strip()]
    if not lines:
        print("[FAIL] customers file empty")
        return False
    headers = {h.strip() for h in lines[0].split("\t")}
    ok = check_set("customers TSV", headers, CUSTOMER_REQUIRED, CUSTOMER_RECOMMENDED)
    print(f"  data rows: {max(0, len(lines) - 1)}")
    return ok


def main() -> int:
    args = parse_args()
    if not args.stock and not args.customers and not args.sales:
        print("Pass at least one of --stock / --customers / --sales", file=sys.stderr)
        return 2
    ok = True
    if args.stock:
        ok = validate_stock(args.stock) and ok
    if args.customers:
        ok = validate_customers(args.customers) and ok
    if args.sales:
        ok = validate_sales(args.sales) and ok
    print("PASS" if ok else "FAIL")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
