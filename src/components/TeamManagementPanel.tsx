"use client";

import { useState } from "react";
import { Bot, ChevronDown, ChevronUp, DoorOpen, Settings, User } from "lucide-react";
import { TeamCrest } from "@/components/TeamCrest";
import { formatINR } from "@/lib/format";
import type { AuctionRoomState, TeamAssignmentType } from "@/lib/types";

interface TeamManagementPanelProps {
  room: AuctionRoomState;
  onConfigureController: (payload: {
    teamId: string;
    controller?: TeamAssignmentType;
    allowAiTakeover?: boolean;
    reason?: string;
  }) => Promise<void>;
}

/**
 * Auctioneer-only Team Management Panel.
 * Safely converts franchises between HUMAN / AI / OPEN with confirmation during
 * active auctions, strictly preserving squads and remaining purses.
 */
export function TeamManagementPanel({ room, onConfigureController }: TeamManagementPanelProps) {
  const [open, setOpen] = useState(false);
  const [busyTeamId, setBusyTeamId] = useState<string | null>(null);

  const handleChange = async (teamId: string, teamName: string, next: TeamAssignmentType) => {
    if (room.status === "running" || room.status === "paused") {
      const ok = window.confirm(
        `Change ${teamName} controller to ${next.toUpperCase()} during the live auction? Its squad and remaining purse will be 100% preserved.`
      );
      if (!ok) return;
    }
    setBusyTeamId(teamId);
    try {
      await onConfigureController({
        teamId,
        controller: next,
        reason: `Auctioneer switched ${teamName} to ${next.toUpperCase()}`,
      });
    } finally {
      setBusyTeamId(null);
    }
  };

  return (
    <div className="stadium-panel rounded-2xl overflow-hidden border border-amber-500/25">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 bg-slate-900/80 hover:bg-slate-800/80 text-left cursor-pointer"
      >
        <span className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-amber-200">
          <Settings className="w-3.5 h-3.5 text-amber-400" />
          <span>Team Management</span>
          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] text-amber-300 tabular-nums">
            {room.teams.length} teams
          </span>
        </span>
        {open ? (
          <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
        ) : (
          <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
        )}
      </button>

      {open && (
        <div className="p-3 border-t border-slate-800/80 space-y-2 max-h-72 overflow-y-auto text-[11px]">
          {room.teams.map((t) => {
            const mode = t.controlMode || (t.isBot ? "ai" : "human");
            const managers = room.participants.filter((p) => t.managerIds.includes(p.id));
            return (
              <div
                key={t.id}
                className="rounded-xl bg-slate-950/75 border border-slate-800 p-2.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <TeamCrest
                      code={t.code}
                      primaryColor={t.primaryColor}
                      accentColor={t.accentColor}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="font-bold text-white truncate">{t.code}</div>
                      <div className="text-[10px] text-slate-400 tabular-nums">
                        {formatINR(t.remainingPurse)} • {t.rosterPlayerIds.length}/{room.rules.maxSquadSize}
                      </div>
                    </div>
                  </div>
                  <div className="text-right text-[9px] text-slate-400 shrink-0">
                    {managers.length > 0 ? (
                      <span className="text-emerald-300 font-semibold">
                        {managers.map((m) => m.name).join(", ")}
                      </span>
                    ) : mode === "ai" || mode === "temp_ai" ? (
                      <span className="text-sky-300 font-semibold">AI Active</span>
                    ) : mode === "human" ? (
                      <span className="text-emerald-300/80 font-semibold">Waiting for player</span>
                    ) : (
                      <span className="text-amber-300 font-semibold">Open</span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      ["human", "Human", User],
                      ["ai", "AI", Bot],
                      ["open", "Open", DoorOpen],
                    ] as const
                  ).map(([val, label, Icon]) => {
                    const active = mode === val || (val === "ai" && mode === "temp_ai");
                    return (
                      <button
                        key={val}
                        type="button"
                        disabled={busyTeamId === t.id}
                        onClick={() => handleChange(t.id, t.name, val)}
                        className={`inline-flex items-center justify-center gap-1 rounded-lg py-1 text-[10px] font-bold border cursor-pointer disabled:opacity-50 ${
                          active
                            ? val === "human"
                              ? "bg-emerald-500 text-slate-950 border-emerald-400"
                              : val === "ai"
                              ? "bg-sky-500 text-slate-950 border-sky-400"
                              : "bg-amber-400 text-slate-950 border-amber-300"
                            : "bg-slate-900 text-slate-400 border-slate-700 hover:text-white"
                        }`}
                      >
                        <Icon className="w-2.5 h-2.5" />
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
