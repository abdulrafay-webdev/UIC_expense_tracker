import React from "react";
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
          "relative flex items-center justify-center bg-[#0f5132] text-[#e5cb89] shadow-sm ring-1 ring-[#b8892d]/40 shrink-0"
        )}
        aria-hidden="true"
      >
        <svg viewBox="0 0 36 36" className="h-3/4 w-3/4" fill="none">
          <path
            d="M18 4L21.5 10.5L28 14L21.5 17.5L18 24L14.5 17.5L8 14L14.5 10.5L18 4Z"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinejoin="round"
            opacity="0.35"
          />
          <path
            d="M18 6.5C15.2 10.2 10.5 12.2 10.5 17.8V26.5H25.5V17.8C25.5 12.2 20.8 10.2 18 6.5Z"
            fill="currentColor"
            fillOpacity="0.16"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
          <path
            d="M14.5 26.5V21.5C14.5 19.6 16.1 18 18 18C19.9 18 21.5 19.6 21.5 21.5V26.5"
            stroke="currentColor"
            strokeWidth="1.75"
          />
          <path
            d="M8.5 29H27.5"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
        </svg>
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
