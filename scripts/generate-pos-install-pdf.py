#!/usr/bin/env python3
"""Generate CNP Mart POS Windows installation guide PDF."""

from __future__ import annotations

import argparse
from pathlib import Path


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--out", type=Path, required=True)
    p.add_argument("--version", required=True)
    p.add_argument("--build-date", required=True)
    p.add_argument(
        "--exe-name",
        default="",
        help="Exact Windows exe filename to mention in the guide",
    )
    return p.parse_args()


def main() -> int:
    args = parse_args()
    try:
        from reportlab.lib.pagesizes import A4
        from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
        from reportlab.lib.units import mm
        from reportlab.platypus import (
            ListFlowable,
            ListItem,
            Paragraph,
            SimpleDocTemplate,
            Spacer,
            Table,
            TableStyle,
        )
        from reportlab.lib import colors
    except ImportError:
        import subprocess
        import sys

        subprocess.check_call([sys.executable, "-m", "pip", "install", "reportlab", "-q", "--break-system-packages"])
        from reportlab.lib.pagesizes import A4
        from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
        from reportlab.lib.units import mm
        from reportlab.platypus import (
            ListFlowable,
            ListItem,
            Paragraph,
            SimpleDocTemplate,
            Spacer,
            Table,
            TableStyle,
        )
        from reportlab.lib import colors

    args.out.parent.mkdir(parents=True, exist_ok=True)
    doc = SimpleDocTemplate(
        str(args.out),
        pagesize=A4,
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=16 * mm,
        bottomMargin=16 * mm,
        title=f"CNP Mart POS Installation Guide v{args.version}",
        author="CNP Mart",
    )

    styles = getSampleStyleSheet()
    title = ParagraphStyle(
        "TitleCustom",
        parent=styles["Title"],
        fontSize=18,
        spaceAfter=6,
        textColor=colors.HexColor("#1e3a5f"),
    )
    h2 = ParagraphStyle(
        "H2Custom",
        parent=styles["Heading2"],
        fontSize=12,
        spaceBefore=14,
        spaceAfter=6,
        textColor=colors.HexColor("#1e3a5f"),
    )
    body = ParagraphStyle("BodyCustom", parent=styles["BodyText"], fontSize=10, leading=14, spaceAfter=4)
    muted = ParagraphStyle("Muted", parent=body, textColor=colors.HexColor("#475569"), fontSize=9)

    story = []
    story.append(Paragraph("CNP Mart POS — Windows Installation Guide", title))
    story.append(
        Paragraph(
            f"<b>Version:</b> {args.version} &nbsp;&nbsp; <b>Build date:</b> {args.build_date}",
            body,
        )
    )
    story.append(
        Paragraph(
            "Offline-first store POS (billing, customers, purchases, stock, products, sales, reports). "
            "Works without internet; when online it syncs to the CNP Mart server.",
            body,
        )
    )
    story.append(
        Paragraph(
            "Server: https://mart-production-cdeb28ec.up.railway.app &nbsp;|&nbsp; "
            "Health: /api/v1/health",
            muted,
        )
    )

    exe_name = args.exe_name or f"CNP-Mart-POS-v{args.version}-Windows-x64.exe"
    story.append(Paragraph("1. Install / run on Windows", h2))
    story.append(
        ListFlowable(
            [
                ListItem(
                    Paragraph(
                        f"Copy this folder to the counter PC. Run only <b>{exe_name}</b> "
                        f"(Windows 64-bit). Do not use older 1.0.0 / Linux builds.",
                        body,
                    )
                ),
                ListItem(Paragraph("Double-click the .exe (portable — no install wizard).", body)),
                ListItem(
                    Paragraph(
                        "If Windows SmartScreen appears: <b>More info</b> → <b>Run anyway</b>.",
                        body,
                    )
                ),
                ListItem(
                    Paragraph(
                        "Optional: create a Desktop shortcut to the .exe, or pin the running app to the taskbar.",
                        body,
                    )
                ),
            ],
            bulletType="1",
            start="1",
        )
    )

    story.append(Paragraph("2. Confirm the correct version", h2))
    story.append(
        Paragraph(
            f"On the login screen (and status bar after login) you must see: "
            f"<b>CNP Mart POS v{args.version} · {args.build_date}</b>. "
            "If the label differs, you are running an older build — replace the .exe with this package.",
            body,
        )
    )

    story.append(Paragraph("3. Login (demo / testing)", h2))
    table = Table(
        [
            ["Username", "Password", "Role"],
            ["cashier", "admin123", "Cashier"],
            ["manager", "manager123", "Store Manager"],
        ],
        colWidths=[40 * mm, 40 * mm, 55 * mm],
    )
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1e3a5f")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#cbd5e1")),
                ("BACKGROUND", (0, 1), (-1, -1), colors.HexColor("#f8fafc")),
                ("PADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    story.append(table)
    story.append(Spacer(1, 6))
    story.append(Paragraph("Select the store / facility on the login screen, then sign in.", body))

    story.append(Paragraph("4. After login — quick test", h2))
    story.append(
        ListFlowable(
            [
                ListItem(Paragraph("Status bar shows <b>Online</b> when the PC has internet.", body)),
                ListItem(Paragraph("<b>Billing</b> — scan barcode or search product, set qty, complete sale.", body)),
                ListItem(Paragraph("<b>Stock / Products</b> — confirm catalog is present.", body)),
                ListItem(Paragraph("<b>Sales</b> — recent bills including synced history appear.", body)),
                ListItem(Paragraph("Version label in the status bar matches this guide.", body)),
            ],
            bulletType="1",
            start="1",
        )
    )

    story.append(Paragraph("5. Offline use", h2))
    story.append(
        Paragraph(
            "Billing works without internet. When the PC is online again, completed invoices sync to the server. "
            "Draft bills stay on the PC until completed or deleted.",
            body,
        )
    )

    story.append(Paragraph("6. Common problems", h2))
    issues = Table(
        [
            ["Problem", "Fix"],
            ["SmartScreen blocks app", "More info → Run anyway"],
            ["Always Offline", "Check internet; open server /api/v1/health"],
            ["Wrong / old version shown", "Close app; replace .exe with this package"],
            ["No products", "Close app; delete %APPDATA%\\mart-pos-terminal; reopen"],
            ["Antivirus quarantine", "Allow / restore CNP Mart POS"],
        ],
        colWidths=[55 * mm, 105 * mm],
    )
    issues.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1e3a5f")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#cbd5e1")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("PADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    story.append(issues)

    story.append(Paragraph("7. Reset local data (Windows)", h2))
    story.append(
        Paragraph(
            "Close CNP Mart POS → Win+R → paste <b>%APPDATA%\\mart-pos-terminal</b> → delete that folder → start the app again.",
            body,
        )
    )

    story.append(Spacer(1, 12))
    story.append(
        Paragraph(
            "This package is for store testing. For live go-live credentials, contact CNP Mart IT.",
            muted,
        )
    )

    doc.build(story)
    print(f"Wrote {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
