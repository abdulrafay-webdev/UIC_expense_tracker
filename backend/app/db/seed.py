"""CLI script to bootstrap the initial Super Admin user and default settings.

Usage:
    python -m app.db.seed

Requires SEED_ADMIN_PASSWORD (and optionally SEED_ADMIN_USERNAME, SEED_ADMIN_EMAIL,
SEED_ADMIN_FULL_NAME) in environment variables.
"""
from __future__ import annotations

import sys

from sqlmodel import Session, select

from app.core.config import get_settings
from app.core.security import hash_password
from app.db.session import create_all_tables, engine
from app.models.entities import SystemSetting, User, UserRole, utc_now

DEFAULT_SETTINGS = [
    ("organization_name", "Usmania Islamic Center", "Displayed organization name"),
    ("currency", "Rand", "Primary accounting currency code"),
    ("organization_address", "", "Official address shown on reports"),
    ("organization_phone", "", "Official contact phone number"),
    ("fiscal_year_start_month", "1", "Fiscal year start month (1-12)"),
]


def seed() -> None:
    settings = get_settings()
    create_all_tables()

    with Session(engine) as session:
        # Default system settings
        for key, value, desc in DEFAULT_SETTINGS:
            existing = session.exec(
                select(SystemSetting).where(SystemSetting.setting_key == key)
            ).first()
            if not existing:
                session.add(
                    SystemSetting(
                        setting_key=key,
                        setting_value=value,
                        description=desc,
                        updated_at=utc_now(),
                    )
                )

        # Initial Super Admin
        existing_admin = session.exec(
            select(User).where(User.role == UserRole.SUPER_ADMIN.value)
        ).first()
        if existing_admin:
            print(f"Super Admin already exists: {existing_admin.username} ({existing_admin.email})")
            session.commit()
            return

        if not settings.seed_admin_password or len(settings.seed_admin_password) < 8:
            print(
                "ERROR: SEED_ADMIN_PASSWORD must be set (minimum 8 characters) to bootstrap Super Admin.",
                file=sys.stderr,
            )
            sys.exit(1)

        admin = User(
            username=settings.seed_admin_username.strip().lower(),
            email=settings.seed_admin_email.strip().lower(),
            full_name=settings.seed_admin_full_name.strip(),
            password_hash=hash_password(settings.seed_admin_password),
            role=UserRole.SUPER_ADMIN.value,
            is_active=True,
            created_at=utc_now(),
            updated_at=utc_now(),
        )
        session.add(admin)
        session.commit()
        print(f"Created initial Super Admin: {admin.username} ({admin.email})")


if __name__ == "__main__":
    seed()
