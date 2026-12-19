"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Search, ArrowLeftRight, Image as ImageIcon } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatDate, formatDateTime, formatPKR, paymentMethodLabel } from "@/lib/format";
import type { LedgerTransaction, Paginated, ReceiptFile } from "@/lib/types";
import {
  Badge,
  Card,
  EmptyState,
  ErrorBanner,
  Input,
  Modal,
  PageHeader,
  PageLoader,
  Pagination,
  Select,
} from "@/components/ui/primitives";
import { ReceiptViewerModal } from "@/components/expenses/ReceiptViewerModal";

const ENTRY_TYPE_BADGES: Record<
  LedgerTransaction["entry_type"],
  { label: string; variant: "green" | "red" | "gold" | "blue" | "neutral" }
> = {
  OPENING_BALANCE: { label: "Opening Balance", variant: "gold" },
  INCOME: { label: "Income", variant: "green" },
  EXPENSE: { label: "Expense", variant: "red" },
  ADJUSTMENT: { label: "Adjustment", variant: "blue" },
  REVERSAL: { label: "Reversal", variant: "neutral" },
};

export default function TransactionsPage() {
  const [data, setData] = useState<Paginated<LedgerTransaction> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [entryType, setEntryType] = useState("");
  const [account, setAccount] = useState("");
  const [category, setCategory] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [sort, setSort] = useState<"newest" | "oldest">("newest");
  const [page, setPage] = useState(1);

  const [detail, setDetail] = useState<LedgerTransaction | null>(null);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [receipts, setReceipts] = useState<ReceiptFile[]>([]);
  const [receiptRef, setReceiptRef] = useState<string>("");

  const loadTransactions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        page_size: "20",
        sort,
      });
      if (search.trim()) qs.set("search", search.trim());
      if (entryType) qs.set("entry_type", entryType);
      if (account) qs.set("account", account);
      if (category.trim()) qs.set("category", category.trim());
      if (startDate) qs.set("start_date", startDate);
      if (endDate) qs.set("end_date", endDate);

      const res = await apiFetch<Paginated<LedgerTransaction>>(
        `/admin/transactions?${qs.toString()}`
      );
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load transactions.");
    } finally {
      setLoading(false);
    }
  }, [page, sort, search, entryType, account, category, startDate, endDate]);

  useEffect(() => {
    loadTransactions();
  }, [loadTransactions]);

  const openReceipt = async (tx: LedgerTransaction) => {
    if (!tx.expense_transaction_id) return;
    try {
      const list = await apiFetch<ReceiptFile[]>(
        `/expenses/${tx.expense_transaction_id}/receipts`
      );
      setReceipts(list);
      setReceiptRef(tx.reference_code);
      setReceiptOpen(true);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Transaction History"
        description="Complete Cash & Bank ledger including opening balances, income, expenses, adjustments, and reversals."
      />

      <Card className="p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
            <Input
              placeholder="Search transaction ID, person, vendor, description..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="pl-9"
            />
          </div>
          <Select
            value={entryType}
            onChange={(e) => {
              setEntryType(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Types</option>
            <option value="OPENING_BALANCE">Opening Balance</option>
            <option value="INCOME">Income</option>
            <option value="EXPENSE">Expense</option>
            <option value="ADJUSTMENT">Adjustment</option>
            <option value="REVERSAL">Reversal</option>
          </Select>
          <Select
            value={account}
            onChange={(e) => {
              setAccount(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Payment Methods</option>
            <option value="CASH">Cash</option>
            <option value="BANK">Bank / Account</option>
          </Select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <Input
            placeholder="Filter category (e.g., Petrol)"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(1);
            }}
          />
          <Input
            type="date"
            value={startDate}
            onChange={(e) => {
              setStartDate(e.target.value);
              setPage(1);
            }}
          />
          <Input
            type="date"
            value={endDate}
            onChange={(e) => {
              setEndDate(e.target.value);
              setPage(1);
            }}
          />
          <Select
            value={sort}
            onChange={(e) => setSort(e.target.value as "newest" | "oldest")}
          >
            <option value="newest">Sort: Newest First</option>
            <option value="oldest">Sort: Oldest First</option>
          </Select>
        </div>
      </Card>

      {error && <ErrorBanner message={error} onRetry={loadTransactions} />}

      <Card className="overflow-hidden">
        {loading && !data ? (
          <PageLoader label="Loading ledger transactions..." />
        ) : !data || data.items.length === 0 ? (
          <EmptyState
            icon={<ArrowLeftRight className="h-5 w-5" />}
            title="No transactions found"
            description="Adjust your filters or post a new financial transaction."
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[#f6f8f7] text-left text-xs font-semibold uppercase tracking-wider text-gray-500">
                  <tr>
                    <th className="px-4 py-3">Transaction ID</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Person / Vendor</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3">Method</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Receipt</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Created By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#edf2ef]">
                  {data.items.map((tx) => {
                    const badge = ENTRY_TYPE_BADGES[tx.entry_type] || {
                      label: tx.entry_type,
                      variant: "neutral" as const,
                    };
                    const isCredit = tx.direction === "CREDIT";
                    return (
                      <tr
                        key={tx.id}
                        className="hover:bg-[#f9fbfa] cursor-pointer"
                        onClick={() => setDetail(tx)}
                      >
                        <td className="px-4 py-3 font-mono text-xs font-medium text-[#0b3d26] whitespace-nowrap">
                          {tx.reference_code}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <Badge variant={badge.variant}>{badge.label}</Badge>
                        </td>
                        <td className="px-4 py-3 font-medium text-gray-900 max-w-[160px] truncate">
                          {tx.counterparty || "—"}
                        </td>
                        <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                          {tx.category || "—"}
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-semibold tabular-nums whitespace-nowrap ${
                            isCredit ? "text-emerald-700" : "text-red-600"
                          }`}
                        >
                          {isCredit ? "+" : "-"}
                          {formatPKR(tx.amount, true)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-gray-700">
                          {paymentMethodLabel(tx.account)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-gray-600">
                          {formatDate(tx.effective_date)}
                        </td>
                        <td
                          className="px-4 py-3 whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {tx.has_receipt ? (
                            <button
                              onClick={() => openReceipt(tx)}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#eef6f1] px-2 py-1 text-xs font-medium text-[#0f5132] hover:bg-[#d6eadc]"
                            >
                              <ImageIcon className="h-3.5 w-3.5" />
                              View
                            </button>
                          ) : (
                            <span className="text-xs text-gray-400">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={tx.status === "POSTED" ? "green" : "red"}>
                            {tx.status}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                          {tx.created_by_name}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination
              page={data.page}
              totalPages={data.total_pages}
              total={data.total}
              onPageChange={setPage}
            />
          </>
        )}
      </Card>

      {/* Transaction Detail Modal */}
      <Modal
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={detail ? `Transaction ${detail.reference_code}` : "Transaction Details"}
      >
        {detail && (
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div>
              <dt className="text-xs text-gray-500">Type</dt>
              <dd className="font-medium text-gray-900 mt-0.5">{detail.entry_type}</dd>
            </div>
            <div>
              <dt className="text-xs text-gray-500">Account / Method</dt>
              <dd className="font-medium text-gray-900 mt-0.5">
                {paymentMethodLabel(detail.account)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-gray-500">Amount</dt>
              <dd
                className={`font-bold tabular-nums mt-0.5 ${
                  detail.direction === "CREDIT" ? "text-emerald-700" : "text-red-600"
                }`}
              >
                {detail.direction === "CREDIT" ? "+" : "-"}
                {formatPKR(detail.amount, true)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-gray-500">Effective Date</dt>
              <dd className="font-medium text-gray-900 mt-0.5">
                {formatDate(detail.effective_date)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-gray-500">Person / Vendor</dt>
              <dd className="font-medium text-gray-900 mt-0.5">{detail.counterparty || "—"}</dd>
            </div>
            <div>
              <dt className="text-xs text-gray-500">Category</dt>
              <dd className="font-medium text-gray-900 mt-0.5">{detail.category || "—"}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-gray-500">Description</dt>
              <dd className="text-gray-800 mt-0.5 rounded-lg bg-[#f6f8f7] p-3 border border-[#e8eeeb]">
                {detail.description || "No description provided."}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-gray-500">Created By</dt>
              <dd className="font-medium text-gray-900 mt-0.5">{detail.created_by_name}</dd>
            </div>
            <div>
              <dt className="text-xs text-gray-500">Recorded At (UTC/Local)</dt>
              <dd className="text-gray-700 mt-0.5">{formatDateTime(detail.created_at)}</dd>
            </div>
          </dl>
        )}
      </Modal>

      <ReceiptViewerModal
        open={receiptOpen}
        onClose={() => setReceiptOpen(false)}
        receipts={receipts}
        expenseRef={receiptRef}
      />
    </div>
  );
}
