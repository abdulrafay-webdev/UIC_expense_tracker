"""Password hashing and JWT authentication helpers."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any, Dict

import bcrypt
import jwt
from fastapi import Response

from app.core.config import Settings, get_settings


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def hash_password(password: str) -> str:
    salt = bcrypt.gensalt(rounds=12)
    return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    try:
        return bcrypt.checkpw(
            plain_password.encode("utf-8"),
            hashed_password.encode("utf-8"),
        )
    except Exception:
        return False


def create_access_token(
    subject: str,
    role: str,
    extra_claims: Dict[str, Any] | None = None,
    settings: Settings | None = None,
) -> str:
    cfg = settings or get_settings()
    now = utc_now()
    expire = now + timedelta(minutes=cfg.jwt_expire_minutes)
    payload: Dict[str, Any] = {
        "sub": subject,
        "role": role,
        "iat": int(now.timestamp()),
        "exp": int(expire.timestamp()),
    }
    if extra_claims:
        payload.update(extra_claims)
    return jwt.encode(payload, cfg.jwt_secret_key, algorithm=cfg.jwt_algorithm)


def decode_access_token(token: str, settings: Settings | None = None) -> Dict[str, Any]:
    cfg = settings or get_settings()
    return jwt.decode(token, cfg.jwt_secret_key, algorithms=[cfg.jwt_algorithm])


def set_auth_cookie(response: Response, token: str, settings: Settings | None = None) -> None:
    cfg = settings or get_settings()
    max_age = cfg.jwt_expire_minutes * 60
    samesite = cfg.cookie_samesite.lower()
    if samesite not in {"lax", "strict", "none"}:
        samesite = "lax"
    secure = cfg.cookie_secure or (samesite == "none")
    response.set_cookie(
        key=cfg.cookie_name,
        value=token,
        httponly=True,
        secure=secure,
        samesite=samesite,  # type: ignore[arg-type]
        max_age=max_age,
        path="/",
        domain=cfg.cookie_domain,
    )


def clear_auth_cookie(response: Response, settings: Settings | None = None) -> None:
    cfg = settings or get_settings()
    samesite = cfg.cookie_samesite.lower()
    if samesite not in {"lax", "strict", "none"}:
        samesite = "lax"
    secure = cfg.cookie_secure or (samesite == "none")
    response.delete_cookie(
        key=cfg.cookie_name,
        path="/",
        domain=cfg.cookie_domain,
        secure=secure,
        httponly=True,
        samesite=samesite,  # type: ignore[arg-type]
    )
