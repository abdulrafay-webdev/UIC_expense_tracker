"use client";

import React, { useEffect } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { UicLogo } from "@/components/brand/UicLogo";
import { Button, Card, PageLoader } from "@/components/ui/primitives";
import { ExpenseEntryForm } from "@/components/expenses/ExpenseEntryForm";

export default function OperatorPage() {
  const { user, loading, logout } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace("/login");
    } else if (user.role === "SUPER_ADMIN") {
      router.replace("/admin");
    }
  }, [user, loading, router]);

  const handleLogout = async () => {
    await logout();
    router.replace("/login");
  };

  if (loading || !user || user.role !== "EXPENSE_OPERATOR") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f6f8f7]">
        <PageLoader label="Loading Expense Entry Panel..." />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f6f8f7] flex flex-col">
      <div className="h-1 bg-[#0f5132]" />
      <div className="h-0.5 bg-[#b8892d]" />

      {/* Minimal Header: ONLY Branding + Logout */}
      <header className="border-b border-[#e1e8e4] bg-white">
        <div className="mx-auto flex h-16 max-w-2xl items-center justify-between px-4 sm:px-6">
          <UicLogo size="sm" />
          <Button variant="outline" size="sm" onClick={handleLogout}>
            <LogOut className="h-4 w-4" />
            Logout
          </Button>
        </div>
      </header>

      {/* Minimal Body: ONLY Expense Entry Form */}
      <main className="flex-1 mx-auto w-full max-w-2xl px-4 py-8 sm:px-6">
        <div className="mb-6">
          <h1 className="text-2xl font-semibold tracking-tight text-[#0b3d26]">
            Expense Entry
          </h1>
          <p className="text-sm text-gray-600 mt-1">
            Submit a new expense record with an optional receipt or bill image.
          </p>
        </div>

        <Card className="p-5 sm:p-7">
          <ExpenseEntryForm submitLabel="Submit Expense" minimalConfirmation />
        </Card>
      </main>
    </div>
  );
}
