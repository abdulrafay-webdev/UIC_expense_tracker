"use client";

import React, { useState } from "react";
import { CheckCircle2, Send } from "lucide-react";
import { apiFetch } from "@/lib/api";
import {
  EXPENSE_CATEGORIES,
  PAYMENT_METHODS,
  generateIdempotencyKey,
  todayISO,
} from "@/lib/format";
import type { ExpenseCategory, PaymentMethod, ReceiptUploadResult } from "@/lib/types";
import {
  Button,
  FieldLabel,
  Input,
  Select,
  Textarea,
} from "@/components/ui/primitives";
import { ReceiptUploader } from "./ReceiptUploader";
import { useToast } from "@/components/ui/Toast";

export function ExpenseEntryForm({
  onSuccess,
  submitLabel = "Submit Expense",
  minimalConfirmation = false,
}: {
  onSuccess?: (result: { reference_code: string; message?: string }) => void;
  submitLabel?: string;
  minimalConfirmation?: boolean;
}) {
  const toast = useToast();
  const [category, setCategory] = useState<ExpenseCategory>("PETROL");
  const [otherCategoryName, setOtherCategoryName] = useState("");
  const [amount, setAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("CASH");
  const [expenseDate, setExpenseDate] = useState(todayISO());
  const [referenceCode, setReferenceCode] = useState("");
  const [description, setDescription] = useState("");
  const [vendorName, setVendorName] = useState("");
  const [receipt, setReceipt] = useState<ReceiptUploadResult | null>(null);
  const [receiptUploading, setReceiptUploading] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(() => generateIdempotencyKey("exp"));

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmedRef, setConfirmedRef] = useState<string | null>(null);

  const resetForm = () => {
    setCategory("PETROL");
    setOtherCategoryName("");
    setAmount("");
    setPaymentMethod("CASH");
    setExpenseDate(todayISO());
    setReferenceCode("");
    setDescription("");
    setVendorName("");
    setReceipt(null);
    setIdempotencyKey(generateIdempotencyKey("exp"));
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsedAmount = Number(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError("Please enter a valid expense amount greater than zero.");
      return;
    }
    if (category === "OTHER" && !otherCategoryName.trim()) {
      setError("Please specify the Other Category Name.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{ reference_code: string; message?: string }>("/expenses", {
        method: "POST",
        body: JSON.stringify({
          category,
          other_category_name: category === "OTHER" ? otherCategoryName.trim() : null,
          amount: parsedAmount.toFixed(2),
          payment_method: paymentMethod,
          expense_date: expenseDate,
          reference_code: referenceCode.trim() || null,
          description: description.trim() || null,
          vendor_name: vendorName.trim() || null,
          receipt_ids: receipt ? [receipt.id] : [],
          idempotency_key: idempotencyKey,
        }),
      });

      if (minimalConfirmation) {
        setConfirmedRef(res.reference_code);
      } else {
        toast.success("Expense submitted successfully", `Reference: ${res.reference_code}`);
      }
      resetForm();
      onSuccess?.(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit expense.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {confirmedRef && minimalConfirmation && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 flex items-start gap-3">
          <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-sm font-semibold text-emerald-900">
              Expense submitted successfully.
            </p>
            <p className="text-xs text-emerald-800 mt-0.5">
              Submission Reference: <span className="font-mono font-semibold">{confirmedRef}</span>
            </p>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <FieldLabel htmlFor="exp-category" required>
            Expense Category
          </FieldLabel>
          <Select
            id="exp-category"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value as ExpenseCategory);
              if (e.target.value !== "OTHER") setOtherCategoryName("");
            }}
            required
          >
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </Select>
        </div>

        <div>
          <FieldLabel htmlFor="exp-method" required>
            Payment Method
          </FieldLabel>
          <Select
            id="exp-method"
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
            required
          >
            {PAYMENT_METHODS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {category === "OTHER" && (
        <div>
          <FieldLabel htmlFor="exp-other-cat" required>
            Other Category Name
          </FieldLabel>
          <Input
            id="exp-other-cat"
            value={otherCategoryName}
            onChange={(e) => setOtherCategoryName(e.target.value)}
            placeholder="e.g., Sound System, Stationery, Utility Bill"
            required
          />
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <FieldLabel htmlFor="exp-amount" required>
            Amount
          </FieldLabel>
          <Input
            id="exp-amount"
            type="number"
            min="0.01"
            step="0.01"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0.00"
            className="tabular-nums font-medium"
            required
          />
        </div>

        <div>
          <FieldLabel htmlFor="exp-date" required>
            Expense Date
          </FieldLabel>
          <Input
            id="exp-date"
            type="date"
            value={expenseDate}
            onChange={(e) => setExpenseDate(e.target.value)}
            required
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <FieldLabel htmlFor="exp-vendor" hint="Optional">
            Paid To / Vendor Name
          </FieldLabel>
          <Input
            id="exp-vendor"
            value={vendorName}
            onChange={(e) => setVendorName(e.target.value)}
            placeholder="e.g., PSO Fuel Station, Bismillah Caterers"
          />
        </div>
        <div>
          <FieldLabel htmlFor="exp-ref" hint="Optional (auto-generated if blank)">
            Invoice / Ref Number
          </FieldLabel>
          <Input
            id="exp-ref"
            value={referenceCode}
            onChange={(e) => setReferenceCode(e.target.value)}
            placeholder="e.g., BILL-102"
            maxLength={40}
          />
        </div>
      </div>

      <div>
        <FieldLabel htmlFor="exp-desc" hint="Optional">
          Description
        </FieldLabel>
        <Textarea
          id="exp-desc"
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Add details about this expense..."
        />
      </div>

      <div>
        <FieldLabel>Upload Receipt / Bill Image</FieldLabel>
        <ReceiptUploader
          uploadedReceipt={receipt}
          onUploaded={setReceipt}
          onRemoved={() => setReceipt(null)}
          onUploadingChange={setReceiptUploading}
          disabled={submitting}
        />
      </div>

      <div className="pt-2 flex flex-col sm:flex-row gap-3 sm:justify-end">
        <Button
          type="submit"
          size="lg"
          loading={submitting || receiptUploading}
          disabled={submitting || receiptUploading}
          className="w-full sm:w-auto"
        >
          <Send className="h-4 w-4" />
          {receiptUploading ? "Uploading receipt..." : submitLabel}
        </Button>
      </div>
    </form>
  );
}
