"""Report export generators: CSV, Excel (XLSX), and PDF."""
from __future__ import annotations

import csv
import io
from typing import Dict

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


def _pkr(val: str) -> str:
    try:
        num = float(val)
        return f"PKR {num:,.2f}"
    except Exception:
        return f"PKR {val}"


def generate_csv_report(report: dict, person_names: Dict[str, str]) -> bytes:
    buf = io.StringIO()
    writer = csv.writer(buf)

    writer.writerow(["Usmania Islamic Center - " + report["title"]])
    writer.writerow(["Period", f"{report['start_date']} to {report['end_date']}"])
    writer.writerow(["Currency", report["currency"]])
    writer.writerow([])

    s = report["summary"]
    writer.writerow(["FINANCIAL SUMMARY", "Amount (PKR)"])
    writer.writerow(["Opening Balance (Cash + Bank)", s["opening_balance"]])
    writer.writerow(["Opening Cash Balance", s["opening_cash_balance"]])
    writer.writerow(["Opening Bank Balance", s["opening_bank_balance"]])
    writer.writerow(["Total Income", s["total_income"]])
    writer.writerow(["Total Expenses", s["total_expenses"]])
    writer.writerow(["Net Adjustments / Reversals", s["net_adjustments"]])
    writer.writerow(["Closing Balance", s["closing_balance"]])
    writer.writerow(["Cash Closing Balance", s["cash_closing_balance"]])
    writer.writerow(["Bank Closing Balance", s["bank_closing_balance"]])
    writer.writerow([])

    writer.writerow(["INCOME SUMMARY", "Value"])
    ir = report["income_report"]
    writer.writerow(["Cash Income", ir["cash_income"]])
    writer.writerow(["Bank Income", ir["bank_income"]])
    writer.writerow(["Number of Contributors", ir["contributor_count"]])
    writer.writerow(["Income Transactions", ir["transaction_count"]])
    writer.writerow([])

    writer.writerow(["EXPENSE BY CATEGORY", "Amount (PKR)", "Share (%)"])
    for row in report["expense_report"]["categories"]:
        writer.writerow([row["label"], row["amount"], f"{row['percentage']:.2f}%"])
    writer.writerow(["Total Expenses", report["expense_report"]["total_expenses"], "100.00%"])
    writer.writerow([])

    writer.writerow(["INCOME TRANSACTIONS"])
    writer.writerow(["Transaction ID", "Date", "Person", "Payment Method", "Amount (PKR)", "Description"])
    for r in report["income_transactions"]:
        writer.writerow(
            [
                r["reference_code"],
                r["date"],
                person_names.get(r["person_id"], "Unknown"),
                r["payment_method"],
                r["amount"],
                r["description"],
            ]
        )
    writer.writerow([])

    writer.writerow(["EXPENSE TRANSACTIONS"])
    writer.writerow(
        ["Transaction ID", "Date", "Category", "Vendor", "Payment Method", "Amount (PKR)", "Description"]
    )
    for r in report["expense_transactions"]:
        writer.writerow(
            [
                r["reference_code"],
                r["date"],
                r["category"],
                r["vendor_name"],
                r["payment_method"],
                r["amount"],
                r["description"],
            ]
        )

    return buf.getvalue().encode("utf-8-sig")


