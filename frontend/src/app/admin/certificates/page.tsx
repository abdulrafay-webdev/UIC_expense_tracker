"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Award, Search, History, Download } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatDate, formatDateTime, formatPKR } from "@/lib/format";
import type { CertificateIssuanceItem, CertificatePerson } from "@/lib/types";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  Input,
  Modal,
  PageHeader,
  PageLoader,
  Select,
} from "@/components/ui/primitives";
import { Certificate18AModal } from "@/components/certificates/Certificate18AModal";

export default function Certificates18APage() {
  const [persons, setPersons] = useState<CertificatePerson[]>([]);
  const [search, setSearch] = useState("");
  const [certStatus, setCertStatus] = useState("");
  const [sort, setSort] = useState<"name_asc" | "name_desc">("name_asc");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [genTarget, setGenTarget] = useState<CertificatePerson | null>(null);
  const [histTarget, setHistTarget] = useState<CertificatePerson | null>(null);
  const [history, setHistory] = useState<CertificateIssuanceItem[]>([]);
  const [histLoading, setHistLoading] = useState(false);

  const loadPersons = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ sort });
      if (search.trim()) qs.set("search", search.trim());
      if (certStatus) qs.set("cert_status", certStatus);
      const res = await apiFetch<CertificatePerson[]>(
        `/admin/certificates/persons?${qs.toString()}`
      );
      setPersons(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load certificate list.");
    } finally {
      setLoading(false);
    }
  }, [search, certStatus, sort]);

  useEffect(() => {
    const t = setTimeout(loadPersons, 150);
    return () => clearTimeout(t);
  }, [loadPersons]);

  const openHistory = async (person: CertificatePerson) => {
    setHistTarget(person);
    setHistLoading(true);
    try {
      const rows = await apiFetch<CertificateIssuanceItem[]>(
        `/admin/certificates/persons/${person.id}/history`
      );
      setHistory(rows);
    } catch {
      setHistory([]);
    } finally {
      setHistLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Section 18A Certificates"
        description="Generate, download, and track Tax Exemption Certificates (Income Tax Act of 1962 · PBO No: 930068974)."
      />

      <Card className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="lg:col-span-2 relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
            <Input
              placeholder="Search by person name or email..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select value={certStatus} onChange={(e) => setCertStatus(e.target.value)}>
            <option value="">All Certificate Statuses</option>
            <option value="ISSUED">Already Issued</option>
            <option value="NOT_ISSUED">Not Issued</option>
          </Select>
          <Select
            value={sort}
            onChange={(e) => setSort(e.target.value as "name_asc" | "name_desc")}
          >
            <option value="name_asc">Sort: Name (A–Z)</option>
            <option value="name_desc">Sort: Name (Z–A)</option>
          </Select>
        </div>
      </Card>

      {error && <ErrorBanner message={error} onRetry={loadPersons} />}

      <Card className="overflow-hidden">
        {loading && persons.length === 0 ? (
          <PageLoader label="Loading registered contributors..." />
        ) : persons.length === 0 ? (
          <EmptyState
            icon={<Award className="h-5 w-5" />}
            title="No persons found"
            description="No contributors match your current search or status filter."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#f6f8f7] text-left text-xs font-semibold uppercase tracking-wider text-gray-500">
                <tr>
                  <th className="px-4 py-3">Person Name</th>
                  <th className="px-4 py-3 text-right">Total Contributions</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Certificate Status</th>
                  <th className="px-4 py-3">Last Issued Date</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf2ef]">
                {persons.map((p) => (
                  <tr key={p.id} className="hover:bg-[#f9fbfa]">
                    <td className="px-4 py-3 font-medium">
                      <Link
                        href={`/admin/persons/${p.id}`}
                        className="text-[#0f5132] hover:underline"
                      >
                        {p.full_name}
                      </Link>
                      <span className="block text-xs text-gray-500">
                        {p.transaction_count} contribution{p.transaction_count === 1 ? "" : "s"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums whitespace-nowrap">
                      {formatPKR(p.total_contributions, true)}
                    </td>
                    <td className="px-4 py-3 text-gray-600">{p.email || "—"}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {p.is_issued ? (
                        <Badge variant="green">
                          Already Issued ({p.issuance_count})
                        </Badge>
                      ) : (
                        <Badge variant="neutral">Not Issued</Badge>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-gray-600 text-xs">
                      {p.last_issued_at ? formatDateTime(p.last_issued_at) : "—"}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {p.is_issued && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => openHistory(p)}
                            title="View issuance history"
                          >
                            <History className="h-3.5 w-3.5" />
                            History
                          </Button>
                        )}
                        <Button
                          size="sm"
                          onClick={() => setGenTarget(p)}
                        >
                          <Download className="h-3.5 w-3.5" />
                          Download 18A
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Certificate18AModal
        open={Boolean(genTarget)}
        onClose={() => setGenTarget(null)}
        person={genTarget}
        onIssued={loadPersons}
      />

      <Modal
        open={Boolean(histTarget)}
        onClose={() => setHistTarget(null)}
        title={`18A Issuance History — ${histTarget?.full_name || ""}`}
        size="lg"
      >
        {histLoading ? (
          <PageLoader label="Loading issuance history..." />
        ) : history.length === 0 ? (
          <p className="text-sm text-gray-500 py-6 text-center">No certificates issued yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#f6f8f7] text-left text-xs font-semibold uppercase text-gray-500">
                <tr>
                  <th className="px-3 py-2">Cert Ref</th>
                  <th className="px-3 py-2">Issued At</th>
                  <th className="px-3 py-2">Purpose</th>
                  <th className="px-3 py-2">Type</th>
                  <th className="px-3 py-2 text-right">Amount</th>
                  <th className="px-3 py-2">By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf2ef]">
                {history.map((h) => (
                  <tr key={h.id}>
                    <td className="px-3 py-2 font-mono text-xs">{h.certificate_reference}</td>
                    <td className="px-3 py-2 text-xs text-gray-600">{formatDateTime(h.issued_at)}</td>
                    <td className="px-3 py-2 text-xs">{h.donation_purpose.replace(/_/g, " ")}</td>
                    <td className="px-3 py-2 text-xs">{h.payment_type.replace(/_/g, " ")}</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">
                      {formatPKR(h.certified_amount, true)}
                    </td>
                    <td className="px-3 py-2 text-xs text-gray-600">{h.generated_by_name}</td>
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
