"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Plus, Wallet, Banknote, Building2, Hash, FileText } from "lucide-react";
import { apiFetch, downloadReportFile } from "@/lib/api";
import {
  PAYMENT_METHODS,
  formatDate,
  formatPKR,
  generateIdempotencyKey,
  paymentMethodLabel,
  todayISO,
} from "@/lib/format";
import type { IncomeRecord, PaymentMethod, PersonSummary } from "@/lib/types";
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

export default function PersonProfilePage() {
  const params = useParams<{ id: string }>();
  const personId = params?.id;
  const toast = useToast();

  const [person, setPerson] = useState<PersonSummary | null>(null);
  const [history, setHistory] = useState<IncomeRecord[]>([]);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Add Contribution Modal
  const [addOpen, setAddOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("CASH");
  const [txDate, setTxDate] = useState(todayISO());
  const [onAccountOf, setOnAccountOf] = useState("");
  const [desc, setDesc] = useState("");
  const [extRef, setExtRef] = useState("");
  const [idemKey, setIdemKey] = useState(() => generateIdempotencyKey("contrib"));
  const [saving, setSaving] = useState(false);

  const [descTarget, setDescTarget] = useState<IncomeRecord | null>(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const handleDownloadPersonInvoice = async () => {
    if (!person) return;
    setDownloadingPdf(true);
    try {
      await downloadReportFile(
        `/admin/persons/${person.id}/invoice/pdf`,
        `uic-invoice-${person.full_name.replace(/\s+/g, "_")}.pdf`
      );
      toast.success("Invoice downloaded", `Full contribution invoice ready for ${person.full_name}.`);
    } catch (err) {
      toast.error("Download failed", err instanceof Error ? err.message : undefined);
    } finally {
      setDownloadingPdf(false);
    }
  };

  const loadProfile = useCallback(async () => {
    if (!personId) return;
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (startDate) qs.set("start_date", startDate);
      if (endDate) qs.set("end_date", endDate);
      const qStr = qs.toString() ? `?${qs.toString()}` : "";
      const [pRes, hRes] = await Promise.all([
        apiFetch<PersonSummary>(`/admin/persons/${personId}`),
        apiFetch<IncomeRecord[]>(`/admin/persons/${personId}/history${qStr}`),
      ]);
      setPerson(pRes);
      setHistory(hRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load contributor profile.");
    } finally {
      setLoading(false);
    }
  }, [personId, startDate, endDate]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const handleAddContribution = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      toast.error("Invalid amount", "Please enter an amount greater than zero.");
      return;
    }
    setSaving(true);
    try {
      const res = await apiFetch<IncomeRecord>(`/admin/persons/${personId}/contributions`, {
        method: "POST",
        body: JSON.stringify({
          amount: amt.toFixed(2),
          payment_method: method,
          transaction_date: txDate,
          on_account_of: onAccountOf.trim() || null,
          description: desc.trim() || null,
          external_reference: extRef.trim() || null,
          idempotency_key: idemKey,
        }),
      });
      toast.success("Contribution added", `${res.reference_code} — ${formatPKR(res.amount, true)}`);
      setAddOpen(false);
      setAmount("");
      setOnAccountOf("");
      setDesc("");
      setExtRef("");
      setIdemKey(generateIdempotencyKey("contrib"));
      loadProfile();
    } catch (err) {
      toast.error("Failed to add contribution", err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  if (loading && !person) {
    return <PageLoader label="Loading contributor profile..." />;
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/admin/persons"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0f5132] hover:underline mb-3"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Persons / Contributors
        </Link>

        <PageHeader
          title={person?.full_name || "Contributor Profile"}
          description={person?.phone ? `Phone: ${person.phone}` : "Individual contribution history"}
          actions={
            person && (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  loading={downloadingPdf}
                  onClick={handleDownloadPersonInvoice}
                >
                  <FileText className="h-4 w-4" />
                  Download Invoice PDF
                </Button>
                <Button
                  onClick={() => {
                    setIdemKey(generateIdempotencyKey("contrib"));
                    setAddOpen(true);
                  }}
                >
                  <Plus className="h-4 w-4" />
                  Add Contribution
                </Button>
              </div>
            )
          }
        />
      </div>

      {error && <ErrorBanner message={error} onRetry={loadProfile} />}

      {person && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="p-5 bg-[#0f5132] text-white border-[#0f5132]">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium uppercase tracking-wider text-[#d6eadc]">
                  Lifetime Total
                </p>
                <Wallet className="h-4.5 w-4.5 text-[#e5cb89]" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums">
                {formatPKR(person.lifetime_total, true)}
              </p>
            </Card>
            <Card className="p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium uppercase tracking-wider text-gray-500">
                  Cash Contributions
                </p>
                <Banknote className="h-4.5 w-4.5 text-[#0f5132]" />
              </div>
              <p className="mt-2 text-2xl font-bold text-[#0b3d26] tabular-nums">
                {formatPKR(person.cash_total, true)}
              </p>
            </Card>
            <Card className="p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium uppercase tracking-wider text-gray-500">
                  Bank Contributions
                </p>
                <Building2 className="h-4.5 w-4.5 text-[#0f5132]" />
              </div>
              <p className="mt-2 text-2xl font-bold text-[#0b3d26] tabular-nums">
                {formatPKR(person.bank_total, true)}
              </p>
            </Card>
            <Card className="p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium uppercase tracking-wider text-gray-500">
                  Transactions
                </p>
                <Hash className="h-4.5 w-4.5 text-[#b8892d]" />
              </div>
              <p className="mt-2 text-2xl font-bold text-[#0b3d26] tabular-nums">
                {person.transaction_count}
              </p>
            </Card>
          </div>

          <Card className="overflow-hidden">
            <div className="border-b border-[#e8eeeb] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#0b3d26]">
                  Complete Contribution History
                </h2>
                <p className="text-xs text-gray-500">
                  Every contribution is preserved as an individual transaction
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="h-9 text-xs"
                  aria-label="Filter from date"
                />
                <Input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="h-9 text-xs"
                  aria-label="Filter to date"
                />
              </div>
            </div>

            {history.length === 0 ? (
              <EmptyState
                icon={<Wallet className="h-5 w-5" />}
                title="No contributions yet"
                description="Click Add Contribution to record a contribution for this person."
                action={
                  <Button onClick={() => setAddOpen(true)}>
                    <Plus className="h-4 w-4" />
                    Add Contribution
                  </Button>
                }
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-[#f6f8f7] text-left text-xs font-semibold uppercase tracking-wider text-gray-500">
                    <tr>
                      <th className="px-4 py-3">Transaction ID</th>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Payment Method</th>
                      <th className="px-4 py-3 text-right">Amount</th>
                      <th className="px-4 py-3">On Account Of</th>
                      <th className="px-4 py-3">Description</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Recorded By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#edf2ef]">
                    {history.map((h) => (
                      <tr key={h.id} className="hover:bg-[#f9fbfa]">
                        <td className="px-4 py-3 font-mono text-xs font-medium text-[#0b3d26] whitespace-nowrap">
                          {h.reference_code}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-gray-600">
                          {formatDate(h.transaction_date)}
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={h.payment_method === "CASH" ? "green" : "blue"}>
                            {paymentMethodLabel(h.payment_method)}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums whitespace-nowrap">
                          {formatPKR(h.amount, true)}
                        </td>
                        <td className="px-4 py-3 text-gray-700 font-medium max-w-[160px] truncate">
                          {h.on_account_of || "—"}
                        </td>
                        <td className="px-4 py-3 max-w-xs">
                          {h.description ? (
                            <button
                              type="button"
                              onClick={() => setDescTarget(h)}
                              className="max-w-xs truncate block text-left text-[#0f5132] hover:underline"
                            >
                              {h.description}
                            </button>
                          ) : (
                            <span className="text-gray-400">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={h.status === "POSTED" ? "green" : "red"}>
                            {h.status}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                          {h.created_by_name}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Modal
            open={addOpen}
            onClose={() => setAddOpen(false)}
            title={`Add Contribution — ${person.full_name}`}
            description="Previous contributions remain completely unchanged."
          >
            <form onSubmit={handleAddContribution} className="space-y-4">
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
                  <FieldLabel required>Contribution Date</FieldLabel>
                  <Input
                    type="date"
                    value={txDate}
                    onChange={(e) => setTxDate(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <FieldLabel hint="Optional">External Ref ID</FieldLabel>
                  <Input
                    value={extRef}
                    onChange={(e) => setExtRef(e.target.value)}
                    placeholder="Optional bank/slip ref"
                  />
                </div>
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
                  value={desc}
                  onChange={(e) => setDesc(e.target.value)}
                  placeholder="Optional notes..."
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" loading={saving}>
                  Save Contribution
                </Button>
              </div>
            </form>
          </Modal>
          <Modal
            open={Boolean(descTarget)}
            onClose={() => setDescTarget(null)}
            title={descTarget ? `Contribution — ${descTarget.reference_code}` : "Contribution Details"}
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
                <div className="flex justify-end">
                  <Button size="sm" onClick={() => setDescTarget(null)}>
                    Close
                  </Button>
                </div>
              </div>
            )}
          </Modal>
        </>
      )}
    </div>
  );
}
