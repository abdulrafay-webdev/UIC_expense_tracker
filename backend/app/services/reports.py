"""Reporting & analytics computation from actual ledger and transaction records."""
from __future__ import annotations

import calendar
from datetime import date, timedelta
from decimal import Decimal
from typing import Optional

from sqlalchemy import func
from sqlmodel import Session, select

from app.models.entities import (
    ExpenseCategory,
    ExpenseTransaction,
    IncomeTransaction,
    LedgerEntry,
    LedgerEntryType,
    LoanLiability,
    PaymentMethod,
    TransactionStatus,
)
from app.services.ledger import ZERO, compute_account_breakdown, format_money, to_money

ALL_CATEGORIES = [c.value for c in ExpenseCategory]


def _month_bounds(year: int, month: int) -> tuple[date, date]:
    last_day = calendar.monthrange(year, month)[1]
    return date(year, month, 1), date(year, month, last_day)


def _prev_month(year: int, month: int) -> tuple[int, int]:
    if month == 1:
        return year - 1, 12
    return year, month - 1


def _add_months(year: int, month: int, delta: int) -> tuple[int, int]:
    total = year * 12 + (month - 1) + delta
    return total // 12, (total % 12) + 1


def resolve_date_range(
    preset: Optional[str],
    start_date: Optional[date],
    end_date: Optional[date],
) -> tuple[date, date]:
    today = date.today()
    if preset == "current_month":
        return _month_bounds(today.year, today.month)
    if preset == "previous_month":
        py, pm = _prev_month(today.year, today.month)
        return _month_bounds(py, pm)
    if preset == "last_3_months":
        sy, sm = _add_months(today.year, today.month, -2)
        start, _ = _month_bounds(sy, sm)
        _, end = _month_bounds(today.year, today.month)
        return start, end
    if preset == "last_6_months":
        sy, sm = _add_months(today.year, today.month, -5)
        start, _ = _month_bounds(sy, sm)
        _, end = _month_bounds(today.year, today.month)
        return start, end
    if preset == "current_year":
        return date(today.year, 1, 1), date(today.year, 12, 31)
    if start_date and end_date:
        return start_date, end_date
    return _month_bounds(today.year, today.month)


def compute_category_breakdown(
    session: Session,
    start_date: date,
    end_date: date,
    payment_method: Optional[str] = None,
) -> dict:
    stmt = select(
        ExpenseTransaction.category,
        func.coalesce(func.sum(ExpenseTransaction.amount), 0),
        func.count(ExpenseTransaction.id),
    ).where(
        ExpenseTransaction.status == TransactionStatus.POSTED.value,
        ExpenseTransaction.expense_date >= start_date,
        ExpenseTransaction.expense_date <= end_date,
    )
    if payment_method:
        stmt = stmt.where(ExpenseTransaction.payment_method == payment_method)
    stmt = stmt.group_by(ExpenseTransaction.category)

    rows = session.exec(stmt).all()
    totals = {cat: ZERO for cat in ALL_CATEGORIES}
    counts = {cat: 0 for cat in ALL_CATEGORIES}
    grand_total = ZERO

    for cat, amt, cnt in rows:
        dec_amt = to_money(amt)
        totals[cat] = dec_amt
        counts[cat] = int(cnt)
        grand_total += dec_amt

    items = []
    for cat in ALL_CATEGORIES:
        amt = totals[cat]
        pct = float((amt / grand_total * Decimal("100")).quantize(Decimal("0.01"))) if grand_total > ZERO else 0.0
        items.append(
            {
                "category": cat,
                "label": cat.replace("_", " ").title(),
                "amount": format_money(amt),
                "percentage": pct,
                "count": counts[cat],
            }
        )

    return {
        "start_date": start_date.isoformat(),
        "end_date": end_date.isoformat(),
        "total_expenses": format_money(grand_total),
        "categories": items,
    }


def compute_period_income(
    session: Session,
    start_date: date,
    end_date: date,
    payment_method: Optional[str] = None,
) -> dict:
    base_stmt = select(IncomeTransaction).where(
        IncomeTransaction.status == TransactionStatus.POSTED.value,
        IncomeTransaction.transaction_date >= start_date,
        IncomeTransaction.transaction_date <= end_date,
    )
    if payment_method:
        base_stmt = base_stmt.where(IncomeTransaction.payment_method == payment_method)

    records = session.exec(base_stmt).all()
    total = ZERO
    cash = ZERO
    bank = ZERO
    contributors: set[str] = set()

    for r in records:
        amt = to_money(r.amount)
        total += amt
        if r.payment_method == PaymentMethod.CASH.value:
            cash += amt
        else:
            bank += amt
        contributors.add(r.person_id)

    return {
        "total_income": total,
        "cash_income": cash,
        "bank_income": bank,
        "contributor_count": len(contributors),
        "transaction_count": len(records),
    }


