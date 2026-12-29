"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeftRight,
  Calendar,
  CheckCircle2,
  Database,
  ExternalLink,
  Gavel,
  History,
  MapPin,
  Search,
  ShieldCheck,
  Sparkles,
  Trophy,
  Users,
} from "lucide-react";
import { TopNav } from "@/components/TopNav";
import { TeamCrest } from "@/components/TeamCrest";
import {
  HISTORICAL_DATABASE_STATS,
  HISTORICAL_SEASONS,
  getAllSeasonVerificationReports,
  getSeasonFranchises,
  getSeasonPlayers,
  getSeasonSquadChanges,
} from "@/data/historical-ipl";
import type { AcquisitionCategory } from "@/lib/data/historical-schema";
import { cn, formatINR, getCountryFlag } from "@/lib/format";
import type { HistoricalSeasonMode } from "@/lib/types";

const ACQ_LABELS: Record<AcquisitionCategory, string> = {
  RETAINED: "Retained",
  DRAFTED: "Drafted",
  AUCTION_PURCHASE: "Auction Buy",
  TRADED: "Traded",
  REPLACEMENT_SIGNING: "Replacement",
  OTHER_DOCUMENTED_SIGNING: "Other Signing",
  UNSOLD: "Unsold",
};

const ACQ_BADGES: Record<AcquisitionCategory, string> = {
  RETAINED: "bg-sky-500/15 text-sky-300 border border-sky-500/30",
  DRAFTED: "bg-violet-500/15 text-violet-300 border border-violet-500/30",
  AUCTION_PURCHASE: "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30",
  TRADED: "bg-amber-500/15 text-amber-300 border border-amber-500/30",
  REPLACEMENT_SIGNING: "bg-cyan-500/15 text-cyan-300 border border-cyan-500/30",
  OTHER_DOCUMENTED_SIGNING: "bg-indigo-500/15 text-indigo-300 border border-indigo-500/30",
  UNSOLD: "bg-rose-500/15 text-rose-300 border border-rose-500/30",
};

type ArchiveView = "squads" | "changes" | "verification";

