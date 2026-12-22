"""Root API router assembling all route modules."""
from __future__ import annotations

from fastapi import APIRouter

from app.api.routes import (
    audit_logs,
    auth,
    certificates,
    dashboard,
    expenses,
    loans,
    opening_balances,
    receipts,
    reports,
    settings,
    transactions,
    users,
)
from app.api.routes.income import income_router, persons_router

api_router = APIRouter()

api_router.include_router(auth.router)
api_router.include_router(dashboard.router)
api_router.include_router(opening_balances.router)
api_router.include_router(income_router)
api_router.include_router(persons_router)
api_router.include_router(expenses.router)
api_router.include_router(loans.router)
api_router.include_router(certificates.router)
api_router.include_router(receipts.router)
api_router.include_router(transactions.router)
api_router.include_router(reports.router)
api_router.include_router(users.router)
api_router.include_router(audit_logs.router)
api_router.include_router(settings.router)