def generate_xlsx_report(report: dict, person_names: Dict[str, str]) -> bytes:
    wb = Workbook()
    header_fill = PatternFill(start_color="0F5132", end_color="0F5132", fill_type="solid")
    header_font = Font(color="FFFFFF", bold=True, size=11)
    section_fill = PatternFill(start_color="E9F2EC", end_color="E9F2EC", fill_type="solid")
    section_font = Font(color="0F5132", bold=True, size=11)
    title_font = Font(color="0F5132", bold=True, size=14)

    # Summary sheet
    ws = wb.active
    ws.title = "Financial Summary"
    ws["A1"] = "Usmania Islamic Center"
    ws["A1"].font = title_font
    ws["A2"] = report["title"]
    ws["A2"].font = Font(bold=True, size=12)
    ws["A3"] = f"Period: {report['start_date']} to {report['end_date']} (PKR)"

    row_idx = 5
    ws.cell(row=row_idx, column=1, value="Summary Metric").fill = header_fill
    ws.cell(row=row_idx, column=1).font = header_font
    ws.cell(row=row_idx, column=2, value="Amount (PKR)").fill = header_fill
    ws.cell(row=row_idx, column=2).font = header_font
    row_idx += 1

    s = report["summary"]
    summary_rows = [
        ("Opening Balance (Cash + Bank)", s["opening_balance"]),
        ("Opening Cash Balance", s["opening_cash_balance"]),
        ("Opening Bank Balance", s["opening_bank_balance"]),
        ("Total Income", s["total_income"]),
        ("Cash Income", report["income_report"]["cash_income"]),
        ("Bank Income", report["income_report"]["bank_income"]),
        ("Total Expenses", s["total_expenses"]),
        ("Cash Expenses", report["expense_report"]["cash_expenses"]),
        ("Bank Expenses", report["expense_report"]["bank_expenses"]),
        ("Net Adjustments / Reversals", s["net_adjustments"]),
        ("Closing Balance", s["closing_balance"]),
        ("Cash Closing Balance", s["cash_closing_balance"]),
        ("Bank Closing Balance", s["bank_closing_balance"]),
    ]
    for label, val in summary_rows:
        ws.cell(row=row_idx, column=1, value=label)
        c = ws.cell(row=row_idx, column=2, value=float(val))
        c.number_format = '#,##0.00'
        row_idx += 1

    row_idx += 1
    ws.cell(row=row_idx, column=1, value="Expense Category").fill = section_fill
    ws.cell(row=row_idx, column=1).font = section_font
    ws.cell(row=row_idx, column=2, value="Amount (PKR)").fill = section_fill
    ws.cell(row=row_idx, column=2).font = section_font
    ws.cell(row=row_idx, column=3, value="Share (%)").fill = section_fill
    ws.cell(row=row_idx, column=3).font = section_font
    row_idx += 1

    for cat in report["expense_report"]["categories"]:
        ws.cell(row=row_idx, column=1, value=cat["label"])
        c = ws.cell(row=row_idx, column=2, value=float(cat["amount"]))
        c.number_format = '#,##0.00'
        p = ws.cell(row=row_idx, column=3, value=cat["percentage"] / 100.0)
        p.number_format = '0.00%'
        row_idx += 1

    ws.column_dimensions["A"].width = 34
    ws.column_dimensions["B"].width = 20
    ws.column_dimensions["C"].width = 16

    # Income sheet
    ws_inc = wb.create_sheet("Income")
    inc_headers = ["Transaction ID", "Date", "Person", "Payment Method", "Amount (PKR)", "Description"]
    for col, h in enumerate(inc_headers, start=1):
        cell = ws_inc.cell(row=1, column=col, value=h)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="left")
    for idx, r in enumerate(report["income_transactions"], start=2):
        ws_inc.cell(row=idx, column=1, value=r["reference_code"])
        ws_inc.cell(row=idx, column=2, value=r["date"])
        ws_inc.cell(row=idx, column=3, value=person_names.get(r["person_id"], "Unknown"))
        ws_inc.cell(row=idx, column=4, value=r["payment_method"])
        c = ws_inc.cell(row=idx, column=5, value=float(r["amount"]))
        c.number_format = '#,##0.00'
        ws_inc.cell(row=idx, column=6, value=r["description"])
    for col_letter, width in [("A", 18), ("B", 14), ("C", 26), ("D", 16), ("E", 16), ("F", 34)]:
        ws_inc.column_dimensions[col_letter].width = width

    # Expense sheet
    ws_exp = wb.create_sheet("Expenses")
    exp_headers = [
        "Transaction ID",
        "Date",
        "Category",
        "Vendor",
        "Payment Method",
        "Amount (PKR)",
        "Description",
    ]
    for col, h in enumerate(exp_headers, start=1):
        cell = ws_exp.cell(row=1, column=col, value=h)
        cell.fill = header_fill
        cell.font = header_font
    for idx, r in enumerate(report["expense_transactions"], start=2):
        ws_exp.cell(row=idx, column=1, value=r["reference_code"])
        ws_exp.cell(row=idx, column=2, value=r["date"])
        ws_exp.cell(row=idx, column=3, value=r["category"])
        ws_exp.cell(row=idx, column=4, value=r["vendor_name"])
        ws_exp.cell(row=idx, column=5, value=r["payment_method"])
        c = ws_exp.cell(row=idx, column=6, value=float(r["amount"]))
        c.number_format = '#,##0.00'
        ws_exp.cell(row=idx, column=7, value=r["description"])
    for col_letter, width in [
        ("A", 18),
        ("B", 14),
        ("C", 22),
        ("D", 22),
        ("E", 16),
        ("F", 16),
        ("G", 34),
    ]:
        ws_exp.column_dimensions[col_letter].width = width

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def generate_pdf_report(report: dict, person_names: Dict[str, str]) -> bytes:
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        leftMargin=16 * mm,
        rightMargin=16 * mm,
        topMargin=16 * mm,
        bottomMargin=16 * mm,
        title=f"Usmania Islamic Center - {report['title']}",
    )
    styles = getSampleStyleSheet()
    green = colors.HexColor("#0F5132")
    light_green = colors.HexColor("#ECF4EF")
    gold = colors.HexColor("#B8892D")
    border_col = colors.HexColor("#D1DBD5")

    title_style = ParagraphStyle(
        "UICTitle",
        parent=styles["Heading1"],
        textColor=green,
        fontSize=17,
        spaceAfter=2,
    )
    subtitle_style = ParagraphStyle(
        "UICSubtitle",
        parent=styles["Normal"],
        textColor=colors.HexColor("#4B5563"),
        fontSize=10,
        spaceAfter=10,
    )
    section_style = ParagraphStyle(
        "UICSection",
        parent=styles["Heading2"],
        textColor=green,
        fontSize=12,
        spaceBefore=12,
        spaceAfter=6,
    )

    elements = [
        Paragraph("Usmania Islamic Center", title_style),
        Paragraph(
            f"{report['title']} &nbsp;|&nbsp; Period: {report['start_date']} to {report['end_date']} &nbsp;|&nbsp; Currency: PKR",
            subtitle_style,
        ),
    ]

    # Gold accent line
    accent_tbl = Table([[""]], colWidths=[178 * mm], rowHeights=[1.5 * mm])
    accent_tbl.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), gold)]))
    elements.append(accent_tbl)
    elements.append(Spacer(1, 8))

    # Financial Summary Table
    elements.append(Paragraph("Financial Summary", section_style))
    s = report["summary"]
    ir = report["income_report"]
    er = report["expense_report"]
    summary_data = [
        ["Metric", "Amount"],
        ["Opening Balance (Cash + Bank)", _pkr(s["opening_balance"])],
        ["Opening Cash Balance", _pkr(s["opening_cash_balance"])],
        ["Opening Bank Balance", _pkr(s["opening_bank_balance"])],
        ["Total Income (Cash / Bank)", f"{_pkr(s['total_income'])}  ({_pkr(ir['cash_income'])} / {_pkr(ir['bank_income'])})"],
        ["Total Expenses (Cash / Bank)", f"{_pkr(s['total_expenses'])}  ({_pkr(er['cash_expenses'])} / {_pkr(er['bank_expenses'])})"],
        ["Net Adjustments / Reversals", _pkr(s["net_adjustments"])],
        ["Closing Cash Balance", _pkr(s["cash_closing_balance"])],
        ["Closing Bank Balance", _pkr(s["bank_closing_balance"])],
        ["Closing Available Balance", _pkr(s["closing_balance"])],
    ]
    tbl = Table(summary_data, colWidths=[78 * mm, 100 * mm], repeatRows=1)
    tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), green),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("ROWBACKGROUNDS", (0, 1), (-1, -2), [colors.white, light_green]),
                ("BACKGROUND", (0, -1), (-1, -1), light_green),
                ("FONTNAME", (0, -1), (-1, -1), "Helvetica-Bold"),
                ("GRID", (0, 0), (-1, -1), 0.5, border_col),
                ("PADDING", (0, 0), (-1, -1), 6),
                ("ALIGN", (1, 0), (1, -1), "RIGHT"),
            ]
        )
    )
    elements.append(tbl)

    # Category Breakdown
    elements.append(Paragraph("Expense Category Breakdown", section_style))
    cat_data = [["Category", "Amount", "Share (%)"]]
    for cat in er["categories"]:
        cat_data.append([cat["label"], _pkr(cat["amount"]), f"{cat['percentage']:.2f}%"])
    cat_data.append(["Total Expenses", _pkr(er["total_expenses"]), "100.00%"])
    cat_tbl = Table(cat_data, colWidths=[80 * mm, 60 * mm, 38 * mm], repeatRows=1)
    cat_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), green),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("ROWBACKGROUNDS", (0, 1), (-1, -2), [colors.white, light_green]),
                ("BACKGROUND", (0, -1), (-1, -1), light_green),
                ("FONTNAME", (0, -1), (-1, -1), "Helvetica-Bold"),
                ("GRID", (0, 0), (-1, -1), 0.5, border_col),
                ("PADDING", (0, 0), (-1, -1), 5),
                ("ALIGN", (1, 0), (-1, -1), "RIGHT"),
            ]
        )
    )
    elements.append(cat_tbl)

    # Income Transactions
    if report["income_transactions"]:
        elements.append(Paragraph("Income Transactions", section_style))
        inc_data = [["Ref ID", "Date", "Person", "Method", "Amount"]]
        for r in report["income_transactions"][:200]:
            inc_data.append(
                [
                    r["reference_code"],
                    r["date"],
                    person_names.get(r["person_id"], "Unknown")[:28],
                    r["payment_method"],
                    _pkr(r["amount"]),
                ]
            )
        inc_tbl = Table(inc_data, colWidths=[34 * mm, 24 * mm, 62 * mm, 20 * mm, 38 * mm], repeatRows=1)
        inc_tbl.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), green),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 8),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, light_green]),
                    ("GRID", (0, 0), (-1, -1), 0.5, border_col),
                    ("PADDING", (0, 0), (-1, -1), 4),
                    ("ALIGN", (4, 0), (4, -1), "RIGHT"),
                ]
            )
        )
        elements.append(inc_tbl)

    # Expense Transactions
    if report["expense_transactions"]:
        elements.append(Paragraph("Expense Transactions", section_style))
        exp_data = [["Ref ID", "Date", "Category", "Vendor", "Method", "Amount"]]
        for r in report["expense_transactions"][:200]:
            exp_data.append(
                [
                    r["reference_code"],
                    r["date"],
                    r["category"][:22],
                    r["vendor_name"][:22] or "-",
                    r["payment_method"],
                    _pkr(r["amount"]),
                ]
            )
        exp_tbl = Table(
            exp_data,
            colWidths=[32 * mm, 22 * mm, 36 * mm, 36 * mm, 18 * mm, 34 * mm],
            repeatRows=1,
        )
        exp_tbl.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), green),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 8),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, light_green]),
                    ("GRID", (0, 0), (-1, -1), 0.5, border_col),
                    ("PADDING", (0, 0), (-1, -1), 4),
                    ("ALIGN", (5, 0), (5, -1), "RIGHT"),
                ]
            )
        )
        elements.append(exp_tbl)

    doc.build(elements)
    return buf.getvalue()


