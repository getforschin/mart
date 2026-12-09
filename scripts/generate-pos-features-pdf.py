#!/usr/bin/env python3
"""Generate CNP Mart POS full feature guide PDF for release packs."""

from __future__ import annotations

import argparse
from pathlib import Path


FEATURES = [
    (
        "Getting started",
        [
            (
                "Dashboard — today at a glance",
                "Left → Dashboard",
                "Today’s net sales, orders, low stock, payment mix, latest bills.",
                "Open the shop or hand over a shift with one screen.",
            ),
            (
                "Help — search any feature",
                "Left → Help",
                "Search cards with What / Why / How; Open jumps to that screen.",
                "Train new cashiers without calling support for every screen.",
            ),
        ],
    ),
    (
        "Selling & bills",
        [
            (
                "Cash sale",
                "Sale / Billing → Cash Sale",
                "Scan or search products, take Cash / Card / UPI, save and print.",
                "Everyday counter billing with correct stock and receipt.",
            ),
            (
                "Credit sale (khata)",
                "Sale / Billing → Credit Sale",
                "Customer takes goods now and pays later; due is tracked.",
                "Requires a customer (mobile or name).",
            ),
            (
                "Return / credit note",
                "Sale / Billing → Return / Credit Note",
                "Reverse sold items into stock and adjust dues.",
                "Use when a customer returns goods.",
            ),
            (
                "Amend a saved bill",
                "Sales → open bill → Amend (manager)",
                "Reopen invoice, fix lines/qty/price with a logged reason.",
                "Correct mistakes without inventing a second fake bill.",
            ),
            (
                "Sales history",
                "Left → Sales",
                "Find bills by date/search; see lines, payment, sync, amend log.",
                "Reprint, tally, or amend from the detail panel.",
            ),
            (
                "Customer on bill",
                "Billing customer sheet",
                "Indian 10-digit mobile normalize, name/mobile search, WhatsApp opt-in.",
                "Keeps credit dues and WhatsApp bill delivery consistent.",
            ),
        ],
    ),
    (
        "Customers & suppliers",
        [
            (
                "Customers",
                "Left → Customers",
                "Directory with name, mobile, address, outstanding due.",
                "Needed for credit sales and collection.",
            ),
            (
                "Suppliers",
                "Left → Suppliers",
                "Vendor list used on purchase bills; payables when available.",
                "Tie every stock-in to a supplier.",
            ),
        ],
    ),
    (
        "Stock & products",
        [
            (
                "Purchases",
                "Left → Purchases",
                "Stock in from supplier; Receive into Warehouse or Store.",
                "Prefer Warehouse for back stock, then put shelf qty via Locations.",
            ),
            (
                "Products",
                "Left → Products",
                "Catalog + barcodes. Kind: Standard / Bulk / Pack with packing recipe.",
                "Wrong barcodes mean wrong items on the counter.",
            ),
            (
                "Packing",
                "Left → Packing",
                "Convert bulk KG into pack SKUs with fixed barcodes; cost rolls from bulk.",
                "Then Transfer packs Warehouse → Store before selling.",
            ),
            (
                "View stock",
                "Stock → View stock",
                "Browse lots; fix one quantity when a single item is wrong.",
                "Theft, breakage, or mis-count without a full stocktake.",
            ),
            (
                "Locations",
                "Stock → Locations",
                "Warehouse vs Store qty. Put on shelf or return to warehouse.",
                "Keep seasonal / back stock off the selling shelf until needed.",
            ),
            (
                "Transfer",
                "Stock → Transfer",
                "Move lot qty between facilities (usually packs WH → Store).",
                "Store POS only sells what is at the store facility.",
            ),
            (
                "Physical count",
                "Stock → Physical count",
                "Stocktake with Pending / Mismatch filters; post differences.",
                "Weekly/monthly shelf verification.",
            ),
            (
                "Unused items",
                "Left → Unused items",
                "No-sale period; hide empty unused from billing; bring back later.",
                "Clean sell screen and highlight dead capital.",
            ),
            (
                "Expiry",
                "Left → Expiry",
                "Lots nearing end date with priority and recommended action.",
                "Sell or clear near-expiry before waste.",
            ),
        ],
    ),
    (
        "Money & reports",
        [
            (
                "Expenses",
                "Left → Expenses",
                "Shop running costs (not stock buys): rent, transport, petty cash.",
                "Needed for true profit in Reports.",
            ),
            (
                "Reports",
                "Left → Reports",
                "Income, purchases, expenses, P&L, customer/supplier dues, stock value.",
                "Owner/manager day-close style view.",
            ),
        ],
    ),
    (
        "Settings & sync",
        [
            (
                "Printers (POS)",
                "Left → Printers",
                "Receipt/label printers, shop header (GSTIN, phone, UPI), previews.",
                "Without this, Save & Print fails or shows wrong shop details.",
            ),
            (
                "Sync",
                "Top-right Sync",
                "Offline bills upload when online; pending counts until All synced.",
                "Admin/cloud only sees work after sync.",
            ),
            (
                "Support logs",
                "Login → Export support logs",
                "Zip pos.log, errors, system-info (no passwords) for IT.",
                "Also available from status bar after login.",
            ),
            (
                "Automatic updates",
                "Setup.exe install only",
                "NSIS installs check OTA feed; banner never interrupts an open bill.",
                "Portable EXE shows “new version” but does not auto-install.",
            ),
        ],
    ),
]


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--out", type=Path, required=True)
    p.add_argument("--version", required=True)
    p.add_argument("--build-date", required=True)
    return p.parse_args()


