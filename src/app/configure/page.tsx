"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Gavel,
  Globe,
  Plus,
  Save,
  Search,
  Settings2,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  Users,
  Wallet,
  Coins,
} from "lucide-react";
import { TopNav } from "@/components/TopNav";
import { TeamAssignmentStep } from "@/components/TeamAssignmentStep";
import { CRORE, FRANCHISES, LAKH, formatINR } from "@/lib/format";
import {
  BUILTIN_PRESETS,
  createBaseRules,
  getActivePlayerPool,
  getSelectedTeamIds,
  validateAuctionRules,
  type RulePreset,
} from "@/lib/auction/rules";
import { getBaseDataset, isHistoricalMode } from "@/lib/data/players";
import { HISTORICAL_SEASONS, getRecordsForSeason } from "@/data/historical-ipl";
import Link from "next/link";
import { saveToken } from "@/store/useAuctionStore";
import type {
  AIDifficulty,
  AuctionRules,
  GameMode,
  HistoricalPlayStyle,
  Player,
  PlayerRole,
  PresentationOrder,
} from "@/lib/types";

type SectionKey =
  | "teams"
  | "budget"
  | "squad"
  | "overseas"
  | "pricing"
  | "bidding"
  | "players"
  | "advanced";

const SECTIONS: Array<{ key: SectionKey; label: string; icon: React.ElementType }> = [
  { key: "teams", label: "Team Assignment", icon: Users },
  { key: "budget", label: "Budget", icon: Wallet },
  { key: "squad", label: "Squad Size", icon: Users },
  { key: "overseas", label: "Overseas", icon: Globe },
  { key: "pricing", label: "Base Prices", icon: Coins },
  { key: "bidding", label: "Bidding", icon: Gavel },
  { key: "players", label: "Player Pool", icon: Search },
  { key: "advanced", label: "Advanced", icon: Settings2 },
];

const CUSTOM_PRESETS_KEY = "aa_custom_presets_v1";

