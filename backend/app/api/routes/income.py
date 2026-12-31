"""Persons / Contributors & Income Management routes (Super Admin only)."""
from __future__ import annotations

import math
from datetime import date
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy import delete, func
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from app.core.deps import require_super_admin
from app.core.rate_limit import get_client_ip
from app.db.session import get_session
from app.models.entities import (
    CertificateIssuance,
    FinancialAdjustment,
    IncomeTransaction,
    LedgerDirection,
    LedgerEntry,
    LedgerEntryType,
    PaymentMethod,
    Person,
    TransactionStatus,
    User,
    utc_now,
)
from app.schemas.api import (
    AdditionalContributionRequest,
    IncomeCreateRequest,
    IncomeResponse,
    PaginatedResponse,
    PersonCreateRequest,
    PersonSummaryResponse,
    PersonUpdateRequest,
    ReversalRequest,
)
from app.services.audit import log_audit
from app.services.exports import generate_person_invoice_pdf
from app.services.ledger import ZERO, format_money, next_reference_code, to_money

persons_router = APIRouter(prefix="/admin/persons", tags=["Persons"])
income_router = APIRouter(prefix="/admin/income", tags=["Income"])


def _build_income_response(
    session: Session,
    inc: IncomeTransaction,
    person_map: dict[str, str] | None = None,
    user_map: dict[str, str] | None = None,
) -> IncomeResponse:
    p_name = (
        person_map.get(inc.person_id)
        if person_map is not None
        else (session.get(Person, inc.person_id).full_name if session.get(Person, inc.person_id) else "Unknown")
    )
    u_name = (
        user_map.get(inc.created_by_id)
        if user_map is not None
        else (session.get(User, inc.created_by_id).full_name if session.get(User, inc.created_by_id) else "Unknown")
    )
    return IncomeResponse(
        id=inc.id,
        reference_code=inc.reference_code,
        person_id=inc.person_id,
        person_name=p_name or "Unknown",
        amount=format_money(inc.amount),
        payment_method=inc.payment_method,
        transaction_date=inc.transaction_date,
        on_account_of=inc.on_account_of,
        description=inc.description,
        external_reference=inc.external_reference,
        status=inc.status,
        reversal_reason=inc.reversal_reason,
        created_by_id=inc.created_by_id,
        created_by_name=u_name or "Unknown",
        created_at=inc.created_at,
    )


def _create_income_tx(
    *,
    session: Session,
    person: Person,
    amount,
    payment_method: PaymentMethod,
    transaction_date: date,
    reference_code: Optional[str] = None,
    on_account_of: Optional[str] = None,
    description: Optional[str],
    external_reference: Optional[str],
    idempotency_key: Optional[str],
    admin: User,
    ip_address: str,
    audit_action: str,
) -> IncomeResponse:
    if idempotency_key:
        existing = session.exec(
            select(IncomeTransaction).where(IncomeTransaction.idempotency_key == idempotency_key)
        ).first()
        if existing:
            return _build_income_response(session, existing)

    ref_code = (
        reference_code.strip()
        if reference_code and reference_code.strip()
        else next_reference_code(session, "INC", transaction_date)
    )
    inc = IncomeTransaction(
        reference_code=ref_code,
        person_id=person.id,
        amount=amount,
        payment_method=payment_method.value,
        transaction_date=transaction_date,
        on_account_of=on_account_of.strip() if on_account_of else None,
        description=description.strip() if description else None,
        external_reference=external_reference.strip() if external_reference else None,
        status=TransactionStatus.POSTED.value,
        idempotency_key=idempotency_key,
        created_by_id=admin.id,
        created_at=utc_now(),
    )
    session.add(inc)
    session.flush()

    session.add(
        LedgerEntry(
            reference_code=ref_code,
            entry_type=LedgerEntryType.INCOME.value,
            account=payment_method.value,
            direction=LedgerDirection.CREDIT.value,
            amount=amount,
            effective_date=transaction_date,
            counterparty=person.full_name,
            category="Contribution / Income",
            description=inc.description or f"Contribution from {person.full_name}",
            income_transaction_id=inc.id,
            created_by_id=admin.id,
            created_at=utc_now(),
        )
    )

    log_audit(
        session,
        action=audit_action,
        user=admin,
        resource_type="income_transaction",
        resource_id=inc.id,
        related_reference_code=ref_code,
        details={
            "person_id": person.id,
            "person_name": person.full_name,
            "amount": format_money(amount),
            "payment_method": payment_method.value,
            "transaction_date": transaction_date.isoformat(),
        },
        ip_address=ip_address,
    )

    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Duplicate income transaction submission detected.",
        )

    session.refresh(inc)
    return _build_income_response(session, inc)