def generate_person_invoice_pdf(
    *,
    invoice_title: str,
    person_name: str,
    person_phone: str | None,
    transactions: list[dict],
) -> bytes:
    """Generate a branded PDF Invoice / Receipt for a person's contribution(s) with embedded logo."""
    from pathlib import Path
    from reportlab.platypus import Image as RLImage

    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        leftMargin=16 * mm,
        rightMargin=16 * mm,
        topMargin=16 * mm,
        bottomMargin=16 * mm,
        title=f"Usmania Islamic Center - {invoice_title}",
    )
    styles = getSampleStyleSheet()
    green = colors.HexColor("#0F5132")
    light_green = colors.HexColor("#ECF4EF")
    gold = colors.HexColor("#B8892D")
    border_col = colors.HexColor("#D1DBD5")

    title_style = ParagraphStyle(
        "UICInvTitle",
        parent=styles["Heading1"],
        textColor=green,
        fontSize=17,
        spaceAfter=2,
    )
    subtitle_style = ParagraphStyle(
        "UICInvSub",
        parent=styles["Normal"],
        textColor=colors.HexColor("#4B5563"),
        fontSize=9.5,
        spaceAfter=2,
    )
    section_style = ParagraphStyle(
        "UICInvSec",
        parent=styles["Heading2"],
        textColor=green,
        fontSize=11.5,
        spaceBefore=12,
        spaceAfter=6,
    )
    normal_style = ParagraphStyle(
        "UICInvNorm",
        parent=styles["Normal"],
        textColor=colors.HexColor("#1F2937"),
        fontSize=9,
    )

    logo_path = Path(__file__).resolve().parent.parent / "assets" / "logo.png"
    header_cells = []
    if logo_path.exists():
        header_cells.append(RLImage(str(logo_path), width=18 * mm, height=18 * mm))
    else:
        header_cells.append("")

    header_text = [
        Paragraph("Usmania Islamic Center", title_style),
        Paragraph(invoice_title, subtitle_style),
    ]
    header_cells.append(header_text)

    header_tbl = Table([header_cells], colWidths=[22 * mm, 156 * mm])
    header_tbl.setStyle(
        TableStyle(
            [
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("LEFTPADDING", (0, 0), (-1, -1), 0),
                ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )

    elements = [header_tbl]

    accent_tbl = Table([[""]], colWidths=[178 * mm], rowHeights=[1.5 * mm])
    accent_tbl.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), gold)]))
    elements.append(accent_tbl)
    elements.append(Spacer(1, 10))

    total_amount = sum(float(t.get("amount", 0)) for t in transactions if t.get("status", "POSTED") == "POSTED")
    cash_total = sum(
        float(t.get("amount", 0))
        for t in transactions
        if t.get("status", "POSTED") == "POSTED" and t.get("payment_method") == "CASH"
    )
    bank_total = sum(
        float(t.get("amount", 0))
        for t in transactions
        if t.get("status", "POSTED") == "POSTED" and t.get("payment_method") == "BANK"
    )

    info_tbl = Table(
        [
            ["Contributor Name", person_name, "Phone", person_phone or "—"],
            ["Total Contributions", _pkr(f"{total_amount:.2f}"), "Transactions", str(len(transactions))],
            ["Cash Total", _pkr(f"{cash_total:.2f}"), "Bank Total", _pkr(f"{bank_total:.2f}")],
        ],
        colWidths=[34 * mm, 62 * mm, 28 * mm, 54 * mm],
    )
    info_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, -1), light_green),
                ("BACKGROUND", (2, 0), (2, -1), light_green),
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("FONTNAME", (2, 0), (2, -1), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("GRID", (0, 0), (-1, -1), 0.5, border_col),
                ("PADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    elements.append(info_tbl)

    elements.append(Paragraph("Contribution Details", section_style))
    tx_rows = [["Ref ID", "Date", "On Account Of", "Method", "Amount (PKR)", "Description"]]
    for t in transactions:
        tx_rows.append(
            [
                t.get("reference_code", ""),
                t.get("transaction_date", ""),
                (t.get("on_account_of") or "—")[:26],
                t.get("payment_method", ""),
                _pkr(str(t.get("amount", "0.00"))),
                (t.get("description") or "—")[:45],
            ]
        )

    tx_tbl = Table(
        tx_rows,
        colWidths=[27 * mm, 21 * mm, 32 * mm, 16 * mm, 30 * mm, 52 * mm],
        repeatRows=1,
    )
    tx_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), green),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 7.8),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, light_green]),
                ("GRID", (0, 0), (-1, -1), 0.5, border_col),
                ("PADDING", (0, 0), (-1, -1), 4),
                ("ALIGN", (4, 0), (4, -1), "RIGHT"),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ]
        )
    )
    elements.append(tx_tbl)
    elements.append(Spacer(1, 14))
    elements.append(
        Paragraph(
            "Thank you for your generous contribution to Usmania Islamic Center. "
            "This is a system-generated receipt.",
            normal_style,
        )
    )

    doc.build(elements)
    return buf.getvalue()


