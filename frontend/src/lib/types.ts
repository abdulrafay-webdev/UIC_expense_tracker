export type UserRole = "SUPER_ADMIN" | "EXPENSE_OPERATOR";
export type PaymentMethod = "CASH" | "BANK";
export type ExpenseCategory =
  | "PETROL"
  | "MOTOR_SPARES"
  | "FOOD"
  | "VEGETABLES"
  | "GROCERIES"
  | "SALARIES"
  | "MEDICAL"
  | "MAINTENANCE"
  | "OTHER";
export type TransactionStatus = "POSTED" | "REVERSED";

export interface UserPublic {
  id: string;
  username: string;
  email: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
}

export interface UserWithStats extends UserPublic {
  expense_count: number;
  total_expense_amount: string;
}

export interface CategoryBreakdownItem {
  category: ExpenseCategory;
  label: string;
  amount: string;
  percentage: number;
  count?: number;
}

export interface DashboardSummary {
  period: {
    start_date: string;
    end_date: string;
    previous_start_date: string;
    previous_end_date: string;
  };
  opening_initialized: boolean;
  opening_cash_balance: string;
  opening_bank_balance: string;
  total_opening_balance: string;
  remaining_loans: string;
  remaining_liabilities: string;
  current_cash_balance: string;
  current_bank_balance: string;
  total_available_balance: string;
  total_income: string;
  total_expenses: string;
  period_income: string;
  period_cash_income: string;
  period_bank_income: string;
  period_expenses: string;
  period_cash_expenses: string;
  period_bank_expenses: string;
  period_remaining_balance: string;
  previous_period_income: string;
  previous_period_expenses: string;
  income_change_pct: number | null;
  expense_change_pct: number | null;
  category_breakdown: CategoryBreakdownItem[];
}

export interface MonthlySeriesPoint {
  month_key: string;
  label: string;
  income: number;
  expenses: number;
  net: number;
  closing_balance: number;
}

export interface OpeningBalanceRecord {
  id: string;
  reference_code: string;
  opening_cash: string;
  opening_bank: string;
  total_opening_balance: string;
  effective_date: string;
  description: string | null;
  created_by_name: string;
  created_at: string;
}

export interface OpeningBalanceStatus {
  initialized: boolean;
  record: OpeningBalanceRecord | null;
  cash_adjustments: string;
  bank_adjustments: string;
  current_cash_balance: string;
  current_bank_balance: string;
  total_available_balance: string;
}

export interface FinancialAdjustment {
  id: string;
  reference_code: string;
  account: PaymentMethod;
  direction: "CREDIT" | "DEBIT";
  amount: string;
  adjustment_date: string;
  reason: string;
  created_by_name: string;
  created_at: string;
}

export interface PersonSummary {
  id: string;
  full_name: string;
  phone: string | null;
  notes: string | null;
  is_active: boolean;
  lifetime_total: string;
  cash_total: string;
  bank_total: string;
  transaction_count: number;
  last_contribution_date: string | null;
  created_at: string;
}

export interface IncomeRecord {
  id: string;
  reference_code: string;
  person_id: string;
  person_name: string;
  amount: string;
  payment_method: PaymentMethod;
  transaction_date: string;
  on_account_of: string | null;
  description: string | null;
  external_reference: string | null;
  status: TransactionStatus;
  reversal_reason: string | null;
  created_by_id: string;
  created_by_name: string;
  created_at: string;
}

export interface ReceiptFile {
  id: string;
  expense_transaction_id: string | null;
  imagekit_file_id: string;
  image_url: string;
  original_filename: string;
  mime_type: string;
  size_bytes: number;
  uploaded_at: string;
}

export interface ReceiptUploadResult {
  id: string;
  original_filename: string;
  mime_type: string;
  size_bytes: number;
  preview_url: string;
  uploaded_at: string;
}

export interface ExpenseRecord {
  id: string;
  reference_code: string;
  category: ExpenseCategory;
  other_category_name: string | null;
  display_category: string;
  amount: string;
  payment_method: PaymentMethod;
  expense_date: string;
  description: string | null;
  vendor_name: string | null;
  status: TransactionStatus;
  reversal_reason: string | null;
  has_receipt: boolean;
  receipts: ReceiptFile[];
  created_by_id: string;
  created_by_name: string;
  created_at: string;
}

export interface LedgerTransaction {
  id: string;
  reference_code: string;
  entry_type: "OPENING_BALANCE" | "INCOME" | "EXPENSE" | "ADJUSTMENT" | "REVERSAL";
  account: PaymentMethod;
  direction: "CREDIT" | "DEBIT";
  amount: string;
  signed_amount: string;
  effective_date: string;
  counterparty: string | null;
  category: string | null;
  description: string | null;
  has_receipt: boolean;
  expense_transaction_id: string | null;
  income_transaction_id: string | null;
  status: TransactionStatus;
  created_by_name: string;
  created_at: string;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface AuditLogItem {
  id: string;
  user_id: string | null;
  username_snapshot: string | null;
  action: string;
  resource_type: string | null;
  resource_id: string | null;
  related_reference_code: string | null;
  details: Record<string, unknown> | null;
  ip_address: string | null;
  created_at: string;
}

export interface FinancialReport {
  title: string;
  currency: string;
  start_date: string;
  end_date: string;
  summary: {
    opening_balance: string;
    opening_cash_balance: string;
    opening_bank_balance: string;
    total_income: string;
    total_expenses: string;
    net_adjustments: string;
    net_change: string;
    closing_balance: string;
    cash_closing_balance: string;
    bank_closing_balance: string;
  };
  income_report: {
    total_income: string;
    cash_income: string;
    bank_income: string;
    contributor_count: number;
    transaction_count: number;
  };
  expense_report: {
    total_expenses: string;
    cash_expenses: string;
    bank_expenses: string;
    transaction_count: number;
    categories: CategoryBreakdownItem[];
  };
  monthly_breakdown: MonthlySeriesPoint[];
}

export interface SettingItem {
  setting_key: string;
  setting_value: string;
  description: string | null;
  updated_at: string;
}

export type LoanStatus = "ACTIVE" | "PARTIAL" | "PAID";

export interface LoanLiability {
  id: string;
  reference_code: string;
  entry_type: "LOAN" | "LIABILITY";
  lender_name: string;
  lender_phone: string | null;
  amount: string;
  paid_amount: string;
  remaining_amount: string;
  payment_method: PaymentMethod;
  taken_date: string;
  due_date: string | null;
  status: LoanStatus;
  description: string | null;
  created_by_name: string;
  created_at: string;
}

export interface LoanRepayment {
  id: string;
  reference_code: string;
  amount: string;
  payment_method: PaymentMethod;
  payment_date: string;
  notes: string | null;
  created_by_name: string;
  created_at: string;
}

export interface LoansListResponse {
  summary: {
    total_borrowed: string;
    total_paid: string;
    total_outstanding: string;
    active_count: number;
    total_count: number;
  };
  items: LoanLiability[];
}

export interface CertificatePerson {
  id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  postal_code: string | null;
  total_contributions: string;
  transaction_count: number;
  certificate_status: "Already Issued" | "Not Issued";
  is_issued: boolean;
  issuance_count: number;
  last_issued_at: string | null;
}

export interface CertificateIssuanceItem {
  id: string;
  certificate_reference: string;
  donor_name: string;
  certified_amount: string;
  donation_transaction_ids: string[];
  donation_date_from: string | null;
  donation_date_to: string | null;
  payment_type: string;
  donation_purpose: string;
  issued_at: string;
  generated_by_name: string;
}
