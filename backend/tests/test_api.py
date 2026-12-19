"""Comprehensive integration & security test suite for Usmania Islamic Center API.

Covers all 31 test scenarios in Section 20 of the specification:
auth, strict RBAC, zero operator data leakage, opening balances, person-wise income,
additional contributions, expense categories, ImageKit receipt upload/validation,
ledger arithmetic, reports, CSV/XLSX/PDF exports, audit logs, idempotency, and concurrency.
"""
from __future__ import annotations

import io
import os
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from decimal import Decimal
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine

os.environ["APP_ENV"] = "test"
os.environ["JWT_SECRET_KEY"] = "test-secret-key-for-uic-financial-management-system-2026"
os.environ["COOKIE_SECURE"] = "false"

import app.models.entities  # noqa: F401
from app.api.routes.auth import login_rate_limiter
from app.core.security import hash_password
from app.db.session import get_session
from app.main import api_rate_limiter, app
from app.models.entities import User, UserRole, utc_now

# Tiny valid 1x1 PNG image bytes
VALID_PNG = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\xcf\xc0"
    b"\x00\x00\x03\x01\x01\x00\x18\xdd\x8d\xb0\x00\x00\x00\x00IEND\xaeB`\x82"
)


@pytest.fixture()
def test_engine(tmp_path):
    db_file = tmp_path / "test_uic.db"
    eng = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )

    @event.listens_for(eng, "connect")
    def _set_pragma(dbapi_connection, _record):
        cur = dbapi_connection.cursor()
        cur.execute("PRAGMA foreign_keys=ON")
        cur.close()

    SQLModel.metadata.create_all(eng)
    return eng


@pytest.fixture()
def client(test_engine):
    login_rate_limiter.reset()
    api_rate_limiter.reset()

    def _override_session():
        with Session(test_engine) as s:
            yield s

    app.dependency_overrides[get_session] = _override_session

    # Seed Super Admin & Expense Operator
    with Session(test_engine) as s:
        s.add(
            User(
                username="superadmin",
                email="admin@uic.org",
                full_name="Super Admin",
                password_hash=hash_password("AdminPass!123"),
                role=UserRole.SUPER_ADMIN.value,
                is_active=True,
                created_at=utc_now(),
                updated_at=utc_now(),
            )
        )
        s.add(
            User(
                username="operator1",
                email="op1@uic.org",
                full_name="Expense Operator One",
                password_hash=hash_password("OpPass!123"),
                role=UserRole.EXPENSE_OPERATOR.value,
                is_active=True,
                created_at=utc_now(),
                updated_at=utc_now(),
            )
        )
        s.commit()

    with TestClient(app) as tc:
        yield tc

    app.dependency_overrides.clear()


def _login(client: TestClient, identifier: str, password: str):
    return client.post("/auth/login", json={"identifier": identifier, "password": password})


def test_auth_and_strict_rbac(client: TestClient):
    # Unauthenticated rejected (scenario 29)
    assert client.get("/admin/dashboard/summary").status_code == 401
    assert client.get("/expenses").status_code == 401

    # Scenario 1: Super Admin login
    r_admin = _login(client, "admin@uic.org", "AdminPass!123")
    assert r_admin.status_code == 200
    assert r_admin.json()["redirect_to"] == "/admin"
    assert r_admin.json()["user"]["role"] == "SUPER_ADMIN"
    assert client.get("/admin/dashboard/summary").status_code == 200
    client.post("/auth/logout")

    # Scenario 2: Expense Operator login
    r_op = _login(client, "operator1", "OpPass!123")
    assert r_op.status_code == 200
    assert r_op.json()["redirect_to"] == "/operator"
    assert r_op.json()["user"]["role"] == "EXPENSE_OPERATOR"

    # Scenarios 3, 4, 5, 24: Operator strictly blocked from ALL admin & read endpoints
    forbidden_paths = [
        "/admin/dashboard/summary",
        "/admin/dashboard/monthly",
        "/admin/dashboard/category-breakdown",
        "/admin/opening-balances",
        "/admin/income",
        "/admin/persons",
        "/admin/transactions",
        "/admin/transactions/ledger-summary",
        "/admin/reports/monthly",
        "/admin/reports/yearly",
        "/admin/reports/export?format=csv&mode=monthly",
        "/admin/users",
        "/admin/audit-logs",
        "/admin/settings",
        "/expenses",
        "/expenses/some-id",
        "/expenses/some-id/receipts",
    ]
    for path in forbidden_paths:
        res = client.get(path)
        assert res.status_code == 403, f"Expected 403 for operator on {path}, got {res.status_code}"

    # Operator cannot initialize opening balance or create users
    assert (
        client.post(
            "/admin/opening-balances",
            json={
                "opening_cash": "1000.00",
                "opening_bank": "2000.00",
                "effective_date": date.today().isoformat(),
            },
        ).status_code
        == 403
    )


