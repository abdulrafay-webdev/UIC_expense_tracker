"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Plus, Search, Pencil, TrendingUp, FileText } from "lucide-react";
import { apiFetch, downloadReportFile } from "@/lib/api";
import {
  PAYMENT_METHODS,
  formatDate,
  formatPKR,
  generateIdempotencyKey,
  paymentMethodLabel,
  todayISO,
} from "@/lib/format";
import type { IncomeRecord, Paginated, PaymentMethod, PersonSummary } from "@/lib/types";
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
import { useToast } from "@/components/ui/Toast";

export default function IncomeManagementPage() {
  const toast = useToast();
  const [data, setData] = useState<Paginated<IncomeRecord> | null>(null);
  const [persons, setPersons] = useState<PersonSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState("");
  const [method, setMethod] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [page, setPage] = useState(1);

  // Add Income Modal
  const [addOpen, setAddOpen] = useState(false);
  const [mode, setMode] = useState<"new" | "existing">("new");
  const [selectedPersonId, setSelectedPersonId] = useState("");
  const [personName, setPersonName] = useState("");
  const [personPhone, setPersonPhone] = useState("");
  const [amount, setAmount] = useState("");
  const [payMethod, setPayMethod] = useState<PaymentMethod>("CASH");
  const [txDate, setTxDate] = useState(todayISO());
  const [refCode, setRefCode] = useState("");
  const [onAccountOf, setOnAccountOf] = useState("");
  const [description, setDescription] = useState("");
  const [externalRef, setExternalRef] = useState("");
  const [idemKey, setIdemKey] = useState(() => generateIdempotencyKey("inc"));
  const [saving, setSaving] = useState(false);

  // Description Modal
  const [descTarget, setDescTarget] = useState<IncomeRecord | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const handleDownloadInvoice = async (rec: IncomeRecord) => {
    setDownloadingId(rec.id);
    try {
      await downloadReportFile(
        `/admin/income/${rec.id}/invoice/pdf`,
        `uic-invoice-${rec.reference_code}.pdf`
      );
      toast.success("Invoice downloaded", `PDF ready for ${rec.person_name}.`);
    } catch (err) {
      toast.error("Download failed", err instanceof Error ? err.message : undefined);
    } finally {
      setDownloadingId(null);
    }
  };

  // Edit Modal
  const [editTarget, setEditTarget] = useState<IncomeRecord | null>(null);
  const [editAmount, setEditAmount] = useState("");
  const [editMethod, setEditMethod] = useState<PaymentMethod>("CASH");
  const [editDate, setEditDate] = useState("");
  const [editRefCode, setEditRefCode] = useState("");
  const [editOnAccountOf, setEditOnAccountOf] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editExtRef, setEditExtRef] = useState("");
  const [editSaving, setEditSaving] = useState(false);

  const openEdit = (r: IncomeRecord) => {
    setEditTarget(r);
    setEditAmount(r.amount);
    setEditMethod(r.payment_method);
    setEditDate(r.transaction_date);
    setEditRefCode(r.reference_code);
    setEditOnAccountOf(r.on_account_of || "");
    setEditDesc(r.description || "");
    setEditExtRef(r.external_reference || "");
  };

  const handleEditIncome = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    const amt = Number(editAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      toast.error("Invalid amount", "Please enter an amount greater than zero.");
      return;
    }
    setEditSaving(true);
    try {
      await apiFetch(`/admin/income/${editTarget.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          amount: amt.toFixed(2),
          payment_method: editMethod,
          transaction_date: editDate,
          reference_code: editRefCode.trim() || null,
          on_account_of: editOnAccountOf.trim() || null,
          description: editDesc.trim() || null,
          external_reference: editExtRef.trim() || null,
        }),
      });
      toast.success("Income updated", `Updated ${editTarget.reference_code}.`);
      setEditTarget(null);
      loadIncome();
    } catch (err) {
      toast.error("Update failed", err instanceof Error ? err.message : undefined);
    } finally {
      setEditSaving(false);
    }
  };

  const loadIncome = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ page: String(page), page_size: "15" });
      if (search.trim()) qs.set("search", search.trim());
      if (method) qs.set("payment_method", method);
      if (startDate) qs.set("start_date", startDate);
      if (endDate) qs.set("end_date", endDate);
      const res = await apiFetch<Paginated<IncomeRecord>>(`/admin/income?${qs.toString()}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load income records.");
    } finally {
      setLoading(false);
    }
  }, [page, search, method, startDate, endDate]);

  const loadPersons = useCallback(async () => {
    try {
      const list = await apiFetch<PersonSummary[]>("/admin/persons");
      setPersons(list);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadIncome();
  }, [loadIncome]);

  useEffect(() => {
    loadPersons();
  }, [loadPersons]);

  const handleCreateIncome = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      toast.error("Invalid amount", "Please enter an amount greater than zero.");
      return;
    }
    if (mode === "new" && !personName.trim()) {
      toast.error("Person name required", "Please enter the contributor's full name.");
      return;
    }
    if (mode === "existing" && !selectedPersonId) {
      toast.error("Select a person", "Please choose an existing contributor.");
      return;
    }

    setSaving(true);
    try {
      const res = await apiFetch<IncomeRecord>("/admin/income", {
        method: "POST",
        body: JSON.stringify({
          person_id: mode === "existing" ? selectedPersonId : null,
          person_name: mode === "new" ? personName.trim() : null,
          person_phone: mode === "new" ? personPhone.trim() || null : null,
          amount: amt.toFixed(2),
          payment_method: payMethod,
          transaction_date: txDate,
          reference_code: refCode.trim() || null,
          on_account_of: onAccountOf.trim() || null,
          description: description.trim() || null,
          external_reference: externalRef.trim() || null,
          idempotency_key: idemKey,
        }),
      });
      toast.success("Income recorded", `${res.reference_code} — ${formatPKR(res.amount, true)}`);
      setAddOpen(false);
      setPersonName("");
      setPersonPhone("");
      setAmount("");
      setRefCode("");
      setOnAccountOf("");
      setDescription("");
      setExternalRef("");
      setIdemKey(generateIdempotencyKey("inc"));
      loadIncome();
      loadPersons();
    } catch (err) {
      toast.error("Failed to record income", err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Income Management"
        description="Record person-wise contributions and review complete income history."
        actions={
          <Button
            onClick={() => {
              setIdemKey(generateIdempotencyKey("inc"));
              setAddOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            Add Income / Contribution
          </Button>
        }
      />

      {/* Filters */}
      <Card className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="lg:col-span-2 relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
            <Input
              placeholder="Search person, transaction ID, description..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="pl-9"
            />
          </div>
          <Select
            value={method}
            onChange={(e) => {
              setMethod(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Payment Methods</option>
            {PAYMENT_METHODS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </Select>
          <Input
            type="date"
            value={startDate}
            onChange={(e) => {
              setStartDate(e.target.value);
              setPage(1);
            }}
            aria-label="Start date"
          />
          <Input
            type="date"
            value={endDate}
            onChange={(e) => {
              setEndDate(e.target.value);
              setPage(1);
            }}
            aria-label="End date"
          />
        </div>
      </Card>

      {error && <ErrorBanner message={error} onRetry={loadIncome} />}

      <Card className="overflow-hidden">
        {loading && !data ? (
          <PageLoader label="Loading income history..." />
        ) : !data || data.items.length === 0 ? (
          <EmptyState
            icon={<TrendingUp className="h-5 w-5" />}
            title="No income records found"
            description="Record your first contribution to start building person-wise income history."
            action={
              <Button onClick={() => setAddOpen(true)}>
                <Plus className="h-4 w-4" />
                Add Income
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
                    <th className="px-4 py-3">Person Name</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3">Method</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">On Account Of</th>
                    <th className="px-4 py-3">Description</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Created By</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#edf2ef]">
                  {data.items.map((r) => (
                    <tr key={r.id} className="hover:bg-[#f9fbfa]">
                      <td className="px-4 py-3 font-mono text-xs font-medium text-[#0b3d26] whitespace-nowrap">
                        {r.reference_code}
                      </td>
                      <td className="px-4 py-3 font-medium">
                        <Link
                          href={`/admin/persons/${r.person_id}`}
                          className="text-[#0f5132] hover:underline"
                        >
                          {r.person_name}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums whitespace-nowrap">
                        {formatPKR(r.amount, true)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <Badge variant={r.payment_method === "CASH" ? "green" : "blue"}>
                          {paymentMethodLabel(r.payment_method)}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-gray-600">
                        {formatDate(r.transaction_date)}
                      </td>
                      <td className="px-4 py-3 max-w-[160px] truncate text-gray-700 font-medium">
                        {r.on_account_of || "—"}
                      </td>
                      <td className="px-4 py-3 max-w-[200px]">
                        {r.description ? (
                          <button
                            type="button"
                            onClick={() => setDescTarget(r)}
                            className="max-w-[200px] truncate block text-left text-[#0f5132] hover:underline"
                            title="Click to view full description"
                          >
                            {r.description}
                          </button>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={r.status === "POSTED" ? "green" : "red"}>
                          {r.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                        {r.created_by_name}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleDownloadInvoice(r)}
                            disabled={downloadingId === r.id}
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[#0f5132] hover:bg-[#eef6f1] disabled:opacity-50"
                            title="Download Invoice PDF"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            {downloadingId === r.id ? "..." : "Invoice"}
                          </button>
                          <Link
                            href={`/admin/persons/${r.person_id}`}
                            className="rounded-lg px-2 py-1 text-xs font-medium text-[#0f5132] hover:bg-[#eef6f1]"
                          >
                            Profile
                          </Link>
                          <button
                            type="button"
                            onClick={() => openEdit(r)}
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[#b8892d] hover:bg-amber-50"
                            title="Edit income"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit
                          </button>
                        </div>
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

      {/* Add Income Modal */}
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add Income / Contribution"
        description="Every contribution is stored as a separate immutable transaction."
      >
        <form onSubmit={handleCreateIncome} className="space-y-4">
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#f2f6f3] p-1">
            <button
              type="button"
              onClick={() => setMode("new")}
              className={`rounded-lg py-2 text-xs font-semibold transition-colors ${
                mode === "new" ? "bg-white text-[#0b3d26] shadow-sm" : "text-gray-600"
              }`}
            >
              New Person
            </button>
            <button
              type="button"
              onClick={() => setMode("existing")}
              className={`rounded-lg py-2 text-xs font-semibold transition-colors ${
                mode === "existing" ? "bg-white text-[#0b3d26] shadow-sm" : "text-gray-600"
              }`}
            >
              Existing Person
            </button>
          </div>

          {mode === "new" ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <FieldLabel required>Person Name</FieldLabel>
                <Input
                  value={personName}
                  onChange={(e) => setPersonName(e.target.value)}
                  placeholder="e.g., Muhammad Ahmed"
                  required
                />
              </div>
              <div>
                <FieldLabel hint="Optional">Phone Number</FieldLabel>
                <Input
                  value={personPhone}
                  onChange={(e) => setPersonPhone(e.target.value)}
                  placeholder="03xx-xxxxxxx"
                />
              </div>
            </div>
          ) : (
            <div>
              <FieldLabel required>Select Contributor</FieldLabel>
              <Select
                value={selectedPersonId}
                onChange={(e) => setSelectedPersonId(e.target.value)}
                required
              >
                <option value="">— Choose a person —</option>
                {persons.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.full_name} (Total: {formatPKR(p.lifetime_total)})
                  </option>
                ))}
              </Select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel required>Amount</FieldLabel>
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
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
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
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                required
              />
            </div>
            <div>
              <FieldLabel hint="Optional">Reference / Bank Tx ID</FieldLabel>
              <Input
                value={externalRef}
                onChange={(e) => setExternalRef(e.target.value)}
                placeholder="e.g., Slip # or IBFT ref"
              />
            </div>
          </div>

          <div>
            <FieldLabel hint="Optional (auto-generated if blank)">Invoice / Ref Number</FieldLabel>
            <Input
              value={refCode}
              onChange={(e) => setRefCode(e.target.value)}
              placeholder="e.g., INV-1001"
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
            <FieldLabel hint="Optional">On Account Of</FieldLabel>
            <Input
              value={onAccountOf}
              onChange={(e) => setOnAccountOf(e.target.value)}
              placeholder="e.g., Monthly Donation, Zakat, Building Fund"
              maxLength={160}
            />
          </div>

          <div>
            <FieldLabel hint="Optional">Description</FieldLabel>
            <Textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Notes about this contribution..."
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Save Income
            </Button>
          </div>
        </form>
      </Modal>

      {/* Full Description Modal */}
      <Modal
        open={Boolean(descTarget)}
        onClose={() => setDescTarget(null)}
        title={descTarget ? `${descTarget.person_name} — ${descTarget.reference_code}` : "Contribution Details"}
        description={descTarget ? `Date: ${formatDate(descTarget.transaction_date)} · Amount: ${formatPKR(descTarget.amount, true)}` : undefined}
      >
        {descTarget && (
          <div className="space-y-4 text-sm">
            {descTarget.on_account_of && (
              <div>
                <p className="text-xs font-medium text-gray-500">On Account Of</p>
                <p className="font-medium text-[#0b3d26] mt-0.5">{descTarget.on_account_of}</p>
              </div>
            )}
            <div>
              <p className="text-xs font-medium text-gray-500">Full Description</p>
              <p className="mt-1 rounded-xl border border-[#e8eeeb] bg-[#f6f8f7] p-3.5 text-gray-800 whitespace-pre-wrap break-words">
                {descTarget.description || "No description provided."}
              </p>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="outline"
                size="sm"
                loading={downloadingId === descTarget.id}
                onClick={() => handleDownloadInvoice(descTarget)}
              >
                <FileText className="h-4 w-4" />
                Download Invoice PDF
              </Button>
              <Button size="sm" onClick={() => setDescTarget(null)}>
                Close
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Edit Income Modal */}
      <Modal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={editTarget ? `Edit Income — ${editTarget.reference_code}` : "Edit Income"}
        description={editTarget ? `Contributor: ${editTarget.person_name}` : undefined}
      >
        <form onSubmit={handleEditIncome} className="space-y-4">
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
                value={editDate}
                onChange={(e) => setEditDate(e.target.value)}
                required
              />
            </div>
            <div>
              <FieldLabel hint="Optional">Reference / Bank Tx ID</FieldLabel>
              <Input
                value={editExtRef}
                onChange={(e) => setEditExtRef(e.target.value)}
              />
            </div>
          </div>
          <div>
            <FieldLabel hint="Optional (auto-generated if blank)">Invoice / Ref Number</FieldLabel>
            <Input
              value={refCode}
              onChange={(e) => setRefCode(e.target.value)}
              placeholder="e.g., INV-1001"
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
            <FieldLabel hint="Optional">On Account Of</FieldLabel>
            <Input
              value={editOnAccountOf}
              onChange={(e) => setEditOnAccountOf(e.target.value)}
              maxLength={160}
            />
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
