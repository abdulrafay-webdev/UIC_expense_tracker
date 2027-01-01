"""Opening Balance Setup & Audited Adjustments (Super Admin only)."""
from __future__ import annotations

from typing import List

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from app.core.deps import require_super_admin
from app.core.rate_limit import get_client_ip
from app.db.session import get_session
from app.models.entities import (
    FinancialAdjustment,
    LedgerDirection,
    LedgerEntry,
    LedgerEntryType,
    OpeningBalance,
    PaymentMethod,
    User,
    utc_now,
)
from app.schemas.api import (
    FinancialAdjustmentCreateRequest,
    FinancialAdjustmentResponse,
    OpeningBalanceCreateRequest,
    OpeningBalanceResponse,
    OpeningBalanceStatusResponse,
)
from app.services.audit import log_audit
from app.services.ledger import ZERO, compute_account_breakdown, format_money, next_reference_code

router = APIRouter(prefix="/admin/opening-balances", tags=["Opening Balances"])


@router.get("", response_model=OpeningBalanceStatusResponse)
def get_opening_balance(
    _admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> OpeningBalanceStatusResponse:
    ob = session.exec(
        select(OpeningBalance).where(OpeningBalance.singleton_key == "PRIMARY")
    ).first()
    breakdown = compute_account_breakdown(session)

    if not ob:
        return OpeningBalanceStatusResponse(
            initialized=False,
            record=None,
            cash_adjustments=format_money(breakdown["net_adjustments_cash"]),
            bank_adjustments=format_money(breakdown["net_adjustments_bank"]),
            current_cash_balance=format_money(breakdown["cash_balance"]),
            current_bank_balance=format_money(breakdown["bank_balance"]),
            total_available_balance=format_money(breakdown["total_available_balance"]),
        )

    creator = session.get(User, ob.created_by_id)
    total_ob = ob.opening_cash + ob.opening_bank
    return OpeningBalanceStatusResponse(
        initialized=True,
        record=OpeningBalanceResponse(
            id=ob.id,
            reference_code=ob.reference_code,
            opening_cash=format_money(ob.opening_cash),
            opening_bank=format_money(ob.opening_bank),
            total_opening_balance=format_money(total_ob),
            effective_date=ob.effective_date,
            description=ob.description,
            created_by_name=creator.full_name if creator else "Unknown",
            created_at=ob.created_at,
        ),
        cash_adjustments=format_money(breakdown["net_adjustments_cash"]),
        bank_adjustments=format_money(breakdown["net_adjustments_bank"]),
        current_cash_balance=format_money(breakdown["cash_balance"]),
        current_bank_balance=format_money(breakdown["bank_balance"]),
        total_available_balance=format_money(breakdown["total_available_balance"]),
    )


@router.post("", response_model=OpeningBalanceResponse, status_code=status.HTTP_201_CREATED)
def initialize_opening_balance(
    payload: OpeningBalanceCreateRequest,
    request: Request,
    admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> OpeningBalanceResponse:
    existing = session.exec(
        select(OpeningBalance).where(OpeningBalance.singleton_key == "PRIMARY")
    ).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "Opening balances have already been initialized and cannot be overwritten. "
                "Use an audited adjustment transaction for corrections."
            ),
        )

    ref_code = next_reference_code(session, "OB", payload.effective_date)
    ob = OpeningBalance(
        singleton_key="PRIMARY",
        reference_code=ref_code,
        opening_cash=payload.opening_cash,
        opening_bank=payload.opening_bank,
        effective_date=payload.effective_date,
        description=payload.description.strip() if payload.description else None,
        created_by_id=admin.id,
        created_at=utc_now(),
    )
    session.add(ob)
    session.flush()

    desc = payload.description.strip() if payload.description else "Initial opening balance"
    if payload.opening_cash > ZERO:
        session.add(
            LedgerEntry(
                reference_code=f"{ref_code}-CASH",
                entry_type=LedgerEntryType.OPENING_BALANCE.value,
                account=PaymentMethod.CASH.value,
                direction=LedgerDirection.CREDIT.value,
                amount=payload.opening_cash,
                effective_date=payload.effective_date,
                counterparty="Opening Balance",
                category="Opening Cash",
                description=desc,
                opening_balance_id=ob.id,
                created_by_id=admin.id,
                created_at=utc_now(),
            )
        )
    if payload.opening_bank > ZERO:
        session.add(
            LedgerEntry(
                reference_code=f"{ref_code}-BANK",
                entry_type=LedgerEntryType.OPENING_BALANCE.value,
                account=PaymentMethod.BANK.value,
                direction=LedgerDirection.CREDIT.value,
                amount=payload.opening_bank,
                effective_date=payload.effective_date,
                counterparty="Opening Balance",
                category="Opening Bank",
                description=desc,
                opening_balance_id=ob.id,
                created_by_id=admin.id,
                created_at=utc_now(),
            )
        )

    log_audit(
        session,
        action="OPENING_BALANCE_INITIALIZED",
        user=admin,
        resource_type="opening_balance",
        resource_id=ob.id,
        related_reference_code=ref_code,
        details={
            "opening_cash": format_money(payload.opening_cash),
            "opening_bank": format_money(payload.opening_bank),
            "total": format_money(payload.opening_cash + payload.opening_bank),
            "effective_date": payload.effective_date.isoformat(),
        },
        ip_address=get_client_ip(request),
    )

    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Opening balances have already been initialized.",
        )

    session.refresh(ob)
    return OpeningBalanceResponse(
        id=ob.id,
        reference_code=ob.reference_code,
        opening_cash=format_money(ob.opening_cash),
        opening_bank=format_money(ob.opening_bank),
        total_opening_balance=format_money(ob.opening_cash + ob.opening_bank),
        effective_date=ob.effective_date,
        description=ob.description,
        created_by_name=admin.full_name,
        created_at=ob.created_at,
    )