# ---------------------------------------------------------------------------
# Persons
# ---------------------------------------------------------------------------
def _person_summary(session: Session, person: Person) -> PersonSummaryResponse:
    txs = session.exec(
        select(IncomeTransaction).where(
            IncomeTransaction.person_id == person.id,
            IncomeTransaction.status == TransactionStatus.POSTED.value,
        )
    ).all()
    cash_total = ZERO
    bank_total = ZERO
    last_date: Optional[date] = None
    for tx in txs:
        amt = to_money(tx.amount)
        if tx.payment_method == PaymentMethod.CASH.value:
            cash_total += amt
        else:
            bank_total += amt
        if last_date is None or tx.transaction_date > last_date:
            last_date = tx.transaction_date

    return PersonSummaryResponse(
        id=person.id,
        full_name=person.full_name,
        phone=person.phone,
        notes=person.notes,
        is_active=person.is_active,
        lifetime_total=format_money(cash_total + bank_total),
        cash_total=format_money(cash_total),
        bank_total=format_money(bank_total),
        transaction_count=len(txs),
        last_contribution_date=last_date,
        created_at=person.created_at,
    )


@persons_router.get("", response_model=List[PersonSummaryResponse])
def list_persons(
    search: Optional[str] = Query(default=None, max_length=120),
    _admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> List[PersonSummaryResponse]:
    stmt = select(Person)
    if search and search.strip():
        pattern = f"%{search.strip().lower()}%"
        stmt = stmt.where(func.lower(Person.full_name).like(pattern))
    stmt = stmt.order_by(Person.full_name.asc())
    persons = session.exec(stmt).all()
    return [_person_summary(session, p) for p in persons]


@persons_router.post("", response_model=PersonSummaryResponse, status_code=status.HTTP_201_CREATED)
def create_person(
    payload: PersonCreateRequest,
    request: Request,
    admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> PersonSummaryResponse:
    person = Person(
        full_name=payload.full_name.strip(),
        phone=payload.phone.strip() if payload.phone else None,
        notes=payload.notes.strip() if payload.notes else None,
        is_active=True,
        created_by_id=admin.id,
        created_at=utc_now(),
        updated_at=utc_now(),
    )
    session.add(person)
    session.flush()
    log_audit(
        session,
        action="PERSON_CREATED",
        user=admin,
        resource_type="person",
        resource_id=person.id,
        details={"full_name": person.full_name},
        ip_address=get_client_ip(request),
    )
    session.commit()
    session.refresh(person)
    return _person_summary(session, person)


@persons_router.delete("/{person_id}")
def delete_person(
    person_id: str,
    request: Request,
    admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> dict:
    person = session.get(Person, person_id)
    if not person:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Person not found.")

    inc_ids = session.exec(
        select(IncomeTransaction.id).where(IncomeTransaction.person_id == person_id)
    ).all()

    if inc_ids:
        session.exec(
            delete(LedgerEntry).where(LedgerEntry.income_transaction_id.in_(inc_ids))
        )
        session.exec(
            delete(FinancialAdjustment).where(FinancialAdjustment.related_income_id.in_(inc_ids))
        )
        session.exec(
            delete(IncomeTransaction).where(IncomeTransaction.id.in_(inc_ids))
        )

    session.exec(
        delete(CertificateIssuance).where(CertificateIssuance.person_id == person_id)
    )
    person_name = person.full_name
    session.delete(person)

    log_audit(
        session,
        action="PERSON_DELETED",
        user=admin,
        resource_type="person",
        resource_id=person_id,
        details={
            "full_name": person_name,
            "deleted_income_count": len(inc_ids),
        },
        ip_address=get_client_ip(request),
    )
    session.commit()
    return {"message": f"Person '{person_name}' deleted successfully."}


@persons_router.get("/{person_id}", response_model=PersonSummaryResponse)
def get_person(
    person_id: str,
    _admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> PersonSummaryResponse:
    person = session.get(Person, person_id)
    if not person:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Person not found.")
    return _person_summary(session, person)


@persons_router.patch("/{person_id}", response_model=PersonSummaryResponse)
def update_person(
    person_id: str,
    payload: PersonUpdateRequest,
    request: Request,
    admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> PersonSummaryResponse:
    person = session.get(Person, person_id)
    if not person:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Person not found.")
    if payload.full_name is not None:
        person.full_name = payload.full_name.strip()
    if payload.phone is not None:
        person.phone = payload.phone.strip() or None
    if payload.notes is not None:
        person.notes = payload.notes.strip() or None
    if payload.is_active is not None:
        person.is_active = payload.is_active
    person.updated_at = utc_now()
    session.add(person)
    log_audit(
        session,
        action="PERSON_UPDATED",
        user=admin,
        resource_type="person",
        resource_id=person.id,
        details={"full_name": person.full_name, "is_active": person.is_active},
        ip_address=get_client_ip(request),
    )
    session.commit()
    session.refresh(person)
    return _person_summary(session, person)


@persons_router.delete("/{person_id}")
def delete_person(
    person_id: str,
    request: Request,
    admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> dict:
    person = session.get(Person, person_id)
    if not person:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Person not found.")

    inc_ids = session.exec(
        select(IncomeTransaction.id).where(IncomeTransaction.person_id == person_id)
    ).all()

    if inc_ids:
        session.exec(
            delete(LedgerEntry).where(LedgerEntry.income_transaction_id.in_(inc_ids))
        )
        session.exec(
            delete(FinancialAdjustment).where(FinancialAdjustment.related_income_id.in_(inc_ids))
        )
        session.exec(
            delete(IncomeTransaction).where(IncomeTransaction.id.in_(inc_ids))
        )

    session.exec(
        delete(CertificateIssuance).where(CertificateIssuance.person_id == person_id)
    )
    person_name = person.full_name
    session.delete(person)

    log_audit(
        session,
        action="PERSON_DELETED",
        user=admin,
        resource_type="person",
        resource_id=person_id,
        details={
            "full_name": person_name,
            "deleted_income_count": len(inc_ids),
        },
        ip_address=get_client_ip(request),
    )
    session.commit()
    return {"message": f"Person '{person_name}' deleted successfully."}


@persons_router.get("/{person_id}/history", response_model=List[IncomeResponse])
def get_person_history(
    person_id: str,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    payment_method: Optional[PaymentMethod] = None,
    _admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> List[IncomeResponse]:
    person = session.get(Person, person_id)
    if not person:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Person not found.")

    stmt = select(IncomeTransaction).where(IncomeTransaction.person_id == person_id)
    if start_date:
        stmt = stmt.where(IncomeTransaction.transaction_date >= start_date)
    if end_date:
        stmt = stmt.where(IncomeTransaction.transaction_date <= end_date)
    if payment_method:
        stmt = stmt.where(IncomeTransaction.payment_method == payment_method.value)
    stmt = stmt.order_by(IncomeTransaction.transaction_date.desc(), IncomeTransaction.created_at.desc())

    txs = session.exec(stmt).all()
    user_ids = {t.created_by_id for t in txs}
    users = {u.id: u.full_name for u in session.exec(select(User).where(User.id.in_(user_ids))).all()} if user_ids else {}
    return [_build_income_response(session, t, {person.id: person.full_name}, users) for t in txs]


@persons_router.post(
    "/{person_id}/contributions",
    response_model=IncomeResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_person_contribution(
    person_id: str,
    payload: AdditionalContributionRequest,
    request: Request,
    admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> IncomeResponse:
    person = session.get(Person, person_id)
    if not person:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Person not found.")
    return _create_income_tx(
        session=session,
        person=person,
        amount=payload.amount,
        payment_method=payload.payment_method,
        transaction_date=payload.transaction_date,
        reference_code=payload.reference_code,
        on_account_of=payload.on_account_of,
        description=payload.description,
        external_reference=payload.external_reference,
        idempotency_key=payload.idempotency_key,
        admin=admin,
        ip_address=get_client_ip(request),
        audit_action="CONTRIBUTION_ADDED",
    )


# ---------------------------------------------------------------------------
# Income
# ---------------------------------------------------------------------------
@income_router.post("", response_model=IncomeResponse, status_code=status.HTTP_201_CREATED)
def create_income(
    payload: IncomeCreateRequest,
    request: Request,
    admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> IncomeResponse:
    if payload.person_id:
        person = session.get(Person, payload.person_id)
        if not person:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Person not found.")
        audit_action = "CONTRIBUTION_ADDED"
    else:
        person_name = payload.person_name.strip()  # type: ignore[union-attr]
        person = Person(
            full_name=person_name,
            phone=payload.person_phone.strip() if payload.person_phone else None,
            is_active=True,
            created_by_id=admin.id,
            created_at=utc_now(),
            updated_at=utc_now(),
        )
        session.add(person)
        session.flush()
        log_audit(
            session,
            action="PERSON_CREATED",
            user=admin,
            resource_type="person",
            resource_id=person.id,
            details={"full_name": person.full_name},
            ip_address=get_client_ip(request),
        )
        audit_action = "INCOME_CREATED"

    return _create_income_tx(
        session=session,
        person=person,
        amount=payload.amount,
        payment_method=payload.payment_method,
        transaction_date=payload.transaction_date,
        reference_code=payload.reference_code,
        on_account_of=payload.on_account_of,
        description=payload.description,
        external_reference=payload.external_reference,
        idempotency_key=payload.idempotency_key,
        admin=admin,
        ip_address=get_client_ip(request),
        audit_action=audit_action,
    )


@income_router.get("", response_model=PaginatedResponse)
def list_income(
    search: Optional[str] = Query(default=None, max_length=120),
    payment_method: Optional[PaymentMethod] = None,
    status_filter: Optional[TransactionStatus] = Query(default=None, alias="status"),
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> PaginatedResponse:
    stmt = select(IncomeTransaction)
    if payment_method:
        stmt = stmt.where(IncomeTransaction.payment_method == payment_method.value)
    if status_filter:
        stmt = stmt.where(IncomeTransaction.status == status_filter.value)
    if start_date:
        stmt = stmt.where(IncomeTransaction.transaction_date >= start_date)
    if end_date:
        stmt = stmt.where(IncomeTransaction.transaction_date <= end_date)
    if search and search.strip():
        pat = f"%{search.strip().lower()}%"
        matching_person_ids = session.exec(
            select(Person.id).where(func.lower(Person.full_name).like(pat))
        ).all()
        if matching_person_ids:
            stmt = stmt.where(
                (func.lower(IncomeTransaction.reference_code).like(pat))
                | (func.lower(func.coalesce(IncomeTransaction.description, "")).like(pat))
                | (IncomeTransaction.person_id.in_(matching_person_ids))
            )
        else:
            stmt = stmt.where(
                (func.lower(IncomeTransaction.reference_code).like(pat))
                | (func.lower(func.coalesce(IncomeTransaction.description, "")).like(pat))
            )

    all_matching = session.exec(stmt).all()
    total = len(all_matching)
    total_pages = max(1, math.ceil(total / page_size))

    paged_stmt = (
        stmt.order_by(IncomeTransaction.transaction_date.desc(), IncomeTransaction.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    )
    rows = session.exec(paged_stmt).all()

    p_ids = {r.person_id for r in rows}
    u_ids = {r.created_by_id for r in rows}
    person_map = {p.id: p.full_name for p in session.exec(select(Person).where(Person.id.in_(p_ids))).all()} if p_ids else {}
    user_map = {u.id: u.full_name for u in session.exec(select(User).where(User.id.in_(u_ids))).all()} if u_ids else {}

    return PaginatedResponse(
        items=[_build_income_response(session, r, person_map, user_map) for r in rows],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@persons_router.get("/{person_id}/invoice/pdf")
def download_person_invoice_pdf(
    person_id: str,
    _admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> Response:
    person = session.get(Person, person_id)
    if not person:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Person not found.")

    txs = session.exec(
        select(IncomeTransaction)
        .where(IncomeTransaction.person_id == person_id)
        .order_by(IncomeTransaction.transaction_date.desc(), IncomeTransaction.created_at.desc())
    ).all()

    pdf_bytes = generate_person_invoice_pdf(
        invoice_title=f"Contributor Invoice — {person.full_name}",
        person_name=person.full_name,
        person_phone=person.phone,
        transactions=[
            {
                "reference_code": t.reference_code,
                "transaction_date": t.transaction_date.isoformat(),
                "on_account_of": t.on_account_of,
                "payment_method": t.payment_method,
                "amount": format_money(t.amount),
                "description": t.description,
                "status": t.status,
            }
            for t in txs
        ],
    )
    safe_name = "".join(c if c.isalnum() or c in "-_" else "_" for c in person.full_name)[:40]
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="uic-invoice-{safe_name}.pdf"'},
    )


@income_router.get("/{income_id}/invoice/pdf")
def download_income_invoice_pdf(
    income_id: str,
    _admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> Response:
    inc = session.get(IncomeTransaction, income_id)
    if not inc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Income transaction not found.")
    person = session.get(Person, inc.person_id)
    p_name = person.full_name if person else "Contributor"
    p_phone = person.phone if person else None

    pdf_bytes = generate_person_invoice_pdf(
        invoice_title=f"Contribution Receipt / Invoice ({inc.reference_code})",
        person_name=p_name,
        person_phone=p_phone,
        transactions=[
            {
                "reference_code": inc.reference_code,
                "transaction_date": inc.transaction_date.isoformat(),
                "on_account_of": inc.on_account_of,
                "payment_method": inc.payment_method,
                "amount": format_money(inc.amount),
                "description": inc.description,
                "status": inc.status,
            }
        ],
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="uic-invoice-{inc.reference_code}.pdf"'},
    )


@income_router.get("/{income_id}", response_model=IncomeResponse)
def get_income_detail(
    income_id: str,
    _admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> IncomeResponse:
    inc = session.get(IncomeTransaction, income_id)
    if not inc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Income transaction not found.")
    return _build_income_response(session, inc)


@income_router.patch("/{income_id}", response_model=IncomeResponse)
def update_income(
    income_id: str,
    payload: AdditionalContributionRequest,
    request: Request,
    admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> IncomeResponse:
    inc = session.get(IncomeTransaction, income_id)
    if not inc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Income transaction not found.")

    if payload.reference_code and payload.reference_code.strip():
        inc.reference_code = payload.reference_code.strip()
    inc.amount = payload.amount
    inc.payment_method = payload.payment_method.value
    inc.transaction_date = payload.transaction_date
    inc.on_account_of = payload.on_account_of.strip() if payload.on_account_of else None
    inc.description = payload.description.strip() if payload.description else None
    inc.external_reference = payload.external_reference.strip() if payload.external_reference else None
    session.add(inc)

    ledger = session.exec(
        select(LedgerEntry).where(
            LedgerEntry.income_transaction_id == inc.id,
            LedgerEntry.entry_type == LedgerEntryType.INCOME.value,
        )
    ).first()
    if ledger:
        ledger.reference_code = inc.reference_code
        ledger.amount = payload.amount
        ledger.account = payload.payment_method.value
        ledger.effective_date = payload.transaction_date
        ledger.description = inc.description or ledger.description
        session.add(ledger)

    log_audit(
        session,
        action="INCOME_UPDATED",
        user=admin,
        resource_type="income_transaction",
        resource_id=inc.id,
        related_reference_code=inc.reference_code,
        details={
            "amount": format_money(payload.amount),
            "payment_method": payload.payment_method.value,
            "transaction_date": payload.transaction_date.isoformat(),
        },
        ip_address=get_client_ip(request),
    )
    session.commit()
    session.refresh(inc)
    return _build_income_response(session, inc)


@income_router.post(
    "/{income_id}/contributions",
    response_model=IncomeResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_contribution_via_income(
    income_id: str,
    payload: AdditionalContributionRequest,
    request: Request,
    admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> IncomeResponse:
    """Convenience endpoint matching spec POST /admin/income/{id}/contributions."""
    inc = session.get(IncomeTransaction, income_id)
    if not inc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Income record not found.")
    person = session.get(Person, inc.person_id)
    if not person:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Associated person not found.")
    return _create_income_tx(
        session=session,
        person=person,
        amount=payload.amount,
        payment_method=payload.payment_method,
        transaction_date=payload.transaction_date,
        reference_code=payload.reference_code,
        on_account_of=payload.on_account_of,
        description=payload.description,
        external_reference=payload.external_reference,
        idempotency_key=payload.idempotency_key,
        admin=admin,
        ip_address=get_client_ip(request),
        audit_action="CONTRIBUTION_ADDED",
    )


@income_router.post("/{income_id}/reverse", response_model=IncomeResponse)
def reverse_income(
    income_id: str,
    payload: ReversalRequest,
    request: Request,
    admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> IncomeResponse:
    """Audited reversal of a posted income transaction (never hard-deletes)."""
    inc = session.get(IncomeTransaction, income_id)
    if not inc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Income transaction not found.")
    if inc.status == TransactionStatus.REVERSED.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Income transaction has already been reversed.",
        )

    rev_date = payload.reversal_date or date.today()
    rev_code = next_reference_code(session, "REV", rev_date)
    reason = payload.reason.strip()

    inc.status = TransactionStatus.REVERSED.value
    inc.reversal_reason = reason
    inc.reversed_at = utc_now()
    inc.reversed_by_id = admin.id
    session.add(inc)

    adj = FinancialAdjustment(
        reference_code=rev_code,
        account=inc.payment_method,
        direction=LedgerDirection.DEBIT.value,
        amount=inc.amount,
        adjustment_date=rev_date,
        reason=f"Reversal of {inc.reference_code}: {reason}",
        related_income_id=inc.id,
        created_by_id=admin.id,
        created_at=utc_now(),
    )
    session.add(adj)
    session.flush()

    session.add(
        LedgerEntry(
            reference_code=rev_code,
            entry_type=LedgerEntryType.REVERSAL.value,
            account=inc.payment_method,
            direction=LedgerDirection.DEBIT.value,
            amount=inc.amount,
            effective_date=rev_date,
            counterparty="Income Reversal",
            category="Reversal",
            description=f"Reversal of {inc.reference_code}: {reason}",
            income_transaction_id=inc.id,
            adjustment_id=adj.id,
            created_by_id=admin.id,
            created_at=utc_now(),
        )
    )

    log_audit(
        session,
        action="INCOME_REVERSED",
        user=admin,
        resource_type="income_transaction",
        resource_id=inc.id,
        related_reference_code=inc.reference_code,
        details={"reversal_code": rev_code, "amount": format_money(inc.amount), "reason": reason},
        ip_address=get_client_ip(request),
    )
    session.commit()
    session.refresh(inc)
    return _build_income_response(session, inc)