def compute_period_expenses_total(
    session: Session,
    start_date: date,
    end_date: date,
    category: Optional[str] = None,
    payment_method: Optional[str] = None,
) -> dict:
    stmt = select(ExpenseTransaction).where(
        ExpenseTransaction.status == TransactionStatus.POSTED.value,
        ExpenseTransaction.expense_date >= start_date,
        ExpenseTransaction.expense_date <= end_date,
    )
    if category:
        stmt = stmt.where(ExpenseTransaction.category == category)
    if payment_method:
        stmt = stmt.where(ExpenseTransaction.payment_method == payment_method)

    records = session.exec(stmt).all()
    total = ZERO
    cash = ZERO
    bank = ZERO
    by_cat = {c: ZERO for c in ALL_CATEGORIES}

    for r in records:
        amt = to_money(r.amount)
        total += amt
        if r.payment_method == PaymentMethod.CASH.value:
            cash += amt
        else:
            bank += amt
        by_cat[r.category] = by_cat.get(r.category, ZERO) + amt

    return {
        "total_expenses": total,
        "cash_expenses": cash,
        "bank_expenses": bank,
        "transaction_count": len(records),
        "by_category": by_cat,
    }


def compute_dashboard_summary(
    session: Session,
    start_date: date,
    end_date: date,
) -> dict:
    all_time = compute_account_breakdown(session)
    # Period income & expenses (excluding opening balance!)
    period_inc = compute_period_income(session, start_date, end_date)
    period_exp = compute_period_expenses_total(session, start_date, end_date)
    categories = compute_category_breakdown(session, start_date, end_date)

    # All-time posted income & expenses (strictly excluding OPENING_BALANCE)
    all_time_inc = to_money(
        session.exec(
            select(func.coalesce(func.sum(IncomeTransaction.amount), 0)).where(
                IncomeTransaction.status == TransactionStatus.POSTED.value
            )
        ).one()
    )
    all_time_exp = to_money(
        session.exec(
            select(func.coalesce(func.sum(ExpenseTransaction.amount), 0)).where(
                ExpenseTransaction.status == TransactionStatus.POSTED.value
            )
        ).one()
    )

    # Previous equal-length period comparison (or previous month for single-month ranges)
    is_single_month = (
        start_date.day == 1
        and end_date == _month_bounds(start_date.year, start_date.month)[1]
    )
    if is_single_month:
        py, pm = _prev_month(start_date.year, start_date.month)
        prev_start, prev_end = _month_bounds(py, pm)
    else:
        span_days = (end_date - start_date).days + 1
        prev_end = start_date - timedelta(days=1)
        prev_start = prev_end - timedelta(days=span_days - 1)

    prev_inc = compute_period_income(session, prev_start, prev_end)
    prev_exp = compute_period_expenses_total(session, prev_start, prev_end)

    def _pct_change(curr: Decimal, prev: Decimal) -> Optional[float]:
        if prev == ZERO:
            return None if curr == ZERO else 100.0
        return float(((curr - prev) / prev * Decimal("100")).quantize(Decimal("0.01")))

    opening_initialized = (
        session.exec(
            select(func.count(LedgerEntry.id)).where(
                LedgerEntry.entry_type == LedgerEntryType.OPENING_BALANCE.value
            )
        ).one()
        > 0
    )

    period_remaining = period_inc["total_income"] - period_exp["total_expenses"]

    all_loans = session.exec(select(LoanLiability)).all()
    remaining_loans = ZERO
    remaining_liabilities = ZERO
    for l in all_loans:
        rem = max(ZERO, to_money(l.amount) - to_money(l.paid_amount))
        if l.entry_type == "LIABILITY":
            remaining_liabilities += rem
        else:
            remaining_loans += rem

    return {
        "period": {
            "start_date": start_date.isoformat(),
            "end_date": end_date.isoformat(),
            "previous_start_date": prev_start.isoformat(),
            "previous_end_date": prev_end.isoformat(),
        },
        "opening_initialized": opening_initialized,
        "opening_cash_balance": format_money(all_time["opening_cash"]),
        "opening_bank_balance": format_money(all_time["opening_bank"]),
        "total_opening_balance": format_money(all_time["total_opening_balance"]),
        "remaining_loans": format_money(remaining_loans),
        "remaining_liabilities": format_money(remaining_liabilities),
        "current_cash_balance": format_money(all_time["cash_balance"]),
        "current_bank_balance": format_money(all_time["bank_balance"]),
        "total_available_balance": format_money(all_time["total_available_balance"]),
        "total_income": format_money(all_time_inc),
        "total_expenses": format_money(all_time_exp),
        "period_income": format_money(period_inc["total_income"]),
        "period_cash_income": format_money(period_inc["cash_income"]),
        "period_bank_income": format_money(period_inc["bank_income"]),
        "period_expenses": format_money(period_exp["total_expenses"]),
        "period_cash_expenses": format_money(period_exp["cash_expenses"]),
        "period_bank_expenses": format_money(period_exp["bank_expenses"]),
        "period_remaining_balance": format_money(period_remaining),
        "previous_period_income": format_money(prev_inc["total_income"]),
        "previous_period_expenses": format_money(prev_exp["total_expenses"]),
        "income_change_pct": _pct_change(period_inc["total_income"], prev_inc["total_income"]),
        "expense_change_pct": _pct_change(period_exp["total_expenses"], prev_exp["total_expenses"]),
        "category_breakdown": categories["categories"],
    }