@router.patch("", response_model=OpeningBalanceResponse)
def update_opening_balance(
    payload: OpeningBalanceCreateRequest,
    request: Request,
    admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> OpeningBalanceResponse:
    ob = session.exec(
        select(OpeningBalance).where(OpeningBalance.singleton_key == "PRIMARY")
    ).first()
    if not ob:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Opening balances have not been initialized yet.",
        )

    ob.opening_cash = payload.opening_cash
    ob.opening_bank = payload.opening_bank
    ob.effective_date = payload.effective_date
    ob.description = payload.description.strip() if payload.description else None
    session.add(ob)

    desc = ob.description or "Initial opening balance"

    for acct, amt, cat in [
        (PaymentMethod.CASH.value, payload.opening_cash, "Opening Cash"),
        (PaymentMethod.BANK.value, payload.opening_bank, "Opening Bank"),
    ]:
        entry = session.exec(
            select(LedgerEntry).where(
                LedgerEntry.opening_balance_id == ob.id,
                LedgerEntry.entry_type == LedgerEntryType.OPENING_BALANCE.value,
                LedgerEntry.account == acct,
            )
        ).first()
        if amt > ZERO:
            if entry:
                entry.amount = amt
                entry.effective_date = payload.effective_date
                entry.description = desc
                session.add(entry)
            else:
                session.add(
                    LedgerEntry(
                        reference_code=f"{ob.reference_code}-{acct}",
                        entry_type=LedgerEntryType.OPENING_BALANCE.value,
                        account=acct,
                        direction=LedgerDirection.CREDIT.value,
                        amount=amt,
                        effective_date=payload.effective_date,
                        counterparty="Opening Balance",
                        category=cat,
                        description=desc,
                        opening_balance_id=ob.id,
                        created_by_id=admin.id,
                        created_at=utc_now(),
                    )
                )
        elif entry:
            session.delete(entry)

    log_audit(
        session,
        action="OPENING_BALANCE_UPDATED",
        user=admin,
        resource_type="opening_balance",
        resource_id=ob.id,
        related_reference_code=ob.reference_code,
        details={
            "opening_cash": format_money(payload.opening_cash),
            "opening_bank": format_money(payload.opening_bank),
            "total": format_money(payload.opening_cash + payload.opening_bank),
            "effective_date": payload.effective_date.isoformat(),
        },
        ip_address=get_client_ip(request),
    )
    session.commit()
    session.refresh(ob)
    creator = session.get(User, ob.created_by_id)
    return OpeningBalanceResponse(
        id=ob.id,
        reference_code=ob.reference_code,
        opening_cash=format_money(ob.opening_cash),
        opening_bank=format_money(ob.opening_bank),
        total_opening_balance=format_money(ob.opening_cash + ob.opening_bank),
        effective_date=ob.effective_date,
        description=ob.description,
        created_by_name=creator.full_name if creator else admin.full_name,
        created_at=ob.created_at,
    )


