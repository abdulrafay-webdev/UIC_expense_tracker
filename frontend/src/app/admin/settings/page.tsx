"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Save, KeyRound, CheckCircle2, AlertCircle } from "lucide-react";
import { apiFetch } from "@/lib/api";
import type { SettingItem } from "@/lib/types";
import {
  Badge,
  Button,
  Card,
  ErrorBanner,
  FieldLabel,
  Input,
  PageHeader,
  PageLoader,
} from "@/components/ui/primitives";
import { useToast } from "@/components/ui/Toast";

interface SettingsPayload {
  settings: SettingItem[];
  integrations: {
    imagekit_configured: boolean;
    max_receipt_size_mb: number;
    currency: string;
    database_driver: string;
  };
}

export default function SettingsPage() {
  const toast = useToast();
  const [data, setData] = useState<SettingsPayload | null>(null);
  const [form, setForm] = useState<Record<string, string>>({
    organization_name: "Usmania Islamic Center",
    organization_address: "",
    organization_phone: "",
    fiscal_year_start_month: "1",
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Change own password
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [changingPw, setChangingPw] = useState(false);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<SettingsPayload>("/admin/settings");
      setData(res);
      const map: Record<string, string> = {};
      for (const s of res.settings) {
        map[s.setting_key] = s.setting_value;
      }
      setForm((prev) => ({ ...prev, ...map }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load settings.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch("/admin/settings", {
        method: "PATCH",
        body: JSON.stringify({
          settings: {
            organization_name: form.organization_name || "Usmania Islamic Center",
            organization_address: form.organization_address || "",
            organization_phone: form.organization_phone || "",
            fiscal_year_start_month: form.fiscal_year_start_month || "1",
          },
        }),
      });
      toast.success("Settings saved", "System configuration has been updated.");
      loadSettings();
    } catch (err) {
      toast.error("Save failed", err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.error("Weak password", "New password must be at least 8 characters.");
      return;
    }
    setChangingPw(true);
    try {
      await apiFetch("/auth/change-password", {
        method: "POST",
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
        }),
      });
      toast.success("Password updated", "Your Super Admin password has been changed.");
      setCurrentPassword("");
      setNewPassword("");
    } catch (err) {
      toast.error("Password change failed", err instanceof Error ? err.message : undefined);
    } finally {
      setChangingPw(false);
    }
  };

  if (loading && !data) {
    return <PageLoader label="Loading system settings..." />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="System Settings"
        description="Manage organization profile, integration status, and administrator security."
      />

      {error && <ErrorBanner message={error} onRetry={loadSettings} />}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <Card className="p-6 xl:col-span-2">
          <h2 className="text-base font-semibold text-[#0b3d26] mb-4">
            Organization Profile
          </h2>
          <form onSubmit={handleSave} className="space-y-4">
            <div>
              <FieldLabel required>Organization Name</FieldLabel>
              <Input
                value={form.organization_name}
                onChange={(e) =>
                  setForm((f) => ({ ...f, organization_name: e.target.value }))
                }
                required
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <FieldLabel hint="Optional">Contact Phone</FieldLabel>
                <Input
                  value={form.organization_phone}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, organization_phone: e.target.value }))
                  }
                  placeholder="+92 xxx xxxxxxx"
                />
              </div>
              <div>
                <FieldLabel>Fiscal Year Start Month (1–12)</FieldLabel>
                <Input
                  type="number"
                  min={1}
                  max={12}
                  value={form.fiscal_year_start_month}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, fiscal_year_start_month: e.target.value }))
                  }
                />
              </div>
            </div>
            <div>
              <FieldLabel hint="Optional">Official Address</FieldLabel>
              <Input
                value={form.organization_address}
                onChange={(e) =>
                  setForm((f) => ({ ...f, organization_address: e.target.value }))
                }
                placeholder="Street address, City, Pakistan"
              />
            </div>
            <div className="pt-2 flex justify-end">
              <Button type="submit" loading={saving}>
                <Save className="h-4 w-4" />
                Save Settings
              </Button>
            </div>
          </form>
        </Card>

        <Card className="p-6 space-y-4">
          <h2 className="text-base font-semibold text-[#0b3d26]">
            Integration Status
          </h2>
          {data && (
            <div className="space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-gray-600">Primary Currency</span>
                <Badge variant="gold">{data.integrations.currency}</Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-600">Database Driver</span>
                <Badge variant="green" className="uppercase">
                  {data.integrations.database_driver}
                </Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-600">ImageKit Storage</span>
                {data.integrations.imagekit_configured ? (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                    <CheckCircle2 className="h-4 w-4" /> Configured
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
                    <AlertCircle className="h-4 w-4" /> Env Vars Needed
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-600">Max Receipt Size</span>
                <span className="font-medium text-gray-900">
                  {data.integrations.max_receipt_size_mb} MB
                </span>
              </div>
            </div>
          )}
        </Card>
      </div>

      <Card className="p-6 max-w-2xl">
        <div className="flex items-center gap-2 mb-4">
          <KeyRound className="h-5 w-5 text-[#0f5132]" />
          <h2 className="text-base font-semibold text-[#0b3d26]">
            Change Your Password
          </h2>
        </div>
        <form onSubmit={handleChangePassword} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel required>Current Password</FieldLabel>
              <Input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
              />
            </div>
            <div>
              <FieldLabel required hint="Min 8 characters">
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
          </div>
          <div className="flex justify-end">
            <Button type="submit" variant="secondary" loading={changingPw}>
              Update Password
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
