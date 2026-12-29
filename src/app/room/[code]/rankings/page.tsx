"use client";

import { use, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertCircle,
  ArrowLeft,
  Award,
  Check,
  Database,
  Download,
  ExternalLink,
  GitCompare,
  Printer,
  RotateCcw,
  Save,
  Share2,
  SlidersHorizontal,
  Trash2,
  TrendingDown,
  TrendingUp,
  Trophy,
} from "lucide-react";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { TeamCrest } from "@/components/TeamCrest";
import { cn, formatINR, getCountryFlag } from "@/lib/format";
import {
  DEFAULT_SELECTED_METRICS,
  MODE_LABELS,
  PREDEFINED_PROFILES,
  normalizeWeightsTo100,
} from "@/lib/stats/engine";
import type {
  AdvancedTeamEvaluation,
  CategoryWinners,
  CategoryWeights,
  ComparisonProfile,
  FormatSourceMeta,
  HeadToHeadComparison,
  SelectedMetrics,
  StatsFormat,
} from "@/lib/stats/types";
import type { AuctionRules, Player } from "@/lib/types";

type AnalyticsTab = "leaderboard" | "h2h" | "custom" | "sources";

const SAVED_PROFILES_KEY = "aa_custom_ranking_profiles_v1";

export default function RankingsPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const upper = code.toUpperCase();

  const [tab, setTab] = useState<AnalyticsTab>("leaderboard");
  const [rankings, setRankings] = useState<AdvancedTeamEvaluation[]>([]);
  const [categoryWinners, setCategoryWinners] = useState<CategoryWinners | null>(null);
  const [rules, setRules] = useState<AuctionRules | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [sources, setSources] = useState<FormatSourceMeta[]>([]);
  const [headToHead, setHeadToHead] = useState<HeadToHeadComparison | null>(null);
  const [activeProfile, setActiveProfile] = useState<ComparisonProfile>(PREDEFINED_PROFILES[0]);
  const [customProfiles, setCustomProfiles] = useState<ComparisonProfile[]>([]);
  const [newProfileName, setNewProfileName] = useState("");
  const [selectedTeamId, setSelectedTeamId] = useState<string>("");
  const [h2hIds, setH2hIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [recomputing, setRecomputing] = useState(false);
  const [copied, setCopied] = useState(false);

  const playersById = useMemo(() => {
    const map = new Map<string, Player>();
    for (const p of players) map.set(p.id, p);
    return map;
  }, [players]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(SAVED_PROFILES_KEY);
      if (saved) setCustomProfiles(JSON.parse(saved));
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    fetch(`/api/rooms/${upper}/rankings`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (d.ok) {
          setRankings(d.advancedRankings || []);
          setCategoryWinners(d.categoryWinners || null);
          setRules(d.rules || null);
          setPlayers(d.players || []);
          setSources(d.sources || []);
          setHeadToHead(d.headToHead || null);
          if (d.advancedRankings?.length >= 2) {
            setSelectedTeamId(d.advancedRankings[0].teamId);
            setH2hIds([d.advancedRankings[0].teamId, d.advancedRankings[1].teamId]);
          }
        }
      })
      .finally(() => setLoading(false));
  }, [upper]);

  const recompute = useCallback(
    async (profile: ComparisonProfile, compareIds?: string[]) => {
      setRecomputing(true);
      try {
        const res = await fetch(`/api/rooms/${upper}/rankings`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            profile,
            headToHeadTeamIds: compareIds || h2hIds,
          }),
        });
        const d = await res.json();
        if (d.ok) {
          setRankings(d.advancedRankings || []);
          setCategoryWinners(d.categoryWinners || null);
          setHeadToHead(d.headToHead || null);
        }
      } finally {
        setRecomputing(false);
      }
    },
    [upper, h2hIds]
  );

  const applyProfile = (profile: ComparisonProfile) => {
    const clone: ComparisonProfile = JSON.parse(JSON.stringify(profile));
    setActiveProfile(clone);
    recompute(clone);
  };

  const weightSum = useMemo(() => {
    return (
      Math.round(
        Object.values(activeProfile.weights).reduce((a, b) => a + b, 0) * 10
      ) / 10
    );
  }, [activeProfile.weights]);

  const updateWeight = (key: keyof CategoryWeights, value: number) => {
    const next: ComparisonProfile = {
      ...activeProfile,
      id: "custom-active",
      name: "Custom User Ranking",
      isCustom: true,
      weights: {
        ...activeProfile.weights,
        [key]: Math.max(0, Math.min(100, value)),
      },
    };
    setActiveProfile(next);
  };

  const applyCustomWeights = () => {
    const normalized = normalizeWeightsTo100(activeProfile.weights);
    const next = { ...activeProfile, weights: normalized };
    setActiveProfile(next);
    recompute(next);
  };

  const toggleMetric = (key: keyof SelectedMetrics) => {
    const next: ComparisonProfile = {
      ...activeProfile,
      metrics: {
        ...activeProfile.metrics,
        [key]: !activeProfile.metrics[key],
      },
    };
    setActiveProfile(next);
    recompute(next);
  };

  const saveCustomProfile = () => {
    const name = newProfileName.trim();
    if (!name) return;
    const normalized = normalizeWeightsTo100(activeProfile.weights);
    const profile: ComparisonProfile = {
      ...activeProfile,
      id: `user-${Date.now()}`,
      name,
      description: `Custom profile saved ${new Date().toLocaleDateString()}`,
      weights: normalized,
      isCustom: true,
    };
    const next = [...customProfiles, profile];
    setCustomProfiles(next);
    setNewProfileName("");
    setActiveProfile(profile);
    try {
      localStorage.setItem(SAVED_PROFILES_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    recompute(profile);
  };

  const deleteCustomProfile = (id: string) => {
    const next = customProfiles.filter((p) => p.id !== id);
    setCustomProfiles(next);
    try {
      localStorage.setItem(SAVED_PROFILES_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const toggleH2HTeam = (teamId: string) => {
    setH2hIds((prev) => {
      let next: string[];
      if (prev.includes(teamId)) {
        if (prev.length <= 2) return prev;
        next = prev.filter((id) => id !== teamId);
      } else {
        next = prev.length >= 4 ? [...prev.slice(1), teamId] : [...prev, teamId];
      }
      recompute(activeProfile, next);
      return next;
    });
  };

  const selectedTeam = useMemo(
    () => rankings.find((t) => t.teamId === selectedTeamId) || rankings[0] || null,
    [rankings, selectedTeamId]
  );

  const radarData = useMemo(() => {
    if (!selectedTeam || rankings.length === 0) return [];
    const keys = [
      "openingBatting",
      "finishing",
      "allRounderDepth",
      "paceBowling",
      "spinBowling",
      "deathBowling",
      "budgetEfficiency",
    ];
    return keys.map((k) => {
      const dep = selectedTeam.departments.find((d) => d.key === k);
      const leagueAvg =
        rankings.reduce(
          (s, r) => s + (r.departments.find((d) => d.key === k)?.score || 0),
          0
        ) / rankings.length;
      return {
        dept: dep?.label.replace(" Bowling", "").replace(" Batting", "").replace(" Ability", "") || k,
        team: dep?.score || 0,
        league: Math.round(leagueAvg),
      };
    });
  }, [selectedTeam, rankings]);

  const shareSummary = async () => {
    const lines = [
      `🏆 Auction Arena Rankings — Room ${upper}`,
      `Profile: ${activeProfile.name} (Hypothetical statistical comparison)`,
      ...rankings
        .slice(0, 5)
        .map((r) => `#${r.rank} ${r.teamCode} (${r.teamName}) — ${r.overallScore}/100`),
    ].join("\n");
    try {
      await navigator.clipboard.writeText(lines);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const h2hChartData = useMemo(() => {
    if (!headToHead) return [];
    return headToHead.categories.map((c) => {
      const row: Record<string, string | number> = { category: c.label };
      for (const tid of headToHead.teamIds) {
        const t = rankings.find((r) => r.teamId === tid);
        row[t?.teamCode || tid] = c.values[tid] ?? 0;
      }
      return row;
    });
  }, [headToHead, rankings]);

  if (loading) {
    return (
      <div className="min-h-dvh flex items-center justify-center text-slate-300 text-sm">
        Running statistical evaluation engine across all participating franchises…
      </div>
    );
  }

  return (
    <div className="min-h-dvh broadcast-grid pb-16">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-[#060b18]/92 backdrop-blur-md no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <Link
              href={`/room/${upper}/auction`}
              className="rounded-lg p-2 bg-slate-800 hover:bg-slate-700 text-slate-200"
              aria-label="Back to auction room"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div>
              <h1 className="font-black text-white text-base sm:text-lg flex items-center gap-2">
                <Trophy className="w-5 h-5 text-amber-400" />
                <span>Advanced Team Analysis & Rankings</span>
              </h1>
              <div className="text-[11px] text-slate-400">
                Room <span className="font-mono text-amber-300">{upper}</span> • Profile:{" "}
                <strong className="text-white">{activeProfile.name}</strong>
                {recomputing && <span className="text-sky-300 ml-2">Updating…</span>}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 text-slate-950 font-bold px-3 py-1.5 text-xs cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Export PDF</span>
            </button>
            <button
              type="button"
              onClick={shareSummary}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Share2 className="w-3.5 h-3.5 text-amber-300" />}
              <span>{copied ? "Copied" : "Share"}</span>
            </button>
            <a
              href={`/api/rooms/${upper}/export?type=squads`}
              className="inline-flex items-center gap-1 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2.5 py-1.5 text-xs font-semibold text-slate-200"
            >
              <Download className="w-3.5 h-3.5 text-sky-400" />
              <span>Squads CSV</span>
            </a>
            <a
              href={`/api/rooms/${upper}/export?type=results`}
              className="inline-flex items-center gap-1 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2.5 py-1.5 text-xs font-semibold text-slate-200"
            >
              <Download className="w-3.5 h-3.5 text-emerald-400" />
              <span className="hidden sm:inline">Results CSV</span>
            </a>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-5 space-y-5">
        {/* Hypothetical Statistical Comparison Disclaimer */}
        <div className="rounded-2xl bg-sky-500/10 border border-sky-500/25 px-4 py-2.5 text-xs text-sky-200 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" />
          <div>
            <strong>Hypothetical Statistical Comparison:</strong> The same franchise can rank
            differently across profiles (e.g., Test Era vs Best IPL Team vs Recent Form). Scores
            apply Empirical Bayes sample-size shrinkage, role-aware normalization, and exclude
            budget from squad balance to prevent double-counting.
            {rules?.dataCutoffYear && (
              <span className="ml-1.5 inline-block rounded bg-emerald-500/20 border border-emerald-500/30 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                Historical Cutoff: {rules.dataCutoffYear} (no future stats)
              </span>
            )}
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-1.5 stadium-panel rounded-2xl p-2 no-print" role="tablist">
          {[
            { key: "leaderboard", label: "Leaderboard & Analysis", icon: Trophy },
            { key: "h2h", label: "Head-to-Head", icon: GitCompare },
            { key: "custom", label: "Custom Weights & Metrics", icon: SlidersHorizontal },
            { key: "sources", label: "Sources & Format Data", icon: Database },
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                role="tab"
                aria-selected={active}
                type="button"
                onClick={() => setTab(t.key as AnalyticsTab)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-all cursor-pointer",
                  active
                    ? "bg-amber-400 text-slate-950"
                    : "text-slate-300 hover:text-white hover:bg-slate-800/70"
                )}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Profile Selector Strip (visible on Leaderboard & H2H) */}
        {(tab === "leaderboard" || tab === "h2h") && (
          <section className="flex flex-wrap gap-2 no-print">
            {[...PREDEFINED_PROFILES, ...customProfiles].map((p) => {
              const active = activeProfile.id === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyProfile(p)}
                  title={p.description}
                  className={cn(
                    "rounded-xl border px-3 py-2 text-xs font-bold transition-all cursor-pointer",
                    active
                      ? "bg-amber-400/20 border-amber-400 text-amber-200"
                      : p.isHypothetical
                      ? "bg-violet-500/10 border-violet-500/30 text-violet-200 hover:border-violet-400"
                      : "bg-slate-900/70 border-slate-800 text-slate-300 hover:border-slate-600"
                  )}
                >
                  {p.name}
                </button>
              );
            })}
          </section>
        )}

        {/* TAB 1: LEADERBOARD & EXPLAINABLE TEAM ANALYSIS */}
        {tab === "leaderboard" && (
          <div className="space-y-6">
            {/* Winner Spotlight Hero */}
            {rankings.length > 0 && rankings[0].squadSize > 0 && (
              <section className="stadium-panel-gold rounded-3xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <TeamCrest
                    code={rankings[0].teamCode}
                    primaryColor={rankings[0].primaryColor}
                    accentColor={rankings[0].accentColor}
                    size="xl"
                  />
                  <div>
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.2em] text-amber-300">
                      <Trophy className="w-3.5 h-3.5" />
                      <span>
                        {rankings[0].isTiedRank ? "Co-Champion (Tied #1)" : "Projected Auction Winner"}
                      </span>
                    </div>
                    <h2 className="text-2xl sm:text-3xl font-black text-white">
                      {rankings[0].teamName}
                      {rankings[0].controlMode && (
                        <span className="ml-2 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-slate-800 border border-slate-600 text-slate-300 align-middle">
                          {rankings[0].controlMode}
                        </span>
                      )}
                    </h2>
                    <p className="text-xs text-slate-300 mt-0.5 max-w-xl">
                      {rankings[0].explanation.scoreSummary}
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] uppercase text-slate-400 font-bold">Score</div>
                  <div className="text-4xl font-black text-amber-300 tabular-nums">
                    {rankings[0].overallScore}
                    <span className="text-base text-slate-500">/100</span>
                  </div>
                  <div className="text-[11px] text-slate-400 tabular-nums">
                    {rankings[0].squadSize} {rankings[0].squadSize === 1 ? "player" : "players"} • {formatINR(rankings[0].remainingPurse)} left
                  </div>
                </div>
              </section>
            )}

            {/* Category-Wise Winners Grid */}
            {categoryWinners && categoryWinners.bestBatting && (
              <section className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {[
                  categoryWinners.bestBatting,
                  categoryWinners.bestBowling,
                  categoryWinners.bestBalanced,
                  categoryWinners.strongestFinishing,
                  categoryWinners.bestBench,
                  categoryWinners.bestValue,
                  categoryWinners.mostExpensive,
                  categoryWinners.biggestBargain,
                ]
                  .filter((x): x is NonNullable<typeof x> => Boolean(x))
                  .map((w) => (
                    <button
                      key={w.key}
                      type="button"
                      onClick={() => setSelectedTeamId(w.teamId)}
                      className="stadium-panel rounded-2xl p-3 text-left hover:border-amber-400/50 transition-colors cursor-pointer"
                    >
                      <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                        {w.label}
                      </div>
                      <div className="flex items-center gap-2 mt-1.5">
                        <TeamCrest
                          code={w.teamCode}
                          primaryColor={w.primaryColor}
                          accentColor={w.accentColor}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">
                            {w.playerName || w.teamName}
                          </div>
                          <div className="text-[10px] text-slate-400 tabular-nums truncate">
                            {w.teamCode} • {w.valueLabel}
                          </div>
                        </div>
                      </div>
                    </button>
                  ))}
              </section>
            )}

            <section className="grid lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-6 stadium-panel rounded-2xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
                  <h2 className="text-xs font-bold uppercase tracking-[0.18em] text-amber-300">
                    Dynamic 100-Point Leaderboard
                  </h2>
                  <span className="text-[11px] text-slate-400">{activeProfile.name}</span>
                </div>
                <div tabIndex={0} role="region" aria-label="Dynamic team rankings" className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-900 text-slate-400 uppercase tracking-wider text-[10px]">
                      <tr>
                        <th className="py-2.5 px-3">Rank</th>
                        <th className="py-2.5 px-3">Franchise</th>
                        <th className="py-2.5 px-3 text-right">Squad</th>
                        <th className="py-2.5 px-3 text-right">Score</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80">
                      {rankings.map((r) => (
                        <tr
                          key={r.teamId}
                          onClick={() => setSelectedTeamId(r.teamId)}
                          className={cn(
                            "cursor-pointer transition-colors",
                            selectedTeam?.teamId === r.teamId
                              ? "bg-amber-400/15"
                              : "hover:bg-slate-800/50"
                          )}
                        >
                          <td className="py-2.5 px-3 font-black tabular-nums">
                            <span
                              className={cn(
                                "inline-flex items-center justify-center w-6 h-6 rounded-full text-[11px]",
                                r.rank === 1
                                  ? "bg-amber-400 text-slate-950"
                                  : r.rank === 2
                                  ? "bg-slate-300 text-slate-950"
                                  : r.rank === 3
                                  ? "bg-orange-400 text-slate-950"
                                  : "bg-slate-800 text-slate-300"
                              )}
                            >
                              {r.rank}
                            </span>
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="flex items-center gap-2.5">
                              <TeamCrest
                                code={r.teamCode}
                                primaryColor={r.primaryColor}
                                accentColor={r.accentColor}
                                size="sm"
                              />
                              <div>
                                <div className="font-bold text-white print-text-dark flex items-center gap-1.5">
                                  <span>{r.teamName}</span>
                                  {r.controlMode && (
                                    <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                                      {r.controlMode}
                                    </span>
                                  )}
                                  {r.isTiedRank && (
                                    <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-300">
                                      TIED
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] text-slate-400">
                                  Best: {r.strongestDepartment?.label || "—"}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right text-slate-300 tabular-nums">
                            {r.squadSize} ({formatINR(r.spentPurse)})
                          </td>
                          <td className="py-2.5 px-3 text-right font-black text-amber-300 text-sm tabular-nums">
                            {r.overallScore}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="lg:col-span-6 stadium-panel rounded-2xl p-4 space-y-2">
                <h2 className="text-xs font-bold uppercase tracking-[0.18em] text-slate-400">
                  Team Score Comparison ({activeProfile.name})
                </h2>
                <div className="h-[350px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={rankings} margin={{ top: 10, right: 12, left: -12, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                      <XAxis dataKey="teamCode" stroke="#94a3b8" fontSize={11} />
                      <YAxis domain={[0, 100]} stroke="#94a3b8" fontSize={11} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#0b1326",
                          border: "1px solid rgba(245,185,66,0.4)",
                          borderRadius: "12px",
                          fontSize: "12px",
                        }}
                      />
                      <Bar dataKey="overallScore" radius={[8, 8, 0, 0]}>
                        {rankings.map((entry) => (
                          <Cell key={entry.teamId} fill={entry.primaryColor} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </section>

            {/* Explainable Deep Dive */}
            {selectedTeam && (
              <section className="stadium-panel-gold rounded-3xl p-6 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
                  <div className="flex items-center gap-4">
                    <TeamCrest
                      code={selectedTeam.teamCode}
                      primaryColor={selectedTeam.primaryColor}
                      accentColor={selectedTeam.accentColor}
                      size="xl"
                    />
                    <div>
                      <div className="text-xs font-bold uppercase tracking-[0.2em] text-amber-300">
                        Rank #{selectedTeam.rank} Evidence-Based Report
                      </div>
                      <h2 className="text-2xl sm:text-3xl font-black text-white print-text-dark">
                        {selectedTeam.teamName}
                      </h2>
                      <p className="text-xs text-slate-300 mt-1 max-w-2xl">
                        {selectedTeam.explanation.scoreSummary}{" "}
                        {selectedTeam.explanation.rankComparison}
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs uppercase text-slate-400 font-bold">Weighted Score</div>
                    <div className="text-4xl font-black text-amber-300 tabular-nums">
                      {selectedTeam.overallScore}
                      <span className="text-lg text-slate-500">/100</span>
                    </div>
                  </div>
                </div>

                {/* Active Weighted Mode Contributions */}
                <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {selectedTeam.modeScores
                    .filter((m) => m.weight > 0)
                    .map((m) => (
                      <div
                        key={m.key}
                        className="rounded-xl bg-slate-950/80 border border-slate-800 p-3 space-y-1"
                      >
                        <div className="flex justify-between text-[11px] font-bold">
                          <span className="text-slate-300">{m.label}</span>
                          <span className="text-amber-300">{m.weight}% wt</span>
                        </div>
                        <div className="flex items-baseline justify-between">
                          <span className="text-lg font-black text-white tabular-nums">
                            {m.available ? m.rawScore : "N/A — Excluded"}
                          </span>
                          <span className="text-[11px] text-emerald-300 tabular-nums">
                            +{m.contribution} pts
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-500">
                          Data coverage: {m.coveragePct}% of squad
                        </div>
                      </div>
                    ))}
                </div>

                {/* Awards */}
                <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {[
                    {
                      icon: Award,
                      color: "text-amber-300",
                      title: "Top Contributor",
                      val: selectedTeam.bestPurchase
                        ? `${selectedTeam.bestPurchase.playerName} (${formatINR(selectedTeam.bestPurchase.price)})`
                        : "—",
                    },
                    {
                      icon: TrendingUp,
                      color: "text-emerald-300",
                      title: "Best Value",
                      val: selectedTeam.bestValue
                        ? `${selectedTeam.bestValue.playerName} (${selectedTeam.bestValue.valueRatio}× value)`
                        : "—",
                    },
                    {
                      icon: Trophy,
                      color: "text-sky-300",
                      title: "Most Expensive",
                      val: selectedTeam.mostExpensive
                        ? `${selectedTeam.mostExpensive.playerName} (${formatINR(selectedTeam.mostExpensive.price)})`
                        : "—",
                    },
                    {
                      icon: TrendingDown,
                      color: "text-rose-300",
                      title: "Biggest Overpay",
                      val: selectedTeam.biggestOverpay
                        ? `${selectedTeam.biggestOverpay.playerName} (+${formatINR(selectedTeam.biggestOverpay.overpayAmount)})`
                        : "None detected",
                    },
                  ].map((a) => (
                    <div key={a.title} className="rounded-xl bg-slate-950/75 border border-slate-800 p-3">
                      <div className={cn("text-[10px] font-bold uppercase flex items-center gap-1.5", a.color)}>
                        <a.icon className="w-3.5 h-3.5" />
                        {a.title}
                      </div>
                      <div className="text-xs font-bold text-white mt-1 truncate">{a.val}</div>
                    </div>
                  ))}
                </div>

                {/* Radar + 13 Departments */}
                <div className="grid lg:grid-cols-12 gap-5">
                  <div className="lg:col-span-5 rounded-2xl bg-slate-950/60 border border-slate-800 p-4">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                      Department Radar vs League Average
                    </h3>
                    <div className="h-[260px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <RadarChart data={radarData}>
                          <PolarGrid stroke="rgba(148,163,184,0.2)" />
                          <PolarAngleAxis dataKey="dept" tick={{ fill: "#cbd5e1", fontSize: 10 }} />
                          <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
                          <Radar name={selectedTeam.teamCode} dataKey="team" stroke="#f5b942" fill="#f5b942" fillOpacity={0.35} />
                          <Radar name="League Avg" dataKey="league" stroke="#38bdf8" fill="#38bdf8" fillOpacity={0.12} />
                          <Tooltip />
                        </RadarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                  <div className="lg:col-span-7 grid sm:grid-cols-2 gap-2 content-start">
                    {selectedTeam.departments.map((d) => (
                      <div key={d.key} className="rounded-xl bg-slate-950/70 border border-slate-800 px-3 py-2 space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="text-slate-300 font-medium">{d.label}</span>
                          <span className="font-bold text-white tabular-nums">{d.score}/100</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className={cn(
                              "h-full rounded-full",
                              d.score >= 82 ? "bg-emerald-400" : d.score >= 65 ? "bg-amber-400" : "bg-rose-400"
                            )}
                            style={{ width: `${d.score}%` }}
                          />
                        </div>
                        <div className="text-[10px] text-slate-500">{d.basis}</div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Top Contributors Evidence + Strengths / Improvements */}
                <div className="grid md:grid-cols-3 gap-4">
                  <div className="rounded-2xl bg-slate-950/70 border border-slate-800 p-4 space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300">
                      Key Statistical Contributors
                    </h3>
                    {selectedTeam.topContributors.length === 0 ? (
                      <p className="text-xs text-slate-500">No players bought yet.</p>
                    ) : (
                      selectedTeam.topContributors.map((c) => (
                        <div key={c.playerId} className="text-xs border-b border-slate-800/80 pb-2 last:border-0">
                          <div className="font-bold text-white">
                            {c.playerName} <span className="text-amber-300 tabular-nums">({c.score})</span>
                          </div>
                          <div className="text-[10px] text-slate-400">{c.evidence}</div>
                        </div>
                      ))
                    )}
                  </div>
                  <div className="rounded-2xl bg-slate-950/70 border border-slate-800 p-4 space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                      Verified Strengths & Weaknesses
                    </h3>
                    <ul className="space-y-1 text-xs text-emerald-200">
                      {selectedTeam.explanation.strengthNotes.map((s) => (
                        <li key={s}>+ {s}</li>
                      ))}
                    </ul>
                    <ul className="space-y-1 text-xs text-rose-200 pt-2 border-t border-slate-800">
                      {selectedTeam.explanation.weaknessNotes.map((w) => (
                        <li key={w}>− {w}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded-2xl bg-slate-950/70 border border-slate-800 p-4 space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-sky-300">
                      How This Squad Could Improve
                    </h3>
                    <ul className="space-y-1.5 text-xs text-slate-300">
                      {selectedTeam.explanation.improvementAdvice.map((a) => (
                        <li key={a}>• {a}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* Recommended Batting Order, Bowling Combo, Impact Player & Questionable Purchases */}
                <div className="grid lg:grid-cols-12 gap-4">
                  <div className="lg:col-span-5 rounded-2xl bg-slate-950/70 border border-slate-800 p-4 space-y-2.5">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                      Recommended Batting Order ({selectedTeam.recommendedBattingOrder?.length || 0})
                    </h3>
                    {(selectedTeam.recommendedBattingOrder || []).length === 0 ? (
                      <p className="text-xs text-slate-500">No players purchased yet.</p>
                    ) : (
                      <ol className="space-y-1 text-xs">
                        {selectedTeam.recommendedBattingOrder.map((entry) => (
                          <li
                            key={entry.playerId}
                            className="flex items-center justify-between gap-2 rounded-lg bg-slate-900/60 px-2.5 py-1.5"
                          >
                            <span className="truncate text-white font-semibold">
                              <span className="font-mono text-[10px] text-slate-500 mr-1.5">
                                #{entry.position}
                              </span>
                              {entry.playerName} {entry.isOverseas && "✈️"}
                            </span>
                            <span className="text-[10px] font-bold text-amber-300 shrink-0">
                              {entry.roleTag}
                            </span>
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>

                  <div className="lg:col-span-7 space-y-4">
                    <div className="rounded-2xl bg-slate-950/70 border border-slate-800 p-4 space-y-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-sky-300">
                        Bowling Combination
                      </h3>
                      <p className="text-xs font-bold text-white">
                        {selectedTeam.bowlingCombination?.summary || "No bowling options."}
                      </p>
                      <div className="grid sm:grid-cols-2 gap-2 text-[11px] text-slate-300">
                        <div className="rounded-lg bg-slate-900/60 px-2.5 py-2">
                          <div className="text-[10px] uppercase text-slate-400 font-bold">Powerplay Options</div>
                          <div>
                            {selectedTeam.bowlingCombination?.powerplayOptions?.length
                              ? selectedTeam.bowlingCombination.powerplayOptions.join(", ")
                              : "None identified"}
                          </div>
                        </div>
                        <div className="rounded-lg bg-slate-900/60 px-2.5 py-2">
                          <div className="text-[10px] uppercase text-slate-400 font-bold">Death Specialists</div>
                          <div>
                            {selectedTeam.bowlingCombination?.deathOptions?.length
                              ? selectedTeam.bowlingCombination.deathOptions.join(", ")
                              : "No specialist death bowlers"}
                          </div>
                        </div>
                      </div>
                    </div>

                    {selectedTeam.suggestedImpactPlayer && (
                      <div className="rounded-2xl bg-violet-500/10 border border-violet-500/30 p-4 space-y-1">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-violet-300">
                          Suggested Impact Player / 12th Man
                        </div>
                        <div className="text-sm font-black text-white">
                          {selectedTeam.suggestedImpactPlayer.playerName}{" "}
                          <span className="text-xs font-semibold text-violet-200">
                            ({selectedTeam.suggestedImpactPlayer.primaryRole})
                          </span>
                        </div>
                        <p className="text-xs text-slate-300">
                          {selectedTeam.suggestedImpactPlayer.reason}
                        </p>
                      </div>
                    )}

                    <div className="rounded-2xl bg-slate-950/70 border border-slate-800 p-4 space-y-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-rose-300">
                        Questionable / Overpaid Purchases
                      </h3>
                      {(selectedTeam.questionablePurchases || []).length === 0 ? (
                        <p className="text-xs text-emerald-300">
                          No significant overpays detected (&gt;15% above est. fair value).
                        </p>
                      ) : (
                        <ul className="space-y-1.5 text-xs">
                          {selectedTeam.questionablePurchases.map((qp) => (
                            <li key={qp.playerId} className="rounded-lg bg-rose-500/10 border border-rose-500/20 px-3 py-2">
                              <div className="font-bold text-rose-200">{qp.playerName}</div>
                              <div className="text-[11px] text-slate-300">{qp.reason}</div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                </div>

                {/* Recommended Playing XI */}
                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                    Recommended Playing XI ({selectedTeam.playingXIIds.length}) —{" "}
                    {rules?.overseasLimitEnabled
                      ? `Respects max ${rules.maxOverseasInXI} overseas`
                      : "Unlimited overseas"}
                  </h3>
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {selectedTeam.playingXIIds.map((pid, idx) => {
                      const p = playersById.get(pid);
                      if (!p) return null;
                      return (
                        <div
                          key={pid}
                          className="rounded-xl bg-slate-950/75 border border-slate-800 px-3 py-2 flex items-center gap-2.5 text-xs"
                        >
                          <span className="font-mono text-[10px] text-slate-500 w-4">{idx + 1}.</span>
                          <PlayerAvatar player={p} size="sm" />
                          <div className="min-w-0">
                            <div className="font-bold text-white truncate">
                              {p.fullName} {!p.isIndian && "✈️"}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              {getCountryFlag(p.country)} {p.primaryRole} • OVR {p.overallRating}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>
            )}
          </div>
        )}

        {/* TAB 2: HEAD-TO-HEAD COMPARISON */}
        {tab === "h2h" && (
          <section className="space-y-5">
            <div className="stadium-panel rounded-2xl p-4 space-y-3">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Select 2 to 4 Franchises to Compare Side-by-Side
              </div>
              <div className="flex flex-wrap gap-2">
                {rankings.map((r) => {
                  const chosen = h2hIds.includes(r.teamId);
                  return (
                    <button
                      key={r.teamId}
                      type="button"
                      onClick={() => toggleH2HTeam(r.teamId)}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold cursor-pointer",
                        chosen
                          ? "bg-amber-400/20 border-amber-400 text-white"
                          : "bg-slate-900 border-slate-800 text-slate-400"
                      )}
                    >
                      <TeamCrest
                        code={r.teamCode}
                        primaryColor={r.primaryColor}
                        accentColor={r.accentColor}
                        size="sm"
                      />
                      <span>{r.teamCode}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {headToHead && (
              <>
                <div className="stadium-panel-gold rounded-2xl p-4 text-sm font-bold text-amber-200">
                  Verdict: {headToHead.verdict}
                </div>

                <div className="grid lg:grid-cols-12 gap-5">
                  <div className="lg:col-span-6 stadium-panel rounded-2xl p-4">
                    <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">
                      Head-to-Head Category Chart
                    </h2>
                    <div className="h-[340px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={h2hChartData} margin={{ top: 5, right: 12, left: -12, bottom: 25 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                          <XAxis dataKey="category" stroke="#94a3b8" fontSize={9} angle={-18} textAnchor="end" />
                          <YAxis domain={[0, 100]} stroke="#94a3b8" fontSize={10} />
                          <Tooltip contentStyle={{ backgroundColor: "#0b1326", borderRadius: "10px", fontSize: "11px" }} />
                          <Legend />
                          {headToHead.teamIds.map((tid, idx) => {
                            const t = rankings.find((r) => r.teamId === tid);
                            const palette = ["#f5b942", "#38bdf8", "#10b981", "#f43f5e"];
                            return (
                              <Bar key={tid} dataKey={t?.teamCode || tid} fill={palette[idx % palette.length]} radius={[4, 4, 0, 0]} />
                            );
                          })}
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div className="lg:col-span-6 stadium-panel rounded-2xl overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-900 text-slate-400 uppercase text-[10px]">
                        <tr>
                          <th className="py-2.5 px-3">Category</th>
                          {headToHead.teamIds.map((tid) => {
                            const t = rankings.find((r) => r.teamId === tid);
                            return (
                              <th key={tid} className="py-2.5 px-3 text-right">
                                {t?.teamCode}
                              </th>
                            );
                          })}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/80">
                        {headToHead.categories.map((cat) => (
                          <tr key={cat.key}>
                            <td className="py-2.5 px-3 font-semibold text-slate-200">{cat.label}</td>
                            {headToHead.teamIds.map((tid) => {
                              const isLeader = cat.leaderTeamId === tid;
                              return (
                                <td
                                  key={tid}
                                  className={cn(
                                    "py-2.5 px-3 text-right tabular-nums",
                                    isLeader ? "font-black text-emerald-300" : "text-slate-400"
                                  )}
                                >
                                  {cat.values[tid] ?? 0}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </section>
        )}

        {/* TAB 3: CUSTOM WEIGHTS, INDIVIDUAL METRICS & SAVE PROFILES */}
        {tab === "custom" && (
          <section className="grid lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-7 stadium-panel rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-white">Evaluation Category Weights</h2>
                  <p className="text-xs text-slate-400">
                    Sum must equal 100%. Click &ldquo;Normalize &amp; Recalculate&rdquo; to apply cleanly.
                  </p>
                </div>
                <span
                  className={cn(
                    "rounded-full px-3 py-1 text-xs font-black tabular-nums border",
                    Math.abs(weightSum - 100) < 0.2
                      ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                      : "bg-amber-500/15 border-amber-500/40 text-amber-300"
                  )}
                >
                  Total: {weightSum}%
                </span>
              </div>

              <div className="space-y-3">
                {(Object.keys(activeProfile.weights) as Array<keyof CategoryWeights>).map((key) => (
                  <div key={key} className="grid grid-cols-12 items-center gap-3">
                    <label className="col-span-4 text-xs font-semibold text-slate-200">
                      {MODE_LABELS[key]}
                    </label>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={activeProfile.weights[key]}
                      onChange={(e) => updateWeight(key, Number(e.target.value))}
                      className="col-span-6 accent-amber-400"
                    />
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={activeProfile.weights[key]}
                      onChange={(e) => updateWeight(key, Number(e.target.value))}
                      className="col-span-2 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs text-right text-amber-300 tabular-nums"
                    />
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={applyCustomWeights}
                  className="rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black px-4 py-2 text-xs cursor-pointer"
                >
                  Normalize to 100% &amp; Recalculate
                </button>
                <button
                  type="button"
                  onClick={() => applyProfile(PREDEFINED_PROFILES[0])}
                  className="inline-flex items-center gap-1 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold px-3 py-2 text-xs cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset
                </button>
              </div>

              {/* Save Profile */}
              <div className="flex flex-wrap gap-2 pt-3 border-t border-slate-800">
                <input
                  type="text"
                  value={newProfileName}
                  onChange={(e) => setNewProfileName(e.target.value)}
                  placeholder="Profile name (e.g. Death Bowling Focus)"
                  className="flex-1 min-w-[200px] bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={saveCustomProfile}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 text-slate-950 font-bold px-4 py-2 text-xs cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  Save Profile
                </button>
              </div>

              {customProfiles.length > 0 && (
                <div className="space-y-1.5 pt-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Saved Profiles
                  </div>
                  {customProfiles.map((cp) => (
                    <div key={cp.id} className="flex items-center justify-between bg-slate-900/70 rounded-xl px-3 py-2 text-xs">
                      <button type="button" onClick={() => applyProfile(cp)} className="font-bold text-sky-300 cursor-pointer">
                        {cp.name}
                      </button>
                      <button type="button" onClick={() => deleteCustomProfile(cp.id)} className="text-slate-500 hover:text-rose-400 cursor-pointer">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Individual Metric Toggles */}
            <div className="lg:col-span-5 stadium-panel rounded-2xl p-5 space-y-4">
              <h2 className="text-base font-bold text-white">Individual Metric Selection</h2>
              <p className="text-xs text-slate-400">
                Role-aware scoring applies batting metrics to batters, bowling metrics to bowlers,
                and wicketkeeping metrics only to keepers.
              </p>
              <div className="grid grid-cols-2 gap-2">
                {(Object.keys(DEFAULT_SELECTED_METRICS) as Array<keyof SelectedMetrics>).map((k) => (
                  <label
                    key={k}
                    className="flex items-center gap-2 rounded-lg bg-slate-900/70 border border-slate-800 px-2.5 py-2 text-xs text-slate-200 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={activeProfile.metrics[k]}
                      onChange={() => toggleMetric(k)}
                      className="accent-amber-400"
                    />
                    <span className="capitalize">{k.replace(/([A-Z])/g, " $1")}</span>
                  </label>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* TAB 4: STATISTICAL SOURCES & VERIFICATION */}
        {tab === "sources" && (
          <section className="space-y-4">
            <div className="grid md:grid-cols-2 gap-4">
              {sources.map((s) => (
                <div key={s.format} className="stadium-panel rounded-2xl p-5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-bold text-white text-base">{s.label} — {s.competition}</h2>
                    <span className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase bg-amber-400/15 text-amber-300 border border-amber-400/30">
                      {s.verificationStatus.replace("_", " ")}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">{s.notes}</p>
                  <div className="text-[11px] text-slate-300 flex flex-wrap gap-3">
                    <span>Period: <strong>{s.statisticalPeriod}</strong></span>
                    <span>Updated: <strong>{s.lastUpdated}</strong></span>
                  </div>
                  <a
                    href={s.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-sky-300 hover:underline"
                  >
                    <span>{s.providerName}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              ))}
            </div>

            {selectedTeam && (
              <div className="stadium-panel rounded-2xl p-5 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Format Coverage Check — {selectedTeam.teamName}
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {(["ipl", "t20", "t20i", "odi", "test"] as StatsFormat[]).map((fmt) => {
                    const cov = selectedTeam.dataCoverageSummary[fmt];
                    return (
                      <div key={fmt} className="rounded-xl bg-slate-950/70 border border-slate-800 p-3 text-center">
                        <div className="text-[11px] font-bold uppercase text-slate-300">{fmt}</div>
                        <div className="text-base font-black text-white tabular-nums mt-0.5">
                          {cov ? `${cov.availableCount}/${cov.total}` : "0/0"}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {cov?.status === "unavailable" ? "Unavailable" : "Modeled est."}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
