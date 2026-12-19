"""Authentication routes: login, logout, current user, change password."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import func, or_
from sqlmodel import Session, select

from app.core.config import get_settings
from app.core.deps import get_current_user
from app.core.rate_limit import SlidingWindowRateLimiter, get_client_ip
from app.core.security import (
    clear_auth_cookie,
    create_access_token,
    hash_password,
    set_auth_cookie,
    verify_password,
)
from app.db.session import get_session
from app.models.entities import User, UserRole, utc_now
from app.schemas.api import ChangePasswordRequest, LoginRequest, LoginResponse, UserPublic
from app.services.audit import log_audit

router = APIRouter(prefix="/auth", tags=["Authentication"])

_settings = get_settings()
login_rate_limiter = SlidingWindowRateLimiter(
    max_requests=_settings.login_rate_limit_max_attempts,
    window_seconds=_settings.login_rate_limit_window_seconds,
)


@router.post("/login", response_model=LoginResponse)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    session: Session = Depends(get_session),
) -> LoginResponse:
    ip = get_client_ip(request)
    identifier = payload.identifier.strip().lower()
    login_rate_limiter.check(f"login:{ip}")
    login_rate_limiter.check(f"login_id:{identifier}")

    user = session.exec(
        select(User).where(
            or_(
                func.lower(User.email) == identifier,
                func.lower(User.username) == identifier,
            )
        )
    ).first()

    if not user or not verify_password(payload.password, user.password_hash):
        log_audit(
            session,
            action="LOGIN_FAILED",
            username_snapshot=identifier,
            resource_type="auth",
            details={"reason": "invalid_credentials"},
            ip_address=ip,
        )
        session.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email/username or password.",
        )

    if not user.is_active:
        log_audit(
            session,
            action="LOGIN_FAILED",
            user=user,
            resource_type="auth",
            details={"reason": "account_inactive"},
            ip_address=ip,
        )
        session.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account has been deactivated. Contact the Super Admin.",
        )

    user.last_login_at = utc_now()
    session.add(user)

    log_audit(
        session,
        action="LOGIN_SUCCESS",
        user=user,
        resource_type="auth",
        details={"role": user.role},
        ip_address=ip,
    )
    session.commit()
    session.refresh(user)

    token = create_access_token(subject=user.id, role=user.role)
    set_auth_cookie(response, token)

    redirect_to = "/admin" if user.role == UserRole.SUPER_ADMIN.value else "/operator"
    return LoginResponse(user=UserPublic.model_validate(user), redirect_to=redirect_to)


@router.post("/logout")
def logout(
    request: Request,
    response: Response,
    session: Session = Depends(get_session),
) -> dict:
    ip = get_client_ip(request)
    # Best-effort audit log without failing logout if cookie is already expired
    try:
        from app.core.deps import _extract_token
        from app.core.security import decode_access_token

        token = _extract_token(request)
        if token:
            data = decode_access_token(token)
            user = session.get(User, data.get("sub"))
            if user:
                log_audit(
                    session,
                    action="LOGOUT",
                    user=user,
                    resource_type="auth",
                    ip_address=ip,
                )
                session.commit()
    except Exception:
        pass

    clear_auth_cookie(response)
    return {"message": "Logged out successfully."}


@router.get("/me", response_model=UserPublic)
def get_me(current_user: User = Depends(get_current_user)) -> UserPublic:
    return UserPublic.model_validate(current_user)


@router.post("/change-password")
def change_password(
    payload: ChangePasswordRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
) -> dict:
    if not verify_password(payload.current_password, current_user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )

    current_user.password_hash = hash_password(payload.new_password)
    current_user.updated_at = utc_now()
    session.add(current_user)
    log_audit(
        session,
        action="PASSWORD_CHANGED",
        user=current_user,
        resource_type="user",
        resource_id=current_user.id,
        ip_address=get_client_ip(request),
    )
    session.commit()
    return {"message": "Password updated successfully."}
