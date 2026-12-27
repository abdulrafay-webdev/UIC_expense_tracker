"use client";

import React, { useEffect, useState } from "react";
import { Award, Download } from "lucide-react";
import { apiFetch, getApiBaseUrl } from "@/lib/api";
import { formatDate, formatPKR, todayISO } from "@/lib/format";
import type { IncomeRecord } from "@/lib/types";
import {
  Button,
  FieldLabel,
  Input,
  Modal,
  Select,
  Textarea,
} from "@/components/ui/primitives";
import { useToast } from "@/components/ui/Toast";

export interface CertificateTargetPerson {
  id: string;
  full_name: string;
  email?: string | null;
  address?: string | null;
  postal_code?: string | null;
}

const PAYMENT_TYPES = [
  { value: "CASH", label: "Cash" },
  { value: "EFT", label: "EFT" },
  { value: "CHEQUE", label: "Cheque" },
  { value: "IN_KIND", label: "In Kind" },
];

const DONATION_PURPOSES = [
  { value: "RELIEF", label: "Relief" },
  { value: "FEEDING", label: "Feeding" },
  { value: "FEES_FOR_ORPHANS", label: "Fees for Orphans" },
  { value: "FOOD_HAMPERS", label: "Food Hampers" },
  { value: "ZAKAT", label: "Zakat" },
  { value: "LILLAH", label: "Lillah" },
  { value: "SADAQA", label: "Sadaqa" },
  { value: "OTHER", label: "Other" },
];