def compute_monthly_series(
    session: Session,
    start_date: date,
    end_date: date,
) -> list[dict]:
    """Generate month-by-month Income, Expense, and Net Trend series."""
    cur_y, cur_m = start_date.year, start_date.month
    end_y, end_m = end_date.year, end_date.month

    series = []
    # Cap at 36 months defensively
    steps = 0
    while (cur_y, cur_m) <= (end_y, end_m) and steps < 36:
        m_start, m_end = _month_bounds(cur_y, cur_m)
        eff_start = max(m_start, start_date)
        eff_end = min(m_end, end_date)
        inc = compute_period_income(session, eff_start, eff_end)
        exp = compute_period_expenses_total(session, eff_start, eff_end)
        closing = compute_account_breakdown(session, up_to_date=eff_end)
        series.append(
            {
                "month_key": f"{cur_y}-{cur_m:02d}",
                "label": f"{calendar.month_abbr[cur_m]} {cur_y}",
                "income": float(inc["total_income"]),
                "expenses": float(exp["total_expenses"]),
                "net": float(inc["total_income"] - exp["total_expenses"]),
                "closing_balance": float(closing["total_available_balance"]),
            }
        )
        cur_y, cur_m = _add_months(cur_y, cur_m, 1)
        steps += 1
    return series


