"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Landmark, Lock, Plus, ShieldCheck, Pencil } from "lucide-react";
import { apiFetch } from "@/lib/api";
import {
  formatDate,
  formatDateTime,
  formatPKR,
  generateIdempotencyKey,
  paymentMethodLabel,
  todayISO,
} from "@/lib/format";
import type { FinancialAdjustment, OpeningBalanceStatus, PaymentMethod } from "@/lib/types";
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

export default function OpeningBalancePage() {
  const toast = useToast();
  const [status, setStatus] = useState<OpeningBalanceStatus | null>(null);
  const [adjustments, setAdjustments] = useState<FinancialAdjustment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Init form
  const [openingCash, setOpeningCash] = useState("");
  const [openingBank, setOpeningBank] = useState("");
  const [effectiveDate, setEffectiveDate] = useState(todayISO());
  const [description, setDescription] = useState("");
  const [initSaving, setInitSaving] = useState(false);

  // Adjustment modal
  const [adjOpen, setAdjOpen] = useState(false);
  const [adjAccount, setAdjAccount] = useState<PaymentMethod>("CASH");
  const [adjDirection, setAdjDirection] = useState<"CREDIT" | "DEBIT">("CREDIT");
  const [adjAmount, setAdjAmount] = useState("");
  const [adjDate, setAdjDate] = useState(todayISO());
  const [adjReason, setAdjReason] = useState("");
  const [adjKey, setAdjKey] = useState(() => generateIdempotencyKey("adj"));
  const [adjSaving, setAdjSaving] = useState(false);

  // Edit opening balance modal
  const [editOpen, setEditOpen] = useState(false);
  const [editCash, setEditCash] = useState("");
  const [editBank, setEditBank] = useState("");
  const [editDate, setEditDate] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editSaving, setEditSaving] = useState(false);

  const openEditModal = () => {
    if (!status?.record) return;
    setEditCash(status.record.opening_cash);
    setEditBank(status.record.opening_bank);
    setEditDate(status.record.effective_date);
    setEditDesc(status.record.description || "");
    setEditOpen(true);
  };

  const handleEditOpeningBalance = async (e: React.FormEvent) => {
    e.preventDefault();
    const cashVal = Number(editCash || 0);
    const bankVal = Number(editBank || 0);
    if (cashVal < 0 || bankVal < 0) {
      toast.error("Invalid amount", "Opening balances cannot be negative.");
      return;
    }
    setEditSaving(true);
    try {
      await apiFetch("/admin/opening-balances", {
        method: "PATCH",
        body: JSON.stringify({
          opening_cash: cashVal.toFixed(2),
          opening_bank: bankVal.toFixed(2),
          effective_date: editDate,
          description: editDesc.trim() || null,
        }),
      });
      toast.success("Opening balance updated", "Opening cash and bank balances saved.");
      setEditOpen(false);
      await loadData();
    } catch (err) {
      toast.error("Update failed", err instanceof Error ? err.message : undefined);
    } finally {
      setEditSaving(false);
    }
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [obRes, adjRes] = await Promise.all([
        apiFetch<OpeningBalanceStatus>("/admin/opening-balances"),
        apiFetch<FinancialAdjustment[]>("/admin/opening-balances/adjustments"),
      ]);
      setStatus(obRes);
      setAdjustments(adjRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load opening balances.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const combinedPreview =
    (Number(openingCash || 0) || 0) + (Number(openingBank || 0) || 0);

  const handleInit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cashVal = Number(openingCash || 0);
    const bankVal = Number(openingBank || 0);
    if (cashVal < 0 || bankVal < 0) {
      toast.error("Invalid amount", "Opening balances cannot be negative.");
      return;
    }
    setInitSaving(true);
    try {
      await apiFetch("/admin/opening-balances", {
        method: "POST",
        body: JSON.stringify({
          opening_cash: cashVal.toFixed(2),
          opening_bank: bankVal.toFixed(2),
          effective_date: effectiveDate,
          description: description.trim() || null,
        }),
      });
      toast.success("Opening balances initialized", "Initial ledger entries have been posted.");
      await loadData();
    } catch (err) {
      toast.error(
        "Initialization failed",
        err instanceof Error ? err.message : "Please try again."
      );
    } finally {
      setInitSaving(false);
    }
  };

  const handleAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(adjAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      toast.error("Invalid amount", "Enter a positive adjustment amount.");
      return;
    }
    if (adjReason.trim().length < 5) {
      toast.error("Reason required", "Please provide a clear audit reason (min 5 characters).");
      return;
    }
    setAdjSaving(true);
    try {
      await apiFetch("/admin/opening-balances/adjustments", {
        method: "POST",
        body: JSON.stringify({
          account: adjAccount,
          direction: adjDirection,
          amount: amt.toFixed(2),
          adjustment_date: adjDate,
          reason: adjReason.trim(),
          idempotency_key: adjKey,
        }),
      });
      toast.success("Adjustment posted", "Balance updated with full audit trail.");
      setAdjOpen(false);
      setAdjAmount("");
      setAdjReason("");
      setAdjKey(generateIdempotencyKey("adj"));
      await loadData();
    } catch (err) {
      toast.error(
        "Adjustment failed",
        err instanceof Error ? err.message : "Please try again."
      );
    } finally {
      setAdjSaving(false);
    }
  };

  if (loading && !status) {
    return <PageLoader label="Loading opening balance configuration..." />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Opening Balance Setup"
        description="Initialize existing Cash and Bank balances once. Corrections are recorded strictly through audited adjustment entries."
        actions={
          status?.initialized && (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={openEditModal}>
                <Pencil className="h-4 w-4" />
                Edit Opening Balance
              </Button>
              <Button onClick={() => setAdjOpen(true)}>
                <Plus className="h-4 w-4" />
                Post Audited Adjustment
              </Button>
            </div>
          )
        }
      />

      {error && <ErrorBanner message={error} onRetry={loadData} />}

      {!status?.initialized ? (
        <Card className="max-w-2xl p-6 sm:p-8">
          <div className="mb-6 flex items-start gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#faf5e8] text-[#b8892d] shrink-0">
              <Landmark className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-[#0b3d26]">
                Configure Initial Balances
              </h2>
              <p className="text-xs text-gray-600 mt-0.5">
                Opening balances are initialized only once and are never counted as ordinary income.
              </p>
            </div>
          </div>

          <form onSubmit={handleInit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <FieldLabel htmlFor="ob-cash" required>
                  Opening Cash Balance
                </FieldLabel>
                <Input
                  id="ob-cash"
                  type="number"
                  min="0"
                  step="0.01"
                  value={openingCash}
                  onChange={(e) => setOpeningCash(e.target.value)}
                  placeholder="e.g., 50000"
                  className="tabular-nums font-medium"
                  required
                />
              </div>
              <div>
                <FieldLabel htmlFor="ob-bank" required>
                  Opening Bank/Account Balance
                </FieldLabel>
                <Input
                  id="ob-bank"
                  type="number"
                  min="0"
                  step="0.01"
                  value={openingBank}
                  onChange={(e) => setOpeningBank(e.target.value)}
                  placeholder="e.g., 100000"
                  className="tabular-nums font-medium"
                  required
                />
              </div>
            </div>

            <div className="rounded-xl bg-[#eef6f1] border border-[#cde3d5] px-4 py-3 flex items-center justify-between">
              <span className="text-sm font-medium text-[#0b3d26]">
                Total Opening Balance (Auto-Calculated)
              </span>
              <span className="text-lg font-bold text-[#0f5132] tabular-nums">
                {formatPKR(combinedPreview, true)}
              </span>
            </div>

            <div>
              <FieldLabel htmlFor="ob-date" required>
                Effective Date
              </FieldLabel>
              <Input
                id="ob-date"
                type="date"
                value={effectiveDate}
                onChange={(e) => setEffectiveDate(e.target.value)}
                required
              />
            </div>

            <div>
              <FieldLabel htmlFor="ob-desc" hint="Optional">
                Description
              </FieldLabel>
              <Textarea
                id="ob-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Notes about initial cash-in-hand and bank statement balance..."
              />
            </div>

            <div className="pt-2 flex justify-end">
              <Button type="submit" size="lg" loading={initSaving}>
                <Lock className="h-4 w-4" />
                Save &amp; Lock Opening Balances
              </Button>
            </div>
          </form>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card className="p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-gray-500">
                Opening Cash Balance
              </p>
              <p className="mt-2 text-2xl font-bold text-[#0b3d26] tabular-nums">
                {formatPKR(status.record?.opening_cash, true)}
              </p>
              <p className="mt-1 text-xs text-gray-500">
                Current Cash: {formatPKR(status.current_cash_balance, true)}
              </p>
            </Card>
            <Card className="p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-gray-500">
                Opening Bank Balance
              </p>
              <p className="mt-2 text-2xl font-bold text-[#0b3d26] tabular-nums">
                {formatPKR(status.record?.opening_bank, true)}
              </p>
              <p className="mt-1 text-xs text-gray-500">
                Current Bank: {formatPKR(status.current_bank_balance, true)}
              </p>
            </Card>
            <Card className="p-5 bg-[#0f5132] text-white border-[#0f5132]">
              <p className="text-xs font-medium uppercase tracking-wider text-[#d6eadc]">
                Total Opening Balance
              </p>
              <p className="mt-2 text-2xl font-bold tabular-nums">
                {formatPKR(status.record?.total_opening_balance, true)}
              </p>
              <p className="mt-1 text-xs text-[#c5e2cf]">
                Locked &middot; Ref {status.record?.reference_code}
              </p>
            </Card>
          </div>

          <Card className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="h-5 w-5 text-[#0f5132]" />
                <div>
                  <h2 className="text-sm font-semibold text-[#0b3d26]">
                    Initialization Record (Immutable)
                  </h2>
                  <p className="text-xs text-gray-500">
                    Initialized by <strong>{status.record?.created_by_name}</strong> on{" "}
                    {formatDateTime(status.record?.created_at)} &middot; Effective{" "}
                    {formatDate(status.record?.effective_date)}
                  </p>
                </div>
              </div>
              <Badge variant="gold">
                <Lock className="h-3 w-3 mr-1" />
                Initialized Once
              </Badge>
            </div>
            {status.record?.description && (
              <p className="mt-3 text-sm text-gray-700 bg-[#f6f8f7] rounded-lg px-3.5 py-2.5 border border-[#e8eeeb]">
                {status.record.description}
              </p>
            )}
          </Card>

          <Card className="overflow-hidden">
            <div className="border-b border-[#e8eeeb] px-5 py-4 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-[#0b3d26]">
                  Audited Balance Adjustments &amp; History
                </h2>
                <p className="text-xs text-gray-500">
                  Every adjustment requires a documented reason and creates a ledger entry
                </p>
              </div>
            </div>
            {adjustments.length === 0 ? (
              <EmptyState
                icon={<Landmark className="h-5 w-5" />}
                title="No adjustments posted"
                description="Opening balances have not required any corrections yet."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-[#f6f8f7] text-left text-xs font-semibold uppercase tracking-wider text-gray-500">
                    <tr>
                      <th className="px-4 py-3">Ref ID</th>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Account</th>
                      <th className="px-4 py-3">Type</th>
                      <th className="px-4 py-3 text-right">Amount</th>
                      <th className="px-4 py-3">Reason</th>
                      <th className="px-4 py-3">By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#edf2ef]">
                    {adjustments.map((a) => (
                      <tr key={a.id} className="hover:bg-[#f9fbfa]">
                        <td className="px-4 py-3 font-mono text-xs font-medium text-[#0b3d26]">
                          {a.reference_code}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-gray-600">
                          {formatDate(a.adjustment_date)}
                        </td>
                        <td className="px-4 py-3">{paymentMethodLabel(a.account)}</td>
                        <td className="px-4 py-3">
                          <Badge variant={a.direction === "CREDIT" ? "green" : "red"}>
                            {a.direction === "CREDIT" ? "Add (+)" : "Deduct (-)"}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums">
                          {formatPKR(a.amount, true)}
                        </td>
                        <td className="px-4 py-3 max-w-xs text-gray-700">{a.reason}</td>
                        <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                          {a.created_by_name}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}

      {/* Adjustment Modal */}
      <Modal
        open={adjOpen}
        onClose={() => setAdjOpen(false)}
        title="Post Audited Balance Adjustment"
        description="This creates a permanent adjustment entry in the ledger and audit log."
      >
        <form onSubmit={handleAdjustment} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel required>Account</FieldLabel>
              <Select
                value={adjAccount}
                onChange={(e) => setAdjAccount(e.target.value as PaymentMethod)}
              >
                <option value="CASH">Cash</option>
                <option value="BANK">Bank / Account</option>
              </Select>
            </div>
            <div>
              <FieldLabel required>Adjustment Type</FieldLabel>
              <Select
                value={adjDirection}
                onChange={(e) => setAdjDirection(e.target.value as "CREDIT" | "DEBIT")}
              >
                <option value="CREDIT">Increase Balance (+)</option>
                <option value="DEBIT">Decrease Balance (-)</option>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel required>Amount</FieldLabel>
              <Input
                type="number"
                min="0.01"
                step="0.01"
                value={adjAmount}
                onChange={(e) => setAdjAmount(e.target.value)}
                required
              />
            </div>
            <div>
              <FieldLabel required>Effective Date</FieldLabel>
              <Input
                type="date"
                value={adjDate}
                onChange={(e) => setAdjDate(e.target.value)}
                required
              />
            </div>
          </div>

          <div>
            <FieldLabel required>Reason for Adjustment</FieldLabel>
            <Textarea
              rows={3}
              value={adjReason}
              onChange={(e) => setAdjReason(e.target.value)}
              placeholder="Explain the exact audit reason for this correction..."
              required
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setAdjOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={adjSaving}>
              Post Adjustment
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Opening Balance Modal */}
      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Edit Opening Balance"
        description="Update initial Cash and Bank opening balances."
      >
        <form onSubmit={handleEditOpeningBalance} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel required>Opening Cash Balance (R)</FieldLabel>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={editCash}
                onChange={(e) => setEditCash(e.target.value)}
                className="tabular-nums font-medium"
                required
              />
            </div>
            <div>
              <FieldLabel required>Opening Bank Balance (R)</FieldLabel>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={editBank}
                onChange={(e) => setEditBank(e.target.value)}
                className="tabular-nums font-medium"
                required
              />
            </div>
          </div>
          <div>
            <FieldLabel required>Effective Date</FieldLabel>
            <Input
              type="date"
              value={editDate}
              onChange={(e) => setEditDate(e.target.value)}
              required
            />
          </div>
          <div>
            <FieldLabel hint="Optional">Description</FieldLabel>
            <Textarea
              rows={3}
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
            />
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>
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