@router.get("/adjustments", response_model=List[FinancialAdjustmentResponse])
def list_adjustments(
    _admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> List[FinancialAdjustmentResponse]:
    rows = session.exec(
        select(FinancialAdjustment).order_by(FinancialAdjustment.created_at.desc())
    ).all()
    user_ids = {r.created_by_id for r in rows}
    users = {u.id: u.full_name for u in session.exec(select(User).where(User.id.in_(user_ids))).all()} if user_ids else {}
    return [
        FinancialAdjustmentResponse(
            id=r.id,
            reference_code=r.reference_code,
            account=r.account,
            direction=r.direction,
            amount=format_money(r.amount),
            adjustment_date=r.adjustment_date,
            reason=r.reason,
            created_by_name=users.get(r.created_by_id, "Unknown"),
            created_at=r.created_at,
        )
        for r in rows
    ]


@router.post(
    "/adjustments",
    response_model=FinancialAdjustmentResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_adjustment(
    payload: FinancialAdjustmentCreateRequest,
    request: Request,
    admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> FinancialAdjustmentResponse:
    if payload.idempotency_key:
        dup = session.exec(
            select(FinancialAdjustment).where(
                FinancialAdjustment.idempotency_key == payload.idempotency_key
            )
        ).first()
        if dup:
            creator = session.get(User, dup.created_by_id)
            return FinancialAdjustmentResponse(
                id=dup.id,
                reference_code=dup.reference_code,
                account=dup.account,
                direction=dup.direction,
                amount=format_money(dup.amount),
                adjustment_date=dup.adjustment_date,
                reason=dup.reason,
                created_by_name=creator.full_name if creator else admin.full_name,
                created_at=dup.created_at,
            )

    ob = session.exec(
        select(OpeningBalance).where(OpeningBalance.singleton_key == "PRIMARY")
    ).first()

    ref_code = next_reference_code(session, "ADJ", payload.adjustment_date)
    adj = FinancialAdjustment(
        reference_code=ref_code,
        account=payload.account.value,
        direction=payload.direction,
        amount=payload.amount,
        adjustment_date=payload.adjustment_date,
        reason=payload.reason.strip(),
        related_opening_balance_id=ob.id if ob else None,
        idempotency_key=payload.idempotency_key,
        created_by_id=admin.id,
        created_at=utc_now(),
    )
    session.add(adj)
    session.flush()

    session.add(
        LedgerEntry(
            reference_code=ref_code,
            entry_type=LedgerEntryType.ADJUSTMENT.value,
            account=payload.account.value,
            direction=payload.direction,
            amount=payload.amount,
            effective_date=payload.adjustment_date,
            counterparty="Balance Adjustment",
            category=f"{payload.account.value.title()} Adjustment",
            description=payload.reason.strip(),
            adjustment_id=adj.id,
            opening_balance_id=ob.id if ob else None,
            created_by_id=admin.id,
            created_at=utc_now(),
        )
    )

    log_audit(
        session,
        action="BALANCE_ADJUSTMENT_CREATED",
        user=admin,
        resource_type="financial_adjustment",
        resource_id=adj.id,
        related_reference_code=ref_code,
        details={
            "account": payload.account.value,
            "direction": payload.direction,
            "amount": format_money(payload.amount),
            "reason": payload.reason.strip(),
        },
        ip_address=get_client_ip(request),
    )

    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Duplicate adjustment submission detected.",
        )

    session.refresh(adj)
    return FinancialAdjustmentResponse(
        id=adj.id,
        reference_code=adj.reference_code,
        account=adj.account,
        direction=adj.direction,
        amount=format_money(adj.amount),
        adjustment_date=adj.adjustment_date,
        reason=adj.reason,
        created_by_name=admin.full_name,
        created_at=adj.created_at,
    )
