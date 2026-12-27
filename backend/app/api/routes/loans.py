"""Loans & Liabilities Management routes (Super Admin only)."""
from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func
from sqlmodel import Session, select

from app.core.deps import require_super_admin
from app.core.rate_limit import get_client_ip
from app.db.session import get_session
from app.models.entities import (
    LoanLiability,
    LoanRepayment,
    LoanStatus,
    PaymentMethod,
    User,
    utc_now,
)
from app.services.audit import log_audit
from app.services.ledger import ZERO, format_money, next_reference_code, to_money

router = APIRouter(prefix="/admin/loans", tags=["Loans & Liabilities"])


class LoanCreateRequest(BaseModel):
    entry_type: str = Field(default="LOAN", pattern=r"^(LOAN|LIABILITY)$")
    reference_code: Optional[str] = Field(default=None, max_length=40)
    lender_name: str = Field(..., min_length=2, max_length=160)
    lender_phone: Optional[str] = Field(default=None, max_length=40)
    amount: Decimal = Field(..., gt=0, decimal_places=2)
    payment_method: PaymentMethod
    taken_date: date
    due_date: Optional[date] = None
    description: Optional[str] = Field(default=None, max_length=1000)

    @field_validator("amount")
    @classmethod
    def check_scale(cls, v: Decimal) -> Decimal:
        return v.quantize(Decimal("0.01"))


class LoanRepaymentCreateRequest(BaseModel):
    amount: Decimal = Field(..., gt=0, decimal_places=2)
    payment_method: PaymentMethod
    payment_date: date
    notes: Optional[str] = Field(default=None, max_length=500)

    @field_validator("amount")
    @classmethod
    def check_scale(cls, v: Decimal) -> Decimal:
        return v.quantize(Decimal("0.01"))


def _serialize_loan(loan: LoanLiability, user_name: str) -> dict:
    remaining = max(ZERO, to_money(loan.amount) - to_money(loan.paid_amount))
    return {
        "id": loan.id,
        "reference_code": loan.reference_code,
        "entry_type": loan.entry_type,
        "lender_name": loan.lender_name,
        "lender_phone": loan.lender_phone,
        "amount": format_money(loan.amount),
        "paid_amount": format_money(loan.paid_amount),
        "remaining_amount": format_money(remaining),
        "payment_method": loan.payment_method,
        "taken_date": loan.taken_date.isoformat(),
        "due_date": loan.due_date.isoformat() if loan.due_date else None,
        "status": loan.status,
        "description": loan.description,
        "created_by_name": user_name,
        "created_at": loan.created_at.isoformat(),
    }


