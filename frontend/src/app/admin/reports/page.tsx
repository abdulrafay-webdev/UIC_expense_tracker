"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Download, FileSpreadsheet, FileText } from "lucide-react";
import { apiFetch, downloadReportFile } from "@/lib/api";
import { EXPENSE_CATEGORIES, PAYMENT_METHODS, formatPKR, todayISO } from "@/lib/format";
import type { FinancialReport } from "@/lib/types";
import {
  Button,
  Card,
  ErrorBanner,
  FieldLabel,
  Input,
  PageHeader,
  PageLoader,
  Select,
} from "@/components/ui/primitives";
import {
  CategoryExpensePieChart,
  IncomeVsExpenseBarChart,
} from "@/components/charts/DashboardCharts";
import { useToast } from "@/components/ui/Toast";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export default function ReportsPage() {
  const toast = useToast();
  const now = new Date();
  const [mode, setMode] = useState<"monthly" | "yearly" | "custom">("monthly");
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [startDate, setStartDate] = useState(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`);
  const [endDate, setEndDate] = useState(todayISO());
  const [category, setCategory] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("");

  const [report, setReport] = useState<FinancialReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<string | null>(null);

  const buildQuery = useCallback(
    (includeFormat?: "csv" | "xlsx" | "pdf") => {
      const qs = new URLSearchParams();
      if (includeFormat) {
        qs.set("format", includeFormat);
        qs.set("mode", mode);
      }
      if (mode === "monthly") {
        qs.set("year", String(year));
        qs.set("month", String(month));
      } else if (mode === "yearly") {
        qs.set("year", String(year));
      } else {
        qs.set("start_date", startDate);
        qs.set("end_date", endDate);
      }
      if (category) qs.set("category", category);
      if (paymentMethod) qs.set("payment_method", paymentMethod);
      return qs.toString();
    },
    [mode, year, month, startDate, endDate, category, paymentMethod]
  );

  const loadReport = useCallback(async () => {
    if (mode === "custom" && (!startDate || !endDate || endDate < startDate)) return;
    setLoading(true);
    setError(null);
    try {
      const endpoint =
        mode === "monthly"
          ? `/admin/reports/monthly?${buildQuery()}`
          : mode === "yearly"
          ? `/admin/reports/yearly?${buildQuery()}`
          : `/admin/reports/custom?${buildQuery()}`;
      const res = await apiFetch<FinancialReport>(endpoint);
      setReport(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate report.");
    } finally {
      setLoading(false);
    }
  }, [mode, startDate, endDate, buildQuery]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const handleExport = async (fmt: "csv" | "xlsx" | "pdf") => {
    setExporting(fmt);
    try {
      await downloadReportFile(
        `/admin/reports/export?${buildQuery(fmt)}`,
        `uic-report.${fmt}`
      );
      toast.success("Report exported", `Downloaded ${fmt.toUpperCase()} report successfully.`);
    } catch (err) {
      toast.error("Export failed", err instanceof Error ? err.message : undefined);
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Financial Reports"
        description="Monthly, yearly, and custom financial reports calculated directly from posted ledger records."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              loading={exporting === "csv"}
              onClick={() => handleExport("csv")}
            >
              <Download className="h-4 w-4" />
              CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              loading={exporting === "xlsx"}
              onClick={() => handleExport("xlsx")}
            >
              <FileSpreadsheet className="h-4 w-4" />
              Excel (XLSX)
            </Button>
            <Button
              size="sm"
              loading={exporting === "pdf"}
              onClick={() => handleExport("pdf")}
            >
              <FileText className="h-4 w-4" />
              Export PDF
            </Button>
          </div>
        }
      />

      {/* Filters */}
      <Card className="p-4 space-y-4">
        <div className="flex flex-wrap gap-2">
          {(["monthly", "yearly", "custom"] as const).map((m) => (
            <button
              key={m}
              onClick={() => setMode(m)}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold capitalize transition-colors ${
                mode === m
                  ? "bg-[#0f5132] text-white"
                  : "bg-[#f2f6f3] text-[#2c4236] hover:bg-[#e1ede5]"
              }`}
            >
              {m} Report
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {mode !== "custom" && (
            <div>
              <FieldLabel>Year</FieldLabel>
              <Input
                type="number"
                min={2000}
                max={2100}
                value={year}
                onChange={(e) => setYear(Number(e.target.value) || now.getFullYear())}
              />
            </div>
          )}
          {mode === "monthly" && (
            <div>
              <FieldLabel>Month</FieldLabel>
              <Select value={month} onChange={(e) => setMonth(Number(e.target.value))}>
                {MONTHS.map((name, idx) => (
                  <option key={name} value={idx + 1}>
                    {name}
                  </option>
                ))}
              </Select>
            </div>
          )}
          {mode === "custom" && (
            <>
              <div>
                <FieldLabel>Start Date</FieldLabel>
                <Input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
              <div>
                <FieldLabel>End Date</FieldLabel>
                <Input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>
            </>
          )}
          <div>
            <FieldLabel>Expense Category</FieldLabel>
            <Select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">All Categories</option>
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <FieldLabel>Payment Method</FieldLabel>
            <Select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
            >
              <option value="">Cash &amp; Bank</option>
              {PAYMENT_METHODS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </Select>
          </div>
        </div>
      </Card>

      {error && <ErrorBanner message={error} onRetry={loadReport} />}

      {loading && !report ? (
        <PageLoader label="Generating financial report..." />
      ) : report ? (
        <>
          {/* Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <Card className="p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-gray-500">
                Opening Balance
              </p>
              <p className="mt-1.5 text-2xl font-bold text-[#0b3d26] tabular-nums">
                {formatPKR(report.summary.opening_balance, true)}
              </p>
              <p className="mt-1 text-xs text-gray-500">
                Cash {formatPKR(report.summary.opening_cash_balance)} &middot; Bank{" "}
                {formatPKR(report.summary.opening_bank_balance)}
              </p>
            </Card>
            <Card className="p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-gray-500">
                Period Income
              </p>
              <p className="mt-1.5 text-2xl font-bold text-emerald-700 tabular-nums">
                {formatPKR(report.summary.total_income, true)}
              </p>
              <p className="mt-1 text-xs text-gray-500">
                {report.income_report.contributor_count} contributors &middot;{" "}
                {report.income_report.transaction_count} transactions
              </p>
            </Card>
            <Card className="p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-gray-500">
                Period Expenses
              </p>
              <p className="mt-1.5 text-2xl font-bold text-red-600 tabular-nums">
                {formatPKR(report.summary.total_expenses, true)}
              </p>
              <p className="mt-1 text-xs text-gray-500">
                Cash {formatPKR(report.expense_report.cash_expenses)} &middot; Bank{" "}
                {formatPKR(report.expense_report.bank_expenses)}
              </p>
            </Card>
            <Card className="p-5 bg-[#0f5132] text-white border-[#0f5132]">
              <p className="text-xs font-medium uppercase tracking-wider text-[#d6eadc]">
                Closing Balance
              </p>
              <p className="mt-1.5 text-2xl font-bold tabular-nums">
                {formatPKR(report.summary.closing_balance, true)}
              </p>
              <p className="mt-1 text-xs text-[#c5e2cf]">
                Combined Cash + Bank Closing Position
              </p>
            </Card>
            <Card className="p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-gray-500">
                Cash Closing Balance
              </p>
              <p className="mt-1.5 text-2xl font-bold text-[#0b3d26] tabular-nums">
                {formatPKR(report.summary.cash_closing_balance, true)}
              </p>
            </Card>
            <Card className="p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-gray-500">
                Bank Closing Balance
              </p>
              <p className="mt-1.5 text-2xl font-bold text-[#0b3d26] tabular-nums">
                {formatPKR(report.summary.bank_closing_balance, true)}
              </p>
            </Card>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <Card className="p-5">
              <h2 className="text-base font-semibold text-[#0b3d26] mb-3">
                Income Report Breakdown
              </h2>
              <div className="space-y-2.5 text-sm">
                <Row label="Cash Income" value={formatPKR(report.income_report.cash_income, true)} />
                <Row label="Bank Income" value={formatPKR(report.income_report.bank_income, true)} />
                <Row
                  label="Total Income"
                  value={formatPKR(report.income_report.total_income, true)}
                  bold
                />
                <Row
                  label="Number of Contributors"
                  value={String(report.income_report.contributor_count)}
                />
                <Row
                  label="Income Transactions"
                  value={String(report.income_report.transaction_count)}
                />
                <Row
                  label="Adjustments / Reversals (Net)"
                  value={formatPKR(report.summary.net_adjustments, true)}
                />
              </div>
            </Card>

            <Card className="p-5">
              <h2 className="text-base font-semibold text-[#0b3d26] mb-3">
                Expense Report by Category
              </h2>
              <div className="space-y-2.5 text-sm">
                {report.expense_report.categories.map((cat) => (
                  <Row
                    key={cat.category}
                    label={`${cat.label} (${cat.percentage.toFixed(1)}%)`}
                    value={formatPKR(cat.amount, true)}
                  />
                ))}
                <Row
                  label="Total Expenses"
                  value={formatPKR(report.expense_report.total_expenses, true)}
                  bold
                />
              </div>
            </Card>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
            <Card className="p-5 xl:col-span-2">
              <h2 className="text-base font-semibold text-[#0b3d26] mb-3">
                Income vs Expenses Trend
              </h2>
              <IncomeVsExpenseBarChart data={report.monthly_breakdown} />
            </Card>
            <Card className="p-5">
              <h2 className="text-base font-semibold text-[#0b3d26] mb-3">
                Expense Share
              </h2>
              <CategoryExpensePieChart data={report.expense_report.categories} />
            </Card>
          </div>
        </>
      ) : null}
    </div>
  );
}

function Row({ label, value, bold = false }: { label: string; value: string; bold?: boolean }) {
  return (
    <div
      className={`flex items-center justify-between border-b border-[#f0f4f1] pb-2 ${
        bold ? "font-semibold text-[#0b3d26]" : "text-gray-700"
      }`}
    >
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}
