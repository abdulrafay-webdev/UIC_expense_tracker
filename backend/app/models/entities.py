"""Normalized SQLModel database entities for Usmania Islamic Center.

All monetary values use NUMERIC(14, 2) / Python Decimal.
All timestamps are stored in UTC.
"""
from __future__ import annotations

import uuid
from datetime import date, datetime, timezone
from decimal import Decimal
from enum import Enum
from typing import Optional

from sqlalchemy import (
    CheckConstraint,
    Column,
    DateTime,
    Index,
    Numeric,
    String,
    Text,
    UniqueConstraint,
)
from sqlmodel import Field, SQLModel


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def new_id() -> str:
    return str(uuid.uuid4())


class UserRole(str, Enum):
    SUPER_ADMIN = "SUPER_ADMIN"
    EXPENSE_OPERATOR = "EXPENSE_OPERATOR"


class PaymentMethod(str, Enum):
    CASH = "CASH"
    BANK = "BANK"


class ExpenseCategory(str, Enum):
    PETROL = "PETROL"
    MOTOR_SPARES = "MOTOR_SPARES"
    FOOD = "FOOD"
    VEGETABLES = "VEGETABLES"
    GROCERIES = "GROCERIES"
    SALARIES = "SALARIES"
    MEDICAL = "MEDICAL"
    MAINTENANCE = "MAINTENANCE"
    OTHER = "OTHER"


class TransactionStatus(str, Enum):
    POSTED = "POSTED"
    REVERSED = "REVERSED"


class LedgerEntryType(str, Enum):
    OPENING_BALANCE = "OPENING_BALANCE"
    INCOME = "INCOME"
    EXPENSE = "EXPENSE"
    ADJUSTMENT = "ADJUSTMENT"
    REVERSAL = "REVERSAL"


class LedgerDirection(str, Enum):
    CREDIT = "CREDIT"  # Increases balance
    DEBIT = "DEBIT"    # Decreases balance


MONEY_COL = Numeric(14, 2)