@router.get("")
def list_loans(
    search: Optional[str] = Query(default=None, max_length=120),
    entry_type: Optional[str] = Query(default=None, pattern=r"^(LOAN|LIABILITY)$"),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    _admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> dict:
    stmt = select(LoanLiability)
    if entry_type:
        stmt = stmt.where(LoanLiability.entry_type == entry_type)
    if status_filter and status_filter in {"ACTIVE", "PARTIAL", "PAID"}:
        stmt = stmt.where(LoanLiability.status == status_filter)
    if search and search.strip():
        pat = f"%{search.strip().lower()}%"
        stmt = stmt.where(
            (func.lower(LoanLiability.lender_name).like(pat))
            | (func.lower(LoanLiability.reference_code).like(pat))
            | (func.lower(func.coalesce(LoanLiability.description, "")).like(pat))
        )

    rows = session.exec(
        stmt.order_by(LoanLiability.taken_date.desc(), LoanLiability.created_at.desc())
    ).all()

    user_ids = {r.created_by_id for r in rows}
    user_map = (
        {u.id: u.full_name for u in session.exec(select(User).where(User.id.in_(user_ids))).all()}
        if user_ids
        else {}
    )

    all_loans = session.exec(select(LoanLiability)).all()
    total_borrowed = sum((to_money(l.amount) for l in all_loans), ZERO)
    total_paid = sum((to_money(l.paid_amount) for l in all_loans), ZERO)
    total_outstanding = max(ZERO, total_borrowed - total_paid)
    active_count = sum(1 for l in all_loans if l.status != LoanStatus.PAID.value)

    return {
        "summary": {
            "total_borrowed": format_money(total_borrowed),
            "total_paid": format_money(total_paid),
            "total_outstanding": format_money(total_outstanding),
            "active_count": active_count,
            "total_count": len(all_loans),
        },
        "items": [_serialize_loan(r, user_map.get(r.created_by_id, "Unknown")) for r in rows],
    }


@router.post("", status_code=status.HTTP_201_CREATED)
def create_loan(
    payload: LoanCreateRequest,
    request: Request,
    admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> dict:
    prefix = "LIB" if payload.entry_type == "LIABILITY" else "LON"
    ref_code = (
        payload.reference_code.strip()
        if payload.reference_code and payload.reference_code.strip()
        else next_reference_code(session, prefix, payload.taken_date)
    )
    loan = LoanLiability(
        reference_code=ref_code,
        entry_type=payload.entry_type,
        lender_name=payload.lender_name.strip(),
        lender_phone=payload.lender_phone.strip() if payload.lender_phone else None,
        amount=payload.amount,
        paid_amount=ZERO,
        payment_method=payload.payment_method.value,
        taken_date=payload.taken_date,
        due_date=payload.due_date,
        status=LoanStatus.ACTIVE.value,
        description=payload.description.strip() if payload.description else None,
        created_by_id=admin.id,
        created_at=utc_now(),
        updated_at=utc_now(),
    )
    session.add(loan)
    session.flush()

    log_audit(
        session,
        action="LOAN_CREATED",
        user=admin,
        resource_type="loan_liability",
        resource_id=loan.id,
        related_reference_code=ref_code,
        details={
            "lender_name": loan.lender_name,
            "amount": format_money(loan.amount),
            "payment_method": loan.payment_method,
        },
        ip_address=get_client_ip(request),
    )
    session.commit()
    session.refresh(loan)
    return _serialize_loan(loan, admin.full_name)


@router.patch("/{loan_id}")
def update_loan(
    loan_id: str,
    payload: LoanCreateRequest,
    request: Request,
    admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> dict:
    loan = session.get(LoanLiability, loan_id)
    if not loan:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Record not found.")

    if to_money(payload.amount) < to_money(loan.paid_amount):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Amount cannot be less than already paid amount ({format_money(loan.paid_amount)}).",
        )

    if payload.reference_code and payload.reference_code.strip():
        loan.reference_code = payload.reference_code.strip()
    loan.entry_type = payload.entry_type
    loan.lender_name = payload.lender_name.strip()
    loan.lender_phone = payload.lender_phone.strip() if payload.lender_phone else None
    loan.amount = payload.amount
    loan.payment_method = payload.payment_method.value
    loan.taken_date = payload.taken_date
    loan.due_date = payload.due_date
    loan.description = payload.description.strip() if payload.description else None

    if to_money(loan.paid_amount) >= to_money(loan.amount):
        loan.status = LoanStatus.PAID.value
    elif to_money(loan.paid_amount) > ZERO:
        loan.status = LoanStatus.PARTIAL.value
    else:
        loan.status = LoanStatus.ACTIVE.value
    loan.updated_at = utc_now()
    session.add(loan)

    log_audit(
        session,
        action="LOAN_UPDATED",
        user=admin,
        resource_type="loan_liability",
        resource_id=loan.id,
        related_reference_code=loan.reference_code,
        details={
            "entry_type": loan.entry_type,
            "lender_name": loan.lender_name,
            "amount": format_money(loan.amount),
            "status": loan.status,
        },
        ip_address=get_client_ip(request),
    )
    session.commit()
    session.refresh(loan)
    return _serialize_loan(loan, admin.full_name)


@router.get("/{loan_id}/repayments")
def list_loan_repayments(
    loan_id: str,
    _admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> list[dict]:
    loan = session.get(LoanLiability, loan_id)
    if not loan:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Loan not found.")

    rows = session.exec(
        select(LoanRepayment)
        .where(LoanRepayment.loan_id == loan_id)
        .order_by(LoanRepayment.payment_date.desc(), LoanRepayment.created_at.desc())
    ).all()
    user_ids = {r.created_by_id for r in rows}
    user_map = (
        {u.id: u.full_name for u in session.exec(select(User).where(User.id.in_(user_ids))).all()}
        if user_ids
        else {}
    )
    return [
        {
            "id": r.id,
            "reference_code": r.reference_code,
            "amount": format_money(r.amount),
            "payment_method": r.payment_method,
            "payment_date": r.payment_date.isoformat(),
            "notes": r.notes,
            "created_by_name": user_map.get(r.created_by_id, "Unknown"),
            "created_at": r.created_at.isoformat(),
        }
        for r in rows
    ]


@router.post("/{loan_id}/repayments", status_code=status.HTTP_201_CREATED)
def add_loan_repayment(
    loan_id: str,
    payload: LoanRepaymentCreateRequest,
    request: Request,
    admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> dict:
    loan = session.get(LoanLiability, loan_id)
    if not loan:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Loan not found.")

    remaining = max(ZERO, to_money(loan.amount) - to_money(loan.paid_amount))
    if payload.amount > remaining:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Repayment amount exceeds remaining balance ({format_money(remaining)} PKR).",
        )

    rep_code = next_reference_code(session, "LRP", payload.payment_date)
    rep = LoanRepayment(
        reference_code=rep_code,
        loan_id=loan.id,
        amount=payload.amount,
        payment_method=payload.payment_method.value,
        payment_date=payload.payment_date,
        notes=payload.notes.strip() if payload.notes else None,
        created_by_id=admin.id,
        created_at=utc_now(),
    )
    session.add(rep)

    loan.paid_amount = to_money(loan.paid_amount) + to_money(payload.amount)
    if loan.paid_amount >= to_money(loan.amount):
        loan.status = LoanStatus.PAID.value
    else:
        loan.status = LoanStatus.PARTIAL.value
    loan.updated_at = utc_now()
    session.add(loan)

    log_audit(
        session,
        action="LOAN_REPAYMENT_RECORDED",
        user=admin,
        resource_type="loan_liability",
        resource_id=loan.id,
        related_reference_code=rep_code,
        details={
            "loan_ref": loan.reference_code,
            "lender_name": loan.lender_name,
            "amount": format_money(payload.amount),
            "new_status": loan.status,
        },
        ip_address=get_client_ip(request),
    )
    session.commit()
    session.refresh(loan)
    return _serialize_loan(loan, admin.full_name)


@router.patch("/{loan_id}")
def update_loan(
    loan_id: str,
    payload: LoanCreateRequest,
    request: Request,
    admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> dict:
    loan = session.get(LoanLiability, loan_id)
    if not loan:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Record not found.")

    if to_money(payload.amount) < to_money(loan.paid_amount):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Amount cannot be less than already paid amount ({format_money(loan.paid_amount)}).",
        )

    if payload.reference_code and payload.reference_code.strip():
        loan.reference_code = payload.reference_code.strip()
    loan.entry_type = payload.entry_type
    loan.lender_name = payload.lender_name.strip()
    loan.lender_phone = payload.lender_phone.strip() if payload.lender_phone else None
    loan.amount = payload.amount
    loan.payment_method = payload.payment_method.value
    loan.taken_date = payload.taken_date
    loan.due_date = payload.due_date
    loan.description = payload.description.strip() if payload.description else None

    if to_money(loan.paid_amount) >= to_money(loan.amount):
        loan.status = LoanStatus.PAID.value
    elif to_money(loan.paid_amount) > ZERO:
        loan.status = LoanStatus.PARTIAL.value
    else:
        loan.status = LoanStatus.ACTIVE.value
    loan.updated_at = utc_now()
    session.add(loan)

    log_audit(
        session,
        action="LOAN_UPDATED",
        user=admin,
        resource_type="loan_liability",
        resource_id=loan.id,
        related_reference_code=loan.reference_code,
        details={
            "entry_type": loan.entry_type,
            "lender_name": loan.lender_name,
            "amount": format_money(loan.amount),
            "status": loan.status,
        },
        ip_address=get_client_ip(request),
    )
    session.commit()
    session.refresh(loan)
    return _serialize_loan(loan, admin.full_name)
