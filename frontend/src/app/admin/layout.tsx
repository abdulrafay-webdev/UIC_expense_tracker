"use client";

import React, { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { AdminShell } from "@/components/layout/AdminShell";
import { PageLoader } from "@/components/ui/primitives";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace("/login");
    } else if (user.role !== "SUPER_ADMIN") {
      router.replace("/operator");
    }
  }, [user, loading, router]);

  if (loading || !user || user.role !== "SUPER_ADMIN") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f6f8f7]">
        <PageLoader label="Verifying administrator session..." />
      </div>
    );
  }

  return <AdminShell>{children}</AdminShell>;
}
