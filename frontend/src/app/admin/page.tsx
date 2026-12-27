"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Landmark,
  HandCoins,
  Scale,
  Banknote,
  Building2,
  Wallet,
  TrendingUp,
  TrendingDown,
  ArrowUpRight,
  ArrowDownRight,
  AlertTriangle,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatDate, formatPKR, todayISO } from "@/lib/format";
import type { DashboardSummary, MonthlySeriesPoint } from "@/lib/types";
import {
  Badge,
  Card,
  ErrorBanner,
  Input,
  PageHeader,
  PageLoader,
} from "@/components/ui/primitives";
import {
  CategoryExpensePieChart,
  FinancialTrendLineChart,
  IncomeVsExpenseBarChart,
} from "@/components/charts/DashboardCharts";

const PRESETS = [
  { key: "current_month", label: "Current Month" },
  { key: "previous_month", label: "Previous Month" },
  { key: "last_3_months", label: "Last 3 Months" },
  { key: "last_6_months", label: "Last 6 Months" },
  { key: "current_year", label: "Current Year" },
  { key: "custom", label: "Custom Range" },
] as const;

export default function AdminDashboardPage() {
  const [preset, setPreset] = useState<string>("current_month");
  const [customStart, setCustomStart] = useState(todayISO().slice(0, 8) + "01");
  const [customEnd, setCustomEnd] = useState(todayISO());

  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [series, setSeries] = useState<MonthlySeriesPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ preset });
      if (preset === "custom") {
        params.set("start_date", customStart);
        params.set("end_date", customEnd);
      }

      const chartPreset =
        preset === "current_month" || preset === "previous_month"
          ? "last_6_months"
          : preset;
      const chartParams = new URLSearchParams({ preset: chartPreset });
      if (chartPreset === "custom") {
        chartParams.set("start_date", customStart);
        chartParams.set("end_date", customEnd);
      }

      const [sumRes, monRes] = await Promise.all([
        apiFetch<DashboardSummary>(`/admin/dashboard/summary?${params.toString()}`),
        apiFetch<{ series: MonthlySeriesPoint[] }>(
          `/admin/dashboard/monthly?${chartParams.toString()}`
        ),
      ]);
      setSummary(sumRes);
      setSeries(monRes.series);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load dashboard.");
    } finally {
      setLoading(false);
    }
  }, [preset, customStart, customEnd]);

  useEffect(() => {
    if (preset === "custom" && (!customStart || !customEnd || customEnd < customStart)) {
      return;
    }
    loadDashboard();
  }, [loadDashboard, preset, customStart, customEnd]);

  const pctBadge = (pct: number | null | undefined, inverse = false) => {
    if (pct === null || pct === undefined) return null;
    const isUp = pct >= 0;
    const positive = inverse ? !isUp : isUp;
    return (
      <span
        className={`inline-flex items-center gap-0.5 text-xs font-medium ${
          positive ? "text-emerald-700" : "text-red-600"
        }`}
      >
        {isUp ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}
        {Math.abs(pct).toFixed(1)}% vs prev
      </span>
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Financial Dashboard"
        description={
          summary
            ? `Real-time overview &middot; Period: ${formatDate(summary.period.start_date)} – ${formatDate(
                summary.period.end_date
              )}`
            : "Live financial balances and monthly overview for Usmania Islamic Center"
        }
      />

      {/* Filter Pills */}
      <Card className="p-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-2">
          {PRESETS.map((p) => (
            <button
              key={p.key}
              onClick={() => setPreset(p.key)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                preset === p.key
                  ? "bg-[#0f5132] text-white shadow-sm"
                  : "bg-[#f2f6f3] text-[#2c4236] hover:bg-[#e1ede5]"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {preset === "custom" && (
          <div className="mt-3 pt-3 border-t border-[#edf2ef] flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Start Date</label>
              <Input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="h-9 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">End Date</label>
              <Input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="h-9 text-xs"
              />
            </div>
          </div>
        )}
      </Card>

      {error && <ErrorBanner message={error} onRetry={loadDashboard} />}

      {loading && !summary ? (
        <PageLoader label="Calculating live financial balances..." />
      ) : summary ? (
        <>
          {!summary.opening_initialized && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <AlertTriangle className="h-5 w-5 text-[#b8892d] shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-amber-950">
                    Opening balances have not been configured yet
                  </p>
                  <p className="text-xs text-amber-900/80">
                    Set Usmania Islamic Center&apos;s initial Cash and Bank balances before recording daily activity.
                  </p>
                </div>
              </div>
              <Link
                href="/admin/opening-balance"
                className="inline-flex items-center justify-center rounded-lg bg-[#b8892d] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#966d20] whitespace-nowrap"
              >
                Setup Opening Balance
              </Link>
            </div>
          )}

          {/* Primary 7 Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <Card className="p-5 !bg-[#0f5132] !border-[#0f5132] text-white sm:col-span-2 xl:col-span-2 shadow-md">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#e5cb89]">
                    Total Available Balance
                  </p>
                  <p className="mt-2 text-3xl font-bold tracking-tight tabular-nums text-white">
                    {formatPKR(summary.total_available_balance, true)}
                  </p>
                  <p className="mt-1.5 text-xs font-medium text-[#d6eadc]">
                    Cash ({formatPKR(summary.current_cash_balance)}) + Bank (
                    {formatPKR(summary.current_bank_balance)})
                  </p>
                </div>
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15 text-[#e5cb89]">
                  <Wallet className="h-6 w-6" />
                </div>
              </div>
            </Card>

            <SummaryCard
              title="Current Cash Balance"
              value={formatPKR(summary.current_cash_balance, true)}
              sub="Live ledger cash position"
              icon={<Banknote className="h-5 w-5 text-[#0f5132]" />}
            />

            <SummaryCard
              title="Current Bank Balance"
              value={formatPKR(summary.current_bank_balance, true)}
              sub="Live ledger bank position"
              icon={<Building2 className="h-5 w-5 text-[#0f5132]" />}
            />

            <SummaryCard
              title="Remaining Loans"
              value={formatPKR(summary.remaining_loans, true)}
              sub="Total unpaid loan balance"
              icon={<HandCoins className="h-5 w-5 text-[#b8892d]" />}
              accent="gold"
            />

            <SummaryCard
              title="Remaining Liabilities"
              value={formatPKR(summary.remaining_liabilities, true)}
              sub="Total unpaid liability balance"
              icon={<Scale className="h-5 w-5 text-[#b8892d]" />}
              accent="gold"
            />

            <SummaryCard
              title="Total Income"
              value={formatPKR(summary.total_income, true)}
              sub={`Selected period: ${formatPKR(summary.period_income)}`}
              icon={<TrendingUp className="h-5 w-5 text-emerald-700" />}
            />

            <SummaryCard
              title="Total Expenses"
              value={formatPKR(summary.total_expenses, true)}
              sub={`Selected period: ${formatPKR(summary.period_expenses)}`}
              icon={<TrendingDown className="h-5 w-5 text-red-600" />}
            />
          </div>

          {/* Period / Monthly Overview Bar */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card className="p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-gray-500">Period Income</p>
                <p className="text-xl font-semibold text-[#0b3d26] tabular-nums mt-0.5">
                  {formatPKR(summary.period_income, true)}
                </p>
                <p className="text-[11px] text-gray-500 mt-0.5">
                  Cash {formatPKR(summary.period_cash_income)} &middot; Bank{" "}
                  {formatPKR(summary.period_bank_income)}
                </p>
              </div>
              <div className="text-right">
                {pctBadge(summary.income_change_pct)}
                <p className="text-[11px] text-gray-400 mt-0.5">
                  Prev: {formatPKR(summary.previous_period_income)}
                </p>
              </div>
            </Card>

            <Card className="p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-gray-500">Period Expenses</p>
                <p className="text-xl font-semibold text-[#0b3d26] tabular-nums mt-0.5">
                  {formatPKR(summary.period_expenses, true)}
                </p>
                <p className="text-[11px] text-gray-500 mt-0.5">
                  Cash {formatPKR(summary.period_cash_expenses)} &middot; Bank{" "}
                  {formatPKR(summary.period_bank_expenses)}
                </p>
              </div>
              <div className="text-right">
                {pctBadge(summary.expense_change_pct, true)}
                <p className="text-[11px] text-gray-400 mt-0.5">
                  Prev: {formatPKR(summary.previous_period_expenses)}
                </p>
              </div>
            </Card>

            <Card className="p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-gray-500">Period Remaining Balance</p>
                <p
                  className={`text-xl font-semibold tabular-nums mt-0.5 ${
                    Number(summary.period_remaining_balance) >= 0
                      ? "text-emerald-700"
                      : "text-red-600"
                  }`}
                >
                  {formatPKR(summary.period_remaining_balance, true)}
                </p>
                <p className="text-[11px] text-gray-500 mt-0.5">
                  Period income minus period expenses
                </p>
              </div>
              <Badge
                variant={Number(summary.period_remaining_balance) >= 0 ? "green" : "red"}
              >
                {Number(summary.period_remaining_balance) >= 0 ? "Surplus" : "Deficit"}
              </Badge>
            </Card>
          </div>

          {/* Charts Row */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
            <Card className="p-5 xl:col-span-2">
              <div className="mb-4">
                <h2 className="text-base font-semibold text-[#0b3d26]">
                  Monthly Income vs Expense
                </h2>
                <p className="text-xs text-gray-500">
                  Comparison of contributions received and posted expenses
                </p>
              </div>
              <IncomeVsExpenseBarChart data={series} />
            </Card>

            <Card className="p-5">
              <div className="mb-4">
                <h2 className="text-base font-semibold text-[#0b3d26]">
                  Category-wise Expenses
                </h2>
                <p className="text-xs text-gray-500">
                  Distribution across all 6 expense categories
                </p>
              </div>
              <CategoryExpensePieChart data={summary.category_breakdown} />
            </Card>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
            <Card className="p-5 xl:col-span-2">
              <div className="mb-4">
                <h2 className="text-base font-semibold text-[#0b3d26]">
                  Monthly Financial Trend
                </h2>
                <p className="text-xs text-gray-500">
                  Closing available balance and monthly net cashflow trajectory
                </p>
              </div>
              <FinancialTrendLineChart data={series} />
            </Card>

            {/* Category Breakdown List */}
            <Card className="p-5">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-[#0b3d26]">
                    Expense Overview
                  </h2>
                  <p className="text-xs text-gray-500">Category amounts &amp; share</p>
                </div>
                <Link
                  href="/admin/expenses"
                  className="text-xs font-medium text-[#0f5132] hover:underline"
                >
                  View All
                </Link>
              </div>
              <div className="space-y-3.5">
                {summary.category_breakdown.map((cat) => (
                  <div key={cat.category} className="space-y-1.5">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium text-gray-800">{cat.label}</span>
                      <span className="tabular-nums text-gray-900 font-semibold">
                        {formatPKR(cat.amount)}{" "}
                        <span className="text-xs font-normal text-gray-500">
                          ({cat.percentage.toFixed(1)}%)
                        </span>
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[#edf2ef] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#0f5132] transition-all duration-300"
                        style={{ width: `${Math.min(100, cat.percentage)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </>
      ) : null}
    </div>
  );
}

function SummaryCard({
  title,
  value,
  sub,
  icon,
  accent = "green",
}: {
  title: string;
  value: string;
  sub: string;
  icon: React.ReactNode;
  accent?: "green" | "gold";
}) {
  return (
    <Card className="p-5 flex flex-col justify-between">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-medium uppercase tracking-wider text-gray-500">
          {title}
        </p>
        <div
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
            accent === "gold" ? "bg-[#faf5e8]" : "bg-[#eef6f1]"
          }`}
        >
          {icon}
        </div>
      </div>
      <div className="mt-3">
        <p className="text-xl font-bold text-[#0b3d26] tabular-nums">{value}</p>
        <p className="text-xs text-gray-500 mt-1">{sub}</p>
      </div>
    </Card>
  );
}
