"""Section 18A Tax Exemption Certificate PDF generator (A4 Portrait).

Uses the existing Usmania Islamic Centre logo at backend/app/assets/logo.png
and reproduces the official green & blue certificate layout.
"""
from __future__ import annotations

import io
from decimal import Decimal
from pathlib import Path
from typing import Optional

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas

LOGO_PATH = Path(__file__).resolve().parent.parent / "assets" / "logo.png"

GREEN = colors.HexColor("#0F5132")
GREEN_LIGHT = colors.HexColor("#198754")
BLUE = colors.HexColor("#1D4E89")
DARK = colors.HexColor("#1F2937")
MUTED = colors.HexColor("#4B5563")
BORDER = colors.HexColor("#CBD5E1")

_ONES = [
    "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
    "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
    "Seventeen", "Eighteen", "Nineteen",
]
_TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"]


def _int_to_words(n: int) -> str:
    if n == 0:
        return "Zero"
    if n < 20:
        return _ONES[n]
    if n < 100:
        return _TENS[n // 10] + (" " + _ONES[n % 10] if n % 10 else "")
    if n < 1000:
        return _ONES[n // 100] + " Hundred" + (" and " + _int_to_words(n % 100) if n % 100 else "")
    if n < 1_000_000:
        return _int_to_words(n // 1000) + " Thousand" + (" " + _int_to_words(n % 1000) if n % 1000 else "")
    if n < 1_000_000_000:
        return _int_to_words(n // 1_000_000) + " Million" + (" " + _int_to_words(n % 1_000_000) if n % 1_000_000 else "")
    return str(n)


def amount_to_words_zar(amount: Decimal) -> str:
    quant = amount.quantize(Decimal("0.01"))
    whole = int(quant)
    cents = int((quant - whole) * 100)
    words = f"{_int_to_words(whole)} Rand"
    if cents > 0:
        words += f" and {_int_to_words(cents)} Cents"
    return f"{words} Only"


def _draw_checkbox(c: canvas.Canvas, x: float, y: float, size: float, label: str, checked: bool) -> None:
    c.saveState()
    c.setStrokeColor(BLUE if checked else DARK)
    c.setLineWidth(1)
    c.rect(x, y, size, size, stroke=1, fill=0)
    if checked:
        c.setFillColor(GREEN)
        c.rect(x + 1.2, y + 1.2, size - 2.4, size - 2.4, stroke=0, fill=1)
        c.setStrokeColor(colors.white)
        c.setLineWidth(1.4)
        c.line(x + 2.5, y + size * 0.45, x + size * 0.42, y + 2.5)
        c.line(x + size * 0.42, y + 2.5, x + size - 2.2, y + size - 2.5)
    c.setFillColor(DARK)
    c.setFont("Helvetica-Bold", 8.2)
    c.drawString(x + size + 4, y + 1.8, label)
    c.restoreState()


def _wrap_text(c: canvas.Canvas, text: str, font_name: str, font_size: float, max_width: float) -> list[str]:
    words = text.split()
    lines: list[str] = []
    current = ""
    for w in words:
        test = (current + " " + w).strip()
        if c.stringWidth(test, font_name, font_size) <= max_width:
            current = test
        else:
            if current:
                lines.append(current)
            current = w
    if current:
        lines.append(current)
    return lines


def generate_18a_certificate_pdf(
    *,
    certificate_reference: str,
    donation_date_label: str,
    receipt_no: str,
    donor_name: str,
    donor_address: Optional[str],
    postal_code: Optional[str],
    donor_email: Optional[str],
    amount: Decimal,
    payment_type: str,
    donation_purpose: str,
    issue_date_label: str,
    authorized_name: Optional[str] = None,
) -> bytes:
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    w, h = A4

    # ------------------------------------------------------------------
    # Top green curved header banner + blue horizontal branding strip
    # ------------------------------------------------------------------
    c.saveState()
    c.setFillColor(GREEN)
    p = c.beginPath()
    p.moveTo(0, h)
    p.lineTo(w, h)
    p.lineTo(w, h - 22 * mm)
    p.curveTo(w * 0.72, h - 38 * mm, w * 0.28, h - 38 * mm, 0, h - 22 * mm)
    p.close()
    c.drawPath(p, stroke=0, fill=1)
    c.restoreState()

    # Logo on upper-left side
    if LOGO_PATH.exists():
        c.saveState()
        c.setFillColor(colors.white)
        c.circle(26 * mm, h - 23 * mm, 14.5 * mm, stroke=1, fill=1)
        c.drawImage(
            str(LOGO_PATH),
            14 * mm,
            h - 35 * mm,
            width=24 * mm,
            height=24 * mm,
            preserveAspectRatio=True,
            mask="auto",
        )
        c.restoreState()

    # Organization name & tagline inside header
    c.setFillColor(colors.white)
    c.setFont("Helvetica-Bold", 20)
    c.drawCentredString(w / 2 + 12 * mm, h - 14 * mm, "USMANIA ISLAMIC CENTRE")
    c.setFont("Helvetica-Bold", 9.5)
    c.setFillColor(colors.HexColor("#E5CB89"))
    c.drawCentredString(w / 2 + 12 * mm, h - 20.5 * mm, "SERVING HUMANITY")

    # Blue horizontal branding strip
    strip_y = h - 41 * mm
    c.setFillColor(BLUE)
    c.rect(0, strip_y, w, 9.5 * mm, stroke=0, fill=1)
    c.setFillColor(colors.white)
    c.setFont("Helvetica-Bold", 9.5)
    c.drawString(16 * mm, strip_y + 3 * mm, "PUBLIC BENEFIT ORGANISATION (SECTION 18A)")

    # Green PBO Number label on right
    c.setFillColor(GREEN_LIGHT)
    c.roundRect(w - 64 * mm, strip_y + 1.2 * mm, 48 * mm, 7 * mm, 3, stroke=0, fill=1)
    c.setFillColor(colors.white)
    c.setFont("Helvetica-Bold", 8.5)
    c.drawCentredString(w - 40 * mm, strip_y + 3.2 * mm, "PBO NO: 930068974")

    # ------------------------------------------------------------------
    # Certificate Heading
    # ------------------------------------------------------------------
    y = h - 55 * mm
    c.setFillColor(GREEN)
    c.setFont("Helvetica-Bold", 17.5)
    c.drawCentredString(w / 2, y, "Section 18A Tax Exemption Certificate")
    y -= 6 * mm
    c.setFillColor(MUTED)
    c.setFont("Helvetica-Oblique", 9.5)
    c.drawCentredString(
        w / 2,
        y,
        "(Issued in terms of Section 18A of the Income Tax Act of 1962)",
    )
    y -= 5 * mm
    c.setFillColor(BLUE)
    c.setFont("Helvetica-Bold", 8.2)
    c.drawRightString(w - 16 * mm, y, f"CERTIFICATE REF: {certificate_reference}")

    # ------------------------------------------------------------------
    # Certificate Details Form Fields
    # ------------------------------------------------------------------
    y -= 6 * mm
    left = 16 * mm
    right = w - 16 * mm
    field_w = right - left

    def draw_field_row(label: str, value: str, row_y: float, height: float = 9.5 * mm) -> float:
        c.setStrokeColor(BORDER)
        c.setFillColor(colors.HexColor("#F8FAFC"))
        c.rect(left, row_y - height, 52 * mm, height, stroke=1, fill=1)
        c.setFillColor(colors.white)
        c.rect(left + 52 * mm, row_y - height, field_w - 52 * mm, height, stroke=1, fill=1)

        c.setFillColor(BLUE)
        c.setFont("Helvetica-Bold", 8.3)
        c.drawString(left + 3 * mm, row_y - height + 3.3 * mm, label)
        c.setFillColor(DARK)
        c.setFont("Helvetica", 9.5)
        c.drawString(left + 55 * mm, row_y - height + 3.3 * mm, value or "")
        return row_y - height

    # Row 1: Date of Donation | Receipt No
    half_w = field_w / 2
    row_h = 9.5 * mm
    c.setStrokeColor(BORDER)
    c.setFillColor(colors.HexColor("#F8FAFC"))
    c.rect(left, y - row_h, 38 * mm, row_h, stroke=1, fill=1)
    c.setFillColor(colors.white)
    c.rect(left + 38 * mm, y - row_h, half_w - 38 * mm, row_h, stroke=1, fill=1)
    c.setFillColor(colors.HexColor("#F8FAFC"))
    c.rect(left + half_w, y - row_h, 30 * mm, row_h, stroke=1, fill=1)
    c.setFillColor(colors.white)
    c.rect(left + half_w + 30 * mm, y - row_h, half_w - 30 * mm, row_h, stroke=1, fill=1)

    c.setFillColor(BLUE)
    c.setFont("Helvetica-Bold", 8.1)
    c.drawString(left + 2.5 * mm, y - row_h + 3.3 * mm, "DATE OF DONATION")
    c.drawString(left + half_w + 2.5 * mm, y - row_h + 3.3 * mm, "RECEIPT NO")
    c.setFillColor(DARK)
    c.setFont("Helvetica", 9.2)
    c.drawString(left + 40.5 * mm, y - row_h + 3.3 * mm, donation_date_label)
    c.drawString(left + half_w + 32.5 * mm, y - row_h + 3.3 * mm, receipt_no[:22])
    y -= row_h

    y = draw_field_row("DONORS NAME", donor_name, y)
    y = draw_field_row("DONORS ADDRESS", donor_address or "", y, height=11 * mm)
    y = draw_field_row("POSTAL CODE", postal_code or "", y)
    y = draw_field_row("EMAIL", donor_email or "", y)
    y = draw_field_row("AMOUNT OF DONATION: R", f"R {amount:,.2f}", y)
    y = draw_field_row("THE SUM OF", amount_to_words_zar(amount), y, height=11 * mm)

    # ------------------------------------------------------------------
    # TYPE OF DONATION checkboxes
    # ------------------------------------------------------------------
    y -= 7 * mm
    c.setFillColor(GREEN)
    c.setFont("Helvetica-Bold", 9.5)
    c.drawString(left, y, "TYPE OF DONATION")
    y -= 7 * mm
    pt_norm = payment_type.strip().upper().replace(" ", "_")
    pay_options = [
        ("CHEQUE", "CHEQUE"),
        ("EFT", "EFT"),
        ("CASH", "CASH"),
        ("IN_KIND", "IN KIND"),
    ]
    col_step = field_w / 4
    for idx, (code, label) in enumerate(pay_options):
        _draw_checkbox(c, left + idx * col_step, y, 4.2 * mm, label, pt_norm == code)

    # ------------------------------------------------------------------
    # DONATION PURPOSE checkboxes
    # ------------------------------------------------------------------
    y -= 10 * mm
    c.setFillColor(GREEN)
    c.setFont("Helvetica-Bold", 9.5)
    c.drawString(left, y, "DONATION PURPOSE")
    y -= 7 * mm
    dp_norm = donation_purpose.strip().upper().replace(" ", "_")
    purposes = [
        ("RELIEF", "RELIEF"),
        ("FEEDING", "FEEDING"),
        ("FEES_FOR_ORPHANS", "FEES FOR ORPHANS"),
        ("FOOD_HAMPERS", "FOOD HAMPERS"),
        ("ZAKAT", "ZAKAT"),
        ("LILLAH", "LILLAH"),
        ("SADAQA", "SADAQA"),
        ("OTHER", "OTHER"),
    ]
    for idx, (code, label) in enumerate(purposes):
        row_i = idx // 4
        col_i = idx % 4
        _draw_checkbox(
            c,
            left + col_i * col_step,
            y - row_i * 7.5 * mm,
            4.2 * mm,
            label,
            dp_norm == code,
        )
    y -= 16 * mm

    # ------------------------------------------------------------------
    # Confirmation Text
    # ------------------------------------------------------------------
    c.setFillColor(colors.HexColor("#F0F7F3"))
    c.setStrokeColor(GREEN)
    c.setLineWidth(0.75)
    box_h = 18 * mm
    c.roundRect(left, y - box_h, field_w, box_h, 4, stroke=1, fill=1)

    confirm_text = (
        "I confirm that the above was received by Usmania Islamic Centre, and will be used "
        "exclusively for the objects of conducting public benefits activities as defined in "
        "Part 11 of the Ninth Schedule of the Income Tax Act."
    )
    c.setFillColor(DARK)
    c.setFont("Helvetica", 9)
    lines = _wrap_text(c, confirm_text, "Helvetica", 9, field_w - 10 * mm)
    ty = y - 6.5 * mm
    for ln in lines:
        c.drawString(left + 5 * mm, ty, ln)
        ty -= 4.5 * mm
    y -= box_h + 10 * mm

    # ------------------------------------------------------------------
    # Authorized Signature Section
    # ------------------------------------------------------------------
    c.setFillColor(BLUE)
    c.setFont("Helvetica-Bold", 9)
    c.drawString(left, y, "NAME:")
    c.setStrokeColor(DARK)
    c.setLineWidth(0.7)
    c.line(left + 16 * mm, y - 1, left + 82 * mm, y - 1)
    if authorized_name:
        c.setFillColor(DARK)
        c.setFont("Helvetica", 9.5)
        c.drawString(left + 18 * mm, y + 0.5, authorized_name)

    c.setFillColor(BLUE)
    c.setFont("Helvetica-Bold", 9)
    c.drawString(left + 92 * mm, y, "SIGNATURE:")
    c.line(left + 116 * mm, y - 1, right, y - 1)

    y -= 11 * mm
    c.setFillColor(BLUE)
    c.setFont("Helvetica-Bold", 9)
    c.drawString(left, y, "DATE OF ISSUE OF CERTIFICATE:")
    c.line(left + 58 * mm, y - 1, left + 110 * mm, y - 1)
    c.setFillColor(DARK)
    c.setFont("Helvetica", 9.5)
    c.drawString(left + 60 * mm, y + 0.5, issue_date_label)

    # ------------------------------------------------------------------
    # Additional Legal Text
    # ------------------------------------------------------------------
    y -= 11 * mm
    legal_text = (
        "This certificate is issued in terms of Section 18A of the income tax act of 1962. "
        "The donation received above will be used exclusively to enhance the objects of the "
        "Usmania Islamic Centre in carrying out PBOs approved in terms of section 18A."
    )
    c.setFillColor(MUTED)
    c.setFont("Helvetica", 8.2)
    legal_lines = _wrap_text(c, legal_text, "Helvetica", 8.2, field_w)
    for ln in legal_lines:
        c.drawString(left, y, ln)
        y -= 4.2 * mm

    # Important Notice Banner
    y -= 5 * mm
    c.setFillColor(BLUE)
    c.roundRect(left, y - 9 * mm, field_w, 9 * mm, 3, stroke=0, fill=1)
    c.setFillColor(colors.white)
    c.setFont("Helvetica-Bold", 9.5)
    c.drawCentredString(w / 2, y - 6 * mm, "ATTACH THIS CERTIFICATE TO YOUR INCOME TAX RETURN")

    # ------------------------------------------------------------------
    # Footer (Green & Blue) with exact South Africa contact details
    # ------------------------------------------------------------------
    footer_h = 26 * mm
    c.setFillColor(GREEN)
    c.rect(0, 0, w, footer_h, stroke=0, fill=1)
    c.setFillColor(BLUE)
    c.rect(0, footer_h, w, 2.2 * mm, stroke=0, fill=1)

    c.setFillColor(colors.white)
    c.setFont("Helvetica-Bold", 8.5)
    c.drawCentredString(
        w / 2,
        18.5 * mm,
        "P.O. Box: 36 Crown Mines 2025  |  PBO Number: 930068974",
    )
    c.setFont("Helvetica", 8.2)
    c.drawCentredString(
        w / 2,
        13 * mm,
        "Email: usmaniaihb@gmail.com  |  Phone: +27 11 681 6923  |  Mobile: +27 78 639 3356",
    )
    c.setFont("Helvetica", 8)
    c.setFillColor(colors.HexColor("#E5CB89"))
    c.drawCentredString(
        w / 2,
        7.5 * mm,
        "Address: Plot No.45 Road No.9 Homestead Apple Orchard De'Deur 1876 South Africa",
    )

    c.showPage()
    c.save()
    return buf.getvalue()
