"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, UserCog, KeyRound, Receipt, Power } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatDate, formatDateTime, formatPKR, paymentMethodLabel } from "@/lib/format";
import type { ExpenseRecord, UserWithStats } from "@/lib/types";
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
} from "@/components/ui/primitives";
import { useToast } from "@/components/ui/Toast";

export default function UsersPage() {
  const toast = useToast();
  const [users, setUsers] = useState<UserWithStats[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create Operator Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);

  // Password Reset Modal
  const [resetTarget, setResetTarget] = useState<UserWithStats | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [resetting, setResetting] = useState(false);

  // Operator Expenses Modal
  const [expTarget, setExpTarget] = useState<UserWithStats | null>(null);
  const [userExpenses, setUserExpenses] = useState<ExpenseRecord[]>([]);
  const [expLoading, setExpLoading] = useState(false);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await apiFetch<UserWithStats[]>("/admin/users");
      setUsers(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load users.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) {
      toast.error("Weak password", "Initial password must be at least 8 characters.");
      return;
    }
    setSaving(true);
    try {
      await apiFetch("/admin/users", {
        method: "POST",
        body: JSON.stringify({
          full_name: fullName.trim(),
          username: username.trim().toLowerCase(),
          email: email.trim().toLowerCase(),
          password,
          role: "EXPENSE_OPERATOR",
        }),
      });
      toast.success("Operator created", `${username.trim()} can now log in to Expense Entry.`);
      setCreateOpen(false);
      setFullName("");
      setUsername("");
      setEmail("");
      setPassword("");
      loadUsers();
    } catch (err) {
      toast.error("Creation failed", err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (u: UserWithStats) => {
    try {
      await apiFetch(`/admin/users/${u.id}`, {
        method: "PATCH",
        body: JSON.stringify({ is_active: !u.is_active }),
      });
      toast.success(
        u.is_active ? "Account deactivated" : "Account activated",
        `${u.username} has been updated.`
      );
      loadUsers();
    } catch (err) {
      toast.error("Update failed", err instanceof Error ? err.message : undefined);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    if (newPassword.length < 8) {
      toast.error("Weak password", "New password must be at least 8 characters.");
      return;
    }
    setResetting(true);
    try {
      await apiFetch(`/admin/users/${resetTarget.id}`, {
        method: "PATCH",
        body: JSON.stringify({ new_password: newPassword }),
      });
      toast.success("Password reset", `Password updated for ${resetTarget.username}.`);
      setResetTarget(null);
      setNewPassword("");
    } catch (err) {
      toast.error("Reset failed", err instanceof Error ? err.message : undefined);
    } finally {
      setResetting(false);
    }
  };

  const viewExpenses = async (u: UserWithStats) => {
    setExpTarget(u);
    setExpLoading(true);
    try {
      const list = await apiFetch<ExpenseRecord[]>(`/admin/users/${u.id}/expenses`);
      setUserExpenses(list);
    } catch {
      setUserExpenses([]);
    } finally {
      setExpLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="User Management"
        description="Create Expense Operator accounts, manage active status, reset passwords, and inspect operator submissions."
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Create Expense Operator
          </Button>
        }
      />

      {error && <ErrorBanner message={error} onRetry={loadUsers} />}

      <Card className="overflow-hidden">
        {loading && users.length === 0 ? (
          <PageLoader label="Loading user accounts..." />
        ) : users.length === 0 ? (
          <EmptyState
            icon={<UserCog className="h-5 w-5" />}
            title="No users found"
            description="Create an Expense Operator account to delegate expense submissions safely."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#f6f8f7] text-left text-xs font-semibold uppercase tracking-wider text-gray-500">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Username / Email</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Expenses Submitted</th>
                  <th className="px-4 py-3">Last Login</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf2ef]">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-[#f9fbfa]">
                    <td className="px-4 py-3 font-medium text-gray-900">{u.full_name}</td>
                    <td className="px-4 py-3">
                      <div className="font-mono text-xs text-[#0b3d26]">{u.username}</div>
                      <div className="text-xs text-gray-500">{u.email}</div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={u.role === "SUPER_ADMIN" ? "gold" : "blue"}>
                        {u.role === "SUPER_ADMIN" ? "Super Admin" : "Expense Operator"}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={u.is_active ? "green" : "red"}>
                        {u.is_active ? "Active" : "Inactive"}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      <span className="font-semibold text-gray-900">{u.expense_count}</span>
                      <span className="text-xs text-gray-500 block">
                        {formatPKR(u.total_expense_amount)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-600 whitespace-nowrap">
                      {formatDateTime(u.last_login_at)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => viewExpenses(u)}
                          className="rounded-lg p-1.5 text-[#0f5132] hover:bg-[#eef6f1]"
                          title="View submitted expenses"
                        >
                          <Receipt className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => setResetTarget(u)}
                          className="rounded-lg p-1.5 text-[#b8892d] hover:bg-amber-50"
                          title="Reset password"
                        >
                          <KeyRound className="h-4 w-4" />
                        </button>
                        {u.role !== "SUPER_ADMIN" && (
                          <button
                            onClick={() => toggleActive(u)}
                            className={`rounded-lg p-1.5 ${
                              u.is_active
                                ? "text-red-600 hover:bg-red-50"
                                : "text-emerald-700 hover:bg-emerald-50"
                            }`}
                            title={u.is_active ? "Deactivate account" : "Activate account"}
                          >
                            <Power className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Create Operator Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Expense Operator Account"
        description="Expense Operators can ONLY submit expenses and upload receipts."
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <FieldLabel required>Full Name</FieldLabel>
            <Input
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g., Ali Hassan"
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel required>Username</FieldLabel>
              <Input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g., alihassan"
                required
              />
            </div>
            <div>
              <FieldLabel required>Email</FieldLabel>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ali@usmaniaislamiccenter.org"
                required
              />
            </div>
          </div>
          <div>
            <FieldLabel required hint="Minimum 8 characters">
              Initial Password
            </FieldLabel>
            <Input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Set a strong initial password"
              minLength={8}
              required
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Create Operator
            </Button>
          </div>
        </form>
      </Modal>

      {/* Password Reset Modal */}
      <Modal
        open={Boolean(resetTarget)}
        onClose={() => {
          setResetTarget(null);
          setNewPassword("");
        }}
        title={`Reset Password — ${resetTarget?.username || ""}`}
      >
        <form onSubmit={handleResetPassword} className="space-y-4">
          <div>
            <FieldLabel required hint="Minimum 8 characters">
              New Password
            </FieldLabel>
            <Input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              minLength={8}
              required
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setResetTarget(null);
                setNewPassword("");
              }}
            >
              Cancel
            </Button>
            <Button type="submit" loading={resetting}>
              Reset Password
            </Button>
          </div>
        </form>
      </Modal>

      {/* Operator Expenses Modal */}
      <Modal
        open={Boolean(expTarget)}
        onClose={() => setExpTarget(null)}
        title={`Expenses by ${expTarget?.full_name || ""}`}
        size="lg"
      >
        {expLoading ? (
          <PageLoader label="Loading expenses..." />
        ) : userExpenses.length === 0 ? (
          <p className="text-sm text-gray-500 py-6 text-center">
            No expenses submitted by this user yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#f6f8f7] text-left text-xs font-semibold uppercase text-gray-500">
                <tr>
                  <th className="px-3 py-2">Ref ID</th>
                  <th className="px-3 py-2">Category</th>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Method</th>
                  <th className="px-3 py-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf2ef]">
                {userExpenses.map((ex) => (
                  <tr key={ex.id}>
                    <td className="px-3 py-2 font-mono text-xs">{ex.reference_code}</td>
                    <td className="px-3 py-2">{ex.display_category}</td>
                    <td className="px-3 py-2 text-gray-600">{formatDate(ex.expense_date)}</td>
                    <td className="px-3 py-2">{paymentMethodLabel(ex.payment_method)}</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">
                      {formatPKR(ex.amount, true)}
                    </td>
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
