"""Unified Transaction History / Ledger routes (Super Admin only)."""
from __future__ import annotations

import math
from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func
from sqlmodel import Session, select

from app.core.deps import require_super_admin
from app.db.session import get_session
from app.models.entities import (
    ExpenseTransaction,
    IncomeTransaction,
    LedgerDirection,
    LedgerEntry,
    LedgerEntryType,
    PaymentMethod,
    ReceiptFile,
    TransactionStatus,
    User,
)
from app.schemas.api import LedgerTransactionResponse, PaginatedResponse
from app.services.ledger import compute_account_breakdown, format_money

router = APIRouter(prefix="/admin/transactions", tags=["Transactions"])


@router.get("", response_model=PaginatedResponse)
def list_transactions(
    search: Optional[str] = Query(default=None, max_length=120),
    entry_type: Optional[LedgerEntryType] = None,
    account: Optional[PaymentMethod] = None,
    category: Optional[str] = Query(default=None, max_length=60),
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    sort: str = Query(default="newest", pattern=r"^(newest|oldest)$"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> PaginatedResponse:
    stmt = select(LedgerEntry)
    if entry_type:
        stmt = stmt.where(LedgerEntry.entry_type == entry_type.value)
    if account:
        stmt = stmt.where(LedgerEntry.account == account.value)
    if category and category.strip():
        stmt = stmt.where(func.lower(func.coalesce(LedgerEntry.category, "")).like(f"%{category.strip().lower()}%"))
    if start_date:
        stmt = stmt.where(LedgerEntry.effective_date >= start_date)
    if end_date:
        stmt = stmt.where(LedgerEntry.effective_date <= end_date)
    if search and search.strip():
        pat = f"%{search.strip().lower()}%"
        stmt = stmt.where(
            (func.lower(LedgerEntry.reference_code).like(pat))
            | (func.lower(func.coalesce(LedgerEntry.counterparty, "")).like(pat))
            | (func.lower(func.coalesce(LedgerEntry.description, "")).like(pat))
        )

    order_clauses = (
        (LedgerEntry.effective_date.desc(), LedgerEntry.created_at.desc())
        if sort == "newest"
        else (LedgerEntry.effective_date.asc(), LedgerEntry.created_at.asc())
    )
    all_rows = session.exec(stmt.order_by(*order_clauses)).all()
    total = len(all_rows)
    total_pages = max(1, math.ceil(total / page_size))
    page_rows = all_rows[(page - 1) * page_size : page * page_size]

    u_ids = {r.created_by_id for r in page_rows}
    exp_ids = {r.expense_transaction_id for r in page_rows if r.expense_transaction_id}
    inc_ids = {r.income_transaction_id for r in page_rows if r.income_transaction_id}

    user_map = (
        {u.id: u.full_name for u in session.exec(select(User).where(User.id.in_(u_ids))).all()}
        if u_ids
        else {}
    )
    receipt_exp_ids = (
        {
            rf.expense_transaction_id
            for rf in session.exec(
                select(ReceiptFile).where(ReceiptFile.expense_transaction_id.in_(exp_ids))
            ).all()
            if rf.expense_transaction_id
        }
        if exp_ids
        else set()
    )
    exp_status_map = (
        {
            e.id: e.status
            for e in session.exec(
                select(ExpenseTransaction).where(ExpenseTransaction.id.in_(exp_ids))
            ).all()
        }
        if exp_ids
        else {}
    )
    inc_status_map = (
        {
            i.id: i.status
            for i in session.exec(
                select(IncomeTransaction).where(IncomeTransaction.id.in_(inc_ids))
            ).all()
        }
        if inc_ids
        else {}
    )

    items = []
    for r in page_rows:
        signed = r.amount if r.direction == LedgerDirection.CREDIT.value else -r.amount
        if r.entry_type == LedgerEntryType.REVERSAL.value:
            tx_status = TransactionStatus.POSTED.value
        elif r.expense_transaction_id:
            tx_status = exp_status_map.get(r.expense_transaction_id, TransactionStatus.POSTED.value)
        elif r.income_transaction_id:
            tx_status = inc_status_map.get(r.income_transaction_id, TransactionStatus.POSTED.value)
        else:
            tx_status = TransactionStatus.POSTED.value

        items.append(
            LedgerTransactionResponse(
                id=r.id,
                reference_code=r.reference_code,
                entry_type=r.entry_type,
                account=r.account,
                direction=r.direction,
                amount=format_money(r.amount),
                signed_amount=format_money(signed),
                effective_date=r.effective_date,
                counterparty=r.counterparty,
                category=r.category,
                description=r.description,
                has_receipt=r.expense_transaction_id in receipt_exp_ids,
                expense_transaction_id=r.expense_transaction_id,
                income_transaction_id=r.income_transaction_id,
                status=tx_status,
                created_by_name=user_map.get(r.created_by_id, "Unknown"),
                created_at=r.created_at,
            )
        )

    return PaginatedResponse(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@router.get("/ledger-summary")
def ledger_summary(
    _admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> dict:
    b = compute_account_breakdown(session)
    return {k: format_money(v) for k, v in b.items()}


@router.get("/{entry_id}", response_model=LedgerTransactionResponse)
def get_transaction_detail(
    entry_id: str,
    _admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> LedgerTransactionResponse:
    r = session.get(LedgerEntry, entry_id)
    if not r:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Transaction not found.")
    user = session.get(User, r.created_by_id)
    has_receipt = False
    if r.expense_transaction_id:
        has_receipt = (
            session.exec(
                select(ReceiptFile).where(
                    ReceiptFile.expense_transaction_id == r.expense_transaction_id
                )
            ).first()
            is not None
        )
    signed = r.amount if r.direction == LedgerDirection.CREDIT.value else -r.amount
    return LedgerTransactionResponse(
        id=r.id,
        reference_code=r.reference_code,
        entry_type=r.entry_type,
        account=r.account,
        direction=r.direction,
        amount=format_money(r.amount),
        signed_amount=format_money(signed),
        effective_date=r.effective_date,
        counterparty=r.counterparty,
        category=r.category,
        description=r.description,
        has_receipt=has_receipt,
        expense_transaction_id=r.expense_transaction_id,
        income_transaction_id=r.income_transaction_id,
        status=TransactionStatus.POSTED.value,
        created_by_name=user.full_name if user else "Unknown",
        created_at=r.created_at,
    )
