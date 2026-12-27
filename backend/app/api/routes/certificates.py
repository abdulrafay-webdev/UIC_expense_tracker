"""Section 18A Tax Exemption Certificate routes (Super Admin only)."""
from __future__ import annotations

import json
from datetime import date
from decimal import Decimal
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlmodel import Session, select

from app.core.deps import require_super_admin
from app.core.rate_limit import get_client_ip
from app.db.session import get_session
from app.models.entities import (
    CertificateIssuance,
    IncomeTransaction,
    Person,
    TransactionStatus,
    User,
    utc_now,
)
from app.services.audit import log_audit
from app.services.certificate_18a import generate_18a_certificate_pdf
from app.services.ledger import ZERO, format_money, next_reference_code, to_money

router = APIRouter(prefix="/admin/certificates", tags=["18A Certificates"])


class GenerateCertificateRequest(BaseModel):
    person_id: str = Field(..., max_length=36)
    mode: str = Field(default="consolidated", pattern=r"^(individual|consolidated)$")
    income_transaction_id: Optional[str] = Field(default=None, max_length=36)
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    payment_type: str = Field(..., pattern=r"^(CHEQUE|EFT|CASH|IN_KIND)$")
    donation_purpose: str = Field(
        ...,
        pattern=r"^(RELIEF|FEEDING|FEES_FOR_ORPHANS|FOOD_HAMPERS|ZAKAT|LILLAH|SADAQA|OTHER)$",
    )
    authorized_name: Optional[str] = Field(default=None, max_length=120)
    issue_date: Optional[date] = None
    # Optional donor profile updates (persisted on existing person record)
    donor_email: Optional[str] = Field(default=None, max_length=255)
    donor_address: Optional[str] = Field(default=None, max_length=500)
    donor_postal_code: Optional[str] = Field(default=None, max_length=20)