def build_financial_report(
    session: Session,
    start_date: date,
    end_date: date,
    category: Optional[str] = None,
    payment_method: Optional[str] = None,
    report_title: str = "Financial Report",
) -> dict:
    """Build complete report for monthly, yearly, or custom date range."""
    day_before = start_date - timedelta(days=1)
    opening_pos = compute_account_breakdown(session, up_to_date=day_before)
    closing_pos = compute_account_breakdown(session, up_to_date=end_date)

    # Also capture opening balances initiated INSIDE this report window
    period_ob_cash = to_money(
        session.exec(
            select(func.coalesce(func.sum(LedgerEntry.amount), 0)).where(
                LedgerEntry.entry_type == LedgerEntryType.OPENING_BALANCE.value,
                LedgerEntry.account == PaymentMethod.CASH.value,
                LedgerEntry.effective_date >= start_date,
                LedgerEntry.effective_date <= end_date,
            )
        ).one()
    )
    period_ob_bank = to_money(
        session.exec(
            select(func.coalesce(func.sum(LedgerEntry.amount), 0)).where(
                LedgerEntry.entry_type == LedgerEntryType.OPENING_BALANCE.value,
                LedgerEntry.account == PaymentMethod.BANK.value,
                LedgerEntry.effective_date >= start_date,
                LedgerEntry.effective_date <= end_date,
            )
        ).one()
    )

    opening_cash_total = opening_pos["cash_balance"] + period_ob_cash
    opening_bank_total = opening_pos["bank_balance"] + period_ob_bank
    opening_total = opening_cash_total + opening_bank_total

    inc = compute_period_income(session, start_date, end_date, payment_method=payment_method)
    exp = compute_period_expenses_total(
        session, start_date, end_date, category=category, payment_method=payment_method
    )

    category_rows = []
    for cat in ALL_CATEGORIES:
        if category and cat != category:
            continue
        amt = exp["by_category"].get(cat, ZERO)
        pct = (
            float((amt / exp["total_expenses"] * Decimal("100")).quantize(Decimal("0.01")))
            if exp["total_expenses"] > ZERO
            else 0.0
        )
        category_rows.append(
            {
                "category": cat,
                "label": cat.replace("_", " ").title(),
                "amount": format_money(amt),
                "percentage": pct,
            }
        )

    # Adjustments within period
    adj_rows = session.exec(
        select(LedgerEntry).where(
            LedgerEntry.entry_type.in_(
                [LedgerEntryType.ADJUSTMENT.value, LedgerEntryType.REVERSAL.value]
            ),
            LedgerEntry.effective_date >= start_date,
            LedgerEntry.effective_date <= end_date,
        )
    ).all()
    period_adjustments = ZERO
    for row in adj_rows:
        if payment_method and row.account != payment_method:
            continue
        amt = to_money(row.amount)
        period_adjustments += amt if row.direction == "CREDIT" else -amt

    # Detailed transaction rows for exports
    exp_stmt = (
        select(ExpenseTransaction)
        .where(
            ExpenseTransaction.status == TransactionStatus.POSTED.value,
            ExpenseTransaction.expense_date >= start_date,
            ExpenseTransaction.expense_date <= end_date,
        )
        .order_by(ExpenseTransaction.expense_date.asc(), ExpenseTransaction.created_at.asc())
    )
    if category:
        exp_stmt = exp_stmt.where(ExpenseTransaction.category == category)
    if payment_method:
        exp_stmt = exp_stmt.where(ExpenseTransaction.payment_method == payment_method)
    expense_items = session.exec(exp_stmt).all()

    inc_stmt = (
        select(IncomeTransaction)
        .where(
            IncomeTransaction.status == TransactionStatus.POSTED.value,
            IncomeTransaction.transaction_date >= start_date,
            IncomeTransaction.transaction_date <= end_date,
        )
        .order_by(IncomeTransaction.transaction_date.asc(), IncomeTransaction.created_at.asc())
    )
    if payment_method:
        inc_stmt = inc_stmt.where(IncomeTransaction.payment_method == payment_method)
    income_items = session.exec(inc_stmt).all() if not category else []

    return {
        "title": report_title,
        "currency": "PKR",
        "start_date": start_date.isoformat(),
        "end_date": end_date.isoformat(),
        "filters": {
            "category": category,
            "payment_method": payment_method,
        },
        "summary": {
            "opening_balance": format_money(opening_total),
            "opening_cash_balance": format_money(opening_cash_total),
            "opening_bank_balance": format_money(opening_bank_total),
            "total_income": format_money(inc["total_income"]),
            "total_expenses": format_money(exp["total_expenses"]),
            "net_adjustments": format_money(period_adjustments),
            "net_change": format_money(inc["total_income"] - exp["total_expenses"]),
            "closing_balance": format_money(closing_pos["total_available_balance"]),
            "cash_closing_balance": format_money(closing_pos["cash_balance"]),
            "bank_closing_balance": format_money(closing_pos["bank_balance"]),
        },
        "income_report": {
            "total_income": format_money(inc["total_income"]),
            "cash_income": format_money(inc["cash_income"]),
            "bank_income": format_money(inc["bank_income"]),
            "contributor_count": inc["contributor_count"],
            "transaction_count": inc["transaction_count"],
        },
        "expense_report": {
            "total_expenses": format_money(exp["total_expenses"]),
            "cash_expenses": format_money(exp["cash_expenses"]),
            "bank_expenses": format_money(exp["bank_expenses"]),
            "transaction_count": exp["transaction_count"],
            "categories": category_rows,
        },
        "monthly_breakdown": compute_monthly_series(session, start_date, end_date),
        "income_transactions": [
            {
                "reference_code": r.reference_code,
                "date": r.transaction_date.isoformat(),
                "person_id": r.person_id,
                "amount": format_money(r.amount),
                "payment_method": r.payment_method,
                "description": r.description or "",
            }
            for r in income_items
        ],
        "expense_transactions": [
            {
                "reference_code": r.reference_code,
                "date": r.expense_date.isoformat(),
                "category": f"Other ({r.other_category_name})"
                if r.category == ExpenseCategory.OTHER.value and r.other_category_name
                else r.category.title(),
                "vendor_name": r.vendor_name or "",
                "amount": format_money(r.amount),
                "payment_method": r.payment_method,
                "description": r.description or "",
            }
            for r in expense_items
        ],
    }
