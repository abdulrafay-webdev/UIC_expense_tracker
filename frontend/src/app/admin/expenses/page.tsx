"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, Search, Receipt, Image as ImageIcon, Pencil, FileText } from "lucide-react";
import { apiFetch, downloadReportFile } from "@/lib/api";
import {
  EXPENSE_CATEGORIES,
  PAYMENT_METHODS,
  formatDate,
  formatPKR,
  paymentMethodLabel,
} from "@/lib/format";
import type { ExpenseCategory, ExpenseRecord, Paginated, PaymentMethod } from "@/lib/types";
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
  const [editTarget, setEditTarget] = useState<ExpenseRecord | null>(null);
  const [editCategory, setEditCategory] = useState<ExpenseCategory>("PETROL");
  const [editOtherCat, setEditOtherCat] = useState("");
  const [editAmount, setEditAmount] = useState("");
  const [editMethod, setEditMethod] = useState<PaymentMethod>("CASH");
  const [editDate, setEditDate] = useState("");
  const [editRefCode, setEditRefCode] = useState("");
  const [editVendor, setEditVendor] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editSaving, setEditSaving] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  const openEdit = (exp: ExpenseRecord) => {
    setEditTarget(exp);
    setEditCategory(exp.category);
    setEditOtherCat(exp.other_category_name || "");
    setEditAmount(exp.amount);
    setEditMethod(exp.payment_method);
    setEditDate(exp.expense_date);
    setEditRefCode(exp.reference_code);
    setEditVendor(exp.vendor_name || "");
    setEditDesc(exp.description || "");
  };

  const handleEditExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    const amt = Number(editAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      toast.error("Invalid amount", "Please enter an amount greater than zero.");
      return;
    }
    if (editCategory === "OTHER" && !editOtherCat.trim()) {
      toast.error("Other Category Name required", "Please specify the Other Category Name.");
      return;
    }
    setEditSaving(true);
    try {
      await apiFetch(`/expenses/${editTarget.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          category: editCategory,
          other_category_name: editCategory === "OTHER" ? editOtherCat.trim() : null,
          amount: amt.toFixed(2),
          payment_method: editMethod,
          expense_date: editDate,
          reference_code: editRefCode.trim() || null,
          vendor_name: editVendor.trim() || null,
          description: editDesc.trim() || null,
          receipt_ids: [],
        }),
      });
      toast.success("Expense updated", `Updated ${editTarget.reference_code}.`);
      setEditTarget(null);
      loadExpenses();
    } catch (err) {
      toast.error("Update failed", err instanceof Error ? err.message : undefined);
    } finally {
      setEditSaving(false);
    }
  };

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
                        <button
                          type="button"
                          onClick={() => openEdit(exp)}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[#b8892d] hover:bg-amber-50"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </button>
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

      {/* Edit Expense Modal */}
      <Modal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={editTarget ? `Edit Expense — ${editTarget.reference_code}` : "Edit Expense"}
      >
        <form onSubmit={handleEditExpense} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel required>Category</FieldLabel>
              <Select
                value={editCategory}
                onChange={(e) => {
                  setEditCategory(e.target.value as ExpenseCategory);
                  if (e.target.value !== "OTHER") setEditOtherCat("");
                }}
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <FieldLabel required>Payment Method</FieldLabel>
              <Select
                value={editMethod}
                onChange={(e) => setEditMethod(e.target.value as PaymentMethod)}
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          {editCategory === "OTHER" && (
            <div>
              <FieldLabel required>Other Category Name</FieldLabel>
              <Input
                value={editOtherCat}
                onChange={(e) => setEditOtherCat(e.target.value)}
                required
              />
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel required>Amount</FieldLabel>
              <Input
                type="number"
                min="0.01"
                step="0.01"
                value={editAmount}
                onChange={(e) => setEditAmount(e.target.value)}
                className="tabular-nums font-medium"
                required
              />
            </div>
            <div>
              <FieldLabel required>Expense Date</FieldLabel>
              <Input
                type="date"
                value={editDate}
                onChange={(e) => setEditDate(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel hint="Optional">Paid To / Vendor Name</FieldLabel>
              <Input
                value={editVendor}
                onChange={(e) => setEditVendor(e.target.value)}
              />
            </div>
            <div>
              <FieldLabel hint="Optional">Invoice / Ref Number</FieldLabel>
              <Input
                value={editRefCode}
                onChange={(e) => setEditRefCode(e.target.value)}
                maxLength={40}
              />
            </div>
          </div>
          <div>
            <FieldLabel hint="Optional">Description</FieldLabel>
            <Textarea
              rows={2}
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setEditTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={editSaving}>
              Save Changes
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
