"""System settings routes (Super Admin only)."""
from __future__ import annotations

from typing import List

from fastapi import APIRouter, Depends, Request
from sqlmodel import Session, select

from app.core.config import get_settings
from app.core.deps import require_super_admin
from app.core.rate_limit import get_client_ip
from app.db.session import get_session
from app.models.entities import SystemSetting, User, utc_now
from app.schemas.api import SettingItem, SettingsUpdateRequest
from app.services.audit import log_audit

router = APIRouter(prefix="/admin/settings", tags=["Settings"])

ALLOWED_SETTING_KEYS = {
    "organization_name",
    "organization_address",
    "organization_phone",
    "fiscal_year_start_month",
    "receipt_instructions",
}


@router.get("", response_model=dict)
def get_system_settings(
    _admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> dict:
    cfg = get_settings()
    rows = session.exec(select(SystemSetting).order_by(SystemSetting.setting_key.asc())).all()
    items: List[SettingItem] = [
        SettingItem(
            setting_key=r.setting_key,
            setting_value=r.setting_value,
            description=r.description,
            updated_at=r.updated_at,
        )
        for r in rows
    ]
    return {
        "settings": [i.model_dump(mode="json") for i in items],
        "integrations": {
            "imagekit_configured": cfg.is_imagekit_configured,
            "max_receipt_size_mb": cfg.max_receipt_size_mb,
            "currency": cfg.currency,
            "database_driver": "sqlite" if cfg.normalized_database_url.startswith("sqlite") else "postgresql",
        },
    }


@router.patch("", response_model=dict)
def update_system_settings(
    payload: SettingsUpdateRequest,
    request: Request,
    admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> dict:
    updated: dict[str, str] = {}
    for key, value in payload.settings.items():
        if key not in ALLOWED_SETTING_KEYS:
            continue
        cleaned = value.strip()
        existing = session.exec(
            select(SystemSetting).where(SystemSetting.setting_key == key)
        ).first()
        if existing:
            existing.setting_value = cleaned
            existing.updated_by_id = admin.id
            existing.updated_at = utc_now()
            session.add(existing)
        else:
            session.add(
                SystemSetting(
                    setting_key=key,
                    setting_value=cleaned,
                    updated_by_id=admin.id,
                    updated_at=utc_now(),
                )
            )
        updated[key] = cleaned

    if updated:
        log_audit(
            session,
            action="SETTINGS_UPDATED",
            user=admin,
            resource_type="system_settings",
            details=updated,
            ip_address=get_client_ip(request),
        )
        session.commit()

    return {"updated": updated, "message": "Settings updated successfully."}
