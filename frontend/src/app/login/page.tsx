"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, Mail, Eye, EyeOff, ShieldCheck } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { UicLogo } from "@/components/brand/UicLogo";
import { Button, Card, FieldLabel, Input } from "@/components/ui/primitives";

export default function LoginPage() {
  const { user, loading, login } = useAuth();
  const router = useRouter();

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && user) {
      router.replace(user.role === "SUPER_ADMIN" ? "/admin" : "/operator");
    }
  }, [user, loading, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!identifier.trim() || !password) {
      setError("Please enter your email/username and password.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await login(identifier.trim(), password);
      router.replace(res.redirect_to);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Invalid credentials. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#f4f7f5] px-4 py-10 relative overflow-hidden">
      {/* Subtle geometric accent */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-1.5 bg-[#0f5132]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-1.5 h-0.5 bg-[#b8892d]"
      />

      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center">
          <UicLogo size="lg" className="justify-center" />
          <p className="mt-3 text-sm text-gray-600 max-w-xs">
            Secure income, expense, cash &amp; bank ledger management portal.
          </p>
        </div>

        <Card className="p-6 sm:p-8 shadow-elevated">
          <div className="mb-6">
            <h1 className="text-xl font-semibold text-[#0b3d26]">Sign in to your account</h1>
            <p className="text-xs text-gray-500 mt-1">
              Authorized personnel only. No public registration is available.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <FieldLabel htmlFor="identifier" required>
                Email or Username
              </FieldLabel>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                <Input
                  id="identifier"
                  type="text"
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="Enter your email or username"
                  className="pl-9"
                  required
                />
              </div>
            </div>

            <div>
              <FieldLabel htmlFor="password" required>
                Password
              </FieldLabel>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="pl-9 pr-10"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-gray-400 hover:text-gray-700"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <Button type="submit" size="lg" loading={submitting} className="w-full mt-2">
              Login
            </Button>
          </form>

          <div className="mt-6 flex items-center justify-center gap-2 border-t border-[#edf2ef] pt-4 text-xs text-gray-500">
            <ShieldCheck className="h-4 w-4 text-[#0f5132]" />
            <span>Protected with encrypted session &amp; audit logging</span>
          </div>
        </Card>

        <p className="text-center text-xs text-gray-500">
          Need access or a password reset? Contact the Super Administrator.
        </p>
      </div>
    </div>
  );
}