export default function HistoricalAuctionsPage() {
  const [selectedSeason, setSelectedSeason] = useState<HistoricalSeasonMode | "ALL">("ipl-2025");
  const [view, setView] = useState<ArchiveView>("squads");
  const [teamFilter, setTeamFilter] = useState<string>("ALL");
  const [roleFilter, setRoleFilter] = useState<string>("ALL");
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");
  const [natFilter, setNatFilter] = useState<"ALL" | "IND" | "OS">("ALL");
  const [query, setQuery] = useState("");

  const activeMeta =
    selectedSeason === "ALL"
      ? null
      : HISTORICAL_SEASONS.find((s) => s.seasonId === selectedSeason) || null;

  const allReports = useMemo(() => getAllSeasonVerificationReports(), []);

  const activeReport = useMemo(
    () =>
      selectedSeason === "ALL"
        ? null
        : allReports.find((r) => r.seasonId === selectedSeason) || null,
    [allReports, selectedSeason]
  );

  const activeFranchises = useMemo(() => {
    const sid: HistoricalSeasonMode = selectedSeason === "ALL" ? "ipl-2025" : selectedSeason;
    return getSeasonFranchises(sid);
  }, [selectedSeason]);

  const seasonPlayers = useMemo(() => {
    const sids: HistoricalSeasonMode[] =
      selectedSeason === "ALL"
        ? ["ipl-2022", "ipl-2023", "ipl-2024", "ipl-2025"]
        : [selectedSeason];
    return sids.flatMap((sid) => getSeasonPlayers(sid, "draft"));
  }, [selectedSeason]);

  const filteredPlayers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return seasonPlayers
      .filter((p) => (teamFilter === "ALL" ? true : p.teamCode === teamFilter))
      .filter((p) => (roleFilter === "ALL" ? true : p.primaryRole === roleFilter))
      .filter((p) => (categoryFilter === "ALL" ? true : p.acquisitionCategory === categoryFilter))
      .filter((p) => (natFilter === "ALL" ? true : natFilter === "IND" ? p.isIndian : !p.isIndian))
      .filter(
        (p) =>
          !q ||
          p.fullName.toLowerCase().includes(q) ||
          (p.teamCode || "").toLowerCase().includes(q) ||
          p.country.toLowerCase().includes(q) ||
          (p.note || "").toLowerCase().includes(q)
      )
      .sort((a, b) => (b.effectiveHistoricalFee || 0) - (a.effectiveHistoricalFee || 0));
  }, [seasonPlayers, teamFilter, roleFilter, categoryFilter, natFilter, query]);

  const squadChanges = useMemo(() => {
    const sids: HistoricalSeasonMode[] =
      selectedSeason === "ALL"
        ? ["ipl-2022", "ipl-2023", "ipl-2024", "ipl-2025"]
        : [selectedSeason];
    const q = query.trim().toLowerCase();
    return sids
      .flatMap((sid) => getSeasonSquadChanges(sid))
      .filter((c) => (teamFilter === "ALL" ? true : c.teamCode === teamFilter || c.fromTeamCode === teamFilter))
      .filter(
        (c) =>
          !q ||
          c.playerName.toLowerCase().includes(q) ||
          (c.replacedPlayerName || "").toLowerCase().includes(q) ||
          c.teamCode.toLowerCase().includes(q)
      );
  }, [selectedSeason, teamFilter, query]);

  const franchiseStats = useMemo(() => {
    if (!activeMeta) return [];
    const players = getSeasonPlayers(activeMeta.seasonId, "draft").filter((p) => p.inOfficialSquad);
    return activeFranchises
      .map((f) => {
        const roster = players.filter((p) => p.teamCode === f.teamCode);
        const totalFee = roster.reduce((s, p) => s + (p.effectiveHistoricalFee || 0), 0);
        const retainedCount = roster.filter(
          (p) => p.acquisitionCategory === "RETAINED" || p.acquisitionCategory === "DRAFTED"
        ).length;
        const boughtCount = roster.filter((p) => p.acquisitionCategory === "AUCTION_PURCHASE").length;
        const tradedCount = roster.filter((p) => p.acquisitionCategory === "TRADED").length;
        const repCount = roster.filter((p) => p.acquisitionCategory === "REPLACEMENT_SIGNING").length;
        return { franchise: f, totalCount: roster.length, totalFee, retainedCount, boughtCount, tradedCount, repCount };
      })
      .sort((a, b) => b.totalCount - a.totalCount || b.totalFee - a.totalFee);
  }, [activeMeta, activeFranchises]);

  return (
    <div className="min-h-dvh flex flex-col">
      <TopNav active="historical" />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 space-y-7">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-amber-300 mb-1">
              <History className="w-3.5 h-3.5" />
              <span>Complete Normalized Squad Archive (2022–2025)</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-black text-white tracking-tight">
              Historical IPL Complete Squads
            </h1>
            <p className="text-sm text-slate-400 mt-1 max-w-2xl">
              {HISTORICAL_DATABASE_STATS.totalCanonicalPlayers} unique canonical players across all 4 seasons — covering{" "}
              <strong className="text-slate-200">retained, drafted, traded, auction purchases, withdrawals &amp; replacement signings</strong>{" "}
              with retained salaries strictly separated from auction winning bids.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSelectedSeason("ALL")}
            className={cn(
              "rounded-xl px-3.5 py-2 text-xs font-bold border cursor-pointer shrink-0",
              selectedSeason === "ALL"
                ? "bg-amber-400 text-slate-950 border-amber-300"
                : "bg-slate-900 text-slate-300 border-slate-700"
            )}
          >
            Search All 4 Seasons
          </button>
        </div>

        {/* 4 Season Selector Cards */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {HISTORICAL_SEASONS.map((season) => {
            const active = selectedSeason === season.seasonId;
            const rep = allReports.find((r) => r.seasonId === season.seasonId);
            return (
              <div
                key={season.seasonId}
                className={cn(
                  "rounded-2xl border p-4 flex flex-col justify-between gap-4 transition-all",
                  active ? "stadium-panel-gold border-amber-400" : "stadium-panel hover:border-slate-600"
                )}
                style={{ borderTop: `4px solid ${season.accentColor}` }}
              >
                <button
                  type="button"
                  onClick={() => setSelectedSeason(season.seasonId)}
                  className="text-left space-y-2 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-2xl font-black text-white tabular-nums">
                      IPL {season.year}
                    </span>
                    <span
                      className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full text-slate-950"
                      style={{ backgroundColor: season.accentColor }}
                    >
                      {season.auctionType === "Mega Auction" ? "MEGA" : "MINI"}
                    </span>
                  </div>
                  <div className="space-y-1 text-[11px] text-slate-300">
                    <div className="flex items-center gap-1.5">
                      <Calendar className="w-3 h-3 text-slate-400" />
                      <span>{season.auctionDate}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <MapPin className="w-3 h-3 text-slate-400" />
                      <span className="truncate">{season.venue}</span>
                    </div>
                  </div>
                  {rep && (
                    <div className="text-[11px] space-y-0.5">
                      <div className="font-bold text-amber-300 tabular-nums">
                        {rep.totalOfficialSquadPlayers} Squad Players • {formatINR(season.totalPurse)} Cap
                      </div>
                      <div className="text-[10px] text-slate-400 tabular-nums">
                        {rep.countsByCategory.RETAINED + rep.countsByCategory.DRAFTED} Ret/Draft •{" "}
                        {rep.countsByCategory.AUCTION_PURCHASE} Bought •{" "}
                        {rep.countsByCategory.TRADED} Traded •{" "}
                        {rep.countsByCategory.REPLACEMENT_SIGNING} Repl.
                      </div>
                    </div>
                  )}
                </button>

                <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-slate-800/80">
                  <Link
                    href={`/configure?mode=${season.seasonId}&style=draft`}
                    className="inline-flex items-center justify-center gap-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-black py-1.5 text-[10px]"
                    title="Mode A: Auction the complete historical season squad database"
                  >
                    <Users className="w-3 h-3" />
                    Full Squad Pool
                  </Link>
                  <Link
                    href={`/configure?mode=${season.seasonId}&style=recreate`}
                    className="inline-flex items-center justify-center gap-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-bold py-1.5 text-[10px]"
                    title="Mode B: Recreate the original auction-eligible player list"
                  >
                    <Gavel className="w-3 h-3" />
                    Recreate Auction
                  </Link>
                </div>
              </div>
            );
          })}
        </div>

        {/* View Tabs */}
        <div className="flex flex-wrap gap-1.5 stadium-panel rounded-2xl p-2">
          {[
            { key: "squads", label: "Complete Squads Pool", icon: Users },
            { key: "changes", label: `Trades & Replacements (${squadChanges.length})`, icon: ArrowLeftRight },
            { key: "verification", label: "Verification Reports", icon: Database },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setView(t.key as ArchiveView)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer",
                  view === t.key ? "bg-amber-400 text-slate-950" : "text-slate-300 hover:bg-slate-800"
                )}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Active Season Summary & Franchise Breakdown */}
        {activeMeta && activeReport && view === "squads" && (
          <section className="stadium-panel rounded-2xl p-5 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <h2 className="text-xl font-black text-white">{activeMeta.title}</h2>
                <p className="text-xs text-slate-300">{activeMeta.headlineStats}</p>
                <div className="flex flex-wrap gap-3 text-[11px] text-slate-400 pt-1">
                  <span><strong className="text-slate-200">Retention:</strong> {activeMeta.retentionRule}</span>
                  <span><strong className="text-slate-200">RTM:</strong> {activeMeta.rtmRule}</span>
                </div>
              </div>
              <a
                href={activeMeta.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-300 hover:text-sky-200"
              >
                <span>Source Record</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
              <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-2.5">
                <div className="text-[10px] text-slate-400 uppercase font-bold">Total Squad</div>
                <div className="text-lg font-black text-white tabular-nums">{activeReport.totalOfficialSquadPlayers}</div>
              </div>
              <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-2.5">
                <div className="text-[10px] text-sky-400 uppercase font-bold">Retained / Draft</div>
                <div className="text-lg font-black text-sky-300 tabular-nums">
                  {activeReport.countsByCategory.RETAINED + activeReport.countsByCategory.DRAFTED}
                </div>
              </div>
              <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-2.5">
                <div className="text-[10px] text-emerald-400 uppercase font-bold">Auction Buys</div>
                <div className="text-lg font-black text-emerald-300 tabular-nums">
                  {activeReport.countsByCategory.AUCTION_PURCHASE}
                </div>
              </div>
              <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-2.5">
                <div className="text-[10px] text-amber-400 uppercase font-bold">Traded</div>
                <div className="text-lg font-black text-amber-300 tabular-nums">
                  {activeReport.countsByCategory.TRADED}
                </div>
              </div>
              <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-2.5">
                <div className="text-[10px] text-cyan-400 uppercase font-bold">Replacements</div>
                <div className="text-lg font-black text-cyan-300 tabular-nums">
                  {activeReport.countsByCategory.REPLACEMENT_SIGNING}
                </div>
              </div>
              <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-2.5">
                <div className="text-[10px] text-emerald-400 uppercase font-bold">Dupes Check</div>
                <div className="text-lg font-black text-emerald-300 tabular-nums">
                  {activeReport.duplicateIdentitiesCount}
                </div>
              </div>
            </div>

            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2 flex items-center gap-1.5">
                <Trophy className="w-3.5 h-3.5 text-amber-400" />
                Complete 10-Franchise Squads — Click to Filter
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {franchiseStats.map((fs) => (
                  <button
                    key={fs.franchise.teamCode}
                    type="button"
                    onClick={() =>
                      setTeamFilter(teamFilter === fs.franchise.teamCode ? "ALL" : fs.franchise.teamCode)
                    }
                    className={cn(
                      "rounded-xl border p-2.5 text-left transition-all cursor-pointer",
                      teamFilter === fs.franchise.teamCode
                        ? "bg-amber-400/15 border-amber-400"
                        : "bg-slate-950/60 border-slate-800 hover:border-slate-600"
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <TeamCrest
                        code={fs.franchise.teamCode}
                        primaryColor={fs.franchise.primaryColor}
                        accentColor={fs.franchise.accentColor}
                        size="sm"
                      />
                      <div className="min-w-0 leading-tight">
                        <div className="text-xs font-bold text-white">{fs.franchise.teamCode}</div>
                        <div className="text-[10px] text-amber-300 font-bold tabular-nums">
                          {fs.totalCount} players
                        </div>
                        <div className="text-[9px] text-slate-500 tabular-nums">
                          {fs.retainedCount}R / {fs.boughtCount}A / {fs.tradedCount}T / {fs.repCount}Rp
                        </div>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* VIEW 1: COMPLETE SQUADS TABLE */}
        {view === "squads" && (
          <section className="stadium-panel rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search player, franchise, country, or note…"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-8 pr-3 py-2 text-xs text-white"
                />
              </div>
              <select
                value={teamFilter}
                onChange={(e) => setTeamFilter(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-2 text-xs text-white"
              >
                <option value="ALL">All Franchises</option>
                {activeFranchises.map((f) => (
                  <option key={f.teamCode} value={f.teamCode}>{f.teamCode}</option>
                ))}
              </select>
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-2 text-xs text-white"
              >
                <option value="ALL">All Roles</option>
                <option value="Batter">Batter</option>
                <option value="Wicketkeeper">Wicketkeeper</option>
                <option value="All-Rounder">All-Rounder</option>
                <option value="Fast Bowler">Fast Bowler</option>
                <option value="Spinner">Spinner</option>
              </select>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-2 text-xs text-white"
              >
                <option value="ALL">All Categories</option>
                <option value="RETAINED">Retained</option>
                <option value="DRAFTED">Drafted (LSG/GT)</option>
                <option value="AUCTION_PURCHASE">Auction Purchase</option>
                <option value="TRADED">Traded</option>
                <option value="REPLACEMENT_SIGNING">Replacement Signing</option>
                <option value="UNSOLD">Unsold</option>
              </select>
              <select
                value={natFilter}
                onChange={(e) => setNatFilter(e.target.value as "ALL" | "IND" | "OS")}
                className="bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-2 text-xs text-white"
              >
                <option value="ALL">IND + OS</option>
                <option value="IND">Indian</option>
                <option value="OS">Overseas</option>
              </select>
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>
                Showing <strong className="text-white tabular-nums">{filteredPlayers.length}</strong> player record(s).
                Retained salaries and auction bids are displayed in separate columns.
              </span>
            </div>

            <div className="overflow-x-auto max-h-[560px] overflow-y-auto rounded-xl border border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-900/95 sticky top-0 text-[10px] uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="py-2.5 px-3">Season</th>
                    <th className="py-2.5 px-3">Player</th>
                    <th className="py-2.5 px-3">Role</th>
                    <th className="py-2.5 px-3">Category</th>
                    <th className="py-2.5 px-3">Team</th>
                    <th className="py-2.5 px-3 text-right">Base</th>
                    <th className="py-2.5 px-3 text-right">Auction Bid</th>
                    <th className="py-2.5 px-3 text-right">Retained / Repl.</th>
                    <th className="py-2.5 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {filteredPlayers.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-900/60">
                      <td className="py-2 px-3 font-bold text-slate-300 tabular-nums">{p.seasonId.slice(4)}</td>
                      <td className="py-2 px-3 font-semibold text-white whitespace-nowrap">
                        {p.country !== "Unknown" ? getCountryFlag(p.country) : "🏏"} {p.fullName}
                        {p.withdrawn && (
                          <span className="ml-1.5 text-[9px] px-1 py-0.5 rounded bg-rose-500/20 text-rose-300 font-bold">
                            WD
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-slate-300">
                        {p.primaryRole}
                        {!p.roleVerified && <span className="text-[9px] text-amber-400 ml-1">(est.)</span>}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        <span className={cn("rounded px-1.5 py-0.5 text-[10px] font-bold uppercase", ACQ_BADGES[p.acquisitionCategory])}>
                          {ACQ_LABELS[p.acquisitionCategory]}
                        </span>
                      </td>
                      <td className="py-2 px-3 font-bold text-white">{p.teamCode || "—"}</td>
                      <td className="py-2 px-3 text-right text-slate-400 tabular-nums">
                        {p.basePrice ? formatINR(p.basePrice) : "—"}
                      </td>
                      <td className="py-2 px-3 text-right font-bold text-emerald-300 tabular-nums">
                        {p.auctionPurchasePrice ? formatINR(p.auctionPurchasePrice) : "—"}
                      </td>
                      <td className="py-2 px-3 text-right font-bold text-sky-300 tabular-nums">
                        {p.retainedSalary
                          ? formatINR(p.retainedSalary)
                          : p.replacementPrice
                          ? formatINR(p.replacementPrice)
                          : "—"}
                      </td>
                      <td className="py-2 px-3 text-[10px] text-slate-400 max-w-[200px] truncate">
                        {p.note || (p.playedMatch === null ? "Match app. unverified" : "Verified")}
                      </td>
                    </tr>
                  ))}
                  {filteredPlayers.length === 0 && (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-slate-500">
                        No players match your current filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* VIEW 2: TRADES, WITHDRAWALS & REPLACEMENT SIGNINGS */}
        {view === "changes" && (
          <section className="stadium-panel rounded-2xl p-5 space-y-4">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <ArrowLeftRight className="w-4 h-4 text-amber-400" />
              Documented Trades, Withdrawals &amp; Replacement Signings
            </h2>
            <div className="overflow-x-auto max-h-[540px] overflow-y-auto rounded-xl border border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-900 sticky top-0 text-[10px] uppercase text-slate-400">
                  <tr>
                    <th className="py-2.5 px-3">Season</th>
                    <th className="py-2.5 px-3">Change</th>
                    <th className="py-2.5 px-3">Player</th>
                    <th className="py-2.5 px-3">Team</th>
                    <th className="py-2.5 px-3">Details</th>
                    <th className="py-2.5 px-3 text-right">Fee</th>
                    <th className="py-2.5 px-3">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {squadChanges.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-900/60">
                      <td className="py-2 px-3 font-bold text-slate-300 tabular-nums">{c.seasonId.slice(4)}</td>
                      <td className="py-2 px-3">
                        <span
                          className={cn(
                            "rounded px-1.5 py-0.5 text-[10px] font-bold uppercase",
                            c.changeType === "TRADE"
                              ? "bg-amber-500/15 text-amber-300"
                              : c.changeType === "REPLACEMENT"
                              ? "bg-cyan-500/15 text-cyan-300"
                              : "bg-rose-500/15 text-rose-300"
                          )}
                        >
                          {c.changeType}
                        </span>
                      </td>
                      <td className="py-2 px-3 font-semibold text-white">{c.playerName}</td>
                      <td className="py-2 px-3 font-bold text-slate-200">
                        {c.changeType === "TRADE" ? `${c.fromTeamCode || "?"} → ${c.toTeamCode}` : c.teamCode}
                      </td>
                      <td className="py-2 px-3 text-slate-400">
                        {c.replacedPlayerName ? `Replaced ${c.replacedPlayerName}` : ""}
                        {c.reason ? (c.replacedPlayerName ? ` • ${c.reason}` : c.reason) : "—"}
                      </td>
                      <td className="py-2 px-3 text-right font-bold text-amber-300 tabular-nums">
                        {c.price ? formatINR(c.price) : "—"}
                      </td>
                      <td className="py-2 px-3 text-slate-400 whitespace-nowrap">{c.date || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* VIEW 3: SEASON VERIFICATION REPORTS */}
        {view === "verification" && (
          <section className="grid md:grid-cols-2 gap-4">
            {allReports.map((rep) => (
              <div key={rep.seasonId} className="stadium-panel rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-black text-white flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5 text-emerald-400" />
                    {rep.title}
                  </h2>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
                    <CheckCircle2 className="w-3 h-3" />
                    {rep.duplicateIdentitiesCount} Dupes
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div className="rounded-lg bg-slate-950/70 p-2 border border-slate-800">
                    <div className="text-[10px] text-slate-400">Official Squad</div>
                    <div className="font-black text-white tabular-nums">{rep.totalOfficialSquadPlayers}</div>
                  </div>
                  <div className="rounded-lg bg-slate-950/70 p-2 border border-slate-800">
                    <div className="text-[10px] text-slate-400">Retained / Draft</div>
                    <div className="font-black text-sky-300 tabular-nums">
                      {rep.countsByCategory.RETAINED + rep.countsByCategory.DRAFTED}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-950/70 p-2 border border-slate-800">
                    <div className="text-[10px] text-slate-400">Auction Buys</div>
                    <div className="font-black text-emerald-300 tabular-nums">
                      {rep.countsByCategory.AUCTION_PURCHASE}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-950/70 p-2 border border-slate-800">
                    <div className="text-[10px] text-slate-400">Traded</div>
                    <div className="font-black text-amber-300 tabular-nums">{rep.countsByCategory.TRADED}</div>
                  </div>
                  <div className="rounded-lg bg-slate-950/70 p-2 border border-slate-800">
                    <div className="text-[10px] text-slate-400">Replacements</div>
                    <div className="font-black text-cyan-300 tabular-nums">
                      {rep.countsByCategory.REPLACEMENT_SIGNING}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-950/70 p-2 border border-slate-800">
                    <div className="text-[10px] text-slate-400">Verified Photos</div>
                    <div className="font-black text-purple-300 tabular-nums">{rep.verifiedPortraitsCount}</div>
                  </div>
                </div>

                <div className="text-[11px] text-slate-400 space-y-1">
                  <div className="font-bold text-slate-300">Honest Missing Fields Disclosure:</div>
                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(rep.missingFieldBreakdown).map(([k, v]) => (
                      <span
                        key={k}
                        className="rounded bg-slate-900 border border-slate-700 px-2 py-0.5 text-[10px] text-slate-300 tabular-nums"
                      >
                        {k}: {v}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="text-[11px] space-y-1 pt-2 border-t border-slate-800">
                  <div className="font-bold text-slate-300">Verified Sources ({rep.lastVerified}):</div>
                  {rep.sources.map((src) => (
                    <a
                      key={src.id}
                      href={src.url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-1 text-sky-300 hover:underline truncate"
                    >
                      <Sparkles className="w-3 h-3 shrink-0" />
                      <span className="truncate">{src.name}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  ))}
                </div>
              </div>
            ))}
          </section>
        )}
      </main>
    </div>
  );
}
