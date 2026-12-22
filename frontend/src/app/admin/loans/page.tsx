"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, Search, HandCoins, History, Banknote } from "lucide-react";
import { apiFetch } from "@/lib/api";
import {
  PAYMENT_METHODS,
  formatDate,
  formatPKR,
  paymentMethodLabel,
  todayISO,
} from "@/lib/format";
import type {
  LoanLiability,
  LoanRepayment,
  LoansListResponse,
  PaymentMethod,
} from "@/lib/types";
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
  Select,
  Textarea,
} from "@/components/ui/primitives";
import { useToast } from "@/components/ui/Toast";

export default function LoansLiabilitiesPage() {
  const toast = useToast();
  const [data, setData] = useState<LoansListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [entryTypeFilter, setEntryTypeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  // Add Loan / Liability Modal
  const [addOpen, setAddOpen] = useState(false);
  const [entryType, setEntryType] = useState<"LOAN" | "LIABILITY">("LOAN");
  const [lenderName, setLenderName] = useState("");
  const [lenderPhone, setLenderPhone] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("CASH");
  const [takenDate, setTakenDate] = useState(todayISO());
  const [dueDate, setDueDate] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  // Repayment Modal
  const [repTarget, setRepTarget] = useState<LoanLiability | null>(null);
  const [repAmount, setRepAmount] = useState("");
  const [repMethod, setRepMethod] = useState<PaymentMethod>("CASH");
  const [repDate, setRepDate] = useState(todayISO());
  const [repNotes, setRepNotes] = useState("");
  const [repSaving, setRepSaving] = useState(false);

  // Repayment History Modal
  const [histTarget, setHistTarget] = useState<LoanLiability | null>(null);
  const [repayments, setRepayments] = useState<LoanRepayment[]>([]);
  const [histLoading, setHistLoading] = useState(false);

  const loadLoans = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set("search", search.trim());
      if (entryTypeFilter) qs.set("entry_type", entryTypeFilter);
      if (statusFilter) qs.set("status", statusFilter);
      const qStr = qs.toString() ? `?${qs.toString()}` : "";
      const res = await apiFetch<LoansListResponse>(`/admin/loans${qStr}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load loans & liabilities.");
    } finally {
      setLoading(false);
    }
  }, [search, entryTypeFilter, statusFilter]);

  useEffect(() => {
    loadLoans();
  }, [loadLoans]);

  const handleCreateLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      toast.error("Invalid amount", "Enter a valid loan amount greater than zero.");
      return;
    }
    setSaving(true);
    try {
      const res = await apiFetch<LoanLiability>("/admin/loans", {
        method: "POST",
        body: JSON.stringify({
          entry_type: entryType,
          lender_name: lenderName.trim(),
          lender_phone: lenderPhone.trim() || null,
          amount: amt.toFixed(2),
          payment_method: method,
          taken_date: takenDate,
          due_date: dueDate || null,
          description: description.trim() || null,
        }),
      });
      toast.success("Loan recorded", `${res.reference_code} — ${formatPKR(res.amount, true)}`);
      setAddOpen(false);
      setLenderName("");
      setLenderPhone("");
      setAmount("");
      setDueDate("");
      setDescription("");
      loadLoans();
    } catch (err) {
      toast.error("Failed to record loan", err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const handleRepayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repTarget) return;
    const amt = Number(repAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      toast.error("Invalid amount", "Enter a repayment amount greater than zero.");
      return;
    }
    setRepSaving(true);
    try {
      await apiFetch(`/admin/loans/${repTarget.id}/repayments`, {
        method: "POST",
        body: JSON.stringify({
          amount: amt.toFixed(2),
          payment_method: repMethod,
          payment_date: repDate,
          notes: repNotes.trim() || null,
        }),
      });
      toast.success("Repayment recorded", `Updated balance for ${repTarget.lender_name}.`);
      setRepTarget(null);
      setRepAmount("");
      setRepNotes("");
      loadLoans();
    } catch (err) {
      toast.error("Repayment failed", err instanceof Error ? err.message : undefined);
    } finally {
      setRepSaving(false);
    }
  };

  const openHistory = async (loan: LoanLiability) => {
    setHistTarget(loan);
    setHistLoading(true);
    try {
      const list = await apiFetch<LoanRepayment[]>(`/admin/loans/${loan.id}/repayments`);
      setRepayments(list);
    } catch {
      setRepayments([]);
    } finally {
      setHistLoading(false);
    }
  };

  const statusBadge = (st: LoanLiability["status"]) => {
    if (st === "PAID") return <Badge variant="green">Paid</Badge>;
    if (st === "PARTIAL") return <Badge variant="gold">Partial</Badge>;
    return <Badge variant="red">Active</Badge>;
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Loans & Liabilities"
        description="Track borrowed funds, lender details, due dates, and repayment history."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => {
                setEntryType("LOAN");
                setAddOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              Add Loan
            </Button>
            <Button
              variant="gold"
              onClick={() => {
                setEntryType("LIABILITY");
                setAddOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              Add Liability
            </Button>
          </div>
        }
      />

      {data && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card className="p-5 bg-[#0f5132] text-white border-[#0f5132]">
            <p className="text-xs font-medium uppercase tracking-wider text-[#d6eadc]">
              Total Outstanding
            </p>
            <p className="mt-2 text-2xl font-bold tabular-nums">
              {formatPKR(data.summary.total_outstanding, true)}
            </p>
            <p className="mt-1 text-xs text-[#c5e2cf]">
              {data.summary.active_count} active liabilities
            </p>
          </Card>
          <Card className="p-5">
            <p className="text-xs font-medium uppercase tracking-wider text-gray-500">
              Total Borrowed
            </p>
            <p className="mt-2 text-2xl font-bold text-[#0b3d26] tabular-nums">
              {formatPKR(data.summary.total_borrowed, true)}
            </p>
          </Card>
          <Card className="p-5">
            <p className="text-xs font-medium uppercase tracking-wider text-gray-500">
              Total Repaid
            </p>
            <p className="mt-2 text-2xl font-bold text-emerald-700 tabular-nums">
              {formatPKR(data.summary.total_paid, true)}
            </p>
          </Card>
          <Card className="p-5">
            <p className="text-xs font-medium uppercase tracking-wider text-gray-500">
              Total Records
            </p>
            <p className="mt-2 text-2xl font-bold text-[#0b3d26] tabular-nums">
              {data.summary.total_count}
            </p>
          </Card>
        </div>
      )}

      <Card className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div className="sm:col-span-2 relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
            <Input
              placeholder="Search lender name, ref ID, description..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select value={entryTypeFilter} onChange={(e) => setEntryTypeFilter(e.target.value)}>
            <option value="">All Types (Loans &amp; Liabilities)</option>
            <option value="LOAN">Loans Only</option>
            <option value="LIABILITY">Liabilities Only</option>
          </Select>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All Statuses</option>
            <option value="ACTIVE">Active (Unpaid)</option>
            <option value="PARTIAL">Partially Paid</option>
            <option value="PAID">Paid</option>
          </Select>
        </div>
      </Card>

      {error && <ErrorBanner message={error} onRetry={loadLoans} />}

      <Card className="overflow-hidden">
        {loading && !data ? (
          <PageLoader label="Loading loans & liabilities..." />
        ) : !data || data.items.length === 0 ? (
          <EmptyState
            icon={<HandCoins className="h-5 w-5" />}
            title="No loans or liabilities recorded"
            description="Add a loan or liability record to track borrowed funds and repayments."
            action={
              <Button onClick={() => setAddOpen(true)}>
                <Plus className="h-4 w-4" />
                Add Loan / Liability
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#f6f8f7] text-left text-xs font-semibold uppercase tracking-wider text-gray-500">
                <tr>
                  <th className="px-4 py-3">Ref ID</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Lender Name</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3 text-right">Paid</th>
                  <th className="px-4 py-3 text-right">Remaining</th>
                  <th className="px-4 py-3">Taken Date</th>
                  <th className="px-4 py-3">Due Date</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf2ef]">
                {data.items.map((l) => (
                  <tr key={l.id} className="hover:bg-[#f9fbfa]">
                    <td className="px-4 py-3 font-mono text-xs font-medium text-[#0b3d26] whitespace-nowrap">
                      {l.reference_code}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Badge variant={l.entry_type === "LIABILITY" ? "gold" : "blue"}>
                        {l.entry_type === "LIABILITY" ? "Liability" : "Loan"}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-gray-900">{l.lender_name}</p>
                      {l.lender_phone && (
                        <p className="text-xs text-gray-500">{l.lender_phone}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums whitespace-nowrap">
                      {formatPKR(l.amount, true)}
                    </td>
                    <td className="px-4 py-3 text-right text-emerald-700 font-medium tabular-nums whitespace-nowrap">
                      {formatPKR(l.paid_amount, true)}
                    </td>
                    <td className="px-4 py-3 text-right text-red-600 font-semibold tabular-nums whitespace-nowrap">
                      {formatPKR(l.remaining_amount, true)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-gray-600">
                      {formatDate(l.taken_date)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-gray-600">
                      {l.due_date ? formatDate(l.due_date) : "—"}
                    </td>
                    <td className="px-4 py-3">{statusBadge(l.status)}</td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {l.status !== "PAID" && (
                          <button
                            onClick={() => {
                              setRepTarget(l);
                              setRepAmount(l.remaining_amount);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#eef6f1] px-2.5 py-1 text-xs font-medium text-[#0f5132] hover:bg-[#d6eadc]"
                          >
                            <Banknote className="h-3.5 w-3.5" />
                            Repay
                          </button>
                        )}
                        <button
                          onClick={() => openHistory(l)}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-gray-600 hover:bg-gray-100"
                          title="View repayment history"
                        >
                          <History className="h-3.5 w-3.5" />
                          History
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Add Loan Modal */}
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title={entryType === "LIABILITY" ? "Add Liability" : "Add Loan"}
        description="Record borrowed funds or payable liabilities separately."
      >
        <form onSubmit={handleCreateLoan} className="space-y-4">
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#f2f6f3] p-1">
            <button
              type="button"
              onClick={() => setEntryType("LOAN")}
              className={`rounded-lg py-2 text-xs font-semibold transition-colors ${
                entryType === "LOAN" ? "bg-white text-[#0b3d26] shadow-sm" : "text-gray-600"
              }`}
            >
              Loan
            </button>
            <button
              type="button"
              onClick={() => setEntryType("LIABILITY")}
              className={`rounded-lg py-2 text-xs font-semibold transition-colors ${
                entryType === "LIABILITY" ? "bg-white text-[#0b3d26] shadow-sm" : "text-gray-600"
              }`}
            >
              Liability
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel required>Lender Name</FieldLabel>
              <Input
                value={lenderName}
                onChange={(e) => setLenderName(e.target.value)}
                placeholder="e.g., Haji Tariq"
                required
              />
            </div>
            <div>
              <FieldLabel hint="Optional">Phone Number</FieldLabel>
              <Input
                value={lenderPhone}
                onChange={(e) => setLenderPhone(e.target.value)}
                placeholder="03xx-xxxxxxx"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel required>Amount (PKR)</FieldLabel>
              <Input
                type="number"
                min="0.01"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="tabular-nums font-medium"
                required
              />
            </div>
            <div>
              <FieldLabel required>Payment Method</FieldLabel>
              <Select
                value={method}
                onChange={(e) => setMethod(e.target.value as PaymentMethod)}
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel required>Taken Date</FieldLabel>
              <Input
                type="date"
                value={takenDate}
                onChange={(e) => setTakenDate(e.target.value)}
                required
              />
            </div>
            <div>
              <FieldLabel hint="Optional">Due Date</FieldLabel>
              <Input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>
          </div>

          <div>
            <FieldLabel hint="Optional">Description / Purpose</FieldLabel>
            <Textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Purpose of loan or liability terms..."
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Save Loan
            </Button>
          </div>
        </form>
      </Modal>

      {/* Repayment Modal */}
      <Modal
        open={Boolean(repTarget)}
        onClose={() => setRepTarget(null)}
        title={`Record Repayment — ${repTarget?.lender_name || ""}`}
        description={
          repTarget
            ? `Remaining Balance: ${formatPKR(repTarget.remaining_amount, true)}`
            : undefined
        }
      >
        <form onSubmit={handleRepayment} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel required>Repayment Amount (PKR)</FieldLabel>
              <Input
                type="number"
                min="0.01"
                step="0.01"
                value={repAmount}
                onChange={(e) => setRepAmount(e.target.value)}
                className="tabular-nums font-medium"
                required
              />
            </div>
            <div>
              <FieldLabel required>Payment Method</FieldLabel>
              <Select
                value={repMethod}
                onChange={(e) => setRepMethod(e.target.value as PaymentMethod)}
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div>
            <FieldLabel required>Payment Date</FieldLabel>
            <Input
              type="date"
              value={repDate}
              onChange={(e) => setRepDate(e.target.value)}
              required
            />
          </div>
          <div>
            <FieldLabel hint="Optional">Notes</FieldLabel>
            <Textarea
              rows={2}
              value={repNotes}
              onChange={(e) => setRepNotes(e.target.value)}
              placeholder="Optional repayment notes..."
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setRepTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={repSaving}>
              Save Repayment
            </Button>
          </div>
        </form>
      </Modal>

      {/* Repayment History Modal */}
      <Modal
        open={Boolean(histTarget)}
        onClose={() => setHistTarget(null)}
        title={`Repayment History — ${histTarget?.lender_name || ""}`}
        description={
          histTarget
            ? `Ref: ${histTarget.reference_code} · Total: ${formatPKR(histTarget.amount, true)}`
            : undefined
        }
        size="lg"
      >
        {histLoading ? (
          <PageLoader label="Loading repayments..." />
        ) : repayments.length === 0 ? (
          <p className="text-sm text-gray-500 py-6 text-center">
            No repayments recorded yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#f6f8f7] text-left text-xs font-semibold uppercase text-gray-500">
                <tr>
                  <th className="px-3 py-2">Ref ID</th>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Method</th>
                  <th className="px-3 py-2 text-right">Amount</th>
                  <th className="px-3 py-2">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf2ef]">
                {repayments.map((r) => (
                  <tr key={r.id}>
                    <td className="px-3 py-2 font-mono text-xs">{r.reference_code}</td>
                    <td className="px-3 py-2 text-gray-600">{formatDate(r.payment_date)}</td>
                    <td className="px-3 py-2">{paymentMethodLabel(r.payment_method)}</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums text-emerald-700">
                      {formatPKR(r.amount, true)}
                    </td>
                    <td className="px-3 py-2 text-gray-600">{r.notes || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Modal>
    </div>
  );
}
