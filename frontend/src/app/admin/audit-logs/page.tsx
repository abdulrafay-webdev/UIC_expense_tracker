"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Search, ShieldCheck } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import type { AuditLogItem, Paginated } from "@/lib/types";
import {
  Badge,
  Card,
  EmptyState,
  ErrorBanner,
  Input,
  PageHeader,
  PageLoader,
  Pagination,
  Select,
} from "@/components/ui/primitives";

const ACTIONS = [
  "LOGIN_SUCCESS",
  "LOGIN_FAILED",
  "LOGOUT",
  "OPENING_BALANCE_INITIALIZED",
  "BALANCE_ADJUSTMENT_CREATED",
  "PERSON_CREATED",
  "INCOME_CREATED",
  "CONTRIBUTION_ADDED",
  "INCOME_REVERSED",
  "EXPENSE_CREATED",
  "EXPENSE_REVERSED",
  "RECEIPT_UPLOADED",
  "USER_CREATED",
  "USER_ACTIVATED",
  "USER_DEACTIVATED",
  "USER_PASSWORD_RESET",
  "PASSWORD_CHANGED",
  "SETTINGS_UPDATED",
];

function badgeVariant(action: string): "green" | "red" | "gold" | "blue" | "neutral" {
  if (action.includes("FAILED") || action.includes("REVERSED") || action.includes("DEACTIVATED")) {
    return "red";
  }
  if (action.includes("OPENING") || action.includes("ADJUSTMENT")) return "gold";
  if (action.includes("CREATED") || action.includes("ADDED") || action.includes("SUCCESS")) {
    return "green";
  }
  return "blue";
}

export default function AuditLogsPage() {
  const [data, setData] = useState<Paginated<AuditLogItem> | null>(null);
  const [action, setAction] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ page: String(page), page_size: "25" });
      if (action) qs.set("action", action);
      if (search.trim()) qs.set("search", search.trim());
      const res = await apiFetch<Paginated<AuditLogItem>>(`/admin/audit-logs?${qs.toString()}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load audit logs.");
    } finally {
      setLoading(false);
    }
  }, [page, action, search]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit Logs"
        description="Immutable security and financial activity trail across all users and transactions."
      />

      <Card className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div className="lg:col-span-2 relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
            <Input
              placeholder="Search user, reference code, or event details..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="pl-9"
            />
          </div>
          <Select
            value={action}
            onChange={(e) => {
              setAction(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Actions</option>
            {ACTIONS.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </Select>
        </div>
      </Card>

      {error && <ErrorBanner message={error} onRetry={loadLogs} />}

      <Card className="overflow-hidden">
        {loading && !data ? (
          <PageLoader label="Loading audit trail..." />
        ) : !data || data.items.length === 0 ? (
          <EmptyState
            icon={<ShieldCheck className="h-5 w-5" />}
            title="No audit records found"
            description="Security and financial actions will appear here automatically."
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[#f6f8f7] text-left text-xs font-semibold uppercase tracking-wider text-gray-500">
                  <tr>
                    <th className="px-4 py-3">Timestamp</th>
                    <th className="px-4 py-3">User</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-4 py-3">Reference</th>
                    <th className="px-4 py-3">Details</th>
                    <th className="px-4 py-3">IP Address</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#edf2ef]">
                  {data.items.map((item) => (
                    <tr key={item.id} className="hover:bg-[#f9fbfa]">
                      <td className="px-4 py-3 text-xs text-gray-600 whitespace-nowrap">
                        {formatDateTime(item.created_at)}
                      </td>
                      <td className="px-4 py-3 font-medium text-gray-900 whitespace-nowrap">
                        {item.username_snapshot || "System"}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <Badge variant={badgeVariant(item.action)}>{item.action}</Badge>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-[#0b3d26] whitespace-nowrap">
                        {item.related_reference_code || "—"}
                      </td>
                      <td className="px-4 py-3 text-xs text-gray-600 max-w-md break-words">
                        {item.details
                          ? Object.entries(item.details)
                              .map(([k, v]) => `${k}: ${String(v)}`)
                              .join(" · ")
                          : "—"}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-gray-500 whitespace-nowrap">
                        {item.ip_address || "—"}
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
    </div>
  );
}
