"use client";

import { useState } from "react";
import { Bot, ChevronDown, ChevronUp, DoorOpen, User, Users } from "lucide-react";
import { TeamCrest } from "@/components/TeamCrest";
import {
  PERSONALITY_PROFILES,
  SELECTABLE_PERSONALITIES,
} from "@/lib/ai/types";
import { getSelectedTeamIds } from "@/lib/auction/rules";
import { FRANCHISES } from "@/lib/format";
import type {
  AIDifficulty,
  AIPersonality,
  AIStrategyConfig,
  AuctionRules,
  TeamAssignmentConfig,
  TeamAssignmentType,
} from "@/lib/types";

interface TeamAssignmentStepProps {
  rules: AuctionRules;
  onChange: (next: AuctionRules) => void;
}

const SLIDER_KEYS: Array<{ key: keyof AIStrategyConfig; label: string }> = [
  { key: "aggressiveness", label: "Aggressiveness" },
  { key: "budgetDiscipline", label: "Budget Discipline" },
  { key: "starPreference", label: "Star Preference" },
  { key: "youthPreference", label: "Youth Preference" },
  { key: "overseasPreference", label: "Overseas Preference" },
  { key: "riskTolerance", label: "Risk Tolerance" },
  { key: "roleBalancePriority", label: "Role Balance" },
  { key: "biddingWarWillingness", label: "Bidding War" },
];