@router.get("/persons")
def list_certificate_persons(
    search: Optional[str] = Query(default=None, max_length=120),
    cert_status: Optional[str] = Query(default=None, pattern=r"^(ISSUED|NOT_ISSUED)$"),
    sort: str = Query(default="name_asc", pattern=r"^(name_asc|name_desc)$"),
    _admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> List[dict]:
    stmt = select(Person)
    if search and search.strip():
        pat = f"%{search.strip().lower()}%"
        stmt = stmt.where(
            (func.lower(Person.full_name).like(pat))
            | (func.lower(func.coalesce(Person.email, "")).like(pat))
        )
    if sort == "name_desc":
        stmt = stmt.order_by(Person.full_name.desc())
    else:
        stmt = stmt.order_by(Person.full_name.asc())

    persons = session.exec(stmt).all()
    if not persons:
        return []

    p_ids = [p.id for p in persons]

    # Posted income per person
    inc_rows = session.exec(
        select(IncomeTransaction).where(
            IncomeTransaction.person_id.in_(p_ids),
            IncomeTransaction.status == TransactionStatus.POSTED.value,
        )
    ).all()
    totals: dict[str, Decimal] = {}
    counts: dict[str, int] = {}
    for inc in inc_rows:
        totals[inc.person_id] = totals.get(inc.person_id, ZERO) + to_money(inc.amount)
        counts[inc.person_id] = counts.get(inc.person_id, 0) + 1

    # Certificate issuance aggregates per person
    iss_rows = session.exec(
        select(CertificateIssuance)
        .where(CertificateIssuance.person_id.in_(p_ids))
        .order_by(CertificateIssuance.issued_at.desc())
    ).all()
    iss_count: dict[str, int] = {}
    last_issued: dict[str, str] = {}
    for iss in iss_rows:
        iss_count[iss.person_id] = iss_count.get(iss.person_id, 0) + 1
        if iss.person_id not in last_issued:
            last_issued[iss.person_id] = iss.issued_at.isoformat()

    result = []
    for p in persons:
        issued = iss_count.get(p.id, 0) > 0
        if cert_status == "ISSUED" and not issued:
            continue
        if cert_status == "NOT_ISSUED" and issued:
            continue
        result.append(
            {
                "id": p.id,
                "full_name": p.full_name,
                "phone": p.phone,
                "email": p.email,
                "address": p.address,
                "postal_code": p.postal_code,
                "total_contributions": format_money(totals.get(p.id, ZERO)),
                "transaction_count": counts.get(p.id, 0),
                "certificate_status": "Already Issued" if issued else "Not Issued",
                "is_issued": issued,
                "issuance_count": iss_count.get(p.id, 0),
                "last_issued_at": last_issued.get(p.id),
            }
        )
    return result


@router.get("/persons/{person_id}/history")
def get_certificate_history(
    person_id: str,
    _admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> List[dict]:
    person = session.get(Person, person_id)
    if not person:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Person not found.")

    rows = session.exec(
        select(CertificateIssuance)
        .where(CertificateIssuance.person_id == person_id)
        .order_by(CertificateIssuance.issued_at.desc())
    ).all()
    u_ids = {r.generated_by_id for r in rows}
    users = (
        {u.id: u.full_name for u in session.exec(select(User).where(User.id.in_(u_ids))).all()}
        if u_ids
        else {}
    )
    return [
        {
            "id": r.id,
            "certificate_reference": r.certificate_reference,
            "donor_name": r.donor_name,
            "certified_amount": format_money(r.certified_amount),
            "donation_transaction_ids": json.loads(r.donation_transaction_ids),
            "donation_date_from": r.donation_date_from.isoformat() if r.donation_date_from else None,
            "donation_date_to": r.donation_date_to.isoformat() if r.donation_date_to else None,
            "payment_type": r.payment_type,
            "donation_purpose": r.donation_purpose,
            "issued_at": r.issued_at.isoformat(),
            "generated_by_name": users.get(r.generated_by_id, "Unknown"),
        }
        for r in rows
    ]


@router.post("/generate")
def generate_certificate(
    payload: GenerateCertificateRequest,
    request: Request,
    admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> Response:
    person = session.get(Person, payload.person_id)
    if not person:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Person not found.")

    # Persist any updated donor profile fields directly onto existing Person record
    changed = False
    if payload.donor_email is not None:
        person.email = payload.donor_email.strip() or None
        changed = True
    if payload.donor_address is not None:
        person.address = payload.donor_address.strip() or None
        changed = True
    if payload.donor_postal_code is not None:
        person.postal_code = payload.donor_postal_code.strip() or None
        changed = True
    if changed:
        person.updated_at = utc_now()
        session.add(person)

    # Select actual posted contribution transactions
    if payload.mode == "individual":
        if not payload.income_transaction_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Please select an individual contribution transaction.",
            )
        inc = session.get(IncomeTransaction, payload.income_transaction_id)
        if not inc or inc.person_id != person.id or inc.status != TransactionStatus.POSTED.value:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Selected posted contribution transaction not found for this person.",
            )
        selected_txs = [inc]
        date_from = inc.transaction_date
        date_to = inc.transaction_date
        donation_date_label = inc.transaction_date.isoformat()
        receipt_no = inc.reference_code
    else:
        stmt = select(IncomeTransaction).where(
            IncomeTransaction.person_id == person.id,
            IncomeTransaction.status == TransactionStatus.POSTED.value,
        )
        if payload.start_date:
            stmt = stmt.where(IncomeTransaction.transaction_date >= payload.start_date)
        if payload.end_date:
            stmt = stmt.where(IncomeTransaction.transaction_date <= payload.end_date)
        selected_txs = session.exec(
            stmt.order_by(IncomeTransaction.transaction_date.asc())
        ).all()
        if not selected_txs:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="No posted contributions found for this person in the selected date range.",
            )
        date_from = selected_txs[0].transaction_date
        date_to = selected_txs[-1].transaction_date
        donation_date_label = (
            date_from.isoformat()
            if date_from == date_to
            else f"{date_from.isoformat()} to {date_to.isoformat()}"
        )
        receipt_no = (
            selected_txs[0].reference_code
            if len(selected_txs) == 1
            else f"{selected_txs[0].reference_code} (+{len(selected_txs) - 1} more)"
        )

    total_amount = sum((to_money(t.amount) for t in selected_txs), ZERO)
    ref_codes = [t.reference_code for t in selected_txs]
    cert_ref = next_reference_code(session, "18A", date.today())
    issued_at = utc_now()
    issue_date_val = payload.issue_date or date.today()

    issuance = CertificateIssuance(
        certificate_reference=cert_ref,
        person_id=person.id,
        donor_name=person.full_name,
        donor_email=person.email,
        donor_address=person.address,
        donor_postal_code=person.postal_code,
        donation_transaction_ids=json.dumps(ref_codes),
        certified_amount=total_amount,
        donation_date_from=date_from,
        donation_date_to=date_to,
        payment_type=payload.payment_type,
        donation_purpose=payload.donation_purpose,
        issued_at=issued_at,
        generated_by_id=admin.id,
        created_at=issued_at,
    )
    session.add(issuance)
    session.flush()

    log_audit(
        session,
        action="CERTIFICATE_18A_ISSUED",
        user=admin,
        resource_type="certificate_issuance",
        resource_id=issuance.id,
        related_reference_code=cert_ref,
        details={
            "person_id": person.id,
            "donor_name": person.full_name,
            "certified_amount": format_money(total_amount),
            "payment_type": payload.payment_type,
            "donation_purpose": payload.donation_purpose,
            "transaction_count": len(ref_codes),
        },
        ip_address=get_client_ip(request),
    )
    session.commit()

    pdf_bytes = generate_18a_certificate_pdf(
        certificate_reference=cert_ref,
        donation_date_label=donation_date_label,
        receipt_no=receipt_no,
        donor_name=person.full_name,
        donor_address=person.address,
        postal_code=person.postal_code,
        donor_email=person.email,
        amount=total_amount,
        payment_type=payload.payment_type,
        donation_purpose=payload.donation_purpose,
        issue_date_label=issue_date_val.isoformat(),
        authorized_name=(payload.authorized_name or admin.full_name).strip(),
    )

    safe_name = "".join(c if c.isalnum() or c in "-_" else "_" for c in person.full_name)[:40]
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="18A-{safe_name}-{cert_ref}.pdf"'
        },
    )
