"use client";

import { useMemo, useState } from "react";
import { Search, Users } from "lucide-react";
import { TopNav } from "@/components/TopNav";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { PlayerProfileDialog } from "@/components/PlayerProfileDialog";
import { RarityBadge } from "@/components/RarityBadge";
import {
  CURRENT_170_PLAYERS,
  ERA_2019_170_PLAYERS,
  ERA_2022_170_PLAYERS,
  LEGENDS_170_PLAYERS,
  NORMAL_170_PLAYERS,
} from "@/lib/data/players";
import { cn, formatINR, FRANCHISES, getCountryFlag, getRoleMeta } from "@/lib/format";
import type { Player, PlayerRole } from "@/lib/types";

type PoolKey = "all" | "legends" | "current" | "normal" | "era-2019" | "era-2022";

const ROLE_FILTERS: Array<{ key: "ALL" | PlayerRole; label: string }> = [
  { key: "ALL", label: "All Roles" },
  { key: "Batter", label: "Batters" },
  { key: "Wicketkeeper", label: "Keepers" },
  { key: "All-Rounder", label: "All-Rounders" },
  { key: "Fast Bowler", label: "Pacers" },
  { key: "Spinner", label: "Spinners" },
];

export default function TotalPlayerPoolPage() {
  const [pool, setPool] = useState<PoolKey>("all");
  const [role, setRole] = useState<"ALL" | PlayerRole>("ALL");
  const [team, setTeam] = useState<string>("ALL");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Player | null>(null);

  const allUniquePlayers = useMemo(() => {
    const map = new Map<string, Player>();
    for (const p of [...LEGENDS_170_PLAYERS, ...CURRENT_170_PLAYERS, ...NORMAL_170_PLAYERS, ...ERA_2019_170_PLAYERS, ...ERA_2022_170_PLAYERS]) {
      const key = p.fullName.trim().toLowerCase();
      const prev = map.get(key);
      if (!prev) {
        map.set(key, p);
      } else if (!prev.playerImage && p.playerImage) {
        map.set(key, p);
      } else if (!prev.currentFranchise && p.currentFranchise) {
        map.set(key, { ...prev, currentFranchise: p.currentFranchise });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.fullName.localeCompare(b.fullName));
  }, []);

  const baseList = useMemo(() => {
    if (pool === "legends") return LEGENDS_170_PLAYERS;
    if (pool === "current") return CURRENT_170_PLAYERS;
    if (pool === "normal") return NORMAL_170_PLAYERS;
    if (pool === "era-2019") return ERA_2019_170_PLAYERS;
    if (pool === "era-2022") return ERA_2022_170_PLAYERS;
    return allUniquePlayers;
  }, [pool, allUniquePlayers]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return baseList
      .filter((p) => (role === "ALL" ? true : p.primaryRole === role))
      .filter((p) => (team === "ALL" ? true : (p.currentFranchise || "") === team))
      .filter(
        (p) =>
          !q ||
          p.fullName.toLowerCase().includes(q) ||
          p.country.toLowerCase().includes(q) ||
          p.primaryRole.toLowerCase().includes(q) ||
          (p.currentFranchise || "").toLowerCase().includes(q)
      );
  }, [baseList, role, team, query]);

  const poolTabs: Array<{ key: PoolKey; label: string; count: number }> = [
    { key: "all", label: "All Players", count: allUniquePlayers.length },
    { key: "legends", label: "Legends", count: LEGENDS_170_PLAYERS.length },
    { key: "current", label: "Current", count: CURRENT_170_PLAYERS.length },
    { key: "normal", label: "Normal", count: NORMAL_170_PLAYERS.length },
    { key: "era-2019", label: "2019+", count: ERA_2019_170_PLAYERS.length },
    { key: "era-2022", label: "2022+", count: ERA_2022_170_PLAYERS.length },
  ];

  return (
    <div className="min-h-dvh flex flex-col bg-[#080C17] text-white">
      <TopNav active="data" />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-[#C6F432]">
              <Users className="w-3.5 h-3.5" />
              <span>Total Player Pool</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-white">
              All Players
            </h1>
            <p className="text-sm text-slate-400">
              Showing <strong className="text-[#C6F432] tabular-nums">{filtered.length}</strong> of{" "}
              <span className="tabular-nums">{baseList.length}</span> players as cards. Click any card for details.
            </p>
          </div>

          {/* Pool Switcher */}
          <div className="flex flex-wrap gap-1.5">
            {poolTabs.map((t) => {
              const active = pool === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => {
                    setPool(t.key);
                    if (t.key === "legends" || t.key === "normal") setTeam("ALL");
                  }}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold border transition-all cursor-pointer",
                    active
                      ? "bg-[#C6F432] text-[#080C17] border-[#C6F432]"
                      : "bg-[#101827] text-slate-300 border-white/10 hover:border-white/25"
                  )}
                >
                  <span>{t.label}</span>
                  <span
                    className={cn(
                      "text-[10px] px-1.5 py-0.2 rounded-full tabular-nums",
                      active ? "bg-[#080C17]/15 text-[#080C17]" : "bg-white/10 text-slate-300"
                    )}
                  >
                    {t.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Filter Bar */}
        <div className="rounded-2xl bg-[#101827] border border-white/10 p-4 space-y-3">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <label className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search player name, country, role, or team…"
                className="w-full bg-[#080C17] border border-white/10 focus:border-[#C6F432]/60 rounded-xl pl-10 pr-3.5 py-2.5 text-sm text-white outline-none"
              />
            </label>
            <select
              value={team}
              onChange={(e) => setTeam(e.target.value)}
              aria-label="Filter by franchise"
              className="bg-[#080C17] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-white min-w-[140px]"
            >
              <option value="ALL">All Teams</option>
              {FRANCHISES.map((f) => (
                <option key={f.code} value={f.code}>
                  {f.code} — {f.shortName}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {ROLE_FILTERS.map((rf) => {
              const active = role === rf.key;
              return (
                <button
                  key={rf.key}
                  type="button"
                  onClick={() => setRole(rf.key)}
                  className={cn(
                    "rounded-full px-3 py-1 text-xs font-semibold border transition-colors cursor-pointer",
                    active
                      ? "bg-[#C6F432]/15 text-[#C6F432] border-[#C6F432]/50"
                      : "bg-[#080C17] text-slate-300 border-white/10 hover:border-white/25"
                  )}
                >
                  {rf.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Full Responsive Player Card Grid */}
        {filtered.length === 0 ? (
          <div className="rounded-2xl bg-[#101827] border border-white/10 p-12 text-center text-sm text-slate-400">
            No players match your filters. Try clearing your search or role filter.
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5">
            {filtered.map((p) => {
              const roleMeta = getRoleMeta(p.primaryRole);
              return (
                <button
                  key={`${pool}-${p.id}`}
                  type="button"
                  onClick={() => setSelected(p)}
                  className="group rounded-2xl bg-[#101827] border border-white/10 hover:border-[#C6F432]/60 hover:-translate-y-0.5 transition-all p-3 flex flex-col items-center text-center gap-2.5 cursor-pointer"
                >
                  <div className="relative">
                    <PlayerAvatar player={p} size="lg" hideRating />
                    {p.currentFranchise && (
                      <span className="absolute -bottom-1.5 -right-1.5 rounded-full bg-[#C6F432] text-[#080C17] text-[9px] font-black px-1.5 py-0.5 shadow">
                        {p.currentFranchise}
                      </span>
                    )}
                  </div>

                  <div className="w-full min-w-0 space-y-1">
                    <div className="flex items-center justify-center gap-1">
                      <RarityBadge player={p} size="xs" />
                    </div>
                    <div className="font-bold text-white text-sm leading-tight truncate group-hover:text-[#C6F432] transition-colors">
                      {p.fullName}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">
                      {getCountryFlag(p.country)} {p.country}
                    </div>
                  </div>

                  <div className="mt-auto w-full pt-2 border-t border-white/[0.07] flex items-center justify-between gap-1 text-[10px]">
                    <span className={cn("rounded-full border px-2 py-0.5 font-bold", roleMeta.badgeClass)}>
                      {roleMeta.short}
                    </span>
                    <span className="font-black text-[#C6F432] tabular-nums">
                      {formatINR(p.basePrice)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </main>

      <PlayerProfileDialog
        player={selected}
        onClose={() => setSelected(null)}
        hideRatings
      />
    </div>
  );
}
