#!/usr/bin/env python3
"""Sync er4u customer report(s) into Railway customers via parties API.

Validates rows against Mart Customer entity limits, merges duplicates across
files by Custid (preferring the richest / newest row), then upserts with JWT.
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
from pathlib import Path

TENANT_ID = "00000000-0000-0000-0000-000000000001"
CUSTOMER_NS = uuid.UUID("00000000-0000-4000-8000-00000000c010")

# Match central-backend Customer entity column limits.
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

REQUIRED_HEADERS = {"Custid", "Customer Name", "Mobile No"}


def parse_args() -> argparse.Namespace:
    root = Path(__file__).resolve().parents[1]
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument(
        "--api",
        default=os.environ.get("RAILWAY_API_URL", "https://mart-production-cdeb28ec.up.railway.app"),
    )
    p.add_argument(
        "--xls",
        type=Path,
        nargs="+",
        default=[root / "data" / "er4u_CustomerReport20261126.xls"],
        help="One or more ER4U customer TSV/.xls exports",
    )
    p.add_argument(
        "--dry-run",
        action="store_true",
        help="Validate + merge only; do not call the API",
    )
    p.add_argument(
        "--min-mobile-len",
        type=int,
        default=10,
        help="Reject mobiles shorter than this after digit strip (default 10)",
    )
    return p.parse_args()


def clip(value: str | None, limit: int) -> str:
    return (value or "").strip()[:limit]


def parse_discount(raw: str | None) -> float:
    try:
        discount = float((raw or "0").strip() or 0)
    except ValueError:
        return 0.0
    if discount < 0:
        return 0.0
    if discount > 100:
        return 100.0
    return round(discount, 2)


def load_raw_rows(path: Path) -> tuple[list[dict], list[str]]:
    """Return (rows, errors). Rows include _source / _line for diagnostics."""
    errors: list[str] = []
    text = path.read_text(encoding="utf-8", errors="replace")
    lines = [ln for ln in text.splitlines() if ln.strip()]
    if not lines:
        errors.append(f"{path.name}: empty file")
        return [], errors

    headers = [h.strip() for h in lines[0].split("\t")]
    missing = REQUIRED_HEADERS - set(headers)
    if missing:
        errors.append(f"{path.name}: missing headers {sorted(missing)}")
        return [], errors

    rows: list[dict] = []
    for idx, line in enumerate(lines[1:], start=2):
        cols = line.split("\t")
        while len(cols) < len(headers):
            cols.append("")
        rec = {headers[i]: cols[i].strip() for i in range(len(headers))}
        rec["_source"] = path.name
        rec["_line"] = idx
        rows.append(rec)
    return rows, errors


def validate_and_build(rec: dict, *, min_mobile_len: int) -> tuple[dict | None, str | None]:
    """Build API payload or return skip reason."""
    src = f"{rec.get('_source')}:{rec.get('_line')}"
    name = clip(rec.get("Customer Name"), LIMITS["name"])
    mobile = re.sub(r"\D", "", rec.get("Mobile No") or "")

    if not name:
        return None, f"{src}: skip — empty Customer Name"
    if not mobile:
        return None, f"{src}: skip — empty Mobile No ({name!r})"
    if len(mobile) < min_mobile_len:
        return None, f"{src}: skip — mobile too short ({mobile!r}, need ≥{min_mobile_len})"
    if len(mobile) > LIMITS["mobile"]:
        mobile = mobile[: LIMITS["mobile"]]

    cust_id = (rec.get("Custid") or "").strip() or mobile
    if not re.fullmatch(r"[A-Za-z0-9_-]+", cust_id):
        # Keep deterministic but safe membership key
        cust_id = re.sub(r"[^A-Za-z0-9_-]", "", cust_id) or mobile

    city = clip(rec.get("City"), LIMITS["city"])
    pincode = ""
    if city.isdigit() and 4 <= len(city) <= 8:
        pincode = city[: LIMITS["pincode"]]
        city = ""

    email = clip(rec.get("Email"), LIMITS["email"])
    if email and ("@" not in email or "." not in email.split("@")[-1]):
        email = ""  # drop junk emails; optional field

    gstin = clip(rec.get("GSTIN"), LIMITS["gstin"]).upper()
    if gstin and not re.fullmatch(r"[0-9A-Z]{15}", gstin):
        # Keep if length-ok for display; strip totally invalid short junk
        if len(gstin) < 15:
            gstin = ""

    payload: dict = {
        "id": str(uuid.uuid5(CUSTOMER_NS, f"cust-{cust_id}")),
        "name": name,
        "mobile": mobile,
        "membershipCard": clip(f"LEGACY-{cust_id}", LIMITS["membershipCard"]),
        "discountPercent": parse_discount(rec.get("Cust.Wise Disc")),
        "priceType": "MRP",
        "creditLimit": 0,
        "isActive": True,
        "_custId": cust_id,
        "_source": rec.get("_source"),
        "_line": rec.get("_line"),
        "_billCount": _to_int(rec.get("Bill Count")),
        "_lastBill": (rec.get("Last Billing Date") or "").strip(),
    }
    optional = {
        "email": email,
        "address": clip(rec.get("Address"), LIMITS["address"]),
        "city": city,
        "state": clip(rec.get("State"), LIMITS["state"]),
        "pincode": pincode,
        "gstin": gstin,
    }
    for key, value in optional.items():
        if value:
            payload[key] = value
    return payload, None


def _to_int(value: str | None) -> int:
    try:
        return int(float((value or "0").strip() or 0))
    except ValueError:
        return 0


def richness(payload: dict) -> tuple:
    """Prefer rows with more history / contact fields when merging."""
    filled = sum(
        1
        for k in ("email", "address", "city", "state", "pincode", "gstin")
        if payload.get(k)
    )
    return (
        payload.get("_billCount") or 0,
        payload.get("_lastBill") or "",
        filled,
        len(payload.get("name") or ""),
    )


def merge_customers(payloads: list[dict]) -> tuple[list[dict], list[str]]:
    """Dedupe by Custid then by mobile; keep richest row."""
    notes: list[str] = []
    by_cust: dict[str, dict] = {}
    for p in payloads:
        cid = p["_custId"]
        if cid not in by_cust:
            by_cust[cid] = p
            continue
        prev = by_cust[cid]
        if richness(p) >= richness(prev):
            notes.append(
                f"merge cust {cid}: prefer {p['_source']}:{p['_line']} over {prev['_source']}:{prev['_line']}"
            )
            by_cust[cid] = p
        else:
            notes.append(
                f"merge cust {cid}: keep {prev['_source']}:{prev['_line']} over {p['_source']}:{p['_line']}"
            )

    # Second pass: same mobile, different custid → keep richest, drop other
    by_mobile: dict[str, dict] = {}
    dropped: set[str] = set()
    for cid, p in sorted(by_cust.items(), key=lambda kv: richness(kv[1]), reverse=True):
        mobile = p["mobile"]
        if mobile in by_mobile:
            winner = by_mobile[mobile]
            dropped.add(cid)
            notes.append(
                f"mobile conflict {mobile}: keep cust {winner['_custId']} "
                f"drop cust {cid} ({p.get('name')})"
            )
            continue
        by_mobile[mobile] = p

    merged = [p for cid, p in by_cust.items() if cid not in dropped]
    merged.sort(key=lambda p: (p.get("name") or "").lower())
    return merged, notes


def strip_internal(payload: dict) -> dict:
    return {k: v for k, v in payload.items() if not k.startswith("_")}


def api_json(
    method: str,
    url: str,
    body: dict | None = None,
    *,
    token: str | None = None,
) -> dict | list:
    data = None if body is None else json.dumps(body).encode("utf-8")
    headers = {
        "Content-Type": "application/json",
        "x-tenant-id": TENANT_ID,
    }
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, data=data, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            raw = resp.read().decode("utf-8")
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"HTTP {exc.code} {url}: {detail}") from exc


def login(api: str, username: str = "admin", password: str = "admin123") -> str:
    result = api_json(
        "POST",
        f"{api.rstrip('/')}/api/v1/auth/login",
        {"username": username, "password": password},
    )
    if not isinstance(result, dict) or not result.get("token"):
        raise RuntimeError(f"Login failed: {result}")
    return str(result["token"])


def main() -> int:
    args = parse_args()
    paths = [p for p in args.xls]
    missing = [str(p) for p in paths if not p.exists()]
    if missing:
        print(f"Missing files: {missing}", file=sys.stderr)
        return 1

    raw_rows: list[dict] = []
    file_errors: list[str] = []
    for path in paths:
        rows, errs = load_raw_rows(path)
        file_errors.extend(errs)
        raw_rows.extend(rows)
        print(f"Read {path.name}: {len(rows)} data rows")

    if file_errors:
        for e in file_errors:
            print(f"[ERROR] {e}", file=sys.stderr)
        return 1

    payloads: list[dict] = []
    skips: list[str] = []
    for rec in raw_rows:
        payload, reason = validate_and_build(rec, min_mobile_len=args.min_mobile_len)
        if reason:
            skips.append(reason)
            continue
        assert payload is not None
        payloads.append(payload)

    merged, merge_notes = merge_customers(payloads)

    print("\n=== Validation ===")
    print(f"Raw rows:          {len(raw_rows)}")
    print(f"Passed validation: {len(payloads)}")
    print(f"Skipped:           {len(skips)}")
    print(f"After merge:       {len(merged)}")
    if skips:
        print("\nSkipped rows:")
        for s in skips[:40]:
            print(f"  - {s}")
        if len(skips) > 40:
            print(f"  … {len(skips) - 40} more")

    if args.dry_run:
        print("\nDry-run only — not pushing.")
        print(f"Merge notes: {len(merge_notes)}")
        return 0

    if not merged:
        print("Nothing to push.", file=sys.stderr)
        return 1

    base = args.api.rstrip("/")
    token = login(base)
    print("\nAuthenticated as admin — pushing…")

    ok = 0
    failed = 0
    for c in merged:
        body = strip_internal(c)
        try:
            saved = api_json(
                "POST",
                f"{base}/api/v1/parties/customers?tenantId={TENANT_ID}",
                body,
                token=token,
            )
            if isinstance(saved, dict):
                print(
                    f"  synced {saved.get('membershipCard')} "
                    f"{saved.get('name')} {saved.get('mobile')}"
                )
            ok += 1
        except Exception as exc:
            failed += 1
            print(
                f"  FAIL {c.get('membershipCard')} {c.get('name')}: {exc}",
                file=sys.stderr,
            )

    listed = api_json(
        "GET",
        f"{base}/api/v1/parties/customers?tenantId={TENANT_ID}",
        token=token,
    )
    print(
        f"\nDone ok={ok} failed={failed}; Railway customers now: "
        f"{len(listed) if isinstance(listed, list) else listed}"
    )
    return 0 if failed == 0 else 2


if __name__ == "__main__":
    raise SystemExit(main())
