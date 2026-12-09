#!/usr/bin/env python3
"""Import cleaned CNP Mart customer/supplier xlsx masters into Railway.

Skips fishy / duplicate rows. Upserts via parties API (customers by mobile,
suppliers by stable uuid5 from supplier code).
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import urllib.error
import urllib.request
import uuid
import zipfile
import xml.etree.ElementTree as ET
from collections import Counter
from pathlib import Path

TENANT_ID = "00000000-0000-0000-0000-000000000001"
CUSTOMER_NS = uuid.UUID("00000000-0000-4000-8000-00000000c010")
SUPPLIER_NS = uuid.UUID("00000000-0000-4000-8000-00000000c020")
NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}

LIMITS = {
    "name": 255,
    "mobile": 20,
    "email": 320,
    "address": 512,
    "city": 128,
    "state": 64,
    "pincode": 16,
    "gstin": 20,
    "membershipCard": 64,
}

# Names that look like internal / walk-in / test ledgers — do not import.
FISHY_NAME_EXACT = {
    "cnp mart",
    "cnp",
    "store",
    "extra",
    "test",
    "abc",
    "walk-in",
    "walkin",
    "cash",
    "customer",
    "party",
}
FISHY_NAME_CONTAINS = (
    "test supplier",
    "dummy",
    "do not use",
)

# Shared store / office numbers seen as multi-party placeholders.
FISHY_MOBILES = {
    "8393926666",  # store phone reused across internal suppliers + top customer
    "5555555555",
    "1231231230",
    "0000000000",
    "9999999999",
    "1111111111",
    "1234567890",
}


def parse_args() -> argparse.Namespace:
    root = Path(__file__).resolve().parents[1]
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument(
        "--api",
        default=os.environ.get(
            "RAILWAY_API_URL", "https://mart-production-cdeb28ec.up.railway.app"
        ),
    )
    p.add_argument(
        "--customers-xlsx",
        type=Path,
        default=root / "data" / "CNP Mart customer.xlsx",
    )
    p.add_argument(
        "--suppliers-xlsx",
        type=Path,
        default=root / "data" / "CNP Mart Supplier.xlsx",
    )
    p.add_argument("--dry-run", action="store_true")
    p.add_argument("--skip-customers", action="store_true")
    p.add_argument("--skip-suppliers", action="store_true")
    p.add_argument(
        "--report",
        type=Path,
        default=root / "data" / "party-import-report.json",
    )
    return p.parse_args()


def clip(value: str | None, limit: int) -> str:
    return (value or "").strip()[:limit]


def col_to_idx(col: str) -> int:
    n = 0
    for ch in col:
        n = n * 26 + (ord(ch) - 64)
    return n - 1


def load_xlsx_grid(path: Path) -> list[list[str]]:
    with zipfile.ZipFile(path) as z:
        shared: list[str] = []
        if "xl/sharedStrings.xml" in z.namelist():
            root = ET.fromstring(z.read("xl/sharedStrings.xml"))
            for si in root.findall("m:si", NS):
                shared.append("".join(t.text or "" for t in si.findall(".//m:t", NS)))
        sheet = ET.fromstring(z.read("xl/worksheets/sheet1.xml"))
        rows_cells: list[dict[int, str]] = []
        max_col = 0
        for row in sheet.findall("m:sheetData/m:row", NS):
            cells: dict[int, str] = {}
            for c in row.findall("m:c", NS):
                ref = c.get("r", "")
                m = re.match(r"([A-Z]+)", ref)
                if not m:
                    continue
                ci = col_to_idx(m.group(1))
                max_col = max(max_col, ci)
                t = c.get("t")
                v = c.find("m:v", NS)
                is_el = c.find("m:is", NS)
                if t == "s" and v is not None and v.text is not None:
                    val = shared[int(v.text)]
                elif t == "inlineStr" and is_el is not None:
                    val = "".join(x.text or "" for x in is_el.findall(".//m:t", NS))
                elif v is not None and v.text is not None:
                    val = v.text
                else:
                    val = ""
                cells[ci] = val.strip() if isinstance(val, str) else str(val)
            if cells:
                rows_cells.append(cells)
    grid: list[list[str]] = []
    for cells in rows_cells:
        r = [""] * (max_col + 1)
        for i, val in cells.items():
            r[i] = val
        grid.append(r)
    return grid


def grid_to_records(grid: list[list[str]]) -> list[dict[str, str]]:
    if len(grid) < 2:
        return []
    header_idx = 0
    for i, row in enumerate(grid[:10]):
        nonempty = [c for c in row if c]
        joined = " ".join(nonempty).lower()
        if len(nonempty) >= 3 and "operator" not in joined and "export time" not in joined:
            header_idx = i
            break
    raw_header = grid[header_idx]
    last = max((i for i, c in enumerate(raw_header) if c), default=0)
    seen: dict[str, int] = {}
    cols: list[str] = []
    for i in range(last + 1):
        h = (raw_header[i] or f"Unnamed_{i}").strip()
        # Strip NBSP etc.
        h = h.replace("\xa0", " ").strip()
        if h in seen:
            seen[h] += 1
            cols.append(f"{h}_{seen[h]}")
        else:
            seen[h] = 0
            cols.append(h)
    records: list[dict[str, str]] = []
    for row in grid[header_idx + 1 :]:
        rec = {
            cols[i]: (row[i].replace("\xa0", " ").strip() if i < len(row) else "")
            for i in range(len(cols))
        }
        if any(rec.values()):
            records.append(rec)
    return records


def normalize_mobile(raw: str | None) -> str:
    return re.sub(r"\D", "", raw or "")


def is_valid_in_mobile(mobile: str) -> bool:
    """POS requires exactly 10 digits; Indian mobiles start 6–9."""
    if len(mobile) != 10:
        return False
    if mobile[0] not in "6789":
        return False
    if len(set(mobile)) == 1:
        return False
    if mobile in FISHY_MOBILES:
        return False
    # trivial sequences
    if mobile in {"0123456789", "9876543210", "1234567890"}:
        return False
    return True


def is_fishy_name(name: str) -> bool:
    n = re.sub(r"\s+", " ", name.strip().lower())
    if not n:
        return True
    if n in FISHY_NAME_EXACT:
        return True
    if any(tok in n for tok in FISHY_NAME_CONTAINS):
        return True
    # single letter / too short junk
    if len(n) < 2:
        return True
    return False


def has_digit_in_name(name: str) -> bool:
    return bool(re.search(r"\d", name or ""))


def title_case_name(name: str) -> str:
    """First character of each word capital (Aaditya Ji, Bd Bhatt Ji)."""

    def fix_token(tok: str) -> str:
        if not tok:
            return tok
        m = re.match(r"^([A-Za-z]+)(.*)$", tok)
        if not m:
            return tok[:1].upper() + tok[1:].lower() if tok else tok
        body, rest = m.group(1), m.group(2)
        return body[:1].upper() + body[1:].lower() + rest

    parts: list[str] = []
    for w in re.split(r"(\s+)", (name or "").strip()):
        if not w or w.isspace():
            parts.append(w)
            continue
        if "." in w and not w.startswith("."):
            segs = w.split(".")
            parts.append(".".join(fix_token(seg) if seg else "" for seg in segs))
        else:
            parts.append(fix_token(w))
    return re.sub(r"\s+", " ", "".join(parts)).strip()


def valid_gstin(raw: str | None) -> str:
    g = clip(raw, LIMITS["gstin"]).upper()
    if not g or g in {"0", "NA", "N/A", "-"}:
        return ""
    if re.fullmatch(r"[0-9A-Z]{15}", g):
        return g
    return ""


def valid_email(raw: str | None) -> str:
    email = clip(raw, LIMITS["email"])
    if not email:
        return ""
    if "@" not in email or "." not in email.split("@")[-1]:
        return ""
    return email


def richness_customer(p: dict) -> tuple:
    filled = sum(1 for k in ("email", "address", "city", "state", "pincode", "gstin") if p.get(k))
    return (p.get("_billCount") or 0, filled, len(p.get("name") or ""))


def richness_supplier(p: dict) -> tuple:
    filled = sum(1 for k in ("email", "address", "state", "gstin", "mobile") if p.get(k))
    has_gst = 1 if p.get("gstin") else 0
    return (has_gst, filled, len(p.get("address") or ""), len(p.get("name") or ""))


# ---------- Customers ----------


def build_customers(records: list[dict[str, str]]) -> tuple[list[dict], list[str]]:
    skips: list[str] = []
    payloads: list[dict] = []

    for idx, rec in enumerate(records, start=1):
        name = clip(rec.get("Customer Name"), LIMITS["name"])
        mobile = normalize_mobile(rec.get("Mobile No"))
        status = (rec.get("Status") or "").strip().lower()

        if status and status not in {"activate", "active"}:
            skips.append(f"cust#{idx}: inactive status {status!r} ({name})")
            continue
        if is_fishy_name(name):
            skips.append(f"cust#{idx}: fishy name {name!r}")
            continue
        if has_digit_in_name(name):
            skips.append(f"cust#{idx}: digit in name {name!r}")
            continue
        if not is_valid_in_mobile(mobile):
            skips.append(f"cust#{idx}: bad/fishy mobile {mobile!r} ({name})")
            continue

        name = title_case_name(name)

        # Prefer SNo as legacy id when present
        sno = (rec.get("SNo.") or rec.get("SNo") or "").strip() or mobile
        sno = re.sub(r"[^A-Za-z0-9_-]", "", sno) or mobile

        city = clip(rec.get("City"), LIMITS["city"])
        pincode = clip(rec.get("Pincode"), LIMITS["pincode"])
        if city.isdigit() and 4 <= len(city) <= 8 and not pincode:
            pincode = city[: LIMITS["pincode"]]
            city = ""
        if pincode and not re.fullmatch(r"\d{4,8}", pincode):
            pincode = ""

        try:
            bill_count = int(float((rec.get("Bill Count") or "0").strip() or 0))
        except ValueError:
            bill_count = 0

        payload: dict = {
            "id": str(uuid.uuid5(CUSTOMER_NS, f"cnp-cust-{mobile}")),
            "name": name,
            "mobile": mobile,
            "membershipCard": clip(f"CNP-{sno}", LIMITS["membershipCard"]),
            "discountPercent": 0,
            "priceType": "MRP",
            "creditLimit": 0,
            "isActive": True,
            "_billCount": bill_count,
            "_key": mobile,
        }
        optional = {
            "email": valid_email(rec.get("Email")),
            "address": clip(rec.get("Address"), LIMITS["address"]),
            "city": city,
            "state": clip(rec.get("State"), LIMITS["state"]),
            "pincode": pincode,
            "gstin": valid_gstin(rec.get("GSTIN")),
        }
        for k, v in optional.items():
            if v:
                payload[k] = v
        payloads.append(payload)

    # Dedupe by mobile — keep richest
    by_mobile: dict[str, dict] = {}
    for p in payloads:
        m = p["mobile"]
        if m not in by_mobile:
            by_mobile[m] = p
            continue
        prev = by_mobile[m]
        if richness_customer(p) >= richness_customer(prev):
            skips.append(
                f"dup mobile {m}: keep {p['name']!r}, drop {prev['name']!r}"
            )
            by_mobile[m] = p
        else:
            skips.append(
                f"dup mobile {m}: keep {prev['name']!r}, drop {p['name']!r}"
            )

    # Soft name-dup warning: same normalized name + different mobile → keep both
    # but skip exact name duplicates that look like typos of same person only when
    # mobile already handled. Extra: if same name appears 3+ times, keep richest only
    # for that name? User asked no duplicates — for customers mobile is PK; same name
    # different mobile is OK (family). Only collapse identical name when bill history
    # is zero on extras? Safer: leave different mobiles.

    merged = sorted(by_mobile.values(), key=lambda x: x["name"].lower())
    return merged, skips


# ---------- Suppliers ----------


def build_suppliers(records: list[dict[str, str]]) -> tuple[list[dict], list[str]]:
    skips: list[str] = []
    payloads: list[dict] = []

    for idx, rec in enumerate(records, start=1):
        name = clip(rec.get("Supplier Name"), LIMITS["name"])
        code = clip(rec.get("Supplier Code"), 64) or f"row-{idx}"
        mobile = normalize_mobile(rec.get("Mobile"))
        status = (rec.get("Status") or "").strip().lower()

        if status in {"deactive", "inactive", "disabled"}:
            skips.append(f"supp#{idx}: deactive {name!r}")
            continue
        if is_fishy_name(name):
            skips.append(f"supp#{idx}: fishy name {name!r} ({code})")
            continue
        # Require a clean mobile for suppliers too (POS sync / contact)
        if not is_valid_in_mobile(mobile):
            skips.append(f"supp#{idx}: bad/fishy mobile {mobile!r} ({name})")
            continue

        gstin = valid_gstin(rec.get("GSTIN / UID") or rec.get("GSTIN"))
        address = clip(rec.get("Address"), LIMITS["address"])
        # Address that is only product keywords is OK to keep as note; empty fine

        payload: dict = {
            "id": str(uuid.uuid5(SUPPLIER_NS, f"cnp-supp-{code.lower()}")),
            "name": name,
            "mobile": mobile,
            "isActive": True,
            # Do NOT import Closing Balance — unverified ER4U ledger, avoid bad dues
            "_code": code,
            "_key": code.lower(),
            "_norm_name": re.sub(r"\s+", " ", name.lower()),
        }
        optional = {
            "email": valid_email(rec.get("Email")),
            "address": address,
            "state": clip(rec.get("State"), LIMITS["state"]),
            "gstin": gstin,
        }
        for k, v in optional.items():
            if v:
                payload[k] = v
        payloads.append(payload)

    # Dedupe by supplier code
    by_code: dict[str, dict] = {}
    for p in payloads:
        key = p["_key"]
        if key not in by_code or richness_supplier(p) >= richness_supplier(by_code[key]):
            if key in by_code:
                skips.append(f"dup code {key}: prefer newer richer row")
            by_code[key] = p

    # Dedupe by normalized name — keep richest
    by_name: dict[str, dict] = {}
    drop_codes: set[str] = set()
    for p in sorted(by_code.values(), key=richness_supplier, reverse=True):
        nn = p["_norm_name"]
        if nn in by_name:
            drop_codes.add(p["_key"])
            skips.append(
                f"dup name {p['name']!r}: keep code {by_name[nn]['_code']}, "
                f"drop {p['_code']}"
            )
            continue
        by_name[nn] = p

    remaining = [p for c, p in by_code.items() if c not in drop_codes]

    # Dedupe by mobile — one supplier per phone (shared store phones already filtered)
    by_mobile: dict[str, dict] = {}
    drop2: set[str] = set()
    for p in sorted(remaining, key=richness_supplier, reverse=True):
        m = p["mobile"]
        if m in by_mobile:
            drop2.add(p["_key"])
            skips.append(
                f"dup mobile {m}: keep {by_mobile[m]['name']!r}, drop {p['name']!r}"
            )
            continue
        by_mobile[m] = p

    merged = [p for p in remaining if p["_key"] not in drop2]
    merged.sort(key=lambda x: x["name"].lower())
    return merged, skips


def strip_internal(payload: dict) -> dict:
    return {k: v for k, v in payload.items() if not k.startswith("_")}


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
            # Don't retry auth / validation errors
            if exc.code in {400, 401, 403, 404, 422}:
                raise RuntimeError(f"HTTP {exc.code} {url}: {detail}") from exc
            last_err = RuntimeError(f"HTTP {exc.code} {url}: {detail}")
        except Exception as exc:  # timeout / connection
            last_err = exc
        # brief backoff
        import time

        time.sleep(1.5 * (attempt + 1))
    assert last_err is not None
    raise last_err


def login(api: str, username: str = "admin", password: str = "admin123") -> str:
    result = api_json(
        "POST",
        f"{api.rstrip('/')}/api/v1/auth/login",
        {"username": username, "password": password},
    )
    if not isinstance(result, dict) or not result.get("token"):
        raise RuntimeError(f"Login failed: {result}")
    return str(result["token"])


def push_all(
    api: str,
    token: str,
    path: str,
    payloads: list[dict],
    label: str,
) -> tuple[int, int]:
    import time

    ok = failed = 0
    base = api.rstrip("/")
    total = len(payloads)
    for i, p in enumerate(payloads, start=1):
        body = strip_internal(p)
        try:
            saved = api_json(
                "POST",
                f"{base}/api/v1/parties/{path}?tenantId={TENANT_ID}",
                body,
                token=token,
            )
            name = saved.get("name") if isinstance(saved, dict) else body.get("name")
            print(f"  [{label} {i}/{total}] synced {name}", flush=True)
            ok += 1
        except Exception as exc:
            failed += 1
            print(f"  [{label} {i}/{total}] FAIL {body.get('name')}: {exc}", file=sys.stderr, flush=True)
        # gentle pace to avoid gateway timeouts
        if i % 25 == 0:
            time.sleep(1.0)
        else:
            time.sleep(0.05)
    return ok, failed


def main() -> int:
    args = parse_args()
    report: dict = {"customers": {}, "suppliers": {}}

    customers: list[dict] = []
    cust_skips: list[str] = []
    if not args.skip_customers:
        if not args.customers_xlsx.exists():
            print(f"Missing {args.customers_xlsx}", file=sys.stderr)
            return 1
        cust_recs = grid_to_records(load_xlsx_grid(args.customers_xlsx))
        customers, cust_skips = build_customers(cust_recs)
        report["customers"] = {
            "source_rows": len(cust_recs),
            "importable": len(customers),
            "skipped": len(cust_skips),
            "skip_reasons": cust_skips,
            "sample": [strip_internal(c) for c in customers[:5]],
        }
        print(
            f"Customers: source={len(cust_recs)} importable={len(customers)} "
            f"skipped={len(cust_skips)}"
        )
        # show skip categories
        cats = Counter(
            s.split(":", 1)[1].strip().split(" ", 1)[0]
            if "fishy name" in s
            else (
                "bad_mobile"
                if "bad/fishy mobile" in s
                else "dup"
                if s.startswith("dup")
                else "other"
            )
            for s in cust_skips
        )
        print(f"  skip mix: {dict(cats)}")

    suppliers: list[dict] = []
    supp_skips: list[str] = []
    if not args.skip_suppliers:
        if not args.suppliers_xlsx.exists():
            print(f"Missing {args.suppliers_xlsx}", file=sys.stderr)
            return 1
        supp_recs = grid_to_records(load_xlsx_grid(args.suppliers_xlsx))
        suppliers, supp_skips = build_suppliers(supp_recs)
        report["suppliers"] = {
            "source_rows": len(supp_recs),
            "importable": len(suppliers),
            "skipped": len(supp_skips),
            "skip_reasons": supp_skips,
            "sample": [strip_internal(s) for s in suppliers[:5]],
        }
        print(
            f"Suppliers: source={len(supp_recs)} importable={len(suppliers)} "
            f"skipped={len(supp_skips)}"
        )

    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(f"Wrote report → {args.report}")

    if args.dry_run:
        print("\nDry-run only — not pushing to Railway.")
        if cust_skips:
            print("\nCustomer skips (first 25):")
            for s in cust_skips[:25]:
                print(f"  - {s}")
        if supp_skips:
            print("\nSupplier skips (first 40):")
            for s in supp_skips[:40]:
                print(f"  - {s}")
        return 0

    if not customers and not suppliers:
        print("Nothing clean to import.", file=sys.stderr)
        return 1

    token = login(args.api)
    print("\nAuthenticated — pushing clean rows…")

    total_failed = 0
    if customers:
        ok, failed = push_all(args.api, token, "customers", customers, "customer")
        print(f"Customers pushed ok={ok} failed={failed}")
        total_failed += failed
    if suppliers:
        ok, failed = push_all(args.api, token, "suppliers", suppliers, "supplier")
        print(f"Suppliers pushed ok={ok} failed={failed}")
        total_failed += failed

    listed_c = api_json(
        "GET",
        f"{args.api.rstrip('/')}/api/v1/parties/customers?tenantId={TENANT_ID}",
        token=token,
    )
    listed_s = api_json(
        "GET",
        f"{args.api.rstrip('/')}/api/v1/parties/suppliers?tenantId={TENANT_ID}",
        token=token,
    )
    print(
        f"\nRailway now: customers={len(listed_c) if isinstance(listed_c, list) else listed_c} "
        f"suppliers={len(listed_s) if isinstance(listed_s, list) else listed_s}"
    )
    return 0 if total_failed == 0 else 2


if __name__ == "__main__":
    raise SystemExit(main())
