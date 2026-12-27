"""Pydantic request and response schemas with strict validation."""
from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import Any, List, Literal, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

from app.models.entities import ExpenseCategory, PaymentMethod, UserRole


def _quantize_money(value: Decimal) -> Decimal:
    return value.quantize(Decimal("0.01"))


# ---------------------------------------------------------------------------
# Auth
# ---------------------------------------------------------------------------
class LoginRequest(BaseModel):
    identifier: str = Field(..., min_length=2, max_length=255, description="Email or username")
    password: str = Field(..., min_length=1, max_length=256)


class UserPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    username: str
    email: str
    full_name: str
    role: str
    is_active: bool
    last_login_at: Optional[datetime] = None
    created_at: datetime


class LoginResponse(BaseModel):
    user: UserPublic
    redirect_to: str


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(..., min_length=1, max_length=256)
    new_password: str = Field(..., min_length=8, max_length=256)


# ---------------------------------------------------------------------------
# Users (Super Admin)
# ---------------------------------------------------------------------------
class CreateUserRequest(BaseModel):
    username: str = Field(..., min_length=3, max_length=64, pattern=r"^[a-zA-Z0-9._-]+$")
    email: EmailStr
    full_name: str = Field(..., min_length=2, max_length=120)
    password: str = Field(..., min_length=8, max_length=256)
    role: Literal[UserRole.EXPENSE_OPERATOR.value] = UserRole.EXPENSE_OPERATOR.value


class UpdateUserRequest(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    is_active: Optional[bool] = None
    new_password: Optional[str] = Field(default=None, min_length=8, max_length=256)


class UserWithStats(UserPublic):
    expense_count: int = 0
    total_expense_amount: str = "0.00"


# ---------------------------------------------------------------------------
# Opening Balances
# ---------------------------------------------------------------------------
class OpeningBalanceCreateRequest(BaseModel):
    opening_cash: Decimal = Field(..., ge=0, decimal_places=2)
    opening_bank: Decimal = Field(..., ge=0, decimal_places=2)
    effective_date: date
    description: Optional[str] = Field(default=None, max_length=500)

    @field_validator("opening_cash", "opening_bank")
    @classmethod
    def check_scale(cls, v: Decimal) -> Decimal:
        return _quantize_money(v)


class OpeningBalanceResponse(BaseModel):
    id: str
    reference_code: str
    opening_cash: str
    opening_bank: str
    total_opening_balance: str
    effective_date: date
    description: Optional[str] = None
    created_by_name: str
    created_at: datetime


class OpeningBalanceStatusResponse(BaseModel):
    initialized: bool
    record: Optional[OpeningBalanceResponse] = None
    cash_adjustments: str = "0.00"
    bank_adjustments: str = "0.00"
    current_cash_balance: str = "0.00"
    current_bank_balance: str = "0.00"
    total_available_balance: str = "0.00"


class FinancialAdjustmentCreateRequest(BaseModel):
    account: PaymentMethod
    direction: Literal["CREDIT", "DEBIT"]
    amount: Decimal = Field(..., gt=0, decimal_places=2)
    adjustment_date: date
    reason: str = Field(..., min_length=5, max_length=500)
    idempotency_key: Optional[str] = Field(default=None, max_length=120)

    @field_validator("amount")
    @classmethod
    def check_scale(cls, v: Decimal) -> Decimal:
        return _quantize_money(v)


class FinancialAdjustmentResponse(BaseModel):
    id: str
    reference_code: str
    account: str
    direction: str
    amount: str
    adjustment_date: date
    reason: str
    created_by_name: str
    created_at: datetime


# ---------------------------------------------------------------------------
# Persons & Income
# ---------------------------------------------------------------------------
class PersonCreateRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=160)
    phone: Optional[str] = Field(default=None, max_length=40)
    notes: Optional[str] = Field(default=None, max_length=1000)


class PersonUpdateRequest(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=160)
    phone: Optional[str] = Field(default=None, max_length=40)
    notes: Optional[str] = Field(default=None, max_length=1000)
    is_active: Optional[bool] = None


class PersonSummaryResponse(BaseModel):
    id: str
    full_name: str
    phone: Optional[str] = None
    notes: Optional[str] = None
    is_active: bool
    lifetime_total: str
    cash_total: str
    bank_total: str
    transaction_count: int
    last_contribution_date: Optional[date] = None
    created_at: datetime


class IncomeCreateRequest(BaseModel):
    person_id: Optional[str] = Field(default=None, max_length=36)
    person_name: Optional[str] = Field(default=None, min_length=2, max_length=160)
    person_phone: Optional[str] = Field(default=None, max_length=40)
    amount: Decimal = Field(..., gt=0, decimal_places=2)
    payment_method: PaymentMethod
    transaction_date: date
    reference_code: Optional[str] = Field(default=None, max_length=40)
    on_account_of: Optional[str] = Field(default=None, max_length=160)
    description: Optional[str] = Field(default=None, max_length=500)
    external_reference: Optional[str] = Field(default=None, max_length=120)
    idempotency_key: Optional[str] = Field(default=None, max_length=120)

    @field_validator("amount")
    @classmethod
    def check_scale(cls, v: Decimal) -> Decimal:
        return _quantize_money(v)

    @model_validator(mode="after")
    def require_person_identifier(self) -> "IncomeCreateRequest":
        if not self.person_id and not (self.person_name and self.person_name.strip()):
            raise ValueError("Either person_id or person_name is required.")
        return self


