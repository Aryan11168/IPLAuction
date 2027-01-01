"use client";

import Link from "next/link";
import { SlidersHorizontal, Database, Palette, Home, Radio, CircleDot } from "lucide-react";
import { cn } from "@/lib/format";

interface TopNavProps {
  active?: "home" | "configure" | "data" | "settings" | "historical";
  backendMode?: "local" | "supabase";
}

export function TopNav({ active = "home", backendMode = "local" }: TopNavProps) {
  const navItems: Array<{
    key: NonNullable<TopNavProps["active"]>;
    href: string;
    label: string;
    icon: React.ElementType;
  }> = [
    { key: "home", href: "/", label: "Home", icon: Home },
    { key: "configure", href: "/configure", label: "Auction", icon: SlidersHorizontal },
    { key: "data", href: "/data", label: "Players", icon: Database },
    { key: "settings", href: "/settings", label: "Themes", icon: Palette },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-[#080C17]/95 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 lg:py-0 lg:min-h-16 flex flex-wrap lg:flex-nowrap items-center justify-between gap-2 lg:gap-4">
        <Link href="/" className="flex items-center gap-2.5 group shrink-0">
          <div className="w-8 h-8 rounded-full bg-[#C6F432] flex items-center justify-center shadow-[0_0_18px_rgba(198,244,50,0.35)]">
            <CircleDot className="w-5 h-5 text-[#080C17]" strokeWidth={2.4} />
          </div>
          <span className="font-extrabold tracking-tight text-white text-base">
            Auction Arena
          </span>
        </Link>

        <nav
          className="order-3 lg:order-2 w-full lg:w-auto flex items-center justify-between sm:justify-start gap-1 sm:gap-2 flex-nowrap whitespace-nowrap"
          aria-label="Main navigation"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = active === item.key;
            return (
              <Link
                key={item.key}
                href={item.href}
                className={cn(
                  "inline-flex items-center gap-1 sm:gap-1.5 rounded-full px-2.5 sm:px-3.5 py-1.5 text-xs sm:text-sm font-medium transition-colors shrink-0",
                  isActive
                    ? "bg-[#C6F432]/15 text-[#C6F432] border border-[#C6F432]/40"
                    : "text-slate-300 hover:text-white hover:bg-white/[0.06]"
                )}
              >
                <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div
          className={cn(
            "order-2 lg:order-3 hidden md:inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold border shrink-0",
            backendMode === "supabase"
              ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/30"
              : "bg-white/[0.05] text-slate-200 border-white/15"
          )}
        >
          <Radio className="w-3 h-3 text-[#C6F432]" />
          <span>{backendMode === "supabase" ? "Cloud Live" : "FX on"}</span>
        </div>
      </div>
    </header>
  );
}
