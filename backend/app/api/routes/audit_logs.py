"""Audit logs routes (Super Admin only)."""
from __future__ import annotations

import json
import math
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func
from sqlmodel import Session, select

from app.core.deps import require_super_admin
from app.db.session import get_session
from app.models.entities import AuditLog, User
from app.schemas.api import AuditLogResponse, PaginatedResponse

router = APIRouter(prefix="/admin/audit-logs", tags=["Audit Logs"])


@router.get("", response_model=PaginatedResponse)
def list_audit_logs(
    action: Optional[str] = Query(default=None, max_length=80),
    search: Optional[str] = Query(default=None, max_length=120),
    start_at: Optional[datetime] = None,
    end_at: Optional[datetime] = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
    _admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> PaginatedResponse:
    stmt = select(AuditLog)
    if action and action.strip():
        stmt = stmt.where(AuditLog.action == action.strip().upper())
    if start_at:
        stmt = stmt.where(AuditLog.created_at >= start_at)
    if end_at:
        stmt = stmt.where(AuditLog.created_at <= end_at)
    if search and search.strip():
        pat = f"%{search.strip().lower()}%"
        stmt = stmt.where(
            (func.lower(func.coalesce(AuditLog.username_snapshot, "")).like(pat))
            | (func.lower(AuditLog.action).like(pat))
            | (func.lower(func.coalesce(AuditLog.related_reference_code, "")).like(pat))
            | (func.lower(func.coalesce(AuditLog.details_json, "")).like(pat))
        )

    all_rows = session.exec(stmt.order_by(AuditLog.created_at.desc())).all()
    total = len(all_rows)
    total_pages = max(1, math.ceil(total / page_size))
    page_rows = all_rows[(page - 1) * page_size : page * page_size]

    items = []
    for row in page_rows:
        parsed_details = None
        if row.details_json:
            try:
                parsed_details = json.loads(row.details_json)
            except Exception:
                parsed_details = {"raw": row.details_json}
        items.append(
            AuditLogResponse(
                id=row.id,
                user_id=row.user_id,
                username_snapshot=row.username_snapshot,
                action=row.action,
                resource_type=row.resource_type,
                resource_id=row.resource_id,
                related_reference_code=row.related_reference_code,
                details=parsed_details,
                ip_address=row.ip_address,
                created_at=row.created_at,
            )
        )

    return PaginatedResponse(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )
