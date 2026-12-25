"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Landmark,
  TrendingUp,
  Receipt,
  Users,
  Award,
  HandCoins,
  Scale,
  ArrowLeftRight,
  FileBarChart2,
  UserCog,
  ShieldCheck,
  Settings,
  LogOut,
  Menu,
  X,
} from "lucide-react";
import { UicLogo } from "@/components/brand/UicLogo";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/format";

const NAV_ITEMS = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/admin/opening-balance", label: "Opening Balance Setup", icon: Landmark },
  { href: "/admin/income", label: "Income Management", icon: TrendingUp },
  { href: "/admin/expenses", label: "Expense Management", icon: Receipt },
  { href: "/admin/persons", label: "Persons / Contributors", icon: Users },
  { href: "/admin/certificates", label: "18A Certificates", icon: Award },
  { href: "/admin/loans", label: "Loans", icon: HandCoins },
  { href: "/admin/liabilities", label: "Liabilities", icon: Scale },
  { href: "/admin/transactions", label: "Transactions", icon: ArrowLeftRight },
  { href: "/admin/reports", label: "Reports", icon: FileBarChart2 },
  { href: "/admin/users", label: "User Management", icon: UserCog },
  { href: "/admin/audit-logs", label: "Audit Logs", icon: ShieldCheck },
  { href: "/admin/settings", label: "Settings", icon: Settings },
];

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    router.replace("/login");
  };

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col bg-white border-r border-[#e1e8e4]">
      <div className="px-5 py-5 border-b border-[#edf2ef]">
        <UicLogo size="md" />
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const active = item.exact
            ? pathname === item.href
            : pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={cn(
                "flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors",
                active
                  ? "bg-[#0f5132] text-white shadow-sm"
                  : "text-[#2c4236] hover:bg-[#eef6f1] hover:text-[#0b3d26]"
              )}
            >
              <Icon
                className={cn(
                  "h-4.5 w-4.5 shrink-0",
                  active ? "text-[#e5cb89]" : "text-[#587466]"
                )}
              />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-[#edf2ef] p-3 space-y-2">
        {user && (
          <div className="px-3 py-2 rounded-xl bg-[#f6f8f7]">
            <p className="text-xs font-semibold text-[#0b3d26] truncate">{user.full_name}</p>
            <p className="text-[11px] text-[#966d20] font-medium">Super Admin</p>
          </div>
        )}
        <button
          onClick={handleLogout}
          className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-red-700 hover:bg-red-50 transition-colors"
        >
          <LogOut className="h-4.5 w-4.5 shrink-0" />
          <span>Logout</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#f6f8f7]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block lg:w-64 lg:fixed lg:inset-y-0 lg:left-0 z-30">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative w-72 max-w-[82vw] h-full z-10 shadow-xl">
            <button
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-4 z-20 rounded-lg p-1.5 text-gray-500 hover:bg-gray-100"
              aria-label="Close navigation menu"
            >
              <X className="h-5 w-5" />
            </button>
            {renderSidebarContent()}
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-[#e1e8e4] bg-white/95 px-4 sm:px-6 backdrop-blur lg:hidden">
          <UicLogo size="sm" showSubtitle={false} />
          <button
            onClick={() => setMobileOpen(true)}
            className="rounded-lg p-2 text-[#0b3d26] hover:bg-[#eef6f1]"
            aria-label="Open navigation menu"
          >
            <Menu className="h-5 w-5" />
          </button>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