def main() -> int:
    args = parse_args()
    try:
        from reportlab.lib import colors
        from reportlab.lib.pagesizes import A4
        from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
        from reportlab.lib.units import mm
        from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer
    except ImportError:
        import subprocess
        import sys

        subprocess.check_call(
            [sys.executable, "-m", "pip", "install", "reportlab", "-q", "--break-system-packages"]
        )
        from reportlab.lib import colors
        from reportlab.lib.pagesizes import A4
        from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
        from reportlab.lib.units import mm
        from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer

    args.out.parent.mkdir(parents=True, exist_ok=True)
    doc = SimpleDocTemplate(
        str(args.out),
        pagesize=A4,
        leftMargin=16 * mm,
        rightMargin=16 * mm,
        topMargin=14 * mm,
        bottomMargin=14 * mm,
        title=f"CNP Mart POS Feature Guide v{args.version}",
        author="CNP Mart",
    )

    styles = getSampleStyleSheet()
    title = ParagraphStyle(
        "FeatTitle",
        parent=styles["Title"],
        fontSize=17,
        spaceAfter=6,
        textColor=colors.HexColor("#1e3a5f"),
    )
    h2 = ParagraphStyle(
        "FeatH2",
        parent=styles["Heading2"],
        fontSize=12,
        spaceBefore=12,
        spaceAfter=6,
        textColor=colors.HexColor("#1e3a5f"),
    )
    h3 = ParagraphStyle(
        "FeatH3",
        parent=styles["Heading3"],
        fontSize=10.5,
        spaceBefore=8,
        spaceAfter=2,
        textColor=colors.HexColor("#0f172a"),
    )
    body = ParagraphStyle("FeatBody", parent=styles["BodyText"], fontSize=9.5, leading=13, spaceAfter=2)
    muted = ParagraphStyle("FeatMuted", parent=body, textColor=colors.HexColor("#475569"), fontSize=9)

    story = []
    story.append(Paragraph("CNP Mart POS — Full Feature Guide", title))
    story.append(
        Paragraph(
            f"<b>Version:</b> {args.version} &nbsp;&nbsp; <b>Build date:</b> {args.build_date}",
            body,
        )
    )
    story.append(
        Paragraph(
            "Operator reference for every major screen. Same content lives in-app under <b>Help</b> "
            "(search a feature → Open this screen).",
            body,
        )
    )
    story.append(
        Paragraph(
            "Offline-first counter POS: billing, customers, purchases, packing, stock, reports, printers, sync.",
            muted,
        )
    )
    story.append(Spacer(1, 4))

    for section, items in FEATURES:
        story.append(Paragraph(section, h2))
        for name, where, what, why in items:
            story.append(Paragraph(name, h3))
            story.append(Paragraph(f"<b>Where:</b> {where}", muted))
            story.append(Paragraph(f"<b>What:</b> {what}", body))
            story.append(Paragraph(f"<b>Why:</b> {why}", body))

    story.append(Paragraph("Recommended counter flow", h2))
    story.append(
        Paragraph(
            "1) Purchase into Warehouse → 2) Packing (if bulk) → 3) Transfer / Locations to Store → "
            "4) Cash or Credit sale → 5) Sync when online → 6) Reports / Expenses at day close.",
            body,
        )
    )
    story.append(
        Paragraph(
            "Install Setup.exe from Admin → POS Downloads for automatic updates. "
            "Keep portable EXE only for USB / emergency.",
            muted,
        )
    )

    doc.build(story)
    print(f"Wrote {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