def generate_expenses_with_receipts_pdf(expenses_data: list[dict]) -> bytes:
    """Generate a detailed Expense PDF including embedded receipt images for each entry."""
    import httpx
    from PIL import Image as PILImage
    from reportlab.platypus import Image as RLImage, KeepTogether

    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        leftMargin=16 * mm,
        rightMargin=16 * mm,
        topMargin=16 * mm,
        bottomMargin=16 * mm,
        title="Usmania Islamic Center - Expenses & Receipts Report",
    )
    styles = getSampleStyleSheet()
    green = colors.HexColor("#0F5132")
    light_green = colors.HexColor("#ECF4EF")
    gold = colors.HexColor("#B8892D")
    border_col = colors.HexColor("#D1DBD5")

    title_style = ParagraphStyle(
        "UICExpTitle",
        parent=styles["Heading1"],
        textColor=green,
        fontSize=16,
        spaceAfter=2,
    )
    subtitle_style = ParagraphStyle(
        "UICExpSubtitle",
        parent=styles["Normal"],
        textColor=colors.HexColor("#4B5563"),
        fontSize=9.5,
        spaceAfter=8,
    )
    entry_header_style = ParagraphStyle(
        "UICExpEntry",
        parent=styles["Heading3"],
        textColor=green,
        fontSize=10.5,
        spaceBefore=6,
        spaceAfter=3,
    )
    meta_style = ParagraphStyle(
        "UICExpMeta",
        parent=styles["Normal"],
        fontSize=8.5,
        textColor=colors.HexColor("#374151"),
        spaceAfter=4,
    )

    total_amount = sum(float(e.get("amount", 0)) for e in expenses_data)
    elements = [
        Paragraph("Usmania Islamic Center — Expense &amp; Receipts Report", title_style),
        Paragraph(
            f"Total Entries: {len(expenses_data)} &nbsp;|&nbsp; Total Amount: {_pkr(f'{total_amount:.2f}')}",
            subtitle_style,
        ),
    ]

    accent_tbl = Table([[""]], colWidths=[178 * mm], rowHeights=[1.5 * mm])
    accent_tbl.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), gold)]))
    elements.append(accent_tbl)
    elements.append(Spacer(1, 8))

    if not expenses_data:
        elements.append(Paragraph("No expense records found for the selected filters.", meta_style))
        doc.build(elements)
        return buf.getvalue()

    with httpx.Client(timeout=15.0) as http_client:
        for idx, exp in enumerate(expenses_data, start=1):
            block = []
            block.append(
                Paragraph(
                    f"{idx}. {exp['reference_code']} — {exp['display_category']} ({_pkr(exp['amount'])})",
                    entry_header_style,
                )
            )

            info_rows = [
                ["Date", exp["expense_date"], "Payment Method", exp["payment_method"]],
                ["Vendor", exp.get("vendor_name") or "—", "Status", exp["status"]],
                ["Created By", exp.get("created_by_name") or "—", "Description", exp.get("description") or "—"],
            ]
            info_tbl = Table(info_rows, colWidths=[26 * mm, 58 * mm, 30 * mm, 64 * mm])
            info_tbl.setStyle(
                TableStyle(
                    [
                        ("BACKGROUND", (0, 0), (0, -1), light_green),
                        ("BACKGROUND", (2, 0), (2, -1), light_green),
                        ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                        ("FONTNAME", (2, 0), (2, -1), "Helvetica-Bold"),
                        ("FONTSIZE", (0, 0), (-1, -1), 8),
                        ("GRID", (0, 0), (-1, -1), 0.5, border_col),
                        ("PADDING", (0, 0), (-1, -1), 4),
                        ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ]
                )
            )
            block.append(info_tbl)
            block.append(Spacer(1, 4))

            receipts = exp.get("receipts") or []
            if not receipts:
                block.append(Paragraph("<i>Receipt: No receipt image attached.</i>", meta_style))
            else:
                for rec in receipts:
                    img_url = rec.get("image_url")
                    if not img_url:
                        continue
                    try:
                        resp = http_client.get(img_url)
                        if resp.status_code == 200 and resp.content:
                            pil_img = PILImage.open(io.BytesIO(resp.content))
                            if pil_img.mode not in ("RGB", "RGBA"):
                                pil_img = pil_img.convert("RGB")
                            img_buf = io.BytesIO()
                            pil_img.save(img_buf, format="PNG")
                            img_buf.seek(0)

                            w_px, h_px = pil_img.size
                            max_w = 140 * mm
                            max_h = 85 * mm
                            scale = min(max_w / max(w_px, 1), max_h / max(h_px, 1))
                            draw_w = w_px * scale
                            draw_h = h_px * scale

                            block.append(
                                Paragraph(
                                    f"<b>Receipt:</b> {rec.get('original_filename', 'receipt')}",
                                    meta_style,
                                )
                            )
                            block.append(RLImage(img_buf, width=draw_w, height=draw_h))
                            block.append(Spacer(1, 4))
                    except Exception:
                        block.append(
                            Paragraph(
                                f"<i>Receipt ({rec.get('original_filename', 'image')}): Could not load image.</i>",
                                meta_style,
                            )
                        )

            block.append(Spacer(1, 8))
            elements.append(KeepTogether(block))

    doc.build(elements)
    return buf.getvalue()


