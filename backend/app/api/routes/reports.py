"""Monthly, Yearly, Custom Reports & CSV/XLSX/PDF Exports (Super Admin only)."""
from __future__ import annotations

import calendar
from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlmodel import Session, select

from app.core.deps import require_super_admin
from app.db.session import get_session
from app.models.entities import ExpenseCategory, PaymentMethod, Person, User
from app.services.exports import generate_csv_report, generate_pdf_report, generate_xlsx_report
from app.services.reports import build_financial_report

router = APIRouter(prefix="/admin/reports", tags=["Reports"])


def _month_range(year: int, month: int) -> tuple[date, date]:
    last_day = calendar.monthrange(year, month)[1]
    return date(year, month, 1), date(year, month, last_day)


@router.get("/monthly")
def monthly_report(
    year: int = Query(default_factory=lambda: date.today().year, ge=2000, le=2100),
    month: int = Query(default_factory=lambda: date.today().month, ge=1, le=12),
    category: Optional[ExpenseCategory] = None,
    payment_method: Optional[PaymentMethod] = None,
    _admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> dict:
    start_date, end_date = _month_range(year, month)
    title = f"Monthly Financial Report - {calendar.month_name[month]} {year}"
    return build_financial_report(
        session,
        start_date=start_date,
        end_date=end_date,
        category=category.value if category else None,
        payment_method=payment_method.value if payment_method else None,
        report_title=title,
    )


@router.get("/yearly")
def yearly_report(
    year: int = Query(default_factory=lambda: date.today().year, ge=2000, le=2100),
    category: Optional[ExpenseCategory] = None,
    payment_method: Optional[PaymentMethod] = None,
    _admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> dict:
    start_date, end_date = date(year, 1, 1), date(year, 12, 31)
    return build_financial_report(
        session,
        start_date=start_date,
        end_date=end_date,
        category=category.value if category else None,
        payment_method=payment_method.value if payment_method else None,
        report_title=f"Yearly Financial Report - {year}",
    )


@router.get("/custom")
def custom_report(
    start_date: date,
    end_date: date,
    category: Optional[ExpenseCategory] = None,
    payment_method: Optional[PaymentMethod] = None,
    _admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> dict:
    if end_date < start_date:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="End date must be on or after start date.",
        )
    return build_financial_report(
        session,
        start_date=start_date,
        end_date=end_date,
        category=category.value if category else None,
        payment_method=payment_method.value if payment_method else None,
        report_title=f"Custom Financial Report ({start_date} to {end_date})",
    )


@router.get("/export")
def export_report(
    export_format: str = Query(..., alias="format", pattern=r"^(csv|xlsx|pdf)$"),
    mode: str = Query(default="monthly", pattern=r"^(monthly|yearly|custom)$"),
    year: int = Query(default_factory=lambda: date.today().year, ge=2000, le=2100),
    month: int = Query(default_factory=lambda: date.today().month, ge=1, le=12),
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    category: Optional[ExpenseCategory] = None,
    payment_method: Optional[PaymentMethod] = None,
    _admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> Response:
    if mode == "monthly":
        s_date, e_date = _month_range(year, month)
        title = f"Monthly Financial Report - {calendar.month_name[month]} {year}"
        slug = f"uic-report-{year}-{month:02d}"
    elif mode == "yearly":
        s_date, e_date = date(year, 1, 1), date(year, 12, 31)
        title = f"Yearly Financial Report - {year}"
        slug = f"uic-report-{year}"
    else:
        if not start_date or not end_date:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="start_date and end_date are required for custom exports.",
            )
        if end_date < start_date:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="End date must be on or after start date.",
            )
        s_date, e_date = start_date, end_date
        title = f"Custom Financial Report ({s_date} to {e_date})"
        slug = f"uic-report-{s_date}-to-{e_date}"

    report = build_financial_report(
        session,
        start_date=s_date,
        end_date=e_date,
        category=category.value if category else None,
        payment_method=payment_method.value if payment_method else None,
        report_title=title,
    )
    persons = session.exec(select(Person)).all()
    person_names = {p.id: p.full_name for p in persons}

    if export_format == "csv":
        data = generate_csv_report(report, person_names)
        media_type = "text/csv; charset=utf-8"
        filename = f"{slug}.csv"
    elif export_format == "xlsx":
        data = generate_xlsx_report(report, person_names)
        media_type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        filename = f"{slug}.xlsx"
    else:
        data = generate_pdf_report(report, person_names)
        media_type = "application/pdf"
        filename = f"{slug}.pdf"

    return Response(
        content=data,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
