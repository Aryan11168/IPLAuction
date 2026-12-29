"use client";

import Link from "next/link";
import { Gavel, Database, SlidersHorizontal, Radio, Trophy, Palette, History } from "lucide-react";
import { cn } from "@/lib/format";

interface TopNavProps {
  active?: "home" | "configure" | "data" | "settings" | "historical";
  backendMode?: "local" | "supabase";
}

export function TopNav({ active = "home", backendMode = "local" }: TopNavProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#060b18]/85 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <Link href="/" className="flex items-center gap-2.5 group shrink-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center shadow-lg shadow-amber-500/20">
            <Gavel className="w-5 h-5 text-slate-950" />
          </div>
          <div className="leading-tight">
            <div className="font-bold tracking-tight text-white text-base">
              AUCTION <span className="text-amber-400">ARENA</span>
            </div>
            <div className="text-[10px] uppercase tracking-[0.18em] text-slate-400">
              Live Cricket Simulator
            </div>
          </div>
        </Link>

        <nav className="flex items-center gap-1 sm:gap-2 flex-wrap" aria-label="Main navigation">
          <Link
            href="/"
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
              active === "home"
                ? "bg-amber-400/15 text-amber-300 border border-amber-400/30"
                : "text-slate-300 hover:text-white hover:bg-slate-800/70"
            )}
          >
            <Trophy className="w-4 h-4" />
            <span className="hidden sm:inline">Arena</span>
          </Link>
          <Link
            href="/configure"
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
              active === "configure"
                ? "bg-amber-400/15 text-amber-300 border border-amber-400/30"
                : "text-slate-300 hover:text-white hover:bg-slate-800/70"
            )}
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>Rules</span>
          </Link>
          <Link
            href="/historical"
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
              active === "historical"
                ? "bg-amber-400/15 text-amber-300 border border-amber-400/30"
                : "text-slate-300 hover:text-white hover:bg-slate-800/70"
            )}
          >
            <History className="w-4 h-4" />
            <span className="hidden sm:inline">History</span>
          </Link>
          <Link
            href="/data"
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
              active === "data"
                ? "bg-amber-400/15 text-amber-300 border border-amber-400/30"
                : "text-slate-300 hover:text-white hover:bg-slate-800/70"
            )}
          >
            <Database className="w-4 h-4" />
            <span>Players</span>
          </Link>
          <Link
            href="/settings"
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
              active === "settings"
                ? "bg-amber-400/15 text-amber-300 border border-amber-400/30"
                : "text-slate-300 hover:text-white hover:bg-slate-800/70"
            )}
          >
            <Palette className="w-4 h-4" />
            <span>Themes</span>
          </Link>
        </nav>

        <div
          className={cn(
            "hidden md:inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium border",
            backendMode === "supabase"
              ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/30"
              : "bg-sky-500/10 text-sky-300 border-sky-500/30"
          )}
          title={
            backendMode === "supabase"
              ? "Connected to Supabase PostgreSQL + Realtime"
              : "Running Local Realtime Engine (persisted JSON + SSE) — add Supabase keys in .env.local for cloud mode"
          }
        >
          <Radio className="w-3 h-3" />
          <span>{backendMode === "supabase" ? "Supabase Realtime" : "Local Realtime Engine"}</span>
        </div>
      </div>
    </header>
  );
}
