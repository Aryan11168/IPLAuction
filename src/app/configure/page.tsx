"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Gavel,
  Plus,
  Search,
  Settings2,
  ShieldAlert,
  SlidersHorizontal,
  Users,
  Wallet,
} from "lucide-react";
import { TopNav } from "@/components/TopNav";
import { TeamAssignmentStep } from "@/components/TeamAssignmentStep";
import { SmoothNumberInput } from "@/components/SmoothNumberInput";
import { CRORE, FRANCHISES, LAKH, formatINR } from "@/lib/format";
import {
  createBaseRules,
  getActivePlayerPool,
  getSelectedTeamIds,
  validateAuctionRules,
} from "@/lib/auction/rules";
import { getBaseDataset } from "@/lib/data/players";
import { saveToken } from "@/store/useAuctionStore";
import type {
  AIDifficulty,
  AuctionRules,
  GameMode,
  Player,
  PlayerRole,
  PresentationOrder,
} from "@/lib/types";

type SectionKey = "teams" | "budget" | "squad" | "bidding" | "players" | "advanced";

const SECTIONS: Array<{ key: SectionKey; label: string; icon: React.ElementType }> = [
  { key: "teams", label: "Team Assignment", icon: Users },
  { key: "budget", label: "Budget", icon: Wallet },
  { key: "squad", label: "Squad Size", icon: Users },
  { key: "bidding", label: "Bidding", icon: Gavel },
  { key: "players", label: "Player Pool", icon: Search },
  { key: "advanced", label: "Advanced", icon: Settings2 },
];

const THREE_POOLS: Array<{
  mode: GameMode;
  title: string;
  eraLabel: string;
  countLabel: string;
  description: string;
}> = [
  {
    mode: "legends",
    title: "Legends",
    eraLabel: "2008–Now",
    countLabel: "170 players",
    description: "170 greatest IPL players since 2008 — balanced batters, keepers, all-rounders, pacers & spinners.",
  },
  {
    mode: "current",
    title: "Current",
    eraLabel: "10 × 17",
    countLabel: "170 players",
    description: "17 players from every current IPL franchise (10 × 17 = 170), balanced across all roles.",
  },
  {
    mode: "normal",
    title: "Normal",
    eraLabel: "2016–Now",
    countLabel: "170 players",
    description: "170 balanced IPL players from 2016 till now — ideal for classic modern-era drafts.",
  },
  {
    mode: "era-2019",
    title: "2019+",
    eraLabel: "2019–Now",
    countLabel: "170 players",
    description: "170 best balanced IPL players from 2019 forward — includes ABD, Gayle, Raina, Malinga & modern stars.",
  },
  {
    mode: "era-2022",
    title: "2022+",
    eraLabel: "2022–Now",
    countLabel: "170 players",
    description: "170 best balanced IPL players from 2022 forward — strictly active modern IPL squads.",
  },
];

