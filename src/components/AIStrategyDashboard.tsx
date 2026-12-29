"use client";

import { useState } from "react";
import { Bot, Brain, ChevronDown, ChevronUp, ShieldCheck } from "lucide-react";
import { PERSONALITY_PROFILES } from "@/lib/ai/types";
import { formatINR } from "@/lib/format";
import type { AuctionRoomState } from "@/lib/types";

interface AIStrategyDashboardProps {
  room: AuctionRoomState;
}

/**
 * Auctioneer-only AI Director monitoring panel.
 * Displays each AI team's live squad plan, missing roles, priorities, budget health,
 * and recent structured decision logs with itemized ₹ reasoning.
 * Server sanitization guarantees rival human players never receive these logs.
 */
export function AIStrategyDashboard({ room }: AIStrategyDashboardProps) {
  const [open, setOpen] = useState(false);
  const [selectedTeamId, setSelectedTeamId] = useState<string>("ALL");

  const aiTeams = room.teams.filter((t) => t.isBot && t.controlMode !== "open");
  const logs = room.aiDecisionLogs || [];
  const snapshots = room.aiSnapshots || {};

  if (aiTeams.length === 0) {
    return (
      <div className="stadium-panel rounded-2xl px-3.5 py-2.5 flex items-center justify-between text-[11px] text-slate-400">
        <span className="flex items-center gap-2 font-bold uppercase tracking-[0.14em]">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
          <span>Human-Only Auction (0 AI Teams)</span>
        </span>
      </div>
    );
  }

  const filteredLogs = logs
    .filter((l) => selectedTeamId === "ALL" || l.teamId === selectedTeamId)
    .slice(0, 12);

  return (
    <div className="stadium-panel rounded-2xl overflow-hidden border border-sky-500/30">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 bg-sky-950/50 hover:bg-sky-900/40 text-left cursor-pointer"
      >
        <span className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-sky-200">
          <Brain className="w-3.5 h-3.5 text-sky-400" />
          <span>AI Strategy Dashboard (Auctioneer)</span>
          <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[9px] text-sky-300 tabular-nums">
            {aiTeams.length} AI
          </span>
        </span>
        {open ? (
          <ChevronUp className="w-3.5 h-3.5 text-sky-300" />
        ) : (
          <ChevronDown className="w-3.5 h-3.5 text-sky-300" />
        )}
      </button>

      {open && (
        <div className="p-3 border-t border-slate-800/80 space-y-3 text-xs">
          {/* AI Teams Matrix */}
          <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
            {aiTeams.map((t) => {
              const snap = snapshots[t.id];
              const personalityLabel =
                PERSONALITY_PROFILES[snap?.personality || t.aiPersonality]?.label || t.aiPersonality;
              const diff = snap?.difficulty || t.tempAiDifficulty || t.aiStrategy?.difficulty || room.rules.aiDifficulty;
              return (
                <div
                  key={t.id}
                  className="rounded-xl bg-slate-950/75 border border-slate-800 p-2.5 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-bold text-white">
                      <Bot className="w-3.5 h-3.5 text-sky-400" />
                      <span>{t.code}</span>
                      <span className="text-[9px] font-semibold uppercase px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300">
                        {diff}
                      </span>
                    </div>
                    <span className="text-[11px] font-bold text-amber-300 tabular-nums">
                      {formatINR(t.remainingPurse)}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-400 flex flex-wrap justify-between gap-1">
                    <span>{personalityLabel}</span>
                    <span className="tabular-nums">
                      {t.rosterPlayerIds.length}/{room.rules.maxSquadSize} • {snap?.phase || "EARLY"} •{" "}
                      <strong className={
                        snap?.budgetHealth === "CRITICAL"
                          ? "text-rose-400"
                          : snap?.budgetHealth === "TIGHT"
                          ? "text-amber-300"
                          : "text-emerald-300"
                      }>
                        {snap?.budgetHealth || "HEALTHY"}
                      </strong>
                    </span>
                  </div>
                  {snap && snap.topPriorities.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {snap.topPriorities.slice(0, 3).map((pr) => (
                        <span
                          key={pr}
                          className="text-[9px] px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-200"
                        >
                          Need: {pr}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Decision Reasoning Log */}
          <div className="space-y-2 border-t border-slate-800 pt-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                Live AI Decision Log
              </span>
              <select
                value={selectedTeamId}
                onChange={(e) => setSelectedTeamId(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-0.5 text-[10px] text-white"
              >
                <option value="ALL">All AI Teams</option>
                {aiTeams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.code}
                  </option>
                ))}
              </select>
            </div>

            {filteredLogs.length === 0 ? (
              <p className="text-[10px] text-slate-500 py-2 text-center">
                Waiting for AI Director evaluations on active lot…
              </p>
            ) : (
              <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                {filteredLogs.map((entry) => (
                  <div
                    key={entry.id}
                    className="rounded-lg bg-slate-950/80 border border-slate-800/90 p-2 text-[10px] space-y-1"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-bold text-white truncate">
                        {entry.teamCode} → {entry.playerName}
                      </span>
                      <span
                        className={`font-black uppercase px-1.5 py-0.5 rounded text-[9px] shrink-0 ${
                          entry.action === "BID"
                            ? "bg-emerald-500/20 text-emerald-300"
                            : entry.action === "STOP"
                            ? "bg-rose-500/20 text-rose-300"
                            : "bg-slate-800 text-slate-300"
                        }`}
                      >
                        {entry.action}
                        {entry.proposedBid ? ` ${formatINR(entry.proposedBid)}` : ""}
                      </span>
                    </div>
                    <div className="text-slate-400 leading-snug">{entry.explanation}</div>
                    <div className="flex flex-wrap justify-between gap-1 text-[9px] text-slate-500 tabular-nums">
                      <span>Max: <strong className="text-amber-300">{formatINR(entry.maxBid)}</strong></span>
                      <span>Priority: {entry.priority}</span>
                      <span>Conf: {entry.confidence}%</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