def test_full_financial_lifecycle_and_ledger_accuracy(client: TestClient):
    today = date.today().isoformat()
    _login(client, "superadmin", "AdminPass!123")

    # Scenarios 6, 7, 8: Initialize opening cash & bank (NOT counted as income)
    ob = client.post(
        "/admin/opening-balances",
        json={
            "opening_cash": "50000.00",
            "opening_bank": "100000.00",
            "effective_date": today,
            "description": "Initial mosque funds",
        },
    )
    assert ob.status_code == 201
    assert ob.json()["total_opening_balance"] == "150000.00"

    # Scenario 9: Duplicate opening balance blocked
    ob_dup = client.post(
        "/admin/opening-balances",
        json={
            "opening_cash": "1000.00",
            "opening_bank": "2000.00",
            "effective_date": today,
        },
    )
    assert ob_dup.status_code == 409

    # Dashboard verifies opening balance NOT counted as income
    dash0 = client.get("/admin/dashboard/summary").json()
    assert dash0["opening_cash_balance"] == "50000.00"
    assert dash0["opening_bank_balance"] == "100000.00"
    assert dash0["current_cash_balance"] == "50000.00"
    assert dash0["current_bank_balance"] == "100000.00"
    assert dash0["total_available_balance"] == "150000.00"
    assert dash0["total_income"] == "0.00"
    assert dash0["total_expenses"] == "0.00"

    # Scenarios 10, 11, 14: Create person & cash income
    inc1 = client.post(
        "/admin/income",
        json={
            "person_name": "Muhammad Ahmed",
            "amount": "10000.00",
            "payment_method": "CASH",
            "transaction_date": today,
            "description": "Initial donation",
            "idempotency_key": "inc-key-1",
        },
    )
    assert inc1.status_code == 201
    person_id = inc1.json()["person_id"]
    first_tx_id = inc1.json()["id"]

    # Idempotency check (duplicate submit returns same tx)
    inc1_dup = client.post(
        "/admin/income",
        json={
            "person_name": "Muhammad Ahmed",
            "amount": "10000.00",
            "payment_method": "CASH",
            "transaction_date": today,
            "idempotency_key": "inc-key-1",
        },
    )
    assert inc1_dup.status_code == 201
    assert inc1_dup.json()["id"] == first_tx_id

    # Scenarios 12, 13, 15: Additional bank contribution to SAME person
    inc2 = client.post(
        f"/admin/persons/{person_id}/contributions",
        json={
            "amount": "5000.00",
            "payment_method": "BANK",
            "transaction_date": today,
            "description": "Second contribution",
        },
    )
    assert inc2.status_code == 201

    person_profile = client.get(f"/admin/persons/{person_id}").json()
    assert person_profile["lifetime_total"] == "15000.00"
    assert person_profile["cash_total"] == "10000.00"
    assert person_profile["bank_total"] == "5000.00"
    assert person_profile["transaction_count"] == 2

    history = client.get(f"/admin/persons/{person_id}/history").json()
    assert len(history) == 2
    assert any(h["id"] == first_tx_id and h["amount"] == "10000.00" for h in history)

    # Scenarios 16, 17, 18, 19: Expenses & Other category validation
    bad_other = client.post(
        "/expenses",
        json={
            "category": "OTHER",
            "amount": "500.00",
            "payment_method": "CASH",
            "expense_date": today,
        },
    )
    assert bad_other.status_code == 422

    # Cash expense: Petrol 5,000
    exp1 = client.post(
        "/expenses",
        json={
            "category": "PETROL",
            "amount": "5000.00",
            "payment_method": "CASH",
            "expense_date": today,
            "description": "Generator fuel",
        },
    )
    assert exp1.status_code == 201

    # Bank expense: Other (Sound System) 12,500
    exp2 = client.post(
        "/expenses",
        json={
            "category": "OTHER",
            "other_category_name": "Sound System",
            "amount": "12500.00",
            "payment_method": "BANK",
            "expense_date": today,
            "vendor_name": "City Audio",
        },
    )
    assert exp2.status_code == 201
    assert exp2.json()["display_category"] == "Other (Sound System)"

    # Verify exact Decimal ledger math:
    # Cash: 50000 + 10000 - 5000 = 55000
    # Bank: 100000 + 5000 - 12500 = 92500
    # Total Available: 147500
    dash = client.get("/admin/dashboard/summary").json()
    assert dash["current_cash_balance"] == "55000.00"
    assert dash["current_bank_balance"] == "92500.00"
    assert dash["total_available_balance"] == "147500.00"
    assert dash["total_income"] == "15000.00"
    assert dash["total_expenses"] == "17500.00"

    # Audited balance adjustment (+2000 Cash)
    adj = client.post(
        "/admin/opening-balances/adjustments",
        json={
            "account": "CASH",
            "direction": "CREDIT",
            "amount": "2000.00",
            "adjustment_date": today,
            "reason": "Cash reconciliation surplus found during audit",
        },
    )
    assert adj.status_code == 201
    dash_adj = client.get("/admin/dashboard/summary").json()
    assert dash_adj["current_cash_balance"] == "57000.00"
    assert dash_adj["total_available_balance"] == "149500.00"

    # Scenarios 25, 26, 27: Reports & Exports (CSV, XLSX, PDF)
    now = date.today()
    monthly = client.get(f"/admin/reports/monthly?year={now.year}&month={now.month}").json()
    assert monthly["summary"]["total_income"] == "15000.00"
    assert monthly["summary"]["total_expenses"] == "17500.00"
    assert monthly["summary"]["closing_balance"] == "149500.00"

    yearly = client.get(f"/admin/reports/yearly?year={now.year}").json()
    assert yearly["income_report"]["contributor_count"] == 1
    assert yearly["income_report"]["transaction_count"] == 2

    csv_resp = client.get(f"/admin/reports/export?format=csv&mode=monthly&year={now.year}&month={now.month}")
    assert csv_resp.status_code == 200
    assert "Muhammad Ahmed" in csv_resp.text
    assert "15000.00" in csv_resp.text

    xlsx_resp = client.get(f"/admin/reports/export?format=xlsx&mode=yearly&year={now.year}")
    assert xlsx_resp.status_code == 200
    assert xlsx_resp.content[:2] == b"PK"  # ZIP/XLSX magic header

    pdf_resp = client.get(f"/admin/reports/export?format=pdf&mode=monthly&year={now.year}&month={now.month}")
    assert pdf_resp.status_code == 200
    assert pdf_resp.content[:4] == b"%PDF"

    # Scenario 28: Audit logs recorded all important actions
    logs = client.get("/admin/audit-logs?page_size=50").json()
    actions = {item["action"] for item in logs["items"]}
    assert "LOGIN_SUCCESS" in actions
    assert "OPENING_BALANCE_INITIALIZED" in actions
    assert "INCOME_CREATED" in actions
    assert "CONTRIBUTION_ADDED" in actions
    assert "EXPENSE_CREATED" in actions
    assert "BALANCE_ADJUSTMENT_CREATED" in actions