export default function ConfigurePage() {
  const router = useRouter();
  const [section, setSection] = useState<SectionKey>("players");
  const [roomName, setRoomName] = useState("IPL Auction Arena");
  const [hostName, setHostName] = useState("Host Manager");
  const [rules, setRules] = useState<AuctionRules>(() => ({
    ...createBaseRules("legends"),
    overseasLimitEnabled: false,
    voiceEnabled: true,
    startingPurse: 100 * CRORE,
    minSquadSize: 11,
    targetSquadSize: 15,
    maxSquadSize: 15,
  }));
  const [playerQuery, setPlayerQuery] = useState("");
  const [poolTeamFilter, setPoolTeamFilter] = useState("ALL");
  const [poolRoleFilter, setPoolRoleFilter] = useState("ALL");
  const [poolNatFilter, setPoolNatFilter] = useState<"ALL" | "IND" | "OS">("ALL");
  const [poolAcqFilter, setPoolAcqFilter] = useState("ALL");
  const [creating, setCreating] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Add custom player inline form
  const [customName, setCustomName] = useState("");
  const [customCountry, setCustomCountry] = useState("India");
  const [customRole, setCustomRole] = useState<PlayerRole>("All-Rounder");
  const [customBaseCr, setCustomBaseCr] = useState(1);
  const [customRating, setCustomRating] = useState(84);

  useEffect(() => {
    // Allow optional direct mode link (?mode=legends|current|normal)
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      const m = sp.get("mode");
      if (m === "legends" || m === "current" || m === "normal" || m === "era-2019" || m === "era-2022") {
        setRules((r) => ({ ...r, mode: m, excludedPlayerIds: [] }));
      }
    }
  }, []);

  const selectedTeamIds = useMemo(() => getSelectedTeamIds(rules), [rules]);
  const teamSummary = useMemo(() => {
    let human = 0;
    let ai = 0;
    let open = 0;
    for (const id of selectedTeamIds) {
      const ctrl = rules.teamAssignments?.[id]?.controller ?? "ai";
      if (ctrl === "human") human += 1;
      else if (ctrl === "open") open += 1;
      else ai += 1;
    }
    return { total: selectedTeamIds.length, human, ai, open };
  }, [selectedTeamIds, rules.teamAssignments]);

  const baseDataset = useMemo(
    () => getBaseDataset(rules.mode, rules.historicalPlayStyle || "draft"),
    [rules.mode, rules.historicalPlayStyle]
  );
  const activePool = useMemo(() => getActivePlayerPool(baseDataset, rules), [baseDataset, rules]);
  const issues = useMemo(
    () => validateAuctionRules(rules, activePool.length, teamSummary.total),
    [rules, activePool.length, teamSummary.total]
  );
  const hasErrors = issues.some((i) => i.severity === "error");

  const filteredPlayers = useMemo(() => {
    const q = playerQuery.trim().toLowerCase();
    const list = [...baseDataset, ...rules.customPlayers];
    return list
      .filter((p) => (poolTeamFilter === "ALL" ? true : (p.currentFranchise || "") === poolTeamFilter))
      .filter((p) => (poolRoleFilter === "ALL" ? true : p.primaryRole === poolRoleFilter))
      .filter((p) => (poolNatFilter === "ALL" ? true : poolNatFilter === "IND" ? p.isIndian : !p.isIndian))
      .filter((p) => {
        if (poolAcqFilter === "ALL") return true;
        const cat = String(p.careerStats?.acquisitionCategory || p.acquisitionStatus || "").toUpperCase();
        return cat.includes(poolAcqFilter);
      })
      .filter(
        (p) =>
          !q ||
          p.fullName.toLowerCase().includes(q) ||
          p.country.toLowerCase().includes(q) ||
          p.primaryRole.toLowerCase().includes(q) ||
          (p.currentFranchise || "").toLowerCase().includes(q)
      );
  }, [baseDataset, rules.customPlayers, playerQuery, poolTeamFilter, poolRoleFilter, poolNatFilter, poolAcqFilter]);

  const includeFilteredPlayers = () => {
    const ids = new Set(filteredPlayers.map((p) => p.id));
    setRules((prev) => ({
      ...prev,
      excludedPlayerIds: prev.excludedPlayerIds.filter((id) => !ids.has(id)),
    }));
  };

  const excludeFilteredPlayers = () => {
    const ids = filteredPlayers.map((p) => p.id);
    setRules((prev) => ({
      ...prev,
      excludedPlayerIds: Array.from(new Set([...prev.excludedPlayerIds, ...ids])),
    }));
  };

  const toggleExcludePlayer = (playerId: string) => {
    setRules((prev) => {
      const exists = prev.excludedPlayerIds.includes(playerId);
      return {
        ...prev,
        excludedPlayerIds: exists
          ? prev.excludedPlayerIds.filter((id) => id !== playerId)
          : [...prev.excludedPlayerIds, playerId],
      };
    });
  };

  const addCustomPlayer = () => {
    if (!customName.trim()) return;
    const newPlayer: Player = {
      id: `custom-${Date.now()}`,
      fullName: customName.trim(),
      country: customCountry.trim() || "India",
      isIndian: (customCountry.trim() || "India").toLowerCase() === "india",
      era: "Custom",
      primaryRole: customRole,
      secondaryRoles: [],
      battingStyle: "Right-hand bat",
      bowlingStyle: customRole === "Spinner" ? "Right-arm leg-break" : customRole === "Fast Bowler" ? "Right-arm fast" : "Right-arm medium",
      age: null,
      playerImage: null,
      imageAttribution: "Custom user entry",
      imageLicence: "User-supplied",
      basePrice: Math.round(customBaseCr * CRORE),
      basePriceType: "custom",
      officialAuctionPrice: null,
      currentFranchise: null,
      acquisitionStatus: "Custom Pool",
      statsType: "estimated_rating",
      careerSummary: "Custom player added by auction host.",
      careerStats: { note: "Host-created custom entry." },
      t20Stats: { available: false },
      battingRating: customRole === "Batter" || customRole === "Wicketkeeper" ? customRating : Math.max(25, customRating - 18),
      bowlingRating: customRole === "Fast Bowler" || customRole === "Spinner" ? customRating : Math.max(15, customRating - 22),
      fieldingRating: Math.min(95, customRating),
      wicketkeepingRating: customRole === "Wicketkeeper" ? customRating : 0,
      overallRating: customRating,
      marquee: customRating >= 90,
      dataSource: "Host Custom Entry",
      lastUpdated: new Date().toISOString().slice(0, 10),
    };
    setRules((prev) => ({ ...prev, customPlayers: [...prev.customPlayers, newPlayer] }));
    setCustomName("");
  };

  const handleCreateRoom = async () => {
    if (hasErrors) {
      setSubmitError("Resolve validation errors in the summary panel before creating the room.");
      return;
    }
    setCreating(true);
    setSubmitError(null);
    try {
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: roomName.trim() || rules.presetName,
          hostName: hostName.trim() || "Host Manager",
          rules,
        }),
      });
      const data = await res.json();
      if (!data.ok) {
        setSubmitError(data.error || "Could not create room.");
        setCreating(false);
        return;
      }
      saveToken(data.room.code, data.token, data.participantId);
      router.push(`/room/${data.room.code}`);
    } catch {
      setSubmitError("Network error creating auction room.");
      setCreating(false);
    }
  };

  return (
    <div className="min-h-dvh flex flex-col">
      <TopNav active="configure" />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-[#C6F432] mb-1">
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Room Setup</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-black text-white tracking-tight">
              Configure Your Auction
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              Assign teams, pick one of the five balanced 170-player pools, and tune purse, squad size, and bidding timer.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={roomName}
              onChange={(e) => setRoomName(e.target.value)}
              placeholder="Room name"
              aria-label="Room name"
              className="bg-slate-950/80 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white w-52"
            />
            <input
              type="text"
              value={hostName}
              onChange={(e) => setHostName(e.target.value)}
              placeholder="Host name"
              aria-label="Host name"
              className="bg-slate-950/80 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white w-40"
            />
          </div>
        </div>

        {/* Main 2-column Config Layout */}
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Left: Tabs + Controls */}
          <div className="lg:col-span-8 space-y-4">
            {/* Section Tabs */}
            <div className="flex flex-wrap gap-1.5 stadium-panel rounded-2xl p-2" role="tablist">
              {SECTIONS.map((s) => {
                const Icon = s.icon;
                const active = section === s.key;
                return (
                  <button
                    key={s.key}
                    role="tab"
                    aria-selected={active}
                    type="button"
                    onClick={() => setSection(s.key)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-all cursor-pointer ${
                      active
                        ? "bg-[#C6F432] text-[#080C17] shadow-sm"
                        : "text-slate-300 hover:text-white hover:bg-white/10"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{s.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="stadium-panel rounded-2xl p-6 space-y-6">
              {section === "teams" && (
                <TeamAssignmentStep rules={rules} onChange={setRules} />
              )}
              {section === "budget" && (
                <div className="space-y-5">
                  <h3 className="text-lg font-bold text-white">Budget & Purse Rules</h3>
                  <div className="space-y-2">
                    <div className="flex justify-between text-sm">
                      <span className="text-slate-300 font-medium">Starting Purse per Team</span>
                      <span className="text-amber-300 font-bold tabular-nums">
                        {formatINR(rules.startingPurse)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={20}
                      max={300}
                      step={5}
                      value={Math.round(rules.startingPurse / CRORE)}
                      onChange={(e) =>
                        setRules((r) => ({ ...r, startingPurse: Number(e.target.value) * CRORE }))
                      }
                      className="w-full accent-amber-400"
                    />
                    <div className="flex flex-wrap gap-2">
                      {[60, 80, 100, 125, 130, 150, 200].map((cr) => (
                        <button
                          key={cr}
                          type="button"
                          onClick={() => setRules((r) => ({ ...r, startingPurse: cr * CRORE }))}
                          className={`rounded-lg px-2.5 py-1 text-xs font-semibold border cursor-pointer ${
                            rules.startingPurse === cr * CRORE
                              ? "bg-amber-400/20 border-amber-400 text-amber-200"
                              : "bg-slate-900 border-slate-700 text-slate-300"
                          }`}
                        >
                          ₹{cr} Cr
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <label className="space-y-1.5">
                      <span className="text-xs font-semibold text-slate-300">
                        Reserve per Remaining Mandatory Slot (Lakhs)
                      </span>
                      <SmoothNumberInput
                        min={0}
                        max={200}
                        value={Math.round(rules.minReservePerRemainingSlot / LAKH)}
                        onValueChange={(val) =>
                          setRules((r) => ({
                            ...r,
                            minReservePerRemainingSlot: Math.max(0, Math.round(val)) * LAKH,
                          }))
                        }
                        aria-label="Reserve per Remaining Mandatory Slot"
                        className="w-full bg-[#080C17] border border-white/15 rounded-xl px-3 py-2 text-sm text-white tabular-nums"
                      />
                    </label>
                    <label className="space-y-1.5">
                      <span className="text-xs font-semibold text-slate-300">
                        Max Spend per Player (Cr, 0 = Unlimited)
                      </span>
                      <SmoothNumberInput
                        min={0}
                        max={200}
                        value={rules.maxSpendPerPlayer ? Math.round(rules.maxSpendPerPlayer / CRORE) : 0}
                        onValueChange={(val) => {
                          const v = Math.round(val);
                          setRules((r) => ({
                            ...r,
                            maxSpendPerPlayer: v > 0 ? v * CRORE : null,
                          }));
                        }}
                        aria-label="Max Spend per Player"
                        className="w-full bg-[#080C17] border border-white/15 rounded-xl px-3 py-2 text-sm text-white tabular-nums"
                      />
                    </label>
                  </div>

                  <div className="space-y-3 pt-2 border-t border-slate-800">
                    <label className="flex items-center justify-between gap-3 cursor-pointer">
                      <div>
                        <div className="text-sm font-medium text-white">Enforce Mandatory Slot Reserve</div>
                        <div className="text-xs text-slate-400">
                          Prevents teams from going broke before filling their minimum squad size.
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={rules.reservePerSlotEnabled}
                        onChange={(e) => setRules((r) => ({ ...r, reservePerSlotEnabled: e.target.checked }))}
                        className="w-5 h-5 accent-amber-400"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-3 cursor-pointer">
                      <div>
                        <div className="text-sm font-medium text-white">Allow Teams to Spend Entire Purse</div>
                        <div className="text-xs text-slate-400">Overrides reserve protection if turned ON.</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={rules.allowSpendEntirePurse}
                        onChange={(e) => setRules((r) => ({ ...r, allowSpendEntirePurse: e.target.checked }))}
                        className="w-5 h-5 accent-amber-400"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-3 cursor-pointer">
                      <div>
                        <div className="text-sm font-medium text-white">Custom Starting Purse per Team</div>
                        <div className="text-xs text-slate-400">Simulate mini-auctions with unequal purses.</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={rules.allowCustomTeamPurses}
                        onChange={(e) => setRules((r) => ({ ...r, allowCustomTeamPurses: e.target.checked }))}
                        className="w-5 h-5 accent-amber-400"
                      />
                    </label>

                    {rules.allowCustomTeamPurses && (
                      <div className="grid sm:grid-cols-2 gap-2.5 pt-2">
                        {FRANCHISES.map((f) => (
                          <div key={f.id} className="flex items-center justify-between gap-2 bg-slate-900/70 rounded-xl px-3 py-2 border border-slate-800">
                            <span className="text-xs font-bold text-slate-200">{f.code} — {f.shortName}</span>
                            <SmoothNumberInput
                              min={10}
                              max={300}
                              value={Math.round((rules.customTeamPurses[f.id] ?? rules.startingPurse) / CRORE)}
                              onValueChange={(val) =>
                                setRules((r) => ({
                                  ...r,
                                  customTeamPurses: {
                                    ...r.customTeamPurses,
                                    [f.id]: Math.max(10, Math.round(val)) * CRORE,
                                  },
                                }))
                              }
                              aria-label={`${f.code} purse`}
                              className="w-20 bg-[#080C17] border border-white/15 rounded-lg px-2 py-1 text-xs text-right text-[#C6F432] tabular-nums"
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {section === "squad" && (
                <div className="space-y-5">
                  <h3 className="text-lg font-bold text-white">Squad Size & Balance</h3>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setRules((r) => ({ ...r, minSquadSize: 11, maxSquadSize: 11, targetSquadSize: 11 }))}
                      className="rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 px-3.5 py-2 text-xs font-bold text-white cursor-pointer"
                    >
                      Exact 11 Players
                    </button>
                    <button
                      type="button"
                      onClick={() => setRules((r) => ({ ...r, minSquadSize: 15, maxSquadSize: 15, targetSquadSize: 15 }))}
                      className="rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 px-3.5 py-2 text-xs font-bold text-white cursor-pointer"
                    >
                      Exact 15 Players
                    </button>
                    <button
                      type="button"
                      onClick={() => setRules((r) => ({ ...r, minSquadSize: 18, maxSquadSize: 25, targetSquadSize: 18 }))}
                      className="rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 px-3.5 py-2 text-xs font-bold text-white cursor-pointer"
                    >
                      IPL Official (18–25)
                    </button>
                  </div>
                  <div className="grid sm:grid-cols-3 gap-4">
                    {[
                      ["Min Squad Size", "minSquadSize"],
                      ["Target Squad Size", "targetSquadSize"],
                      ["Max Squad Size", "maxSquadSize"],
                    ].map(([label, key]) => (
                      <label key={key} className="space-y-1.5">
                        <span className="text-xs font-semibold text-slate-300">{label}</span>
                        <SmoothNumberInput
                          min={1}
                          max={30}
                          value={rules[key as "minSquadSize" | "targetSquadSize" | "maxSquadSize"]}
                          onValueChange={(val) =>
                            setRules((r) => ({ ...r, [key]: Math.round(val) }))
                          }
                          aria-label={label}
                          className="w-full bg-[#080C17] border border-white/15 rounded-xl px-3 py-2.5 text-sm text-white tabular-nums"
                        />
                      </label>
                    ))}
                  </div>
                  <label className="flex items-center justify-between gap-3 pt-2 border-t border-slate-800 cursor-pointer">
                    <div>
                      <div className="text-sm font-medium text-white">Squad Balance Evaluation</div>
                      <div className="text-xs text-slate-400">
                        AI teams prioritize missing roles and post-auction rankings reward balanced squads.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={rules.enforceSquadBalance}
                      onChange={(e) => setRules((r) => ({ ...r, enforceSquadBalance: e.target.checked }))}
                      className="w-5 h-5 accent-amber-400"
                    />
                  </label>
                </div>
              )}

              {section === "bidding" && (
                <div className="space-y-5">
                  <h3 className="text-lg font-bold text-white">Bidding Increments & Clock</h3>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setRules((r) => ({ ...r, bidIncrementMode: "custom" }))}
                      className={`rounded-xl border p-4 text-left cursor-pointer ${
                        rules.bidIncrementMode === "custom"
                          ? "bg-amber-400/15 border-amber-400"
                          : "bg-slate-900/70 border-slate-800"
                      }`}
                    >
                      <div className="font-bold text-white text-sm">Custom Increments</div>
                      <div className="text-xs text-slate-400 mt-1">
                        Multiple increment buttons (e.g. +₹25L, +₹50L, +₹75L, +₹1 Cr)
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setRules((r) => ({ ...r, bidIncrementMode: "official_ipl_2027" }))}
                      className={`rounded-xl border p-4 text-left cursor-pointer ${
                        rules.bidIncrementMode === "official_ipl_2027"
                          ? "bg-amber-400/15 border-amber-400"
                          : "bg-slate-900/70 border-slate-800"
                      }`}
                    >
                      <div className="font-bold text-white text-sm">Official IPL 2027 Increments</div>
                      <div className="text-xs text-slate-400 mt-1">
                        +₹5L (&lt;₹1Cr) • +₹10L (₹1–2Cr) • +₹20L (₹2–5Cr) • +₹25L (₹5Cr+)
                      </div>
                    </button>
                  </div>

                  {rules.bidIncrementMode === "custom" && (
                    <div className="space-y-2">
                      <span className="text-xs font-semibold text-slate-300">
                        Custom Button Increments (in Lakhs, comma separated)
                      </span>
                      <input
                        type="text"
                        defaultValue={rules.customIncrements.map((x) => Math.round(x / LAKH)).join(", ")}
                        onBlur={(e) => {
                          const parsed = e.target.value
                            .split(",")
                            .map((s) => Number(s.trim()))
                            .filter((n) => Number.isFinite(n) && n > 0)
                            .map((n) => Math.round(n) * LAKH);
                          if (parsed.length > 0) {
                            setRules((r) => ({ ...r, customIncrements: parsed.slice(0, 6) }));
                          }
                        }}
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white tabular-nums"
                      />
                      <div className="flex flex-wrap gap-2">
                        {rules.customIncrements.map((inc, i) => (
                          <span key={i} className="rounded-lg bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-1 text-xs font-bold text-emerald-300">
                            +{formatINR(inc)}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <span className="text-xs font-semibold text-slate-300">Auction Countdown</span>
                      <div className="flex flex-wrap gap-2">
                        {[10, 15, 20, 30].map((sec) => (
                          <button
                            key={sec}
                            type="button"
                            onClick={() =>
                              setRules((r) => ({
                                ...r,
                                countdownSeconds: sec,
                                resetSecondsOnBid: sec,
                              }))
                            }
                            className={`rounded-lg px-3.5 py-2 text-xs font-bold border cursor-pointer ${
                              rules.countdownSeconds === sec
                                ? "bg-amber-400 text-slate-950 border-amber-300"
                                : "bg-slate-900 border-slate-700 text-slate-300"
                            }`}
                          >
                            {sec}s
                          </button>
                        ))}
                      </div>
                    </div>
                    <label className="space-y-1.5">
                      <span className="text-xs font-semibold text-slate-300">Reset Timer on New Bid (s)</span>
                      <SmoothNumberInput
                        min={5}
                        max={60}
                        value={rules.resetSecondsOnBid}
                        onValueChange={(val) =>
                          setRules((r) => ({ ...r, resetSecondsOnBid: Math.max(5, Math.round(val)) }))
                        }
                        aria-label="Reset Timer on New Bid"
                        className="w-full bg-[#080C17] border border-white/15 rounded-xl px-3 py-2 text-sm text-white tabular-nums"
                      />
                    </label>
                  </div>

                  <div className="space-y-3 pt-2 border-t border-slate-800">
                    <label className="flex items-center justify-between gap-3 cursor-pointer">
                      <span className="text-sm text-white font-medium">Enable Final Call Countdown (default 3s)</span>
                      <input
                        type="checkbox"
                        checked={rules.finalCallEnabled ?? true}
                        onChange={(e) => setRules((r) => ({ ...r, finalCallEnabled: e.target.checked }))}
                        className="w-5 h-5 accent-amber-400"
                      />
                    </label>
                    {(rules.finalCallEnabled ?? true) && (
                      <label className="flex items-center justify-between gap-3 text-xs text-slate-300">
                        <span>Final Call Duration (seconds)</span>
                        <SmoothNumberInput
                          min={1}
                          max={30}
                          value={rules.finalCallSeconds ?? 3}
                          onValueChange={(val) => setRules((r) => ({ ...r, finalCallSeconds: Math.max(1, Math.min(30, Math.round(val))) }))}
                          aria-label="Final Call Duration"
                          className="w-20 bg-[#080C17] border border-white/15 rounded-lg px-2 py-1 text-right text-[#C6F432] tabular-nums"
                        />
                      </label>
                    )}
                    <label className="flex items-center justify-between gap-3 text-xs text-slate-300">
                      <span>3D Hall Representatives per Team Table</span>
                      <select
                        value={rules.repsPerTeam ?? 3}
                        onChange={(e) => setRules((r) => ({ ...r, repsPerTeam: Number(e.target.value) }))}
                        className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-white"
                      >
                        <option value={3}>3 Representatives</option>
                        <option value={4}>4 Representatives</option>
                      </select>
                    </label>
                    <label className="flex items-center justify-between gap-3 cursor-pointer">
                      <span className="text-sm text-white font-medium">Automatic Unsold Player Round</span>
                      <input
                        type="checkbox"
                        checked={rules.unsoldRoundEnabled}
                        onChange={(e) => setRules((r) => ({ ...r, unsoldRoundEnabled: e.target.checked }))}
                        className="w-5 h-5 accent-amber-400"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-3 cursor-pointer">
                      <span className="text-sm text-white font-medium">Accelerated Round Option</span>
                      <input
                        type="checkbox"
                        checked={rules.acceleratedRoundEnabled}
                        onChange={(e) => setRules((r) => ({ ...r, acceleratedRoundEnabled: e.target.checked }))}
                        className="w-5 h-5 accent-amber-400"
                      />
                    </label>
                  </div>
                </div>
              )}

              {section === "players" && (
                <div className="space-y-5">
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-lg font-bold text-white">Player Pool Selection</h3>
                        <p className="text-xs text-slate-400 mt-0.5">
                          Choose one of five balanced 170-player pools for this auction.
                        </p>
                      </div>
                      <span className="rounded-full bg-[#C6F432]/15 border border-[#C6F432]/40 px-3 py-1 text-[11px] font-bold text-[#C6F432] tabular-nums">
                        {activePool.length} active players
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
                      {THREE_POOLS.map((pool) => {
                        const active = rules.mode === pool.mode;
                        return (
                          <button
                            key={pool.mode}
                            type="button"
                            onClick={() =>
                              setRules((r) => ({
                                ...r,
                                mode: pool.mode,
                                overseasLimitEnabled: false,
                                excludedPlayerIds: [],
                              }))
                            }
                            className={`rounded-2xl border p-3.5 text-left transition-all cursor-pointer flex flex-col justify-between gap-2.5 ${
                              active
                                ? "bg-[#C6F432]/12 border-[#C6F432] shadow-[0_0_20px_rgba(198,244,50,0.16)]"
                                : "bg-[#080C17] border-white/10 hover:border-white/25 hover:bg-white/[0.03]"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-1.5">
                              <span className="font-black text-base text-white leading-tight">
                                {pool.title}
                              </span>
                              <span
                                className={`text-[10px] font-black px-1.5 py-0.5 rounded-full tabular-nums shrink-0 ${
                                  active
                                    ? "bg-[#C6F432] text-[#080C17]"
                                    : "bg-white/10 text-slate-300"
                                }`}
                              >
                                170
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-1">
                              <span
                                className={`text-[11px] font-semibold ${
                                  active ? "text-[#C6F432]" : "text-slate-400"
                                }`}
                              >
                                {pool.eraLabel}
                              </span>
                              {active && (
                                <CheckCircle2 className="w-3.5 h-3.5 text-[#C6F432] shrink-0" />
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {(() => {
                      const activePoolMeta = THREE_POOLS.find((p) => p.mode === rules.mode) || THREE_POOLS[0];
                      return (
                        <div className="rounded-xl bg-[#080C17]/80 border border-white/10 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-bold text-[#C6F432] shrink-0">
                              {activePoolMeta.title}:
                            </span>
                            <span className="text-slate-300">{activePoolMeta.description}</span>
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  {/* Add Custom Player */}
                  <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-4 space-y-3">
                    <div className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                      <Plus className="w-3.5 h-3.5" />
                      Add Custom Player
                    </div>
                    <div className="grid sm:grid-cols-5 gap-2">
                      <input
                        type="text"
                        value={customName}
                        onChange={(e) => setCustomName(e.target.value)}
                        placeholder="Player Name"
                        className="sm:col-span-2 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                      />
                      <input
                        type="text"
                        value={customCountry}
                        onChange={(e) => setCustomCountry(e.target.value)}
                        placeholder="Country"
                        className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                      />
                      <select
                        value={customRole}
                        onChange={(e) => setCustomRole(e.target.value as PlayerRole)}
                        className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white"
                      >
                        <option value="Batter">Batter</option>
                        <option value="Wicketkeeper">Wicketkeeper</option>
                        <option value="All-Rounder">All-Rounder</option>
                        <option value="Fast Bowler">Fast Bowler</option>
                        <option value="Spinner">Spinner</option>
                      </select>
                      <button
                        type="button"
                        onClick={addCustomPlayer}
                        className="rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs py-1.5 cursor-pointer"
                      >
                        Add
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-4 text-[11px] text-slate-400">
                      <label className="flex items-center gap-1.5">
                        Base (Cr):
                        <SmoothNumberInput
                          min={0.2}
                          max={5}
                          allowDecimal
                          value={customBaseCr}
                          onValueChange={(val) => setCustomBaseCr(val)}
                          aria-label="Custom Player Base Price"
                          className="w-16 bg-[#080C17] border border-white/15 rounded px-1.5 py-0.5 text-white"
                        />
                      </label>
                      <label className="flex items-center gap-1.5">
                        OVR Rating:
                        <SmoothNumberInput
                          min={60}
                          max={99}
                          value={customRating}
                          onValueChange={(val) => setCustomRating(Math.round(val))}
                          aria-label="Custom Player Overall Rating"
                          className="w-16 bg-[#080C17] border border-white/15 rounded px-1.5 py-0.5 text-white"
                        />
                      </label>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <div className="grid sm:grid-cols-5 gap-2">
                      <input
                        type="search"
                        value={playerQuery}
                        onChange={(e) => setPlayerQuery(e.target.value)}
                        placeholder="Search players…"
                        className="sm:col-span-2 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                      />
                      <select
                        value={poolTeamFilter}
                        onChange={(e) => setPoolTeamFilter(e.target.value)}
                        className="bg-slate-950 border border-slate-700 rounded-xl px-2 py-2 text-xs text-white"
                      >
                        <option value="ALL">All Teams</option>
                        {FRANCHISES.map((f) => (
                          <option key={f.code} value={f.code}>{f.code}</option>
                        ))}
                      </select>
                      <select
                        value={poolRoleFilter}
                        onChange={(e) => setPoolRoleFilter(e.target.value)}
                        className="bg-slate-950 border border-slate-700 rounded-xl px-2 py-2 text-xs text-white"
                      >
                        <option value="ALL">All Roles</option>
                        <option value="Batter">Batter</option>
                        <option value="Wicketkeeper">Wicketkeeper</option>
                        <option value="All-Rounder">All-Rounder</option>
                        <option value="Fast Bowler">Fast Bowler</option>
                        <option value="Spinner">Spinner</option>
                      </select>
                      <select
                        value={poolNatFilter}
                        onChange={(e) => setPoolNatFilter(e.target.value as "ALL" | "IND" | "OS")}
                        className="bg-slate-950 border border-slate-700 rounded-xl px-2 py-2 text-xs text-white"
                      >
                        <option value="ALL">IND + OS</option>
                        <option value="IND">Indian</option>
                        <option value="OS">Overseas</option>
                      </select>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={poolAcqFilter}
                          onChange={(e) => setPoolAcqFilter(e.target.value)}
                          className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-[11px] text-white"
                        >
                          <option value="ALL">All Acquisitions</option>
                          <option value="RETAINED">Retained</option>
                          <option value="DRAFT">Drafted</option>
                          <option value="AUCTION">Auction Purchase</option>
                          <option value="TRADED">Traded</option>
                          <option value="REPLACEMENT">Replacement Signing</option>
                          <option value="UNSOLD">Unsold</option>
                        </select>
                        <span className="text-slate-400">
                          {filteredPlayers.length} matching •{" "}
                          <strong className="text-emerald-300">{activePool.length}</strong> active in room
                        </span>
                      </div>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={includeFilteredPlayers}
                          className="rounded-lg bg-emerald-500/15 border border-emerald-500/30 px-2 py-1 text-emerald-300 font-semibold cursor-pointer"
                        >
                          Select Filtered
                        </button>
                        <button
                          type="button"
                          onClick={excludeFilteredPlayers}
                          className="rounded-lg bg-rose-500/15 border border-rose-500/30 px-2 py-1 text-rose-300 font-semibold cursor-pointer"
                        >
                          Deselect Filtered
                        </button>
                        {rules.excludedPlayerIds.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setRules((r) => ({ ...r, excludedPlayerIds: [] }))}
                            className="rounded-lg bg-slate-800 border border-slate-700 px-2 py-1 text-slate-300 font-semibold cursor-pointer"
                          >
                            Reset All
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-800/80 border border-slate-800 rounded-xl">
                    {filteredPlayers.slice(0, 120).map((p) => {
                      const excluded = rules.excludedPlayerIds.includes(p.id);
                      return (
                        <div
                          key={p.id}
                          className={`flex items-center justify-between gap-3 px-3 py-2 text-xs ${
                            excluded ? "opacity-45 bg-slate-950/60" : "bg-slate-900/40"
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-white truncate">
                              {p.fullName}
                              {p.currentFranchise && (
                                <span className="ml-1.5 text-[10px] font-bold text-[#C6F432]">
                                  ({p.currentFranchise})
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {p.country} • {p.primaryRole} • OVR {p.overallRating}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => toggleExcludePlayer(p.id)}
                              className={`rounded-lg px-2.5 py-1 font-semibold border cursor-pointer ${
                                excluded
                                  ? "border-emerald-500/40 text-emerald-300 bg-emerald-500/10"
                                  : "border-rose-500/30 text-rose-300 bg-rose-500/10"
                              }`}
                            >
                              {excluded ? "Include" : "Exclude"}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {section === "advanced" && (
                <div className="space-y-5">
                  <h3 className="text-lg font-bold text-white">Presentation, AI & Host Controls</h3>
                  <div className="grid sm:grid-cols-2 gap-4">
                    <label className="space-y-1.5">
                      <span className="text-xs font-semibold text-slate-300">Player Presentation Order</span>
                      <select
                        value={rules.presentationOrder}
                        onChange={(e) =>
                          setRules((r) => ({ ...r, presentationOrder: e.target.value as PresentationOrder }))
                        }
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white"
                      >
                        <option value="random">Truly Random (Mixed Roles)</option>
                        <option value="marquee_first">Marquee Players First (Mixed Roles)</option>
                        <option value="grouped_by_role">Grouped by Player Role (Shuffled)</option>
                      </select>
                    </label>
                    <label className="space-y-1.5">
                      <span className="text-xs font-semibold text-slate-300">AI Difficulty</span>
                      <select
                        value={rules.aiDifficulty}
                        onChange={(e) =>
                          setRules((r) => ({ ...r, aiDifficulty: e.target.value as AIDifficulty }))
                        }
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white"
                      >
                        <option value="easy">Easy (Relaxed bidding)</option>
                        <option value="medium">Medium (Balanced squad building)</option>
                        <option value="hard">Hard (Scarcity & marginal value AI)</option>
                        <option value="expert">Expert (Deterministic optimal AI Director)</option>
                      </select>
                    </label>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-3 pt-2 border-t border-slate-800">
                    {[
                      ["soundEnabled", "Sound Effects (Gavel, Bid, Fanfare)"],
                      ["crowdAmbienceEnabled", "Crowd Ambience & Audience Audio"],
                      ["voiceEnabled", "Voice Player Announcements"],
                      ["commentaryEnabled", "Live Text Commentary"],
                      ["allowHostPause", "Allow Host to Pause Auction"],
                      ["allowHostUndo", "Allow Host to Undo Bids / Sales"],
                      ["allowSharedTeamControl", "Shared Team Control (Multiple Managers)"],
                    ].map(([key, label]) => (
                      <label key={key} className="flex items-center justify-between gap-2 bg-slate-900/60 border border-slate-800 rounded-xl px-3.5 py-2.5 cursor-pointer">
                        <span className="text-xs font-medium text-slate-200">{label}</span>
                        <input
                          type="checkbox"
                          checked={Boolean(rules[key as keyof AuctionRules])}
                          onChange={(e) => setRules((r) => ({ ...r, [key]: e.target.checked }))}
                          className="w-4 h-4 accent-amber-400"
                        />
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right: Live Sticky Configuration Summary */}
          <aside className="lg:col-span-4 stadium-panel-gold rounded-2xl p-5 space-y-4 lg:sticky lg:top-20">
            <h2 className="text-xs font-black uppercase tracking-[0.2em] text-[#C6F432]">
              Auction Configuration
            </h2>
            <dl className="space-y-2.5 text-sm">
              {[
                [
                  "Player Pool",
                  rules.mode === "legends"
                    ? "Legends (170)"
                    : rules.mode === "current"
                    ? "Current (170 · 17×10)"
                    : rules.mode === "normal"
                    ? "Normal (170)"
                    : rules.mode === "era-2019"
                    ? "IPL 2019+ (170)"
                    : "IPL 2022+ (170)",
                ],
                ["Participating Teams", `${teamSummary.total} franchises`],
                ["Team Control", `${teamSummary.human}H / ${teamSummary.ai}AI / ${teamSummary.open} Open`],
                ["Active Player Pool", `${activePool.length} players`],
                ["Starting Purse", rules.allowCustomTeamPurses ? "Custom per team" : formatINR(rules.startingPurse)],
                ["Squad Size", rules.minSquadSize === rules.maxSquadSize ? `${rules.minSquadSize} players` : `${rules.minSquadSize}–${rules.maxSquadSize} players`],
                ["Bidding Increments", rules.bidIncrementMode === "official_ipl_2027" ? "Official IPL Tiered" : "Custom Buttons"],
                ["Countdown", `${rules.countdownSeconds}s / reset ${rules.resetSecondsOnBid}s`],
                ["Auctioneer Voice", rules.voiceEnabled ? "ON by default" : "OFF"],
                ["Opening Ceremony", "30s intro (skippable)"],
                ["AI Difficulty", teamSummary.ai > 0 ? rules.aiDifficulty.toUpperCase() : "NO AI"],
              ].map(([k, v]) => (
                <div key={k} className="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
                  <dt className="text-slate-400 text-xs">{k}</dt>
                  <dd className="font-bold text-white text-xs text-right tabular-nums">{v}</dd>
                </div>
              ))}
            </dl>

            {/* Validation Issues */}
            <div className="space-y-2">
              {issues.length === 0 ? (
                <div className="flex items-center gap-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-300">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Configuration is valid and ready to launch!</span>
                </div>
              ) : (
                issues.map((issue, idx) => (
                  <div
                    key={idx}
                    className={`rounded-xl border px-3 py-2 text-xs space-y-1 ${
                      issue.severity === "error"
                        ? "bg-rose-500/10 border-rose-500/40 text-rose-200"
                        : "bg-amber-500/10 border-amber-500/40 text-amber-200"
                    }`}
                  >
                    <div className="flex items-start gap-2 font-semibold">
                      {issue.severity === "error" ? (
                        <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                      )}
                      <span>{issue.message}</span>
                    </div>
                    <p className="text-[11px] opacity-85 pl-6">Fix: {issue.suggestion}</p>
                  </div>
                ))
              )}
            </div>

            {submitError && (
              <p className="text-xs text-rose-400 font-medium" role="alert">
                {submitError}
              </p>
            )}

            <button
              type="button"
              onClick={handleCreateRoom}
              disabled={creating || hasErrors}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#C6F432] hover:bg-[#d6ff52] disabled:opacity-50 disabled:cursor-not-allowed text-[#080C17] font-black py-3.5 text-sm shadow-lg shadow-[#C6F432]/15 transition-all cursor-pointer"
            >
              <Gavel className="w-4 h-4" />
              <span>{creating ? "Creating Room…" : "Create Multiplayer Room"}</span>
            </button>
          </aside>
        </div>
      </main>
    </div>
  );
}
