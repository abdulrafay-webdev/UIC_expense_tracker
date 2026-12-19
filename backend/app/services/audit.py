"""Audit logging service for security and financial traceability."""
from __future__ import annotations

import json
from typing import Any, Optional

from sqlmodel import Session

from app.models.entities import AuditLog, User, utc_now


def log_audit(
    session: Session,
    *,
    action: str,
    user: Optional[User] = None,
    username_snapshot: Optional[str] = None,
    resource_type: Optional[str] = None,
    resource_id: Optional[str] = None,
    related_reference_code: Optional[str] = None,
    details: Optional[dict[str, Any]] = None,
    ip_address: Optional[str] = None,
) -> AuditLog:
    entry = AuditLog(
        user_id=user.id if user else None,
        username_snapshot=user.username if user else username_snapshot,
        action=action,
        resource_type=resource_type,
        resource_id=resource_id,
        related_reference_code=related_reference_code,
        details_json=json.dumps(details, default=str) if details is not None else None,
        ip_address=ip_address,
        created_at=utc_now(),
    )
    session.add(entry)
    return entry