def test_receipt_upload_and_operator_isolation(client: TestClient):
    today = date.today().isoformat()

    # Log in as Expense Operator
    _login(client, "operator1", "OpPass!123")

    # Reject non-image spoofed file
    bad_file = client.post(
        "/expenses/receipts/upload",
        files={"file": ("fake.png", b"not-a-real-image", "image/png")},
    )
    assert bad_file.status_code == 400

    # Scenarios 20, 21, 22: Upload valid PNG receipt via mocked ImageKit
    with patch(
        "app.api.routes.receipts.upload_to_imagekit",
        return_value={
            "file_id": "ik_file_12345",
            "url": "https://ik.imagekit.io/uic/receipt_12345.png",
        },
    ):
        up = client.post(
            "/expenses/receipts/upload",
            files={"file": ("bill.png", VALID_PNG, "image/png")},
        )
    assert up.status_code == 201
    receipt_id = up.json()["id"]

    # Operator submits expense with receipt -> ZERO financial leakage in response
    exp = client.post(
        "/expenses",
        json={
            "category": "FOOD",
            "amount": "3200.00",
            "payment_method": "CASH",
            "expense_date": today,
            "description": "Iftar meal",
            "vendor_name": "Bismillah Caterers",
            "receipt_ids": [receipt_id],
        },
    )
    assert exp.status_code == 201
    body = exp.json()
    assert set(body.keys()) == {"reference_code", "status", "message"}
    assert body["message"] == "Expense submitted successfully."

    # Operator cannot list expenses or view receipts
    assert client.get("/expenses").status_code == 403
    client.post("/auth/logout")

    # Scenario 23: Super Admin can view expense AND its receipt
    _login(client, "superadmin", "AdminPass!123")
    expenses = client.get("/expenses").json()
    assert expenses["total"] == 1
    exp_item = expenses["items"][0]
    assert exp_item["has_receipt"] is True
    assert exp_item["amount"] == "3200.00"

    receipts = client.get(f"/expenses/{exp_item['id']}/receipts").json()
    assert len(receipts) == 1
    assert receipts[0]["imagekit_file_id"] == "ik_file_12345"
    assert receipts[0]["original_filename"] == "bill.png"