class AdditionalContributionRequest(BaseModel):
    amount: Decimal = Field(..., gt=0, decimal_places=2)
    payment_method: PaymentMethod
    transaction_date: date
    reference_code: Optional[str] = Field(default=None, max_length=40)
    on_account_of: Optional[str] = Field(default=None, max_length=160)
    description: Optional[str] = Field(default=None, max_length=500)
    external_reference: Optional[str] = Field(default=None, max_length=120)
    idempotency_key: Optional[str] = Field(default=None, max_length=120)

    @field_validator("amount")
    @classmethod
    def check_scale(cls, v: Decimal) -> Decimal:
        return _quantize_money(v)


class IncomeResponse(BaseModel):
    id: str
    reference_code: str
    person_id: str
    person_name: str
    amount: str
    payment_method: str
    transaction_date: date
    on_account_of: Optional[str] = None
    description: Optional[str] = None
    external_reference: Optional[str] = None
    status: str
    reversal_reason: Optional[str] = None
    created_by_id: str
    created_by_name: str
    created_at: datetime


# ---------------------------------------------------------------------------
# Reversal
# ---------------------------------------------------------------------------
class ReversalRequest(BaseModel):
    reason: str = Field(..., min_length=5, max_length=500)
    reversal_date: Optional[date] = None


# ---------------------------------------------------------------------------
# Expenses & Receipts
# ---------------------------------------------------------------------------
class ExpenseCreateRequest(BaseModel):
    category: ExpenseCategory
    other_category_name: Optional[str] = Field(default=None, max_length=120)
    amount: Decimal = Field(..., gt=0, decimal_places=2)
    payment_method: PaymentMethod
    expense_date: date
    reference_code: Optional[str] = Field(default=None, max_length=40)
    description: Optional[str] = Field(default=None, max_length=500)
    vendor_name: Optional[str] = Field(default=None, max_length=160)
    receipt_ids: List[str] = Field(default_factory=list)
    idempotency_key: Optional[str] = Field(default=None, max_length=120)

    @field_validator("amount")
    @classmethod
    def check_scale(cls, v: Decimal) -> Decimal:
        return _quantize_money(v)

    @model_validator(mode="after")
    def validate_other_category(self) -> "ExpenseCreateRequest":
        if self.category == ExpenseCategory.OTHER:
            if not self.other_category_name or not self.other_category_name.strip():
                raise ValueError("Other Category Name is required when category is Other.")
            self.other_category_name = self.other_category_name.strip()
        else:
            self.other_category_name = None
        return self


class ExpenseOperatorConfirmation(BaseModel):
    """Minimal confirmation returned to Expense Operators (zero financial leakage)."""

    reference_code: str
    status: str
    message: str


class ReceiptResponse(BaseModel):
    id: str
    expense_transaction_id: Optional[str] = None
    imagekit_file_id: str
    image_url: str
    original_filename: str
    mime_type: str
    size_bytes: int
    uploaded_at: datetime


class ReceiptUploadResponse(BaseModel):
    id: str
    original_filename: str
    mime_type: str
    size_bytes: int
    preview_url: str
    uploaded_at: datetime


class ExpenseResponse(BaseModel):
    id: str
    reference_code: str
    category: str
    other_category_name: Optional[str] = None
    display_category: str
    amount: str
    payment_method: str
    expense_date: date
    description: Optional[str] = None
    vendor_name: Optional[str] = None
    status: str
    reversal_reason: Optional[str] = None
    has_receipt: bool
    receipts: List[ReceiptResponse] = Field(default_factory=list)
    created_by_id: str
    created_by_name: str
    created_at: datetime


# ---------------------------------------------------------------------------
# Transactions / Ledger
# ---------------------------------------------------------------------------
class LedgerTransactionResponse(BaseModel):
    id: str
    reference_code: str
    entry_type: str
    account: str
    direction: str
    amount: str
    signed_amount: str
    effective_date: date
    counterparty: Optional[str] = None
    category: Optional[str] = None
    description: Optional[str] = None
    has_receipt: bool = False
    expense_transaction_id: Optional[str] = None
    income_transaction_id: Optional[str] = None
    status: str
    created_by_name: str
    created_at: datetime


class PaginatedResponse(BaseModel):
    items: List[Any]
    total: int
    page: int
    page_size: int
    total_pages: int


# ---------------------------------------------------------------------------
# Audit Logs & Settings
# ---------------------------------------------------------------------------
class AuditLogResponse(BaseModel):
    id: str
    user_id: Optional[str] = None
    username_snapshot: Optional[str] = None
    action: str
    resource_type: Optional[str] = None
    resource_id: Optional[str] = None
    related_reference_code: Optional[str] = None
    details: Optional[dict] = None
    ip_address: Optional[str] = None
    created_at: datetime


class SettingItem(BaseModel):
    setting_key: str
    setting_value: str
    description: Optional[str] = None
    updated_at: datetime


class SettingsUpdateRequest(BaseModel):
    settings: dict[str, str]