export default function ConfigurePage() {
  const router = useRouter();
  const [section, setSection] = useState<SectionKey>("teams");
  const [roomName, setRoomName] = useState("Legends Championship Auction");
  const [hostName, setHostName] = useState("Host Manager");
  const [rules, setRules] = useState<AuctionRules>(() => ({ ...BUILTIN_PRESETS[0].rules }));
  const [customPresets, setCustomPresets] = useState<RulePreset[]>([]);
  const [newPresetName, setNewPresetName] = useState("");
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
    try {
      const saved = localStorage.getItem(CUSTOM_PRESETS_KEY);
      if (saved) setCustomPresets(JSON.parse(saved));
    } catch {
      // ignore
    }
    // Support deep-links like /configure?mode=ipl-2025&style=recreate
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      const m = sp.get("mode") as GameMode | null;
      const st = sp.get("style") as HistoricalPlayStyle | null;
      if (m && isHistoricalMode(m)) {
        const preset = BUILTIN_PRESETS.find((p) => p.rules.mode === m);
        if (preset) {
          const next = JSON.parse(JSON.stringify(preset.rules)) as AuctionRules;
          if (st === "recreate" || st === "draft") next.historicalPlayStyle = st;
          setRules(next);
          setRoomName(`${preset.name}${st === "recreate" ? " (Recreate)" : " (Draft)"}`);
        }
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

  const applyPreset = (preset: RulePreset) => {
    setRules(JSON.parse(JSON.stringify(preset.rules)));
    setRoomName(preset.name);
  };

  const saveNamedPreset = () => {
    const name = newPresetName.trim();
    if (!name) return;
    const preset: RulePreset = {
      id: `custom-${Date.now()}`,
      name,
      description: `${formatINR(rules.startingPurse)} purse • ${rules.minSquadSize}-${rules.maxSquadSize} squad • ${rules.overseasLimitEnabled ? rules.maxOverseasInSquad + " OS" : "Unlimited OS"}`,
      rules: { ...rules, presetId: `custom-${Date.now()}`, presetName: name },
    };
    const next = [...customPresets, preset];
    setCustomPresets(next);
    setNewPresetName("");
    try {
      localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const deleteCustomPreset = (id: string) => {
    const next = customPresets.filter((p) => p.id !== id);
    setCustomPresets(next);
    try {
      localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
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
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-amber-300 mb-1">
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Customizable Rules Engine</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-black text-white tracking-tight">
              Configure Your Auction
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              IPL 2027 rules are defaults — never restrictions. Tune every rule or start from a preset.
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

        {/* Presets Bar */}
        <section className="stadium-panel rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-bold uppercase tracking-[0.18em] text-slate-300">
              Starting Rule Presets
            </h2>
            <div className="flex gap-2">
              <input
                type="text"
                value={newPresetName}
                onChange={(e) => setNewPresetName(e.target.value)}
                placeholder="Save current as…"
                className="bg-slate-950/70 border border-slate-700 rounded-lg px-2.5 py-1 text-xs text-white w-40"
              />
              <button
                type="button"
                onClick={saveNamedPreset}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 px-2.5 py-1 text-xs font-semibold text-amber-300 cursor-pointer"
              >
                <Save className="w-3 h-3" />
                Save
              </button>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {BUILTIN_PRESETS.filter((p) => !isHistoricalMode(p.rules.mode)).map((p) => {
              const active = rules.presetId === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPreset(p)}
                  className={`rounded-xl border p-3 text-left transition-all cursor-pointer ${
                    active
                      ? "bg-amber-400/15 border-amber-400/70 shadow-md"
                      : "bg-slate-900/60 border-slate-800 hover:border-slate-600"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm text-white">{p.name}</span>
                    <span className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                      {p.rules.mode === "legends" ? "Legends" : "IPL 2027"}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1 line-clamp-2">{p.description}</p>
                </button>
              );
            })}
            {customPresets.map((p) => (
              <div
                key={p.id}
                className={`rounded-xl border p-3 flex items-start justify-between gap-2 ${
                  rules.presetId === p.id
                    ? "bg-sky-500/15 border-sky-400/70"
                    : "bg-slate-900/60 border-slate-800"
                }`}
              >
                <button
                  type="button"
                  onClick={() => applyPreset(p)}
                  className="text-left flex-1 cursor-pointer"
                >
                  <div className="font-bold text-sm text-sky-200">{p.name}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">{p.description}</div>
                </button>
                <button
                  type="button"
                  onClick={() => deleteCustomPreset(p.id)}
                  aria-label={`Delete preset ${p.name}`}
                  className="text-slate-500 hover:text-rose-400 p-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          {/* Dedicated Full-Width Historical IPL Auctions Group (2022–2025) */}
          <div className="pt-3 border-t border-slate-800/80 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-amber-300">
                Historical IPL Auctions (2022–2025)
              </div>
              <Link href="/historical" className="text-[11px] font-semibold text-sky-300 hover:text-sky-200">
                Explore Archive &amp; Results →
              </Link>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {HISTORICAL_SEASONS.map((s) => {
                const preset = BUILTIN_PRESETS.find((p) => p.rules.mode === s.seasonId);
                const active = rules.mode === s.seasonId;
                const count = getRecordsForSeason(s.seasonId).length;
                return (
                  <button
                    key={s.seasonId}
                    type="button"
                    onClick={() => preset && applyPreset(preset)}
                    className={`rounded-xl border p-3 text-left transition-all cursor-pointer ${
                      active
                        ? "bg-amber-400/15 border-amber-400"
                        : "bg-slate-900/60 border-slate-800 hover:border-slate-600"
                    }`}
                    style={{ borderTop: `3px solid ${s.accentColor}` }}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-black text-white text-sm">IPL {s.year}</span>
                      <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                        {s.auctionType === "Mega Auction" ? "MEGA" : "MINI"}
                      </span>
                    </div>
                    <div className="text-[10px] text-amber-300 font-semibold mt-1 tabular-nums">
                      {formatINR(s.totalPurse)} • {count} verified
                    </div>
                    <div className="text-[10px] text-slate-400 truncate mt-0.5">{s.auctionDate}</div>
                  </button>
                );
              })}
            </div>

            {isHistoricalMode(rules.mode) && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-950/70 border border-slate-800 px-3.5 py-2.5 text-xs">
                <span className="text-slate-300 font-semibold">
                  Historical Gameplay Style (IPL {rules.mode.slice(4)}):
                </span>
                <div className="flex gap-1.5">
                  {(
                    [
                      ["recreate", "Recreate Original Auction"],
                      ["draft", "Custom Historical Draft"],
                    ] as const
                  ).map(([st, lbl]) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setRules((r) => ({ ...r, historicalPlayStyle: st }))}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-bold border cursor-pointer ${
                        (rules.historicalPlayStyle || "draft") === st
                          ? "bg-amber-400 text-slate-950 border-amber-300"
                          : "bg-slate-900 text-slate-300 border-slate-700"
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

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
                        ? "bg-amber-400 text-slate-950 shadow-sm"
                        : "text-slate-300 hover:text-white hover:bg-slate-800/70"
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
                      <input
                        type="number"
                        min={0}
                        max={200}
                        step={5}
                        value={Math.round(rules.minReservePerRemainingSlot / LAKH)}
                        onChange={(e) =>
                          setRules((r) => ({
                            ...r,
                            minReservePerRemainingSlot: Math.max(0, Number(e.target.value)) * LAKH,
                          }))
                        }
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white tabular-nums"
                      />
                    </label>
                    <label className="space-y-1.5">
                      <span className="text-xs font-semibold text-slate-300">
                        Max Spend per Player (Cr, 0 = Unlimited)
                      </span>
                      <input
                        type="number"
                        min={0}
                        max={200}
                        step={1}
                        value={rules.maxSpendPerPlayer ? Math.round(rules.maxSpendPerPlayer / CRORE) : 0}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setRules((r) => ({
                            ...r,
                            maxSpendPerPlayer: v > 0 ? v * CRORE : null,
                          }));
                        }}
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white tabular-nums"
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
                            <input
                              type="number"
                              min={10}
                              max={300}
                              value={Math.round((rules.customTeamPurses[f.id] ?? rules.startingPurse) / CRORE)}
                              onChange={(e) =>
                                setRules((r) => ({
                                  ...r,
                                  customTeamPurses: {
                                    ...r.customTeamPurses,
                                    [f.id]: Math.max(10, Number(e.target.value)) * CRORE,
                                  },
                                }))
                              }
                              className="w-20 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs text-right text-amber-300 tabular-nums"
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
                        <input
                          type="number"
                          min={1}
                          max={30}
                          value={rules[key as "minSquadSize" | "targetSquadSize" | "maxSquadSize"]}
                          onChange={(e) =>
                            setRules((r) => ({ ...r, [key]: Math.max(1, Number(e.target.value)) }))
                          }
                          className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white tabular-nums"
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

              {section === "overseas" && (
                <div className="space-y-5">
                  <h3 className="text-lg font-bold text-white">Overseas Player Restrictions</h3>
                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <div>
                      <div className="text-sm font-medium text-white">Enable Overseas Player Limits</div>
                      <div className="text-xs text-slate-400">
                        Turn OFF for unlimited overseas dream teams. Rankings automatically adapt!
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={rules.overseasLimitEnabled}
                      onChange={(e) => setRules((r) => ({ ...r, overseasLimitEnabled: e.target.checked }))}
                      className="w-5 h-5 accent-amber-400"
                    />
                  </label>

                  {rules.overseasLimitEnabled && (
                    <div className="grid sm:grid-cols-2 gap-4">
                      <label className="space-y-1.5">
                        <span className="text-xs font-semibold text-slate-300">Max Overseas in Squad</span>
                        <input
                          type="number"
                          min={0}
                          max={25}
                          value={rules.maxOverseasInSquad}
                          onChange={(e) => setRules((r) => ({ ...r, maxOverseasInSquad: Math.max(0, Number(e.target.value)) }))}
                          className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white tabular-nums"
                        />
                      </label>
                      <label className="space-y-1.5">
                        <span className="text-xs font-semibold text-slate-300">Max Overseas in Playing XI</span>
                        <input
                          type="number"
                          min={0}
                          max={11}
                          value={rules.maxOverseasInXI}
                          onChange={(e) => setRules((r) => ({ ...r, maxOverseasInXI: Math.max(0, Number(e.target.value)) }))}
                          className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white tabular-nums"
                        />
                      </label>
                    </div>
                  )}

                  <div className="pt-3 border-t border-slate-800 space-y-3">
                    <label className="flex items-center justify-between gap-3 cursor-pointer">
                      <div>
                        <div className="text-sm font-medium text-white">
                          IPL 2027 Mini-Auction Overseas Fee Cap Rule
                        </div>
                        <div className="text-xs text-slate-400">
                          Full winning bid deducts from team purse; player payout capped with surplus logged to welfare fund.
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={rules.overseasFeeCapEnabled}
                        onChange={(e) => setRules((r) => ({ ...r, overseasFeeCapEnabled: e.target.checked }))}
                        className="w-5 h-5 accent-amber-400"
                      />
                    </label>
                    {rules.overseasFeeCapEnabled && (
                      <label className="block space-y-1 max-w-xs">
                        <span className="text-xs font-semibold text-slate-300">Overseas Fee Cap (Crore)</span>
                        <input
                          type="number"
                          min={5}
                          max={50}
                          value={Math.round(rules.overseasFeeCapAmount / CRORE)}
                          onChange={(e) =>
                            setRules((r) => ({
                              ...r,
                              overseasFeeCapAmount: Math.max(1, Number(e.target.value)) * CRORE,
                            }))
                          }
                          className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white tabular-nums"
                        />
                      </label>
                    )}
                  </div>
                </div>
              )}

              {section === "pricing" && (
                <div className="space-y-5">
                  <h3 className="text-lg font-bold text-white">Player Base Price Brackets</h3>
                  <div className="grid sm:grid-cols-2 gap-4">
                    <label className="space-y-1.5">
                      <span className="text-xs font-semibold text-slate-300">Minimum Base Price (Lakhs)</span>
                      <input
                        type="number"
                        min={5}
                        max={200}
                        step={5}
                        value={Math.round(rules.minBasePrice / LAKH)}
                        onChange={(e) =>
                          setRules((r) => ({ ...r, minBasePrice: Math.max(5, Number(e.target.value)) * LAKH }))
                        }
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white tabular-nums"
                      />
                    </label>
                    <label className="space-y-1.5">
                      <span className="text-xs font-semibold text-slate-300">Maximum Base Price (Lakhs)</span>
                      <input
                        type="number"
                        min={10}
                        max={500}
                        step={10}
                        value={Math.round(rules.maxBasePrice / LAKH)}
                        onChange={(e) =>
                          setRules((r) => ({ ...r, maxBasePrice: Math.max(10, Number(e.target.value)) * LAKH }))
                        }
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white tabular-nums"
                      />
                    </label>
                  </div>
                  <div className="space-y-2">
                    <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Active Brackets
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {rules.basePriceCategories.map((c) => (
                        <span
                          key={c}
                          className="rounded-lg bg-slate-800/90 border border-slate-700 px-3 py-1 text-xs font-semibold text-amber-200 tabular-nums"
                        >
                          {formatINR(c)}
                        </span>
                      ))}
                    </div>
                  </div>
                  <label className="flex items-center justify-between gap-3 pt-2 border-t border-slate-800 cursor-pointer">
                    <div>
                      <div className="text-sm font-medium text-white">Automatic Base-Price Clamping</div>
                      <div className="text-xs text-slate-400">
                        Automatically clamps dataset base prices inside your min–max range.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={rules.autoBasePriceEnabled}
                      onChange={(e) => setRules((r) => ({ ...r, autoBasePriceEnabled: e.target.checked }))}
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
                      <input
                        type="number"
                        min={5}
                        max={60}
                        value={rules.resetSecondsOnBid}
                        onChange={(e) =>
                          setRules((r) => ({ ...r, resetSecondsOnBid: Math.max(5, Number(e.target.value)) }))
                        }
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white tabular-nums"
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
                        <input
                          type="number"
                          min={1}
                          max={30}
                          value={rules.finalCallSeconds ?? 3}
                          onChange={(e) => setRules((r) => ({ ...r, finalCallSeconds: Math.max(1, Math.min(30, Number(e.target.value))) }))}
                          className="w-20 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-right text-amber-300 tabular-nums"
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
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-lg font-bold text-white">Player Pool Selection</h3>
                    <div className="flex gap-2">
                      {(["legends", "ipl-2027"] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() =>
                            setRules((r) => ({
                              ...createBaseRules(m),
                              startingPurse: r.startingPurse,
                              excludedPlayerIds: [],
                            }))
                          }
                          className={`rounded-xl px-3.5 py-1.5 text-xs font-bold border cursor-pointer ${
                            rules.mode === m
                              ? "bg-amber-400 text-slate-950 border-amber-300"
                              : "bg-slate-900 border-slate-700 text-slate-300"
                          }`}
                        >
                          {m === "legends" ? "Legends (200)" : "IPL 2027 (193)"}
                        </button>
                      ))}
                    </div>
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
                        <input
                          type="number"
                          min={0.2}
                          max={5}
                          step={0.1}
                          value={customBaseCr}
                          onChange={(e) => setCustomBaseCr(Number(e.target.value))}
                          className="w-16 bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 text-white"
                        />
                      </label>
                      <label className="flex items-center gap-1.5">
                        OVR Rating:
                        <input
                          type="number"
                          min={60}
                          max={99}
                          value={customRating}
                          onChange={(e) => setCustomRating(Number(e.target.value))}
                          className="w-16 bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 text-white"
                        />
                      </label>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    {isHistoricalMode(rules.mode) && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-sky-500/10 border border-sky-500/30 px-3 py-2 text-xs">
                        <span className="text-sky-200 font-semibold">
                          Historical {rules.mode.slice(4)} Mode:
                        </span>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setRules((r) => ({ ...r, historicalPlayStyle: "draft", excludedPlayerIds: [] }))
                            }
                            className={`rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                              (rules.historicalPlayStyle || "draft") === "draft"
                                ? "bg-amber-400 text-slate-950"
                                : "bg-slate-900 text-slate-300 border border-slate-700"
                            }`}
                          >
                            Mode A: Complete Squad Pool
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setRules((r) => ({ ...r, historicalPlayStyle: "recreate", excludedPlayerIds: [] }))
                            }
                            className={`rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                              rules.historicalPlayStyle === "recreate"
                                ? "bg-amber-400 text-slate-950"
                                : "bg-slate-900 text-slate-300 border border-slate-700"
                            }`}
                          >
                            Mode B: Recreate Auction
                          </button>
                        </div>
                      </div>
                    )}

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
                      const override = rules.basePriceOverrides[p.id];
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
                                <span className="ml-1.5 text-[10px] font-bold text-amber-300">
                                  ({p.currentFranchise})
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {p.country} • {p.primaryRole} • {p.acquisitionStatus} • OVR {p.overallRating}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <input
                              type="number"
                              min={10}
                              max={500}
                              step={10}
                              aria-label={`Base price in lakhs for ${p.fullName}`}
                              value={Math.round((override ?? p.basePrice) / LAKH)}
                              onChange={(e) =>
                                setRules((r) => ({
                                  ...r,
                                  basePriceOverrides: {
                                    ...r.basePriceOverrides,
                                    [p.id]: Math.max(5, Number(e.target.value)) * LAKH,
                                  },
                                }))
                              }
                              className="w-16 bg-slate-950 border border-slate-700 rounded px-1.5 py-1 text-right text-amber-300 tabular-nums"
                            />
                            <span className="text-[10px] text-slate-500">L</span>
                            <button
                              type="button"
                              onClick={() => toggleExcludePlayer(p.id)}
                              className={`rounded-lg px-2 py-1 font-semibold border cursor-pointer ${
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
                        <option value="marquee_first">Marquee Players First, then by Role</option>
                        <option value="grouped_by_role">Grouped by Player Role (Shuffled)</option>
                        <option value="random">Fully Random Order</option>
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
            <h2 className="text-xs font-black uppercase tracking-[0.2em] text-amber-300">
              Auction Configuration
            </h2>
            <dl className="space-y-2.5 text-sm">
              {[
                [
                  "Mode",
                  rules.mode === "legends"
                    ? "Legends Auction"
                    : rules.mode === "ipl-2027"
                    ? "Current IPL 2027"
                    : `Historical IPL ${rules.mode.slice(4)} (${rules.historicalPlayStyle === "recreate" ? "Recreate" : "Draft"})`,
                ],
                ["Participating Teams", `${teamSummary.total} franchises`],
                ["Team Control", `${teamSummary.human}H / ${teamSummary.ai}AI / ${teamSummary.open} Open`],
                ["Active Player Pool", `${activePool.length} players`],
                ["Starting Purse", rules.allowCustomTeamPurses ? "Custom per team" : formatINR(rules.startingPurse)],
                ["Squad Size", rules.minSquadSize === rules.maxSquadSize ? `${rules.minSquadSize} players` : `${rules.minSquadSize}–${rules.maxSquadSize} players`],
                ["Overseas Limit", rules.overseasLimitEnabled ? `${rules.maxOverseasInSquad} squad / ${rules.maxOverseasInXI} XI` : "Unlimited"],
                ["Base Prices", `${formatINR(rules.minBasePrice)} – ${formatINR(rules.maxBasePrice)}`],
                ["Bidding Increments", rules.bidIncrementMode === "official_ipl_2027" ? "Official IPL Tiered" : "Custom Buttons"],
                ["Countdown", `${rules.countdownSeconds}s / reset ${rules.resetSecondsOnBid}s`],
                ["AI Difficulty", teamSummary.ai > 0 ? rules.aiDifficulty.toUpperCase() : "NO AI"],
              ].map(([k, v]) => (
                <div key={k} className="flex items-center justify-between gap-2 border-b border-slate-800/80 pb-2">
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
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 font-black py-3.5 text-sm shadow-lg shadow-amber-500/20 transition-all cursor-pointer"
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
