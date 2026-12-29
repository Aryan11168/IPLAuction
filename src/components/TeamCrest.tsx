"use client";

import { cn } from "@/lib/format";

interface TeamCrestProps {
  code: string;
  primaryColor: string;
  accentColor: string;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
}

const SIZE_CLASSES = {
  sm: "w-7 h-7 text-[10px]",
  md: "w-10 h-10 text-xs",
  lg: "w-14 h-14 text-sm",
  xl: "w-20 h-20 text-lg",
};

/**
 * Original broadcast-style franchise shield monogram (no copyrighted official IPL logos).
 */
export function TeamCrest({
  code,
  primaryColor,
  accentColor,
  size = "md",
  className,
}: TeamCrestProps) {
  return (
    <div
      className={cn(
        "relative inline-flex items-center justify-center shrink-0 rounded-xl font-bold tracking-tight select-none shadow-md",
        SIZE_CLASSES[size],
        className
      )}
      style={{
        background: `linear-gradient(135deg, ${primaryColor} 0%, #0f172a 115%)`,
        border: `1.5px solid ${accentColor}`,
        color: "#ffffff",
      }}
      aria-hidden="true"
    >
      <span className="drop-shadow-sm leading-none">{code}</span>
    </div>
  );
}