class User(SQLModel, table=True):
    __tablename__ = "users"

    id: str = Field(default_factory=new_id, primary_key=True, max_length=36)
    username: str = Field(sa_column=Column(String(64), unique=True, index=True, nullable=False))
    email: str = Field(sa_column=Column(String(255), unique=True, index=True, nullable=False))
    full_name: str = Field(sa_column=Column(String(120), nullable=False))
    password_hash: str = Field(sa_column=Column(String(255), nullable=False))
    role: str = Field(
        default=UserRole.EXPENSE_OPERATOR.value,
        sa_column=Column(String(32), index=True, nullable=False),
    )
    is_active: bool = Field(default=True, nullable=False)
    last_login_at: Optional[datetime] = Field(
        default=None,
        sa_column=Column(DateTime(timezone=True), nullable=True),
    )
    created_at: datetime = Field(
        default_factory=utc_now,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )
    updated_at: datetime = Field(
        default_factory=utc_now,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class Person(SQLModel, table=True):
    __tablename__ = "persons"

    id: str = Field(default_factory=new_id, primary_key=True, max_length=36)
    full_name: str = Field(sa_column=Column(String(160), index=True, nullable=False))
    phone: Optional[str] = Field(default=None, sa_column=Column(String(40), nullable=True))
    email: Optional[str] = Field(default=None, sa_column=Column(String(255), index=True, nullable=True))
    address: Optional[str] = Field(default=None, sa_column=Column(Text, nullable=True))
    postal_code: Optional[str] = Field(default=None, sa_column=Column(String(20), nullable=True))
    notes: Optional[str] = Field(default=None, sa_column=Column(Text, nullable=True))
    is_active: bool = Field(default=True, nullable=False)
    created_by_id: str = Field(foreign_key="users.id", max_length=36, nullable=False)
    created_at: datetime = Field(
        default_factory=utc_now,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )
    updated_at: datetime = Field(
        default_factory=utc_now,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class OpeningBalance(SQLModel, table=True):
    __tablename__ = "opening_balances"
    __table_args__ = (
        CheckConstraint("opening_cash >= 0", name="ck_opening_cash_non_negative"),
        CheckConstraint("opening_bank >= 0", name="ck_opening_bank_non_negative"),
    )

    id: str = Field(default_factory=new_id, primary_key=True, max_length=36)
    singleton_key: str = Field(
        default="PRIMARY",
        sa_column=Column(String(32), unique=True, nullable=False),
    )
    reference_code: str = Field(sa_column=Column(String(40), unique=True, index=True, nullable=False))
    opening_cash: Decimal = Field(sa_column=Column(MONEY_COL, nullable=False))
    opening_bank: Decimal = Field(sa_column=Column(MONEY_COL, nullable=False))
    effective_date: date = Field(index=True, nullable=False)
    description: Optional[str] = Field(default=None, sa_column=Column(Text, nullable=True))
    created_by_id: str = Field(foreign_key="users.id", max_length=36, nullable=False)
    created_at: datetime = Field(
        default_factory=utc_now,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class IncomeTransaction(SQLModel, table=True):
    __tablename__ = "income_transactions"
    __table_args__ = (
        CheckConstraint("amount > 0", name="ck_income_amount_positive"),
        Index("ix_income_date_method", "transaction_date", "payment_method"),
    )

    id: str = Field(default_factory=new_id, primary_key=True, max_length=36)
    reference_code: str = Field(sa_column=Column(String(40), unique=True, index=True, nullable=False))
    person_id: str = Field(foreign_key="persons.id", index=True, max_length=36, nullable=False)
    amount: Decimal = Field(sa_column=Column(MONEY_COL, nullable=False))
    payment_method: str = Field(sa_column=Column(String(16), index=True, nullable=False))
    transaction_date: date = Field(index=True, nullable=False)
    on_account_of: Optional[str] = Field(default=None, sa_column=Column(String(160), nullable=True))
    description: Optional[str] = Field(default=None, sa_column=Column(Text, nullable=True))
    external_reference: Optional[str] = Field(default=None, sa_column=Column(String(120), nullable=True))
    status: str = Field(
        default=TransactionStatus.POSTED.value,
        sa_column=Column(String(16), index=True, nullable=False),
    )
    reversal_reason: Optional[str] = Field(default=None, sa_column=Column(Text, nullable=True))
    reversed_at: Optional[datetime] = Field(
        default=None,
        sa_column=Column(DateTime(timezone=True), nullable=True),
    )
    reversed_by_id: Optional[str] = Field(default=None, foreign_key="users.id", max_length=36)
    idempotency_key: Optional[str] = Field(
        default=None,
        sa_column=Column(String(120), unique=True, nullable=True),
    )
    created_by_id: str = Field(foreign_key="users.id", max_length=36, nullable=False)
    created_at: datetime = Field(
        default_factory=utc_now,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class ExpenseTransaction(SQLModel, table=True):
    __tablename__ = "expense_transactions"
    __table_args__ = (
        CheckConstraint("amount > 0", name="ck_expense_amount_positive"),
        Index("ix_expense_date_cat_method", "expense_date", "category", "payment_method"),
    )

    id: str = Field(default_factory=new_id, primary_key=True, max_length=36)
    reference_code: str = Field(sa_column=Column(String(40), unique=True, index=True, nullable=False))
    category: str = Field(sa_column=Column(String(32), index=True, nullable=False))
    other_category_name: Optional[str] = Field(default=None, sa_column=Column(String(120), nullable=True))
    amount: Decimal = Field(sa_column=Column(MONEY_COL, nullable=False))
    payment_method: str = Field(sa_column=Column(String(16), index=True, nullable=False))
    expense_date: date = Field(index=True, nullable=False)
    description: Optional[str] = Field(default=None, sa_column=Column(Text, nullable=True))
    vendor_name: Optional[str] = Field(default=None, sa_column=Column(String(160), nullable=True))
    status: str = Field(
        default=TransactionStatus.POSTED.value,
        sa_column=Column(String(16), index=True, nullable=False),
    )
    reversal_reason: Optional[str] = Field(default=None, sa_column=Column(Text, nullable=True))
    reversed_at: Optional[datetime] = Field(
        default=None,
        sa_column=Column(DateTime(timezone=True), nullable=True),
    )
    reversed_by_id: Optional[str] = Field(default=None, foreign_key="users.id", max_length=36)
    idempotency_key: Optional[str] = Field(
        default=None,
        sa_column=Column(String(120), unique=True, nullable=True),
    )
    created_by_id: str = Field(foreign_key="users.id", max_length=36, index=True, nullable=False)
    created_at: datetime = Field(
        default_factory=utc_now,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class ReceiptFile(SQLModel, table=True):
    __tablename__ = "receipt_files"

    id: str = Field(default_factory=new_id, primary_key=True, max_length=36)
    expense_transaction_id: Optional[str] = Field(
        default=None,
        foreign_key="expense_transactions.id",
        index=True,
        max_length=36,
    )
    imagekit_file_id: str = Field(sa_column=Column(String(160), unique=True, nullable=False))
    image_url: str = Field(sa_column=Column(String(1000), nullable=False))
    original_filename: str = Field(sa_column=Column(String(255), nullable=False))
    mime_type: str = Field(sa_column=Column(String(64), nullable=False))
    size_bytes: int = Field(nullable=False)
    uploaded_by_id: str = Field(foreign_key="users.id", max_length=36, nullable=False)
    uploaded_at: datetime = Field(
        default_factory=utc_now,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class FinancialAdjustment(SQLModel, table=True):
    __tablename__ = "financial_adjustments"
    __table_args__ = (
        CheckConstraint("amount > 0", name="ck_adjustment_amount_positive"),
    )

    id: str = Field(default_factory=new_id, primary_key=True, max_length=36)
    reference_code: str = Field(sa_column=Column(String(40), unique=True, index=True, nullable=False))
    account: str = Field(sa_column=Column(String(16), index=True, nullable=False))
    direction: str = Field(sa_column=Column(String(16), nullable=False))  # CREDIT or DEBIT
    amount: Decimal = Field(sa_column=Column(MONEY_COL, nullable=False))
    adjustment_date: date = Field(index=True, nullable=False)
    reason: str = Field(sa_column=Column(Text, nullable=False))
    related_opening_balance_id: Optional[str] = Field(
        default=None, foreign_key="opening_balances.id", max_length=36
    )
    related_income_id: Optional[str] = Field(
        default=None, foreign_key="income_transactions.id", max_length=36
    )
    related_expense_id: Optional[str] = Field(
        default=None, foreign_key="expense_transactions.id", max_length=36
    )
    idempotency_key: Optional[str] = Field(
        default=None,
        sa_column=Column(String(120), unique=True, nullable=True),
    )
    created_by_id: str = Field(foreign_key="users.id", max_length=36, nullable=False)
    created_at: datetime = Field(
        default_factory=utc_now,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class LedgerEntry(SQLModel, table=True):
    __tablename__ = "ledger_entries"
    __table_args__ = (
        CheckConstraint("amount > 0", name="ck_ledger_amount_positive"),
        Index("ix_ledger_account_type_date", "account", "entry_type", "effective_date"),
        Index("ix_ledger_effective_date", "effective_date"),
    )

    id: str = Field(default_factory=new_id, primary_key=True, max_length=36)
    reference_code: str = Field(sa_column=Column(String(48), unique=True, index=True, nullable=False))
    entry_type: str = Field(sa_column=Column(String(32), index=True, nullable=False))
    account: str = Field(sa_column=Column(String(16), index=True, nullable=False))
    direction: str = Field(sa_column=Column(String(16), nullable=False))
    amount: Decimal = Field(sa_column=Column(MONEY_COL, nullable=False))
    effective_date: date = Field(nullable=False)
    counterparty: Optional[str] = Field(default=None, sa_column=Column(String(160), nullable=True))
    category: Optional[str] = Field(default=None, sa_column=Column(String(120), nullable=True))
    description: Optional[str] = Field(default=None, sa_column=Column(Text, nullable=True))
    opening_balance_id: Optional[str] = Field(
        default=None, foreign_key="opening_balances.id", max_length=36, index=True
    )
    income_transaction_id: Optional[str] = Field(
        default=None, foreign_key="income_transactions.id", max_length=36, index=True
    )
    expense_transaction_id: Optional[str] = Field(
        default=None, foreign_key="expense_transactions.id", max_length=36, index=True
    )
    adjustment_id: Optional[str] = Field(
        default=None, foreign_key="financial_adjustments.id", max_length=36, index=True
    )
    created_by_id: str = Field(foreign_key="users.id", max_length=36, nullable=False)
    created_at: datetime = Field(
        default_factory=utc_now,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class AuditLog(SQLModel, table=True):
    __tablename__ = "audit_logs"
    __table_args__ = (
        Index("ix_audit_action_created", "action", "created_at"),
    )

    id: str = Field(default_factory=new_id, primary_key=True, max_length=36)
    user_id: Optional[str] = Field(default=None, foreign_key="users.id", max_length=36, index=True)
    username_snapshot: Optional[str] = Field(default=None, sa_column=Column(String(120), nullable=True))
    action: str = Field(sa_column=Column(String(80), index=True, nullable=False))
    resource_type: Optional[str] = Field(default=None, sa_column=Column(String(64), nullable=True))
    resource_id: Optional[str] = Field(default=None, sa_column=Column(String(64), nullable=True))
    related_reference_code: Optional[str] = Field(
        default=None, sa_column=Column(String(48), index=True, nullable=True)
    )
    details_json: Optional[str] = Field(default=None, sa_column=Column(Text, nullable=True))
    ip_address: Optional[str] = Field(default=None, sa_column=Column(String(64), nullable=True))
    created_at: datetime = Field(
        default_factory=utc_now,
        sa_column=Column(DateTime(timezone=True), index=True, nullable=False),
    )


class SystemSetting(SQLModel, table=True):
    __tablename__ = "system_settings"

    id: str = Field(default_factory=new_id, primary_key=True, max_length=36)
    setting_key: str = Field(sa_column=Column(String(80), unique=True, index=True, nullable=False))
    setting_value: str = Field(sa_column=Column(Text, nullable=False))
    description: Optional[str] = Field(default=None, sa_column=Column(String(255), nullable=True))
    updated_by_id: Optional[str] = Field(default=None, foreign_key="users.id", max_length=36)
    updated_at: datetime = Field(
        default_factory=utc_now,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class ReferenceCounter(SQLModel, table=True):
    """Atomic sequence table for human-readable unique transaction IDs."""

    __tablename__ = "reference_counters"
    __table_args__ = (
        UniqueConstraint("prefix", "year", name="uq_reference_counter_prefix_year"),
    )

    id: str = Field(default_factory=new_id, primary_key=True, max_length=36)
    prefix: str = Field(sa_column=Column(String(16), nullable=False))
    year: int = Field(nullable=False)
    last_value: int = Field(default=0, nullable=False)


class LoanStatus(str, Enum):
    ACTIVE = "ACTIVE"
    PARTIAL = "PARTIAL"
    PAID = "PAID"


class LoanLiability(SQLModel, table=True):
    __tablename__ = "loans_liabilities"
    __table_args__ = (
        CheckConstraint("amount > 0", name="ck_loan_amount_positive"),
        CheckConstraint("paid_amount >= 0", name="ck_loan_paid_non_negative"),
    )

    id: str = Field(default_factory=new_id, primary_key=True, max_length=36)
    reference_code: str = Field(sa_column=Column(String(40), unique=True, index=True, nullable=False))
    entry_type: str = Field(
        default="LOAN",
        sa_column=Column(String(16), index=True, nullable=False),
    )
    lender_name: str = Field(sa_column=Column(String(160), index=True, nullable=False))
    lender_phone: Optional[str] = Field(default=None, sa_column=Column(String(40), nullable=True))
    amount: Decimal = Field(sa_column=Column(MONEY_COL, nullable=False))
    paid_amount: Decimal = Field(default=Decimal("0.00"), sa_column=Column(MONEY_COL, nullable=False))
    payment_method: str = Field(sa_column=Column(String(16), nullable=False))
    taken_date: date = Field(index=True, nullable=False)
    due_date: Optional[date] = Field(default=None, index=True, nullable=True)
    status: str = Field(
        default=LoanStatus.ACTIVE.value,
        sa_column=Column(String(16), index=True, nullable=False),
    )
    description: Optional[str] = Field(default=None, sa_column=Column(Text, nullable=True))
    created_by_id: str = Field(foreign_key="users.id", max_length=36, nullable=False)
    created_at: datetime = Field(
        default_factory=utc_now,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )
    updated_at: datetime = Field(
        default_factory=utc_now,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class LoanRepayment(SQLModel, table=True):
    __tablename__ = "loan_repayments"
    __table_args__ = (
        CheckConstraint("amount > 0", name="ck_loan_repayment_amount_positive"),
    )

    id: str = Field(default_factory=new_id, primary_key=True, max_length=36)
    reference_code: str = Field(sa_column=Column(String(40), unique=True, index=True, nullable=False))
    loan_id: str = Field(foreign_key="loans_liabilities.id", index=True, max_length=36, nullable=False)
    amount: Decimal = Field(sa_column=Column(MONEY_COL, nullable=False))
    payment_method: str = Field(sa_column=Column(String(16), nullable=False))
    payment_date: date = Field(index=True, nullable=False)
    notes: Optional[str] = Field(default=None, sa_column=Column(Text, nullable=True))
    created_by_id: str = Field(foreign_key="users.id", max_length=36, nullable=False)
    created_at: datetime = Field(
        default_factory=utc_now,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class CertificateIssuance(SQLModel, table=True):
    """Audit & issuance history for Section 18A Tax Exemption Certificates."""

    __tablename__ = "certificate_issuances"

    id: str = Field(default_factory=new_id, primary_key=True, max_length=36)
    certificate_reference: str = Field(
        sa_column=Column(String(48), unique=True, index=True, nullable=False)
    )
    person_id: str = Field(foreign_key="persons.id", index=True, max_length=36, nullable=False)
    donor_name: str = Field(sa_column=Column(String(160), nullable=False))
    donor_email: Optional[str] = Field(default=None, sa_column=Column(String(255), nullable=True))
    donor_address: Optional[str] = Field(default=None, sa_column=Column(Text, nullable=True))
    donor_postal_code: Optional[str] = Field(default=None, sa_column=Column(String(20), nullable=True))
    donation_transaction_ids: str = Field(sa_column=Column(Text, nullable=False))  # JSON list of ref codes
    certified_amount: Decimal = Field(sa_column=Column(MONEY_COL, nullable=False))
    donation_date_from: Optional[date] = Field(default=None, nullable=True)
    donation_date_to: Optional[date] = Field(default=None, nullable=True)
    payment_type: str = Field(sa_column=Column(String(32), nullable=False))
    donation_purpose: str = Field(sa_column=Column(String(64), nullable=False))
    issued_at: datetime = Field(
        default_factory=utc_now,
        sa_column=Column(DateTime(timezone=True), index=True, nullable=False),
    )
    generated_by_id: str = Field(foreign_key="users.id", max_length=36, nullable=False)
    created_at: datetime = Field(
        default_factory=utc_now,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )
