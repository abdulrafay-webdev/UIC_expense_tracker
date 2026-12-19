import React from "react";
import Image from "next/image";
import logoImg from "@/images/logo.png";
import { cn } from "@/lib/format";

export function UicLogo({
  size = "md",
  showSubtitle = true,
  className,
}: {
  size?: "sm" | "md" | "lg";
  showSubtitle?: boolean;
  className?: string;
}) {
  const box =
    size === "sm"
      ? "h-8 w-8 rounded-lg"
      : size === "lg"
      ? "h-12 w-12 rounded-xl"
      : "h-10 w-10 rounded-xl";
  const text =
    size === "sm" ? "text-sm" : size === "lg" ? "text-xl" : "text-base";

  return (
    <div className={cn("flex items-center gap-3", className)}>
      <div
        className={cn(
          box,
          "relative overflow-hidden bg-white shadow-sm ring-1 ring-[#b8892d]/40 shrink-0 flex items-center justify-center"
        )}
      >
        <Image
          src={logoImg}
          alt="Usmania Islamic Center Logo"
          fill
          className="object-contain p-0.5"
          priority
        />
      </div>
      <div className="min-w-0">
        <div className={cn("font-semibold tracking-tight text-[#0b3d26] leading-tight", text)}>
          Usmania Islamic Center
        </div>
        {showSubtitle && (
          <div className="text-[11px] font-medium uppercase tracking-wider text-[#966d20] leading-tight mt-0.5">
            Financial Management
          </div>
        )}
      </div>
    </div>
  );
}
