"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  ChevronDown,
  ChevronUp,
  Clock,
  Info,
  ListChecks,
  RotateCcw,
  Users,
} from "lucide-react";
import {
  getTeamOverseasCount,
  getTeamRoleCounts,
} from "@/lib/auction/rules";
import { formatINR, getCountryFlag } from "@/lib/format";
import type { AuctionRoomState, Player, PlayerRole, TeamState } from "@/lib/types";

interface AuctionInfoPanelsProps {
  room: AuctionRoomState;
  playersById: Map<string, Player>;
  myTeam: TeamState | null;
  isHost: boolean;
  onUnsoldRound?: () => void;
}

type PanelKey = "myTeam" | "compare" | "upcoming" | "unsold" | "stats" | "rules";

export function AuctionInfoPanels({
  room,
  playersById,
  myTeam,
  isHost,
  onUnsoldRound,
}: AuctionInfoPanelsProps) {
  const [openMap, setOpenMap] = useState<Record<PanelKey, boolean>>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = sessionStorage.getItem(`aa_panels_${room.code}`);
        if (saved) return JSON.parse(saved);
      } catch {
        // ignore
      }
    }
    return {
      myTeam: Boolean(myTeam),
      compare: false,
      upcoming: false,
      unsold: false,
      stats: true,
      rules: false,
    };
  });

  const [upcomingRole, setUpcomingRole] = useState<string>("ALL");
  const [upcomingSearch, setUpcomingSearch] = useState("");

  const toggle = (key: PanelKey) => {
    setOpenMap((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        sessionStorage.setItem(`aa_panels_${room.code}`, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const remainingPlayers = useMemo(() => {
    const decidedIds = new Set(room.results.map((r) => r.playerId));
    if (room.activeLot) decidedIds.add(room.activeLot.playerId);
    const sourceIds =
      room.queuePlayerIds.length > 0
        ? room.queuePlayerIds.slice(room.currentLotCursor + (room.activeLot ? 1 : 0))
        : Array.from(playersById.keys());
    const uniqueIds = Array.from(new Set(sourceIds)).filter((id) => !decidedIds.has(id));
    return uniqueIds
      .map((id) => playersById.get(id))
      .filter((p): p is Player => Boolean(p))
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
  }, [room.queuePlayerIds, room.currentLotCursor, room.activeLot, room.results, playersById]);

  const upcomingPlayers = useMemo(() => {
    return remainingPlayers
      .filter((p) =>
        upcomingRole === "ALL"
          ? true
          : upcomingRole === "OVERSEAS"
          ? !p.isIndian
          : p.primaryRole === upcomingRole
      )
      .filter(
        (p) =>
          !upcomingSearch.trim() ||
          p.fullName.toLowerCase().includes(upcomingSearch.trim().toLowerCase())
      );
  }, [remainingPlayers, upcomingRole, upcomingSearch]);

  const unsoldPlayers = useMemo(() => {
    return room.unsoldPlayerIds
      .map((id) => playersById.get(id))
      .filter((p): p is Player => Boolean(p));
  }, [room.unsoldPlayerIds, playersById]);

  // Auction-wide stats
  const auctionStats = useMemo(() => {
    const sold = room.results.filter((r) => r.status === "sold");
    const totalSpent = sold.reduce((s, r) => s + (r.winningPrice || 0), 0);
    const highestSale = [...sold].sort((a, b) => (b.winningPrice || 0) - (a.winningPrice || 0))[0] || null;
    const topSpender = [...room.teams].sort((a, b) => b.spentPurse - a.spentPurse)[0] || null;
    const mostPlayers = [...room.teams].sort((a, b) => b.rosterPlayerIds.length - a.rosterPlayerIds.length)[0] || null;

    const byRole: Record<PlayerRole, { name: string; price: number } | null> = {
      Batter: null,
      Wicketkeeper: null,
      "All-Rounder": null,
      "Fast Bowler": null,
      Spinner: null,
    };
    for (const r of sold) {
      const price = r.winningPrice || 0;
      if (!byRole[r.primaryRole] || price > byRole[r.primaryRole]!.price) {
        byRole[r.primaryRole] = { name: r.playerName, price };
      }
    }

    return {
      auctioned: room.results.length,
      soldCount: sold.length,
      unsoldCount: room.unsoldPlayerIds.length,
      totalSpent,
      avgPrice: sold.length ? Math.round(totalSpent / sold.length) : 0,
      highestSale,
      topSpender,
      mostPlayers,
      byRole,
    };
  }, [room.results, room.teams, room.unsoldPlayerIds.length]);

  const renderSection = (
    key: PanelKey,
    title: string,
    icon: React.ReactNode,
    badge: string | number | null,
    content: React.ReactNode
  ) => (
    <div className="stadium-panel rounded-2xl overflow-hidden">
      <button
        type="button"
        onClick={() => toggle(key)}
        className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 bg-slate-900/75 hover:bg-slate-800/75 text-left cursor-pointer"
      >
        <span className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-200">
          {icon}
          <span>{title}</span>
          {badge !== null && (
            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] text-amber-300 tabular-nums">
              {badge}
            </span>
          )}
        </span>
        {openMap[key] ? (
          <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
        ) : (
          <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
        )}
      </button>
      {openMap[key] && (
        <div className="p-3 border-t border-slate-800/80 text-xs space-y-2">{content}</div>
      )}
    </div>
  );

  const auctioneer = room.participants.find((p) => p.id === room.hostParticipantId);

  return (
    <div className="space-y-2.5">
      {/* MY TEAM PANEL */}
      {myTeam &&
        (() => {
          const ov = getTeamOverseasCount(myTeam, playersById);
          const rc = getTeamRoleCounts(myTeam, playersById);
          const avg = myTeam.rosterPlayerIds.length
            ? Math.round(myTeam.spentPurse / myTeam.rosterPlayerIds.length)
            : 0;
          const warnings: string[] = [];
          if (myTeam.remainingPurse < myTeam.startingPurse * 0.2) warnings.push("Purse running low (<20%).");
          if (room.rules.overseasLimitEnabled && ov >= room.rules.maxOverseasInSquad - 1) {
            warnings.push(`Overseas limit near (${ov}/${room.rules.maxOverseasInSquad}).`);
          }
          if (rc.Wicketkeeper === 0 && myTeam.rosterPlayerIds.length >= 4) {
            warnings.push("No wicketkeeper yet.");
          }
          if (rc.Spinner === 0 && myTeam.rosterPlayerIds.length >= 6) {
            warnings.push("No specialist spinner yet.");
          }
          return renderSection(
            "myTeam",
            `My Team (${myTeam.code})`,
            <Users className="w-3.5 h-3.5 text-amber-400" />,
            `${myTeam.rosterPlayerIds.length}/${room.rules.maxSquadSize}`,
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-1.5 tabular-nums">
                <div className="bg-slate-950/70 rounded-lg p-2">
                  <div className="text-[9px] text-slate-400 uppercase">Remaining</div>
                  <div className="font-bold text-amber-300">{formatINR(myTeam.remainingPurse)}</div>
                </div>
                <div className="bg-slate-950/70 rounded-lg p-2">
                  <div className="text-[9px] text-slate-400 uppercase">Avg Price</div>
                  <div className="font-bold text-white">{formatINR(avg)}</div>
                </div>
              </div>
              <div className="flex flex-wrap gap-1 text-[10px]">
                <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300">BAT {rc.Batter}</span>
                <span className="px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-300">WK {rc.Wicketkeeper}</span>
                <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300">AR {rc["All-Rounder"]}</span>
                <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300">PACE {rc["Fast Bowler"]}</span>
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300">SPIN {rc.Spinner}</span>
              </div>
              {warnings.map((w) => (
                <div key={w} className="flex items-center gap-1.5 text-[10px] text-amber-200 bg-amber-500/10 rounded px-2 py-1">
                  <AlertTriangle className="w-3 h-3 shrink-0" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          );
        })()}

      {/* AUCTION STATS PANEL */}
      {renderSection(
        "stats",
        "Auction Statistics",
        <BarChart3 className="w-3.5 h-3.5 text-emerald-400" />,
        `${auctionStats.soldCount} sold`,
        <div className="space-y-2 tabular-nums">
          <div className="grid grid-cols-2 gap-1.5 text-[11px]">
            <div>Sold: <strong className="text-emerald-300">{auctionStats.soldCount}</strong></div>
            <div>Unsold: <strong className="text-rose-300">{auctionStats.unsoldCount}</strong></div>
            <div>Total Spent: <strong className="text-amber-300">{formatINR(auctionStats.totalSpent)}</strong></div>
            <div>Avg Buy: <strong className="text-sky-300">{formatINR(auctionStats.avgPrice)}</strong></div>
          </div>
          {auctionStats.highestSale && (
            <div className="text-[10px] text-slate-300 border-t border-slate-800 pt-1.5">
              Top Sale: <strong className="text-white">{auctionStats.highestSale.playerName}</strong> ({auctionStats.highestSale.winningTeamCode} {formatINR(auctionStats.highestSale.winningPrice || 0)})
            </div>
          )}
          <div className="text-[10px] text-slate-400">
            Top Spender: <strong className="text-slate-200">{auctionStats.topSpender?.code}</strong> ({formatINR(auctionStats.topSpender?.spentPurse || 0)}) • Most Players: <strong className="text-slate-200">{auctionStats.mostPlayers?.code}</strong> ({auctionStats.mostPlayers?.rosterPlayerIds.length})
          </div>
        </div>
      )}

      {/* TEAM COMPARISON PANEL */}
      {renderSection(
        "compare",
        "Live Team Comparison",
        <ListChecks className="w-3.5 h-3.5 text-sky-400" />,
        `${room.teams.length} teams`,
        <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
          {room.teams.map((t) => {
            const pct = Math.min(100, Math.round((t.rosterPlayerIds.length / Math.max(1, room.rules.minSquadSize)) * 100));
            return (
              <div key={t.id} className="space-y-0.5 text-[10px]">
                <div className="flex justify-between">
                  <span className="font-bold text-white">{t.code}</span>
                  <span className="text-slate-400 tabular-nums">
                    {t.rosterPlayerIds.length}/{room.rules.maxSquadSize} • {formatINR(t.remainingPurse)}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: t.primaryColor }} />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* REMAINING PLAYERS PANEL (alphabetical — draw order hidden) */}
      {renderSection(
        "upcoming",
        "Remaining Players",
        <Clock className="w-3.5 h-3.5 text-violet-400" />,
        remainingPlayers.length,
        <div className="space-y-2">
          <div className="text-[10px] text-slate-400">
            <strong className="text-slate-200 tabular-nums">{remainingPlayers.length}</strong> players left · Sorted A–Z (draw order hidden)
          </div>
          <div className="flex gap-1.5">
            <input
              type="search"
              value={upcomingSearch}
              onChange={(e) => setUpcomingSearch(e.target.value)}
              placeholder="Filter name…"
              className="flex-1 min-w-0 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-[11px] text-white"
            />
            <select
              value={upcomingRole}
              onChange={(e) => setUpcomingRole(e.target.value)}
              className="bg-slate-950 border border-slate-700 rounded-lg px-1.5 py-1 text-[10px] text-white"
            >
              <option value="ALL">All</option>
              <option value="Batter">BAT</option>
              <option value="Wicketkeeper">WK</option>
              <option value="All-Rounder">AR</option>
              <option value="Fast Bowler">PACE</option>
              <option value="Spinner">SPIN</option>
              <option value="OVERSEAS">OS</option>
            </select>
          </div>
          <div className="max-h-48 overflow-y-auto divide-y divide-slate-800/80">
            {upcomingPlayers.length === 0 ? (
              <p className="text-[10px] text-slate-500 py-2 text-center">No matching upcoming players.</p>
            ) : (
              upcomingPlayers.map((p) => (
                <div key={p.id} className="flex justify-between gap-2 py-1.5 text-[10px]">
                  <span className="text-slate-200 truncate">
                    {getCountryFlag(p.country)} {p.fullName}
                  </span>
                  <span className="text-amber-300 tabular-nums shrink-0">{formatINR(p.basePrice)}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* UNSOLD PLAYERS PANEL */}
      {renderSection(
        "unsold",
        "Unsold Players",
        <RotateCcw className="w-3.5 h-3.5 text-rose-400" />,
        unsoldPlayers.length,
        <div className="space-y-2">
          {unsoldPlayers.length === 0 ? (
            <p className="text-[10px] text-slate-500 text-center py-2">No unsold players yet.</p>
          ) : (
            <div className="max-h-40 overflow-y-auto divide-y divide-slate-800/80">
              {unsoldPlayers.map((p) => (
                <div key={p.id} className="flex justify-between gap-2 py-1.5 text-[10px]">
                  <span className="text-slate-200 truncate">{p.fullName} ({p.primaryRole})</span>
                  <span className="text-rose-300 tabular-nums shrink-0">{formatINR(p.basePrice)}</span>
                </div>
              ))}
            </div>
          )}
          {isHost && unsoldPlayers.length > 0 && onUnsoldRound && (
            <button
              type="button"
              onClick={onUnsoldRound}
              className="w-full rounded-lg bg-amber-400/20 border border-amber-400/40 text-amber-200 font-bold py-1.5 text-[10px] cursor-pointer"
            >
              Reopen Unsold Round ({unsoldPlayers.length})
            </button>
          )}
        </div>
      )}

      {/* RULES & ROOM INFO PANEL */}
      {renderSection(
        "rules",
        "Rules & Room Info",
        <Info className="w-3.5 h-3.5 text-sky-300" />,
        room.code,
        <dl className="space-y-1 text-[10px]">
          <div className="flex justify-between"><dt className="text-slate-400">Auctioneer</dt><dd className="text-white font-semibold">{auctioneer?.name || "Host"}</dd></div>
          <div className="flex justify-between"><dt className="text-slate-400">Purse / Team</dt><dd className="text-amber-300 font-semibold">{formatINR(room.rules.startingPurse)}</dd></div>
          <div className="flex justify-between"><dt className="text-slate-400">Squad Size</dt><dd className="text-white">{room.rules.minSquadSize}–{room.rules.maxSquadSize}</dd></div>
          <div className="flex justify-between"><dt className="text-slate-400">Overseas</dt><dd className="text-white">{room.rules.overseasLimitEnabled ? `${room.rules.maxOverseasInSquad} / ${room.rules.maxOverseasInXI} XI` : "Unlimited"}</dd></div>
          <div className="flex justify-between"><dt className="text-slate-400">Timer</dt><dd className="text-white">{room.rules.countdownSeconds}s / reset {room.rules.resetSecondsOnBid}s</dd></div>
          <div className="flex justify-between"><dt className="text-slate-400">Increments</dt><dd className="text-white">{room.rules.bidIncrementMode === "official_ipl_2027" ? "Official IPL Tiered" : "Custom"}</dd></div>
        </dl>
      )}
    </div>
  );
}
