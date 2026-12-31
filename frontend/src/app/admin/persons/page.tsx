"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Plus, Search, Users, ArrowRight, Award, Trash2 } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatDate, formatPKR } from "@/lib/format";
import type { PersonSummary } from "@/lib/types";
import {
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  FieldLabel,
  Input,
  Modal,
  PageHeader,
  PageLoader,
  Textarea,
} from "@/components/ui/primitives";
import { useToast } from "@/components/ui/Toast";
import { Certificate18AModal } from "@/components/certificates/Certificate18AModal";

export default function PersonsPage() {
  const toast = useToast();
  const [persons, setPersons] = useState<PersonSummary[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [certTarget, setCertTarget] = useState<PersonSummary | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PersonSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  const handleDeletePerson = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiFetch(`/admin/persons/${deleteTarget.id}`, {
        method: "DELETE",
      });
      toast.success("Person deleted", `${deleteTarget.full_name} has been removed.`);
      setDeleteTarget(null);
      loadPersons();
    } catch (err) {
      toast.error("Delete failed", err instanceof Error ? err.message : undefined);
    } finally {
      setDeleting(false);
    }
  };

  const loadPersons = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : "";
      const list = await apiFetch<PersonSummary[]>(`/admin/persons${qs}`);
      setPersons(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load persons.");
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    const t = setTimeout(loadPersons, 150);
    return () => clearTimeout(t);
  }, [loadPersons]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) return;
    setSaving(true);
    try {
      await apiFetch("/admin/persons", {
        method: "POST",
        body: JSON.stringify({
          full_name: fullName.trim(),
          phone: phone.trim() || null,
          notes: notes.trim() || null,
        }),
      });
      toast.success("Person added", `${fullName.trim()} is now in the directory.`);
      setCreateOpen(false);
      setFullName("");
      setPhone("");
      setNotes("");
      loadPersons();
    } catch (err) {
      toast.error("Failed to create person", err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Persons / Contributors"
        description="Search contributors, view lifetime totals, and add new contributions."
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Add Person
          </Button>
        }
      />

      <Card className="p-4">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <Input
            placeholder="Search contributor by name..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
      </Card>

      {error && <ErrorBanner message={error} onRetry={loadPersons} />}

      {loading && persons.length === 0 ? (
        <PageLoader label="Loading contributors..." />
      ) : persons.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Users className="h-5 w-5" />}
            title="No contributors found"
            description="Add a person directly or create an income entry for a new contributor."
            action={
              <Button onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4" />
                Add Person
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {persons.map((p) => (
            <Link key={p.id} href={`/admin/persons/${p.id}`} className="block group">
              <Card className="p-5 h-full transition-shadow group-hover:shadow-elevated">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-base font-semibold text-[#0b3d26] truncate group-hover:text-[#0f5132]">
                      {p.full_name}
                    </h3>
                    <p className="text-xs text-gray-500 mt-0.5">
                      {p.phone || "No phone recorded"} &middot; {p.transaction_count}{" "}
                      {p.transaction_count === 1 ? "contribution" : "contributions"}
                    </p>
                  </div>
                  <ArrowRight className="h-4 w-4 text-gray-400 group-hover:text-[#0f5132] transition-transform group-hover:translate-x-0.5 shrink-0 mt-1" />
                </div>

                <div className="mt-4 pt-3.5 border-t border-[#edf2ef]">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-gray-500">
                    Lifetime Total Contributions
                  </p>
                  <p className="text-xl font-bold text-[#0f5132] tabular-nums mt-0.5">
                    {formatPKR(p.lifetime_total, true)}
                  </p>
                  <div className="mt-2 flex items-center justify-between text-xs text-gray-600">
                    <span>Cash: {formatPKR(p.cash_total)}</span>
                    <span>Bank: {formatPKR(p.bank_total)}</span>
                  </div>
                  <p className="mt-2 text-[11px] text-gray-400">
                    Last contribution: {formatDate(p.last_contribution_date)}
                  </p>
                  <div className="mt-3 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setCertTarget(p);
                      }}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#d3ded8] bg-[#f8fbf9] px-3 py-1.5 text-xs font-medium text-[#0f5132] hover:bg-[#eef6f1]"
                    >
                      <Award className="h-3.5 w-3.5" />
                      Download 18A
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setDeleteTarget(p);
                      }}
                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-red-200 bg-red-50/70 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
                      title="Delete person"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Add New Person / Contributor"
        description="Create a profile so contributions can be tracked over time."
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <FieldLabel required>Full Name</FieldLabel>
            <Input
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g., Muhammad Ahmed"
              required
            />
          </div>
          <div>
            <FieldLabel hint="Optional">Phone Number</FieldLabel>
            <Input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="03xx-xxxxxxx"
            />
          </div>
          <div>
            <FieldLabel hint="Optional">Notes</FieldLabel>
            <Textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional notes..."
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Save Person
            </Button>
          </div>
        </form>
      </Modal>

      <Certificate18AModal
        open={Boolean(certTarget)}
        onClose={() => setCertTarget(null)}
        person={certTarget}
      />

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Person / Contributor"
        description={
          deleteTarget
            ? `Are you sure you want to delete ${deleteTarget.full_name}?`
            : undefined
        }
      >
        {deleteTarget && (
          <div className="space-y-4">
            {deleteTarget.transaction_count > 0 ? (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800">
                <strong>Warning:</strong> {deleteTarget.full_name} has{" "}
                <strong>{deleteTarget.transaction_count}</strong> recorded income{" "}
                {deleteTarget.transaction_count === 1 ? "transaction" : "transactions"} totaling{" "}
                <strong>{formatPKR(deleteTarget.lifetime_total, true)}</strong>. Deleting this
                person will also remove their income records and update your balances.
              </div>
            ) : (
              <p className="text-sm text-gray-600">
                This person has no recorded contributions. Deleting will permanently remove them
                from the directory.
              </p>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDeleteTarget(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="danger"
                loading={deleting}
                onClick={handleDeletePerson}
              >
                <Trash2 className="h-4 w-4" />
                Delete Person
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
