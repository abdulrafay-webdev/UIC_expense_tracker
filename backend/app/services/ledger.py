"""Financial ledger service: single source of truth for balances and atomic IDs."""
from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import Optional

from sqlalchemy import case, func
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from app.models.entities import (
    LedgerDirection,
    LedgerEntry,
    LedgerEntryType,
    PaymentMethod,
    ReferenceCounter,
)

ZERO = Decimal("0.00")


def to_money(value: Decimal | int | float | str | None) -> Decimal:
    if value is None:
        return ZERO
    return Decimal(str(value)).quantize(Decimal("0.01"))


def format_money(value: Decimal | int | None) -> str:
    return f"{to_money(value):.2f}"


def next_reference_code(session: Session, prefix: str, target_date: date | None = None) -> str:
    """Generate a unique, sequential human-readable transaction ID inside current DB tx."""
    year = (target_date or date.today()).year
    stmt = select(ReferenceCounter).where(
        ReferenceCounter.prefix == prefix,
        ReferenceCounter.year == year,
    )
    # Use row-level locking on PostgreSQL to guarantee uniqueness under concurrency
    dialect_name = session.get_bind().dialect.name
    if dialect_name != "sqlite":
        stmt = stmt.with_for_update()

    counter = session.exec(stmt).first()
    if not counter:
        counter = ReferenceCounter(prefix=prefix, year=year, last_value=0)
        try:
            with session.begin_nested():
                session.add(counter)
                session.flush()
        except IntegrityError:
            # Another concurrent tx inserted the counter row first
            counter = session.exec(stmt).first()
            if counter is None:
                raise

    counter.last_value += 1
    session.add(counter)
    session.flush()
    return f"{prefix}-{year}-{counter.last_value:04d}"


def compute_account_breakdown(
    session: Session,
    up_to_date: Optional[date] = None,
) -> dict[str, Decimal]:
    """Compute exact Cash & Bank balances solely from posted ledger_entries.

    Cash Balance = Opening Cash + Cash Income - Cash Expenses + Cash Adjustments
    Bank Balance = Opening Bank + Bank Income - Bank Expenses + Bank Adjustments
    (Reversals are included in Adjustments/Net Reversals so net income/expense stays exact!)
    """
    signed_expr = case(
        (LedgerEntry.direction == LedgerDirection.CREDIT.value, LedgerEntry.amount),
        else_=-LedgerEntry.amount,
    )

    stmt = select(
        LedgerEntry.account,
        LedgerEntry.entry_type,
        func.coalesce(func.sum(signed_expr), 0),
    )
    if up_to_date is not None:
        stmt = stmt.where(LedgerEntry.effective_date <= up_to_date)
    stmt = stmt.group_by(LedgerEntry.account, LedgerEntry.entry_type)

    rows = session.exec(stmt).all()

    data: dict[str, Decimal] = {
        "opening_cash": ZERO,
        "opening_bank": ZERO,
        "cash_income": ZERO,
        "bank_income": ZERO,
        "cash_expenses": ZERO,
        "bank_expenses": ZERO,
        "cash_adjustments": ZERO,
        "bank_adjustments": ZERO,
        "cash_reversals": ZERO,
        "bank_reversals": ZERO,
    }

    for account, entry_type, net_val in rows:
        val = to_money(net_val)
        acct_key = "cash" if account == PaymentMethod.CASH.value else "bank"

        if entry_type == LedgerEntryType.OPENING_BALANCE.value:
            data[f"opening_{acct_key}"] += val
        elif entry_type == LedgerEntryType.INCOME.value:
            data[f"{acct_key}_income"] += val
        elif entry_type == LedgerEntryType.EXPENSE.value:
            # Expenses are DEBIT entries, so net_val is negative; store positive magnitude
            data[f"{acct_key}_expenses"] += -val
        elif entry_type == LedgerEntryType.ADJUSTMENT.value:
            data[f"{acct_key}_adjustments"] += val
        elif entry_type == LedgerEntryType.REVERSAL.value:
            data[f"{acct_key}_reversals"] += val

    data["cash_balance"] = (
        data["opening_cash"]
        + data["cash_income"]
        - data["cash_expenses"]
        + data["cash_adjustments"]
        + data["cash_reversals"]
    )
    data["bank_balance"] = (
        data["opening_bank"]
        + data["bank_income"]
        - data["bank_expenses"]
        + data["bank_adjustments"]
        + data["bank_reversals"]
    )
    data["total_opening_balance"] = data["opening_cash"] + data["opening_bank"]
    data["total_available_balance"] = data["cash_balance"] + data["bank_balance"]
    data["net_adjustments_cash"] = data["cash_adjustments"] + data["cash_reversals"]
    data["net_adjustments_bank"] = data["bank_adjustments"] + data["bank_reversals"]
    return data
