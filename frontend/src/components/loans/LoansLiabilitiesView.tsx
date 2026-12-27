"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, Search, HandCoins, Scale, History, Banknote, Pencil } from "lucide-react";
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

export function LoansLiabilitiesView({ mode }: { mode: "LOAN" | "LIABILITY" }) {
  const isLiability = mode === "LIABILITY";
  const singular = isLiability ? "Liability" : "Loan";
  const plural = isLiability ? "Liabilities" : "Loans";

  const toast = useToast();
  const [data, setData] = useState<LoansListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  // Add Modal
  const [addOpen, setAddOpen] = useState(false);
  const [lenderName, setLenderName] = useState("");
  const [lenderPhone, setLenderPhone] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("CASH");
  const [takenDate, setTakenDate] = useState(todayISO());
  const [dueDate, setDueDate] = useState("");
  const [refCode, setRefCode] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  // Repayment Modal
  const [repTarget, setRepTarget] = useState<LoanLiability | null>(null);
  const [repAmount, setRepAmount] = useState("");
  const [repMethod, setRepMethod] = useState<PaymentMethod>("CASH");
  const [repDate, setRepDate] = useState(todayISO());
  const [repNotes, setRepNotes] = useState("");
  const [repSaving, setRepSaving] = useState(false);

  // Edit Modal
  const [editTarget, setEditTarget] = useState<LoanLiability | null>(null);
  const [editLender, setEditLender] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editAmount, setEditAmount] = useState("");
  const [editMethod, setEditMethod] = useState<PaymentMethod>("CASH");
  const [editTakenDate, setEditTakenDate] = useState("");
  const [editDueDate, setEditDueDate] = useState("");
  const [editRefCode, setEditRefCode] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editSaving, setEditSaving] = useState(false);

  const openEdit = (l: LoanLiability) => {
    setEditTarget(l);
    setEditLender(l.lender_name);
    setEditPhone(l.lender_phone || "");
    setEditAmount(l.amount);
    setEditMethod(l.payment_method);
    setEditTakenDate(l.taken_date);
    setEditDueDate(l.due_date || "");
    setEditRefCode(l.reference_code);
    setEditDesc(l.description || "");
  };

  const handleEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    const amt = Number(editAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      toast.error("Invalid amount", "Enter a valid amount greater than zero.");
      return;
    }
    setEditSaving(true);
    try {
      await apiFetch(`/admin/loans/${editTarget.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          entry_type: mode,
          lender_name: editLender.trim(),
          lender_phone: editPhone.trim() || null,
          amount: amt.toFixed(2),
          payment_method: editMethod,
          taken_date: editTakenDate,
          due_date: editDueDate || null,
          reference_code: editRefCode.trim() || null,
          description: editDesc.trim() || null,
        }),
      });
      toast.success(`${singular} updated`, `Updated ${editTarget.reference_code}.`);
      setEditTarget(null);
      loadItems();
    } catch (err) {
      toast.error("Update failed", err instanceof Error ? err.message : undefined);
    } finally {
      setEditSaving(false);
    }
  };

  // Repayment History Modal
  const [histTarget, setHistTarget] = useState<LoanLiability | null>(null);
  const [repayments, setRepayments] = useState<LoanRepayment[]>([]);
  const [histLoading, setHistLoading] = useState(false);

  const loadItems = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ entry_type: mode });
      if (search.trim()) qs.set("search", search.trim());
      if (statusFilter) qs.set("status", statusFilter);
      const res = await apiFetch<LoansListResponse>(`/admin/loans?${qs.toString()}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to load ${plural.toLowerCase()}.`);
    } finally {
      setLoading(false);
    }
  }, [mode, plural, search, statusFilter]);

  useEffect(() => {
    loadItems();
  }, [loadItems]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      toast.error("Invalid amount", `Enter a valid ${singular.toLowerCase()} amount greater than zero.`);
      return;
    }
    setSaving(true);
    try {
      const res = await apiFetch<LoanLiability>("/admin/loans", {
        method: "POST",
        body: JSON.stringify({
          entry_type: mode,
          lender_name: lenderName.trim(),
          lender_phone: lenderPhone.trim() || null,
          amount: amt.toFixed(2),
          payment_method: method,
          taken_date: takenDate,
          due_date: dueDate || null,
          reference_code: refCode.trim() || null,
          description: description.trim() || null,
        }),
      });
      toast.success(`${singular} recorded`, `${res.reference_code} — ${formatPKR(res.amount, true)}`);
      setAddOpen(false);
      setLenderName("");
      setLenderPhone("");
      setAmount("");
      setDueDate("");
      setRefCode("");
      setDescription("");
      loadItems();
    } catch (err) {
      toast.error(`Failed to record ${singular.toLowerCase()}`, err instanceof Error ? err.message : undefined);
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
      loadItems();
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

  const items = data?.items ?? [];
  const totalAmount = items.reduce((s, x) => s + Number(x.amount), 0);
  const totalPaid = items.reduce((s, x) => s + Number(x.paid_amount), 0);
  const totalRemaining = items.reduce((s, x) => s + Number(x.remaining_amount), 0);
  const activeCount = items.filter((x) => x.status !== "PAID").length;

  return (
    <div className="space-y-6">
      <PageHeader
        title={plural}
        description={
          isLiability
            ? "Track payable liabilities, creditor details, due dates, and settlement history."
            : "Track borrowed loans, lender details, due dates, and repayment history."
        }
        actions={
          <Button onClick={() => setAddOpen(true)}>
            <Plus className="h-4 w-4" />
            Add {singular}
          </Button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5 bg-[#0f5132] text-white border-[#0f5132]">
          <p className="text-xs font-medium uppercase tracking-wider text-[#d6eadc]">
            Outstanding {plural}
          </p>
          <p className="mt-2 text-2xl font-bold tabular-nums">
            {formatPKR(totalRemaining, true)}
          </p>
          <p className="mt-1 text-xs text-[#c5e2cf]">
            {activeCount} active {plural.toLowerCase()}
          </p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-gray-500">
            Total {plural}
          </p>
          <p className="mt-2 text-2xl font-bold text-[#0b3d26] tabular-nums">
            {formatPKR(totalAmount, true)}
          </p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-gray-500">
            Total Paid
          </p>
          <p className="mt-2 text-2xl font-bold text-emerald-700 tabular-nums">
            {formatPKR(totalPaid, true)}
          </p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-gray-500">
            Total Records
          </p>
          <p className="mt-2 text-2xl font-bold text-[#0b3d26] tabular-nums">
            {items.length}
          </p>
        </Card>
      </div>

      <Card className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2 relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
            <Input
              placeholder={`Search ${isLiability ? "creditor" : "lender"} name, ref ID, description...`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All Statuses</option>
            <option value="ACTIVE">Active (Unpaid)</option>
            <option value="PARTIAL">Partially Paid</option>
            <option value="PAID">Paid</option>
          </Select>
        </div>
      </Card>

      {error && <ErrorBanner message={error} onRetry={loadItems} />}

      <Card className="overflow-hidden">
        {loading && !data ? (
          <PageLoader label={`Loading ${plural.toLowerCase()}...`} />
        ) : items.length === 0 ? (
          <EmptyState
            icon={isLiability ? <Scale className="h-5 w-5" /> : <HandCoins className="h-5 w-5" />}
            title={`No ${plural.toLowerCase()} recorded`}
            description={`Add a ${singular.toLowerCase()} record to track amounts and repayments.`}
            action={
              <Button onClick={() => setAddOpen(true)}>
                <Plus className="h-4 w-4" />
                Add {singular}
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#f6f8f7] text-left text-xs font-semibold uppercase tracking-wider text-gray-500">
                <tr>
                  <th className="px-4 py-3">Ref ID</th>
                  <th className="px-4 py-3">{isLiability ? "Creditor / Party" : "Lender Name"}</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3 text-right">Paid</th>
                  <th className="px-4 py-3 text-right">Remaining</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Due Date</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf2ef]">
                {items.map((l) => (
                  <tr key={l.id} className="hover:bg-[#f9fbfa]">
                    <td className="px-4 py-3 font-mono text-xs font-medium text-[#0b3d26] whitespace-nowrap">
                      {l.reference_code}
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
                            Pay
                          </button>
                        )}
                        <button
                          onClick={() => openEdit(l)}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[#b8892d] hover:bg-amber-50"
                          title="Edit record"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </button>
                        <button
                          onClick={() => openHistory(l)}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-gray-600 hover:bg-gray-100"
                          title="View payment history"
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

      {/* Add Modal */}
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title={`Add ${singular}`}
        description={`Record a new ${singular.toLowerCase()} entry.`}
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel required>{isLiability ? "Creditor / Party Name" : "Lender Name"}</FieldLabel>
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
                placeholder="0xx-xxxxxxx"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel required>Amount (R)</FieldLabel>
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
              <FieldLabel required>Date</FieldLabel>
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
            <FieldLabel hint="Optional (auto-generated if blank)">Invoice / Ref Number</FieldLabel>
            <Input
              value={refCode}
              onChange={(e) => setRefCode(e.target.value)}
              placeholder="e.g., LON-101"
              maxLength={40}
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
          <div>
            <FieldLabel hint="Optional">Description / Purpose</FieldLabel>
            <Textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={`Purpose of ${singular.toLowerCase()} or terms...`}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Save {singular}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Repayment Modal */}
      <Modal
        open={Boolean(repTarget)}
        onClose={() => setRepTarget(null)}
        title={`Record Payment — ${repTarget?.lender_name || ""}`}
        description={
          repTarget
            ? `Remaining Balance: ${formatPKR(repTarget.remaining_amount, true)}`
            : undefined
        }
      >
        <form onSubmit={handleRepayment} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel required>Payment Amount (R)</FieldLabel>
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
              placeholder="Optional payment notes..."
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setRepTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={repSaving}>
              Save Payment
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Modal */}
      <Modal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={editTarget ? `Edit ${singular} — ${editTarget.reference_code}` : `Edit ${singular}`}
      >
        <form onSubmit={handleEdit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel required>{isLiability ? "Creditor / Party Name" : "Lender Name"}</FieldLabel>
              <Input
                value={editLender}
                onChange={(e) => setEditLender(e.target.value)}
                required
              />
            </div>
            <div>
              <FieldLabel hint="Optional">Phone Number</FieldLabel>
              <Input
                value={editPhone}
                onChange={(e) => setEditPhone(e.target.value)}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel required>Amount (R)</FieldLabel>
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
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel required>Date</FieldLabel>
              <Input
                type="date"
                value={editTakenDate}
                onChange={(e) => setEditTakenDate(e.target.value)}
                required
              />
            </div>
            <div>
              <FieldLabel hint="Optional">Due Date</FieldLabel>
              <Input
                type="date"
                value={editDueDate}
                onChange={(e) => setEditDueDate(e.target.value)}
              />
            </div>
          </div>
          <div>
            <FieldLabel hint="Optional (auto-generated if blank)">Invoice / Ref Number</FieldLabel>
            <Input
              value={refCode}
              onChange={(e) => setRefCode(e.target.value)}
              placeholder="e.g., LON-101"
              maxLength={40}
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
          <div>
            <FieldLabel hint="Optional">Description / Purpose</FieldLabel>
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

      {/* Repayment History Modal */}
      <Modal
        open={Boolean(histTarget)}
        onClose={() => setHistTarget(null)}
        title={`Payment History — ${histTarget?.lender_name || ""}`}
        description={
          histTarget
            ? `Ref: ${histTarget.reference_code} · Total: ${formatPKR(histTarget.amount, true)}`
            : undefined
        }
        size="lg"
      >
        {histLoading ? (
          <PageLoader label="Loading payments..." />
        ) : repayments.length === 0 ? (
          <p className="text-sm text-gray-500 py-6 text-center">
            No payments recorded yet.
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
