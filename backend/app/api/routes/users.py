"""User Management routes (Super Admin only)."""
from __future__ import annotations

from typing import List

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func
from sqlmodel import Session, select

from app.core.deps import require_super_admin
from app.core.rate_limit import get_client_ip
from app.core.security import hash_password
from app.db.session import get_session
from app.models.entities import (
    ExpenseTransaction,
    ReceiptFile,
    TransactionStatus,
    User,
    UserRole,
    utc_now,
)
from app.schemas.api import (
    CreateUserRequest,
    ExpenseResponse,
    ReceiptResponse,
    UpdateUserRequest,
    UserWithStats,
)
from app.services.audit import log_audit
from app.services.ledger import format_money

router = APIRouter(prefix="/admin/users", tags=["Users"])


def _user_with_stats(session: Session, user: User) -> UserWithStats:
    cnt, total = session.exec(
        select(
            func.count(ExpenseTransaction.id),
            func.coalesce(func.sum(ExpenseTransaction.amount), 0),
        ).where(
            ExpenseTransaction.created_by_id == user.id,
            ExpenseTransaction.status == TransactionStatus.POSTED.value,
        )
    ).one()
    return UserWithStats(
        id=user.id,
        username=user.username,
        email=user.email,
        full_name=user.full_name,
        role=user.role,
        is_active=user.is_active,
        last_login_at=user.last_login_at,
        created_at=user.created_at,
        expense_count=int(cnt or 0),
        total_expense_amount=format_money(total),
    )


@router.get("", response_model=List[UserWithStats])
def list_users(
    _admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> List[UserWithStats]:
    users = session.exec(select(User).order_by(User.role.desc(), User.created_at.desc())).all()
    return [_user_with_stats(session, u) for u in users]


@router.post("", response_model=UserWithStats, status_code=status.HTTP_201_CREATED)
def create_user(
    payload: CreateUserRequest,
    request: Request,
    admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> UserWithStats:
    username = payload.username.strip().lower()
    email = str(payload.email).strip().lower()

    dup = session.exec(
        select(User).where(
            (func.lower(User.username) == username) | (func.lower(User.email) == email)
        )
    ).first()
    if dup:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A user with this username or email already exists.",
        )

    user = User(
        username=username,
        email=email,
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
        role=UserRole.EXPENSE_OPERATOR.value,
        is_active=True,
        created_at=utc_now(),
        updated_at=utc_now(),
    )
    session.add(user)
    session.flush()

    log_audit(
        session,
        action="USER_CREATED",
        user=admin,
        resource_type="user",
        resource_id=user.id,
        details={"username": user.username, "email": user.email, "role": user.role},
        ip_address=get_client_ip(request),
    )
    session.commit()
    session.refresh(user)
    return _user_with_stats(session, user)


@router.get("/{user_id}", response_model=UserWithStats)
def get_user(
    user_id: str,
    _admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> UserWithStats:
    user = session.get(User, user_id)
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")
    return _user_with_stats(session, user)


@router.patch("/{user_id}", response_model=UserWithStats)
def update_user(
    user_id: str,
    payload: UpdateUserRequest,
    request: Request,
    admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> UserWithStats:
    user = session.get(User, user_id)
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    changes: dict = {}
    if payload.full_name is not None:
        user.full_name = payload.full_name.strip()
        changes["full_name"] = user.full_name
    if payload.is_active is not None:
        if user.id == admin.id and not payload.is_active:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="You cannot deactivate your own Super Admin account.",
            )
        user.is_active = payload.is_active
        changes["is_active"] = payload.is_active
    if payload.new_password is not None:
        user.password_hash = hash_password(payload.new_password)
        changes["password_reset"] = True

    user.updated_at = utc_now()
    session.add(user)

    action = "USER_UPDATED"
    if "is_active" in changes and len(changes) == 1:
        action = "USER_ACTIVATED" if changes["is_active"] else "USER_DEACTIVATED"
    elif "password_reset" in changes and len(changes) == 1:
        action = "USER_PASSWORD_RESET"

    log_audit(
        session,
        action=action,
        user=admin,
        resource_type="user",
        resource_id=user.id,
        details={"username": user.username, **changes},
        ip_address=get_client_ip(request),
    )
    session.commit()
    session.refresh(user)
    return _user_with_stats(session, user)


@router.get("/{user_id}/expenses", response_model=List[ExpenseResponse])
def get_user_expenses(
    user_id: str,
    _admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> List[ExpenseResponse]:
    user = session.get(User, user_id)
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    rows = session.exec(
        select(ExpenseTransaction)
        .where(ExpenseTransaction.created_by_id == user_id)
        .order_by(ExpenseTransaction.expense_date.desc(), ExpenseTransaction.created_at.desc())
        .limit(100)
    ).all()

    exp_ids = [r.id for r in rows]
    receipts_map: dict[str, list[ReceiptFile]] = {}
    if exp_ids:
        for rf in session.exec(
            select(ReceiptFile).where(ReceiptFile.expense_transaction_id.in_(exp_ids))
        ).all():
            if rf.expense_transaction_id:
                receipts_map.setdefault(rf.expense_transaction_id, []).append(rf)

    return [
        ExpenseResponse(
            id=r.id,
            reference_code=r.reference_code,
            category=r.category,
            other_category_name=r.other_category_name,
            display_category=(
                f"Other ({r.other_category_name})"
                if r.category == "OTHER" and r.other_category_name
                else r.category.title()
            ),
            amount=format_money(r.amount),
            payment_method=r.payment_method,
            expense_date=r.expense_date,
            description=r.description,
            vendor_name=r.vendor_name,
            status=r.status,
            reversal_reason=r.reversal_reason,
            has_receipt=r.id in receipts_map,
            receipts=[
                ReceiptResponse(
                    id=rf.id,
                    expense_transaction_id=rf.expense_transaction_id,
                    imagekit_file_id=rf.imagekit_file_id,
                    image_url=rf.image_url,
                    original_filename=rf.original_filename,
                    mime_type=rf.mime_type,
                    size_bytes=rf.size_bytes,
                    uploaded_at=rf.uploaded_at,
                )
                for rf in receipts_map.get(r.id, [])
            ],
            created_by_id=r.created_by_id,
            created_by_name=user.full_name,
            created_at=r.created_at,
        )
        for r in rows
    ]