export function TeamAssignmentStep({ rules, onChange }: TeamAssignmentStepProps) {
  const [expandedAiTeam, setExpandedAiTeam] = useState<string | null>(null);

  const selectedIds = getSelectedTeamIds(rules);
  const teamCount = rules.teamCount ?? selectedIds.length;
  const assignments = rules.teamAssignments || {};

  const getTeamCfg = (id: string): TeamAssignmentConfig => {
    const f = FRANCHISES.find((x) => x.id === id)!;
    const existing = assignments[id];
    return {
      teamId: id,
      controller: existing?.controller ?? "ai",
      customName: existing?.customName,
      maxHumans: existing?.maxHumans ?? 1,
      allowMultipleHumans: existing?.allowMultipleHumans ?? false,
      allowAiTakeover: existing?.allowAiTakeover ?? true,
      allowHumanTakeover: existing?.allowHumanTakeover ?? false,
      aiPersonality: existing?.aiPersonality ?? f.defaultPersonality,
      aiDifficulty: existing?.aiDifficulty ?? rules.aiDifficulty,
      aiStrategy: existing?.aiStrategy,
    };
  };

  const updateTeamCfg = (id: string, patch: Partial<TeamAssignmentConfig>) => {
    const prev = getTeamCfg(id);
    const merged: TeamAssignmentConfig = { ...prev, ...patch };
    const nextAssignments = { ...assignments, [id]: merged };
    const humanTeams = selectedIds.filter(
      (tid) => (nextAssignments[tid]?.controller ?? "ai") === "human"
    ).length;
    onChange({
      ...rules,
      teamCount: selectedIds.length,
      selectedTeamIds: selectedIds,
      teamAssignments: nextAssignments,
      humanTeamCount: humanTeams,
    });
  };

  const setParticipatingCount = (count: number) => {
    const safe = Math.max(2, Math.min(10, count));
    let nextIds = [...selectedIds];
    if (nextIds.length > safe) {
      nextIds = nextIds.slice(0, safe);
    } else if (nextIds.length < safe) {
      for (const f of FRANCHISES) {
        if (nextIds.length >= safe) break;
        if (!nextIds.includes(f.id)) nextIds.push(f.id);
      }
    }
    const nextAssignments: Record<string, TeamAssignmentConfig> = {};
    for (const id of nextIds) {
      nextAssignments[id] = getTeamCfg(id);
    }
    onChange({
      ...rules,
      teamCount: safe,
      selectedTeamIds: nextIds,
      teamAssignments: nextAssignments,
    });
  };

  const toggleFranchise = (id: string) => {
    const included = selectedIds.includes(id);
    let nextIds: string[];
    if (included) {
      if (selectedIds.length <= 2) return;
      nextIds = selectedIds.filter((x) => x !== id);
    } else {
      if (selectedIds.length >= 10) return;
      nextIds = [...selectedIds, id];
    }
    const nextAssignments: Record<string, TeamAssignmentConfig> = {};
    for (const tid of nextIds) {
      nextAssignments[tid] = getTeamCfg(tid);
    }
    onChange({
      ...rules,
      teamCount: nextIds.length,
      selectedTeamIds: nextIds,
      teamAssignments: nextAssignments,
    });
  };

  const applyDistribution = (mode: "all_human" | "all_ai" | "all_open" | "mixed" | "solo_plus_ai") => {
    const nextAssignments: Record<string, TeamAssignmentConfig> = {};
    selectedIds.forEach((id, idx) => {
      let controller: TeamAssignmentType = "ai";
      if (mode === "all_human") controller = "human";
      else if (mode === "all_open") controller = "open";
      else if (mode === "all_ai") controller = "ai";
      else if (mode === "solo_plus_ai") controller = idx === 0 ? "human" : "ai";
      else if (mode === "mixed") controller = idx < Math.ceil(selectedIds.length / 2) ? "human" : "ai";
      nextAssignments[id] = { ...getTeamCfg(id), controller };
    });
    const humanTeams = selectedIds.filter((tid) => nextAssignments[tid].controller === "human").length;
    onChange({
      ...rules,
      teamCount: selectedIds.length,
      selectedTeamIds: selectedIds,
      teamAssignments: nextAssignments,
      humanTeamCount: humanTeams,
    });
  };

  const humanCount = selectedIds.filter((id) => getTeamCfg(id).controller === "human").length;
  const aiCount = selectedIds.filter((id) => getTeamCfg(id).controller === "ai").length;
  const openCount = selectedIds.filter((id) => getTeamCfg(id).controller === "open").length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-white">Team Assignment &amp; Participating Teams</h3>
          <p className="text-xs text-slate-400">
            Choose 2–10 participating franchises. Unselected franchises do NOT enter the backend auction.
            The Auctioneer remains separate and never counts as a team.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs font-bold tabular-nums">
          <span className="px-2 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
            Human: {humanCount}
          </span>
          <span className="px-2 py-1 rounded-lg bg-sky-500/15 text-sky-300 border border-sky-500/30">
            AI: {aiCount}
          </span>
          <span className="px-2 py-1 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/30">
            Open: {openCount}
          </span>
        </div>
      </div>

      {/* Number of Participating Teams */}
      <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-amber-300">
            Number of Participating Teams: {teamCount}
          </span>
          <div className="flex flex-wrap gap-1.5">
            {[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setParticipatingCount(n)}
                className={`w-8 h-8 rounded-lg text-xs font-black border cursor-pointer transition-colors ${
                  selectedIds.length === n
                    ? "bg-amber-400 text-slate-950 border-amber-300"
                    : "bg-slate-950 text-slate-300 border-slate-700 hover:border-slate-500"
                }`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>

        {/* Franchise toggle chips */}
        <div className="flex flex-wrap gap-1.5 pt-1">
          {FRANCHISES.map((f) => {
            const active = selectedIds.includes(f.id);
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => toggleFranchise(f.id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold border cursor-pointer transition-all ${
                  active
                    ? "bg-slate-800 text-white border-amber-400/60"
                    : "bg-slate-950/60 text-slate-500 border-slate-800 hover:text-slate-300"
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: active ? f.primaryColor : "#475569" }}
                />
                {f.code}
              </button>
            );
          })}
        </div>

        {/* Quick Distribution Helpers */}
        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-800/80">
          <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold mr-1">
            Quick Fill:
          </span>
          {(
            [
              ["all_human", "All Human (0 AI)"],
              ["all_ai", "All AI (0 Human)"],
              ["mixed", "Mixed 50/50"],
              ["solo_plus_ai", "1 Human + Rest AI"],
              ["all_open", "All Open"],
            ] as const
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              onClick={() => applyDistribution(mode)}
              className="rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 px-2.5 py-1 text-[10px] font-semibold text-slate-200 cursor-pointer"
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Individual Franchise Assignment Cards */}
      <div className="grid sm:grid-cols-2 gap-3">
        {selectedIds.map((id) => {
          const f = FRANCHISES.find((x) => x.id === id)!;
          const cfg = getTeamCfg(id);
          const isAi = cfg.controller === "ai";
          const isExpanded = expandedAiTeam === id;
          const activeStrategy: AIStrategyConfig = {
            ...PERSONALITY_PROFILES[cfg.aiPersonality].defaults,
            ...(cfg.aiStrategy || {}),
            personality: cfg.aiPersonality,
            difficulty: cfg.aiDifficulty,
          };

          return (
            <div
              key={id}
              className="rounded-2xl bg-slate-900/75 border border-slate-800 p-3.5 space-y-3"
              style={{ borderTop: `3px solid ${f.primaryColor}` }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <TeamCrest
                    code={f.code}
                    primaryColor={f.primaryColor}
                    accentColor={f.accentColor}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-black text-white truncate">{f.name}</div>
                    <div className="text-[10px] text-slate-400">{f.city}</div>
                  </div>
                </div>
                <span
                  className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full ${
                    cfg.controller === "human"
                      ? "bg-emerald-500/20 text-emerald-300"
                      : cfg.controller === "ai"
                      ? "bg-sky-500/20 text-sky-300"
                      : "bg-amber-500/20 text-amber-300"
                  }`}
                >
                  {cfg.controller}
                </span>
              </div>

              {/* Controller Switch */}
              <div className="grid grid-cols-3 gap-1 bg-slate-950/80 p-1 rounded-xl border border-slate-800">
                {(
                  [
                    ["human", "Human", User],
                    ["ai", "AI", Bot],
                    ["open", "Open", DoorOpen],
                  ] as const
                ).map(([type, label, Icon]) => {
                  const selected = cfg.controller === type;
                  return (
                    <button
                      key={type}
                      type="button"
                      onClick={() => updateTeamCfg(id, { controller: type })}
                      className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-bold transition-colors cursor-pointer ${
                        selected
                          ? type === "human"
                            ? "bg-emerald-500 text-slate-950"
                            : type === "ai"
                            ? "bg-sky-500 text-slate-950"
                            : "bg-amber-400 text-slate-950"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      <Icon className="w-3 h-3" />
                      {label}
                    </button>
                  );
                })}
              </div>

              {/* AI-Only Controls */}
              {isAi ? (
                <div className="space-y-2 pt-1">
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-0.5">
                      <span className="text-[10px] font-semibold text-slate-400">AI Personality</span>
                      <select
                        value={cfg.aiPersonality}
                        onChange={(e) => {
                          const p = e.target.value as AIPersonality;
                          updateTeamCfg(id, {
                            aiPersonality: p,
                            aiStrategy: { ...PERSONALITY_PROFILES[p].defaults },
                          });
                        }}
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-[11px] text-white"
                      >
                        {SELECTABLE_PERSONALITIES.map((p) => (
                          <option key={p} value={p}>
                            {PERSONALITY_PROFILES[p].label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[10px] font-semibold text-slate-400">Difficulty</span>
                      <select
                        value={cfg.aiDifficulty}
                        onChange={(e) =>
                          updateTeamCfg(id, { aiDifficulty: e.target.value as AIDifficulty })
                        }
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-[11px] text-white"
                      >
                        <option value="easy">Easy</option>
                        <option value="medium">Medium</option>
                        <option value="hard">Hard</option>
                        <option value="expert">Expert</option>
                      </select>
                    </label>
                  </div>

                  <button
                    type="button"
                    onClick={() => setExpandedAiTeam(isExpanded ? null : id)}
                    className="w-full flex items-center justify-between text-[10px] font-semibold text-sky-300 bg-sky-500/10 border border-sky-500/20 rounded-lg px-2.5 py-1 cursor-pointer"
                  >
                    <span>Custom AI Strategy Sliders</span>
                    {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                  </button>

                  {isExpanded && (
                    <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-slate-950/80 border border-slate-800">
                      {SLIDER_KEYS.map(({ key, label }) => {
                        const val = Number(activeStrategy[key] ?? 50);
                        return (
                          <label key={key} className="space-y-0.5 text-[10px]">
                            <div className="flex justify-between text-slate-300">
                              <span>{label}</span>
                              <span className="tabular-nums text-amber-300 font-bold">{val}</span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              value={val}
                              onChange={(e) =>
                                updateTeamCfg(id, {
                                  aiStrategy: {
                                    ...activeStrategy,
                                    [key]: Number(e.target.value),
                                  },
                                })
                              }
                              className="w-full accent-sky-400 h-1"
                            />
                          </label>
                        );
                      })}
                    </div>
                  )}

                  <label className="flex items-center justify-between text-[10px] text-slate-300 cursor-pointer pt-0.5">
                    <span>Allow Human Takeover</span>
                    <input
                      type="checkbox"
                      checked={cfg.allowHumanTakeover}
                      onChange={(e) =>
                        updateTeamCfg(id, { allowHumanTakeover: e.target.checked })
                      }
                      className="accent-amber-400"
                    />
                  </label>
                </div>
              ) : (
                /* Human / Open Controls */
                <div className="space-y-2 pt-1 text-[10px] text-slate-300">
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={cfg.allowMultipleHumans}
                        onChange={(e) =>
                          updateTeamCfg(id, {
                            allowMultipleHumans: e.target.checked,
                            maxHumans: e.target.checked ? Math.max(2, cfg.maxHumans) : 1,
                          })
                        }
                        className="accent-emerald-400"
                      />
                      <Users className="w-3 h-3 text-emerald-400" />
                      <span>Multi-human</span>
                    </label>
                    {cfg.allowMultipleHumans && (
                      <label className="flex items-center gap-1">
                        Max:
                        <input
                          type="number"
                          min={2}
                          max={6}
                          value={cfg.maxHumans}
                          onChange={(e) =>
                            updateTeamCfg(id, { maxHumans: Math.max(2, Math.min(6, Number(e.target.value))) })
                          }
                          className="w-11 bg-slate-950 border border-slate-700 rounded px-1 py-0.5 text-center text-white"
                        />
                      </label>
                    )}
                  </div>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Allow AI Takeover on Disconnect</span>
                    <input
                      type="checkbox"
                      checked={cfg.allowAiTakeover}
                      onChange={(e) =>
                        updateTeamCfg(id, { allowAiTakeover: e.target.checked })
                      }
                      className="accent-amber-400"
                    />
                  </label>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
