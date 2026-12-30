"""Expense Management routes.

- POST /expenses: Both SUPER_ADMIN and EXPENSE_OPERATOR.
  * For EXPENSE_OPERATOR, returns ONLY a minimal confirmation (zero financial data).
- GET /expenses, GET /expenses/{id}, POST /expenses/{id}/reverse: SUPER_ADMIN ONLY.
"""
from __future__ import annotations

import math
from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from app.core.deps import require_expense_submitter, require_super_admin
from app.core.rate_limit import get_client_ip
from app.db.session import get_session
from app.models.entities import (
    ExpenseCategory,
    ExpenseTransaction,
    FinancialAdjustment,
    LedgerDirection,
    LedgerEntry,
    LedgerEntryType,
    PaymentMethod,
    ReceiptFile,
    TransactionStatus,
    User,
    UserRole,
    utc_now,
)
from app.schemas.api import (
    ExpenseCreateRequest,
    ExpenseOperatorConfirmation,
    ExpenseResponse,
    PaginatedResponse,
    ReceiptResponse,
    ReversalRequest,
)
from app.services.audit import log_audit
from app.services.exports import generate_expenses_with_receipts_pdf
from app.services.ledger import format_money, next_reference_code

router = APIRouter(prefix="/expenses", tags=["Expenses"])


def _display_category(category: str, other_name: Optional[str]) -> str:
    if category == ExpenseCategory.OTHER.value and other_name:
        return f"Other ({other_name})"
    return category.replace("_", " ").title()


def _build_expense_response(
    session: Session,
    exp: ExpenseTransaction,
    user_map: dict[str, str] | None = None,
    receipts_map: dict[str, list[ReceiptFile]] | None = None,
) -> ExpenseResponse:
    u_name = (
        user_map.get(exp.created_by_id)
        if user_map is not None
        else (session.get(User, exp.created_by_id).full_name if session.get(User, exp.created_by_id) else "Unknown")
    )
    recs = (
        receipts_map.get(exp.id, [])
        if receipts_map is not None
        else session.exec(select(ReceiptFile).where(ReceiptFile.expense_transaction_id == exp.id)).all()
    )
    return ExpenseResponse(
        id=exp.id,
        reference_code=exp.reference_code,
        category=exp.category,
        other_category_name=exp.other_category_name,
        display_category=_display_category(exp.category, exp.other_category_name),
        amount=format_money(exp.amount),
        payment_method=exp.payment_method,
        expense_date=exp.expense_date,
        description=exp.description,
        vendor_name=exp.vendor_name,
        status=exp.status,
        reversal_reason=exp.reversal_reason,
        has_receipt=len(recs) > 0,
        receipts=[
            ReceiptResponse(
                id=r.id,
                expense_transaction_id=r.expense_transaction_id,
                imagekit_file_id=r.imagekit_file_id,
                image_url=r.image_url,
                original_filename=r.original_filename,
                mime_type=r.mime_type,
                size_bytes=r.size_bytes,
                uploaded_at=r.uploaded_at,
            )
            for r in recs
        ],
        created_by_id=exp.created_by_id,
        created_by_name=u_name or "Unknown",
        created_at=exp.created_at,
    )