def generate_person_invoice_pdf(
    *,
    invoice_title: str,
    person_name: str,
    person_phone: str | None,
    transactions: list[dict],
) -> bytes:
    """Generate a branded PDF Invoice / Receipt for a person's contribution(s) with embedded logo."""
    from pathlib import Path
    from reportlab.platypus import Image as RLImage

    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        leftMargin=16 * mm,
        rightMargin=16 * mm,
        topMargin=16 * mm,
        bottomMargin=16 * mm,
        title=f"Usmania Islamic Center - {invoice_title}",
    )
    styles = getSampleStyleSheet()
    green = colors.HexColor("#0F5132")
    light_green = colors.HexColor("#ECF4EF")
    gold = colors.HexColor("#B8892D")
    border_col = colors.HexColor("#D1DBD5")

    title_style = ParagraphStyle(
        "UICInvTitle",
        parent=styles["Heading1"],
        textColor=green,
        fontSize=17,
        spaceAfter=2,
    )
    subtitle_style = ParagraphStyle(
        "UICInvSub",
        parent=styles["Normal"],
        textColor=colors.HexColor("#4B5563"),
        fontSize=9.5,
        spaceAfter=2,
    )
    section_style = ParagraphStyle(
        "UICInvSec",
        parent=styles["Heading2"],
        textColor=green,
        fontSize=11.5,
        spaceBefore=12,
        spaceAfter=6,
    )
    normal_style = ParagraphStyle(
        "UICInvNorm",
        parent=styles["Normal"],
        textColor=colors.HexColor("#1F2937"),
        fontSize=9,
    )

    logo_path = Path(__file__).resolve().parent.parent / "assets" / "logo.png"
    header_cells = []
    if logo_path.exists():
        header_cells.append(RLImage(str(logo_path), width=18 * mm, height=18 * mm))
    else:
        header_cells.append("")

    header_text = [
        Paragraph("Usmania Islamic Center", title_style),
        Paragraph(invoice_title, subtitle_style),
    ]
    header_cells.append(header_text)

    header_tbl = Table([header_cells], colWidths=[22 * mm, 156 * mm])
    header_tbl.setStyle(
        TableStyle(
            [
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("LEFTPADDING", (0, 0), (-1, -1), 0),
                ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )

    elements = [header_tbl]

    accent_tbl = Table([[""]], colWidths=[178 * mm], rowHeights=[1.5 * mm])
    accent_tbl.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), gold)]))
    elements.append(accent_tbl)
    elements.append(Spacer(1, 10))

    total_amount = sum(float(t.get("amount", 0)) for t in transactions if t.get("status", "POSTED") == "POSTED")
    cash_total = sum(
        float(t.get("amount", 0))
        for t in transactions
        if t.get("status", "POSTED") == "POSTED" and t.get("payment_method") == "CASH"
    )
    bank_total = sum(
        float(t.get("amount", 0))
        for t in transactions
        if t.get("status", "POSTED") == "POSTED" and t.get("payment_method") == "BANK"
    )

    info_tbl = Table(
        [
            ["Contributor Name", person_name, "Phone", person_phone or "—"],
            ["Total Contributions", _pkr(f"{total_amount:.2f}"), "Transactions", str(len(transactions))],
            ["Cash Total", _pkr(f"{cash_total:.2f}"), "Bank Total", _pkr(f"{bank_total:.2f}")],
        ],
        colWidths=[34 * mm, 62 * mm, 28 * mm, 54 * mm],
    )
    info_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, -1), light_green),
                ("BACKGROUND", (2, 0), (2, -1), light_green),
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("FONTNAME", (2, 0), (2, -1), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("GRID", (0, 0), (-1, -1), 0.5, border_col),
                ("PADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    elements.append(info_tbl)

    elements.append(Paragraph("Contribution Details", section_style))
    tx_rows = [["Ref ID", "Date", "On Account Of", "Method", "Amount (PKR)", "Description"]]
    for t in transactions:
        tx_rows.append(
            [
                t.get("reference_code", ""),
                t.get("transaction_date", ""),
                (t.get("on_account_of") or "—")[:26],
                t.get("payment_method", ""),
                _pkr(str(t.get("amount", "0.00"))),
                (t.get("description") or "—")[:45],
            ]
        )

    tx_tbl = Table(
        tx_rows,
        colWidths=[27 * mm, 21 * mm, 32 * mm, 16 * mm, 30 * mm, 52 * mm],
        repeatRows=1,
    )
    tx_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), green),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 7.8),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, light_green]),
                ("GRID", (0, 0), (-1, -1), 0.5, border_col),
                ("PADDING", (0, 0), (-1, -1), 4),
                ("ALIGN", (4, 0), (4, -1), "RIGHT"),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ]
        )
    )
    elements.append(tx_tbl)
    elements.append(Spacer(1, 14))
    elements.append(
        Paragraph(
            "Thank you for your generous contribution to Usmania Islamic Center. "
            "This is a system-generated receipt.",
            normal_style,
        )
    )

    doc.build(elements)
    return buf.getvalue()
