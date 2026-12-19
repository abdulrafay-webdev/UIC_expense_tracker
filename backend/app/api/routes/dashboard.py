"""Super Admin Dashboard endpoints."""
from __future__ import annotations

from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlmodel import Session

from app.core.deps import require_super_admin
from app.db.session import get_session
from app.models.entities import User
from app.services.reports import (
    compute_category_breakdown,
    compute_dashboard_summary,
    compute_monthly_series,
    resolve_date_range,
)

router = APIRouter(prefix="/admin/dashboard", tags=["Dashboard"])


@router.get("/summary")
def dashboard_summary(
    preset: Optional[str] = Query(
        default="current_month",
        pattern=r"^(current_month|previous_month|last_3_months|last_6_months|current_year|custom)$",
    ),
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    _admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> dict:
    s_date, e_date = resolve_date_range(preset, start_date, end_date)
    return compute_dashboard_summary(session, s_date, e_date)


@router.get("/monthly")
def dashboard_monthly(
    preset: Optional[str] = Query(
        default="last_6_months",
        pattern=r"^(current_month|previous_month|last_3_months|last_6_months|current_year|custom)$",
    ),
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    _admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> dict:
    s_date, e_date = resolve_date_range(preset, start_date, end_date)
    series = compute_monthly_series(session, s_date, e_date)
    return {
        "start_date": s_date.isoformat(),
        "end_date": e_date.isoformat(),
        "series": series,
    }


@router.get("/category-breakdown")
def dashboard_category_breakdown(
    preset: Optional[str] = Query(
        default="current_month",
        pattern=r"^(current_month|previous_month|last_3_months|last_6_months|current_year|custom)$",
    ),
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    _admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> dict:
    s_date, e_date = resolve_date_range(preset, start_date, end_date)
    return compute_category_breakdown(session, s_date, e_date)