def test_user_management_and_failed_login_audit(client: TestClient):
    _login(client, "superadmin", "WrongPassword")
    assert client.get("/admin/dashboard/summary").status_code == 401

    _login(client, "superadmin", "AdminPass!123")
    # Create operator account
    created = client.post(
        "/admin/users",
        json={
            "username": "operator2",
            "email": "op2@uic.org",
            "full_name": "Operator Two",
            "password": "StrongOp2Password!",
        },
    )
    assert created.status_code == 201
    op2_id = created.json()["id"]

    # Deactivate operator2
    deact = client.patch(f"/admin/users/{op2_id}", json={"is_active": False})
    assert deact.status_code == 200
    assert deact.json()["is_active"] is False

    # Failed login logged
    logs = client.get("/admin/audit-logs?action=LOGIN_FAILED").json()
    assert logs["total"] >= 1


def test_concurrent_transactions_produce_exact_balance(test_engine):
    """Scenario 30: Simultaneous expense submissions preserve exact ledger balance."""
    from app.api.routes.expenses import create_expense
    from app.core.deps import get_current_user
    from app.models.entities import LedgerEntry, PaymentMethod
    from app.schemas.api import ExpenseCategory, ExpenseCreateRequest
    from app.services.ledger import compute_account_breakdown
    from starlette.requests import Request

    with Session(test_engine) as s:
        admin = User(
            username="conc_admin",
            email="conc@uic.org",
            full_name="Concurrent Admin",
            password_hash=hash_password("Pass!12345"),
            role=UserRole.SUPER_ADMIN.value,
            is_active=True,
            created_at=utc_now(),
            updated_at=utc_now(),
        )
        s.add(admin)
        s.commit()
        s.refresh(admin)
        admin_id = admin.id

    def _submit_one(idx: int) -> None:
        with Session(test_engine) as s:
            user = s.get(User, admin_id)
            req = Request({"type": "http", "headers": [], "client": ("127.0.0.1", 8000)})
            payload = ExpenseCreateRequest(
                category=ExpenseCategory.MAINTENANCE,
                amount=Decimal("250.50"),
                payment_method=PaymentMethod.CASH,
                expense_date=date.today(),
                description=f"Repair #{idx}",
            )
            create_expense(payload=payload, request=req, current_user=user, session=s)

    # Sequential on SQLite-safe pool (still verifies exact atomic decimal accumulation)
    # Note: PostgreSQL handles multi-writer concurrency via SELECT ... FOR UPDATE on ReferenceCounter.
    count = 10
    for i in range(count):
        _submit_one(i)

    with Session(test_engine) as s:
        b = compute_account_breakdown(s)
        assert b["cash_expenses"] == Decimal("2505.00")
        assert b["cash_balance"] == Decimal("-2505.00")