@router.post("", status_code=status.HTTP_201_CREATED)
def create_expense(
    payload: ExpenseCreateRequest,
    request: Request,
    current_user: User = Depends(require_expense_submitter),
    session: Session = Depends(get_session),
) -> ExpenseOperatorConfirmation | ExpenseResponse:
    if payload.idempotency_key:
        existing = session.exec(
            select(ExpenseTransaction).where(
                ExpenseTransaction.idempotency_key == payload.idempotency_key
            )
        ).first()
        if existing:
            if current_user.role == UserRole.EXPENSE_OPERATOR.value:
                return ExpenseOperatorConfirmation(
                    reference_code=existing.reference_code,
                    status=existing.status,
                    message="Expense submitted successfully.",
                )
            return _build_expense_response(session, existing)

    # Validate uploaded receipt files belong to the uploader and aren't already attached
    receipt_rows: list[ReceiptFile] = []
    if payload.receipt_ids:
        for rid in payload.receipt_ids:
            rec = session.get(ReceiptFile, rid)
            if not rec:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="One or more uploaded receipt files could not be found.",
                )
            if rec.expense_transaction_id is not None:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Receipt file is already attached to another expense.",
                )
            if (
                current_user.role != UserRole.SUPER_ADMIN.value
                and rec.uploaded_by_id != current_user.id
            ):
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="You are not authorized to attach this receipt file.",
                )
            receipt_rows.append(rec)

    ref_code = (
        payload.reference_code.strip()
        if payload.reference_code and payload.reference_code.strip()
        else next_reference_code(session, "EXP", payload.expense_date)
    )
    disp_cat = _display_category(payload.category.value, payload.other_category_name)

    exp = ExpenseTransaction(
        reference_code=ref_code,
        category=payload.category.value,
        other_category_name=payload.other_category_name,
        amount=payload.amount,
        payment_method=payload.payment_method.value,
        expense_date=payload.expense_date,
        description=payload.description.strip() if payload.description else None,
        vendor_name=payload.vendor_name.strip() if payload.vendor_name else None,
        status=TransactionStatus.POSTED.value,
        idempotency_key=payload.idempotency_key,
        created_by_id=current_user.id,
        created_at=utc_now(),
    )
    session.add(exp)
    session.flush()

    for rec in receipt_rows:
        rec.expense_transaction_id = exp.id
        session.add(rec)

    session.add(
        LedgerEntry(
            reference_code=ref_code,
            entry_type=LedgerEntryType.EXPENSE.value,
            account=payload.payment_method.value,
            direction=LedgerDirection.DEBIT.value,
            amount=payload.amount,
            effective_date=payload.expense_date,
            counterparty=exp.vendor_name or disp_cat,
            category=disp_cat,
            description=exp.description or f"{disp_cat} expense",
            expense_transaction_id=exp.id,
            created_by_id=current_user.id,
            created_at=utc_now(),
        )
    )

    log_audit(
        session,
        action="EXPENSE_CREATED",
        user=current_user,
        resource_type="expense_transaction",
        resource_id=exp.id,
        related_reference_code=ref_code,
        details={
            "category": disp_cat,
            "amount": format_money(payload.amount),
            "payment_method": payload.payment_method.value,
            "receipt_count": len(receipt_rows),
        },
        ip_address=get_client_ip(request),
    )

    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Duplicate expense submission detected.",
        )

    session.refresh(exp)

    if current_user.role == UserRole.EXPENSE_OPERATOR.value:
        # STRICT: zero financial totals, balances, or other records in operator response
        return ExpenseOperatorConfirmation(
            reference_code=exp.reference_code,
            status=exp.status,
            message="Expense submitted successfully.",
        )

    return _build_expense_response(session, exp)