export function Certificate18AModal({
  open,
  onClose,
  person,
  onIssued,
}: {
  open: boolean;
  onClose: () => void;
  person: CertificateTargetPerson | null;
  onIssued?: () => void;
}) {
  const toast = useToast();
  const [donorEmail, setDonorEmail] = useState("");
  const [donorAddress, setDonorAddress] = useState("");
  const [donorPostalCode, setDonorPostalCode] = useState("");
  const [mode, setMode] = useState<"consolidated" | "individual">("consolidated");
  const [transactions, setTransactions] = useState<IncomeRecord[]>([]);
  const [selectedTxId, setSelectedTxId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [paymentType, setPaymentType] = useState("CASH");
  const [donationPurpose, setDonationPurpose] = useState("ZAKAT");
  const [authorizedName, setAuthorizedName] = useState("");
  const [issueDate, setIssueDate] = useState(todayISO());
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    if (!open || !person) return;
    setDonorEmail(person.email || "");
    setDonorAddress(person.address || "");
    setDonorPostalCode(person.postal_code || "");
    setMode("consolidated");
    setSelectedTxId("");
    setStartDate("");
    setEndDate("");
    setPaymentType("CASH");
    setDonationPurpose("ZAKAT");
    setIssueDate(todayISO());

    apiFetch<IncomeRecord[]>(`/admin/persons/${person.id}/history`)
      .then((list) => {
        const posted = list.filter((t) => t.status === "POSTED");
        setTransactions(posted);
        if (posted.length > 0) {
          setSelectedTxId(posted[0].id);
        }
      })
      .catch(() => setTransactions([]));
  }, [open, person]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!person) return;
    if (transactions.length === 0) {
      toast.error("No contributions", "This person has no posted contributions to certify.");
      return;
    }
    if (mode === "individual" && !selectedTxId) {
      toast.error("Select contribution", "Please choose a contribution transaction.");
      return;
    }

    setGenerating(true);
    try {
      const res = await fetch(`${getApiBaseUrl()}/admin/certificates/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          person_id: person.id,
          mode,
          income_transaction_id: mode === "individual" ? selectedTxId : null,
          start_date: mode === "consolidated" && startDate ? startDate : null,
          end_date: mode === "consolidated" && endDate ? endDate : null,
          payment_type: paymentType,
          donation_purpose: donationPurpose,
          authorized_name: authorizedName.trim() || null,
          issue_date: issueDate || null,
          donor_email: donorEmail.trim() || null,
          donor_address: donorAddress.trim() || null,
          donor_postal_code: donorPostalCode.trim() || null,
        }),
      });

      if (!res.ok) {
        let msg = `Failed to generate certificate (${res.status})`;
        try {
          const errJson = await res.json();
          if (typeof errJson?.detail === "string") msg = errJson.detail;
        } catch {
          // ignore
        }
        throw new Error(msg);
      }

      const blob = await res.blob();
      const cd = res.headers.get("Content-Disposition") || "";
      const match = cd.match(/filename="?([^"]+)"?/i);
      const filename = match ? match[1] : `18A-${person.full_name.replace(/\s+/g, "_")}.pdf`;

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      toast.success("18A Certificate Generated", `Downloaded ${filename}`);
      onIssued?.();
      onClose();
    } catch (err) {
      toast.error("Generation failed", err instanceof Error ? err.message : undefined);
    } finally {
      setGenerating(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={person ? `Generate 18A Certificate — ${person.full_name}` : "Generate 18A Certificate"}
      description="Issued in terms of Section 18A of the Income Tax Act of 1962 (PBO No: 930068974)."
      size="lg"
    >
      <form onSubmit={handleGenerate} className="space-y-4">
        <div className="rounded-xl bg-[#f4f7f5] border border-[#e1e8e4] p-3.5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#0f5132]">
            <Award className="h-4 w-4" />
            Donor Information (saved to profile)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <FieldLabel hint="Optional">Donor Email</FieldLabel>
              <Input
                type="email"
                value={donorEmail}
                onChange={(e) => setDonorEmail(e.target.value)}
                placeholder="donor@example.com"
              />
            </div>
            <div>
              <FieldLabel hint="Optional">Postal Code</FieldLabel>
              <Input
                value={donorPostalCode}
                onChange={(e) => setDonorPostalCode(e.target.value)}
                placeholder="e.g., 2025"
              />
            </div>
          </div>
          <div>
            <FieldLabel hint="Optional">Donor Address</FieldLabel>
            <Textarea
              rows={2}
              value={donorAddress}
              onChange={(e) => setDonorAddress(e.target.value)}
              placeholder="Street address, suburb, city..."
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#f2f6f3] p-1">
          <button
            type="button"
            onClick={() => setMode("consolidated")}
            className={`rounded-lg py-2 text-xs font-semibold transition-colors ${
              mode === "consolidated" ? "bg-white text-[#0b3d26] shadow-sm" : "text-gray-600"
            }`}
          >
            Consolidated (Date Range)
          </button>
          <button
            type="button"
            onClick={() => setMode("individual")}
            className={`rounded-lg py-2 text-xs font-semibold transition-colors ${
              mode === "individual" ? "bg-white text-[#0b3d26] shadow-sm" : "text-gray-600"
            }`}
          >
            Individual Contribution
          </button>
        </div>

        {mode === "individual" ? (
          <div>
            <FieldLabel required>Select Contribution Transaction</FieldLabel>
            <Select
              value={selectedTxId}
              onChange={(e) => setSelectedTxId(e.target.value)}
              required
            >
              {transactions.length === 0 ? (
                <option value="">No posted contributions found</option>
              ) : (
                transactions.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.reference_code} — {formatDate(t.transaction_date)} — {formatPKR(t.amount, true)}
                  </option>
                ))
              )}
            </Select>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel hint="Optional">From Date</FieldLabel>
              <Input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>
            <div>
              <FieldLabel hint="Optional">To Date</FieldLabel>
              <Input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <FieldLabel required>Type of Donation</FieldLabel>
            <Select value={paymentType} onChange={(e) => setPaymentType(e.target.value)}>
              {PAYMENT_TYPES.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <FieldLabel required>Donation Purpose</FieldLabel>
            <Select
              value={donationPurpose}
              onChange={(e) => setDonationPurpose(e.target.value)}
            >
              {DONATION_PURPOSES.map((d) => (
                <option key={d.value} value={d.value}>
                  {d.label}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <FieldLabel hint="Optional">Authorized Signatory Name</FieldLabel>
            <Input
              value={authorizedName}
              onChange={(e) => setAuthorizedName(e.target.value)}
              placeholder="Name printed on the certificate signature line"
            />
          </div>
          <div>
            <FieldLabel required>Date of Issue</FieldLabel>
            <Input
              type="date"
              value={issueDate}
              onChange={(e) => setIssueDate(e.target.value)}
              required
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={generating} disabled={transactions.length === 0}>
            <Download className="h-4 w-4" />
            Generate &amp; Download 18A PDF
          </Button>
        </div>
      </form>
    </Modal>
  );
}
