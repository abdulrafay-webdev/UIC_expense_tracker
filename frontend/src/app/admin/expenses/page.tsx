"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, Search, Receipt, Image as ImageIcon, RotateCcw, FileText } from "lucide-react";
import { apiFetch, downloadReportFile } from "@/lib/api";
import {
  EXPENSE_CATEGORIES,
  PAYMENT_METHODS,
  formatDate,
  formatPKR,
  paymentMethodLabel,
} from "@/lib/format";
import type { ExpenseRecord, Paginated } from "@/lib/types";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  FieldLabel,
  Input,
  Modal,
  PageHeader,
  PageLoader,
  Pagination,
  Select,
  Textarea,
} from "@/components/ui/primitives";
import { ExpenseEntryForm } from "@/components/expenses/ExpenseEntryForm";
import { ReceiptViewerModal } from "@/components/expenses/ReceiptViewerModal";
import { useToast } from "@/components/ui/Toast";

export default function ExpenseManagementPage() {
  const toast = useToast();
  const [data, setData] = useState<Paginated<ExpenseRecord> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [method, setMethod] = useState("");
  const [hasReceipt, setHasReceipt] = useState("");
  const [page, setPage] = useState(1);

  // Modals
  const [addOpen, setAddOpen] = useState(false);
  const [receiptTarget, setReceiptTarget] = useState<ExpenseRecord | null>(null);
  const [revTarget, setRevTarget] = useState<ExpenseRecord | null>(null);
  const [revReason, setRevReason] = useState("");
  const [reversing, setReversing] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  const handleExportPdf = async () => {
    setExportingPdf(true);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set("search", search.trim());
      if (category) qs.set("category", category);
      if (method) qs.set("payment_method", method);
      if (hasReceipt === "true") qs.set("has_receipt", "true");
      if (hasReceipt === "false") qs.set("has_receipt", "false");
      const query = qs.toString();
      await downloadReportFile(
        `/expenses/export/pdf${query ? `?${query}` : ""}`,
        "uic-expenses-with-receipts.pdf"
      );
      toast.success("PDF downloaded", "Expense report with receipt images is ready.");
    } catch (err) {
      toast.error("Export failed", err instanceof Error ? err.message : undefined);
    } finally {
      setExportingPdf(false);
    }
  };

  const loadExpenses = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ page: String(page), page_size: "15" });
      if (search.trim()) qs.set("search", search.trim());
      if (category) qs.set("category", category);
      if (method) qs.set("payment_method", method);
      if (hasReceipt === "true") qs.set("has_receipt", "true");
      if (hasReceipt === "false") qs.set("has_receipt", "false");

      const res = await apiFetch<Paginated<ExpenseRecord>>(`/expenses?${qs.toString()}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load expenses.");
    } finally {
      setLoading(false);
    }
  }, [page, search, category, method, hasReceipt]);

  useEffect(() => {
    loadExpenses();
  }, [loadExpenses]);

  const handleReverse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revTarget) return;
    if (revReason.trim().length < 5) {
      toast.error("Reason required", "Enter at least 5 characters explaining the reversal.");
      return;
    }
    setReversing(true);
    try {
      await apiFetch(`/expenses/${revTarget.id}/reverse`, {
        method: "POST",
        body: JSON.stringify({ reason: revReason.trim() }),
      });
      toast.success("Expense reversed", `Compensating reversal posted for ${revTarget.reference_code}.`);
      setRevTarget(null);
      setRevReason("");
      loadExpenses();
    } catch (err) {
      toast.error("Reversal failed", err instanceof Error ? err.message : undefined);
    } finally {
      setReversing(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Expense Management"
        description="View all expenses, inspect uploaded receipt images, and record new expenses."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" loading={exportingPdf} onClick={handleExportPdf}>
              <FileText className="h-4 w-4" />
              Download PDF (with Receipts)
            </Button>
            <Button onClick={() => setAddOpen(true)}>
              <Plus className="h-4 w-4" />
              Add Expense
            </Button>
          </div>
        }
      />

      <Card className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="lg:col-span-2 relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
            <Input
              placeholder="Search ref ID, vendor, description..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="pl-9"
            />
          </div>
          <Select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Categories</option>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </Select>
          <Select
            value={method}
            onChange={(e) => {
              setMethod(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Methods</option>
            {PAYMENT_METHODS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </Select>
          <Select
            value={hasReceipt}
            onChange={(e) => {
              setHasReceipt(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Receipts</option>
            <option value="true">With Receipt</option>
            <option value="false">No Receipt</option>
          </Select>
        </div>
      </Card>

      {error && <ErrorBanner message={error} onRetry={loadExpenses} />}

      <Card className="overflow-hidden">
        {loading && !data ? (
          <PageLoader label="Loading expense records..." />
        ) : !data || data.items.length === 0 ? (
          <EmptyState
            icon={<Receipt className="h-5 w-5" />}
            title="No expenses found"
            description="Submit an expense entry or adjust your search filters."
            action={
              <Button onClick={() => setAddOpen(true)}>
                <Plus className="h-4 w-4" />
                Add Expense
              </Button>
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[#f6f8f7] text-left text-xs font-semibold uppercase tracking-wider text-gray-500">
                  <tr>
                    <th className="px-4 py-3">Transaction ID</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Vendor</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3">Method</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Receipt</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Created By</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#edf2ef]">
                  {data.items.map((exp) => (
                    <tr key={exp.id} className="hover:bg-[#f9fbfa]">
                      <td className="px-4 py-3 font-mono text-xs font-medium text-[#0b3d26] whitespace-nowrap">
                        {exp.reference_code}
                      </td>
                      <td className="px-4 py-3 font-medium text-gray-900 whitespace-nowrap">
                        {exp.display_category}
                      </td>
                      <td className="px-4 py-3 text-gray-600 max-w-[160px] truncate">
                        {exp.vendor_name || "—"}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums whitespace-nowrap">
                        {formatPKR(exp.amount, true)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <Badge variant={exp.payment_method === "CASH" ? "green" : "blue"}>
                          {paymentMethodLabel(exp.payment_method)}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-gray-600">
                        {formatDate(exp.expense_date)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {exp.has_receipt ? (
                          <button
                            onClick={() => setReceiptTarget(exp)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#eef6f1] px-2.5 py-1 text-xs font-medium text-[#0f5132] hover:bg-[#d6eadc]"
                          >
                            <ImageIcon className="h-3.5 w-3.5" />
                            View Receipt
                          </button>
                        ) : (
                          <span className="text-xs text-gray-400">No Receipt</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={exp.status === "POSTED" ? "green" : "red"}>
                          {exp.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                        {exp.created_by_name}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {exp.status === "POSTED" && (
                          <button
                            onClick={() => setRevTarget(exp)}
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Reverse
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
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

      {/* Add Expense Modal */}
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add New Expense"
        description="Submit a new expense entry with an optional receipt or bill image."
        size="lg"
      >
        <ExpenseEntryForm
          onSuccess={() => {
            setAddOpen(false);
            loadExpenses();
          }}
        />
      </Modal>

      {/* Receipt Preview Modal */}
      <ReceiptViewerModal
        open={Boolean(receiptTarget)}
        onClose={() => setReceiptTarget(null)}
        receipts={receiptTarget?.receipts || []}
        expenseRef={receiptTarget?.reference_code}
        expenseCategory={receiptTarget?.display_category}
      />

      {/* Reversal Modal */}
      <Modal
        open={Boolean(revTarget)}
        onClose={() => {
          setRevTarget(null);
          setRevReason("");
        }}
        title="Reverse Expense Transaction"
        description={
          revTarget
            ? `Posts an audited credit reversal for ${revTarget.reference_code} (${formatPKR(
                revTarget.amount,
                true
              )}). Original history is preserved.`
            : undefined
        }
      >
        <form onSubmit={handleReverse} className="space-y-4">
          <div>
            <FieldLabel required>Reason for Reversal</FieldLabel>
            <Textarea
              rows={3}
              value={revReason}
              onChange={(e) => setRevReason(e.target.value)}
              placeholder="Explain why this expense entry is being reversed..."
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setRevTarget(null);
                setRevReason("");
              }}
            >
              Cancel
            </Button>
            <Button type="submit" variant="danger" loading={reversing}>
              Confirm Reversal
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