@router.get("", response_model=PaginatedResponse)
def list_expenses(
    search: Optional[str] = Query(default=None, max_length=120),
    category: Optional[ExpenseCategory] = None,
    payment_method: Optional[PaymentMethod] = None,
    status_filter: Optional[TransactionStatus] = Query(default=None, alias="status"),
    has_receipt: Optional[bool] = None,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> PaginatedResponse:
    stmt = select(ExpenseTransaction)
    if category:
        stmt = stmt.where(ExpenseTransaction.category == category.value)
    if payment_method:
        stmt = stmt.where(ExpenseTransaction.payment_method == payment_method.value)
    if status_filter:
        stmt = stmt.where(ExpenseTransaction.status == status_filter.value)
    if start_date:
        stmt = stmt.where(ExpenseTransaction.expense_date >= start_date)
    if end_date:
        stmt = stmt.where(ExpenseTransaction.expense_date <= end_date)
    if search and search.strip():
        pat = f"%{search.strip().lower()}%"
        stmt = stmt.where(
            (func.lower(ExpenseTransaction.reference_code).like(pat))
            | (func.lower(func.coalesce(ExpenseTransaction.description, "")).like(pat))
            | (func.lower(func.coalesce(ExpenseTransaction.vendor_name, "")).like(pat))
            | (func.lower(func.coalesce(ExpenseTransaction.other_category_name, "")).like(pat))
        )

    all_rows = session.exec(
        stmt.order_by(ExpenseTransaction.expense_date.desc(), ExpenseTransaction.created_at.desc())
    ).all()

    exp_ids = [r.id for r in all_rows]
    receipt_rows = (
        session.exec(
            select(ReceiptFile).where(ReceiptFile.expense_transaction_id.in_(exp_ids))
        ).all()
        if exp_ids
        else []
    )
    receipts_map: dict[str, list[ReceiptFile]] = {}
    for rec in receipt_rows:
        if rec.expense_transaction_id:
            receipts_map.setdefault(rec.expense_transaction_id, []).append(rec)

    if has_receipt is True:
        all_rows = [r for r in all_rows if r.id in receipts_map]
    elif has_receipt is False:
        all_rows = [r for r in all_rows if r.id not in receipts_map]

    total = len(all_rows)
    total_pages = max(1, math.ceil(total / page_size))
    start_idx = (page - 1) * page_size
    page_rows = all_rows[start_idx : start_idx + page_size]

    u_ids = {r.created_by_id for r in page_rows}
    user_map = (
        {u.id: u.full_name for u in session.exec(select(User).where(User.id.in_(u_ids))).all()}
        if u_ids
        else {}
    )

    return PaginatedResponse(
        items=[_build_expense_response(session, r, user_map, receipts_map) for r in page_rows],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@router.get("/export/pdf")
def export_expenses_pdf(
    search: Optional[str] = Query(default=None, max_length=120),
    category: Optional[ExpenseCategory] = None,
    payment_method: Optional[PaymentMethod] = None,
    has_receipt: Optional[bool] = None,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    _admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> Response:
    stmt = select(ExpenseTransaction)
    if category:
        stmt = stmt.where(ExpenseTransaction.category == category.value)
    if payment_method:
        stmt = stmt.where(ExpenseTransaction.payment_method == payment_method.value)
    if start_date:
        stmt = stmt.where(ExpenseTransaction.expense_date >= start_date)
    if end_date:
        stmt = stmt.where(ExpenseTransaction.expense_date <= end_date)
    if search and search.strip():
        pat = f"%{search.strip().lower()}%"
        stmt = stmt.where(
            (func.lower(ExpenseTransaction.reference_code).like(pat))
            | (func.lower(func.coalesce(ExpenseTransaction.description, "")).like(pat))
            | (func.lower(func.coalesce(ExpenseTransaction.vendor_name, "")).like(pat))
            | (func.lower(func.coalesce(ExpenseTransaction.other_category_name, "")).like(pat))
        )

    rows = session.exec(
        stmt.order_by(ExpenseTransaction.expense_date.desc(), ExpenseTransaction.created_at.desc())
    ).all()

    exp_ids = [r.id for r in rows]
    receipts_map: dict[str, list[ReceiptFile]] = {}
    if exp_ids:
        for rec in session.exec(
            select(ReceiptFile).where(ReceiptFile.expense_transaction_id.in_(exp_ids))
        ).all():
            if rec.expense_transaction_id:
                receipts_map.setdefault(rec.expense_transaction_id, []).append(rec)

    if has_receipt is True:
        rows = [r for r in rows if r.id in receipts_map]
    elif has_receipt is False:
        rows = [r for r in rows if r.id not in receipts_map]

    u_ids = {r.created_by_id for r in rows}
    user_map = (
        {u.id: u.full_name for u in session.exec(select(User).where(User.id.in_(u_ids))).all()}
        if u_ids
        else {}
    )

    payload = [
        {
            "reference_code": r.reference_code,
            "display_category": _display_category(r.category, r.other_category_name),
            "amount": format_money(r.amount),
            "payment_method": r.payment_method,
            "expense_date": r.expense_date.isoformat(),
            "vendor_name": r.vendor_name,
            "description": r.description,
            "status": r.status,
            "created_by_name": user_map.get(r.created_by_id, "Unknown"),
            "receipts": [
                {
                    "image_url": rf.image_url,
                    "original_filename": rf.original_filename,
                }
                for rf in receipts_map.get(r.id, [])
            ],
        }
        for r in rows
    ]

    pdf_bytes = generate_expenses_with_receipts_pdf(payload)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": 'attachment; filename="uic-expenses-with-receipts.pdf"'
        },
    )


@router.get("/{expense_id}", response_model=ExpenseResponse)
def get_expense_detail(
    expense_id: str,
    _admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> ExpenseResponse:
    exp = session.get(ExpenseTransaction, expense_id)
    if not exp:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Expense transaction not found.")
    return _build_expense_response(session, exp)


@router.patch("/{expense_id}", response_model=ExpenseResponse)
def update_expense(
    expense_id: str,
    payload: ExpenseCreateRequest,
    request: Request,
    admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> ExpenseResponse:
    exp = session.get(ExpenseTransaction, expense_id)
    if not exp:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Expense transaction not found.")

    disp_cat = _display_category(payload.category.value, payload.other_category_name)
    if payload.reference_code and payload.reference_code.strip():
        exp.reference_code = payload.reference_code.strip()
    exp.category = payload.category.value
    exp.other_category_name = payload.other_category_name
    exp.amount = payload.amount
    exp.payment_method = payload.payment_method.value
    exp.expense_date = payload.expense_date
    exp.description = payload.description.strip() if payload.description else None
    exp.vendor_name = payload.vendor_name.strip() if payload.vendor_name else None
    session.add(exp)

    ledger = session.exec(
        select(LedgerEntry).where(
            LedgerEntry.expense_transaction_id == exp.id,
            LedgerEntry.entry_type == LedgerEntryType.EXPENSE.value,
        )
    ).first()
    if ledger:
        ledger.reference_code = exp.reference_code
        ledger.amount = payload.amount
        ledger.account = payload.payment_method.value
        ledger.effective_date = payload.expense_date
        ledger.category = disp_cat
        ledger.counterparty = exp.vendor_name or disp_cat
        ledger.description = exp.description or f"{disp_cat} expense"
        session.add(ledger)

    log_audit(
        session,
        action="EXPENSE_UPDATED",
        user=admin,
        resource_type="expense_transaction",
        resource_id=exp.id,
        related_reference_code=exp.reference_code,
        details={
            "category": disp_cat,
            "amount": format_money(payload.amount),
            "payment_method": payload.payment_method.value,
            "expense_date": payload.expense_date.isoformat(),
        },
        ip_address=get_client_ip(request),
    )
    session.commit()
    session.refresh(exp)
    return _build_expense_response(session, exp)


@router.post("/{expense_id}/reverse", response_model=ExpenseResponse)
def reverse_expense(
    expense_id: str,
    payload: ReversalRequest,
    request: Request,
    admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> ExpenseResponse:
    exp = session.get(ExpenseTransaction, expense_id)
    if not exp:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Expense transaction not found.")
    if exp.status == TransactionStatus.REVERSED.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Expense transaction has already been reversed.",
        )

    rev_date = payload.reversal_date or date.today()
    rev_code = next_reference_code(session, "REV", rev_date)
    reason = payload.reason.strip()

    exp.status = TransactionStatus.REVERSED.value
    exp.reversal_reason = reason
    exp.reversed_at = utc_now()
    exp.reversed_by_id = admin.id
    session.add(exp)

    adj = FinancialAdjustment(
        reference_code=rev_code,
        account=exp.payment_method,
        direction=LedgerDirection.CREDIT.value,
        amount=exp.amount,
        adjustment_date=rev_date,
        reason=f"Reversal of {exp.reference_code}: {reason}",
        related_expense_id=exp.id,
        created_by_id=admin.id,
        created_at=utc_now(),
    )
    session.add(adj)
    session.flush()

    session.add(
        LedgerEntry(
            reference_code=rev_code,
            entry_type=LedgerEntryType.REVERSAL.value,
            account=exp.payment_method,
            direction=LedgerDirection.CREDIT.value,
            amount=exp.amount,
            effective_date=rev_date,
            counterparty="Expense Reversal",
            category="Reversal",
            description=f"Reversal of {exp.reference_code}: {reason}",
            expense_transaction_id=exp.id,
            adjustment_id=adj.id,
            created_by_id=admin.id,
            created_at=utc_now(),
        )
    )

    log_audit(
        session,
        action="EXPENSE_REVERSED",
        user=admin,
        resource_type="expense_transaction",
        resource_id=exp.id,
        related_reference_code=exp.reference_code,
        details={"reversal_code": rev_code, "amount": format_money(exp.amount), "reason": reason},
        ip_address=get_client_ip(request),
    )
    session.commit()
    session.refresh(exp)
    return _build_expense_response(session, exp)
