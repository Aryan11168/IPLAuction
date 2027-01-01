"use client";

import { use, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Bookmark,
  ChevronDown,
  ChevronUp,
  Gavel,
  Radio,
  RefreshCw,
  Shield,
  SlidersHorizontal,
  Trophy,
  Users,
} from "lucide-react";
import { ChatVoicePanel } from "@/components/ChatVoicePanel";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { RarityBadge } from "@/components/RarityBadge";
import { SmoothProgressBar } from "@/components/SmoothProgressBar";
import { TeamCrest } from "@/components/TeamCrest";
import { useRoomStream } from "@/hooks/useRoomStream";
import { soundEngine } from "@/lib/audio/sound-engine";
import {
  canTeamBidOnPlayer,
  getAvailableIncrementSteps,
  getTeamMaxAllowedBid,
  getTeamOverseasCount,
  getTeamReservedAmount,
  getTeamRoleCounts,
} from "@/lib/auction/rules";
import { getPlayerMapForRules } from "@/lib/data/players";
import { cn, formatINR, getCountryFlag, getRoleMeta } from "@/lib/format";
import { saveToken, useAuctionStore } from "@/store/useAuctionStore";
import type { Player } from "@/lib/types";

type MobileTab = "bid" | "squad" | "watchlist" | "rules";

export default function MobileControllerPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const upper = code.toUpperCase();
  const { sendAction, reconnect } = useRoomStream(upper);

  const room = useAuctionStore((s) => s.room);
  const participantId = useAuctionStore((s) => s.participantId);
  const connected = useAuctionStore((s) => s.connected);
  const setSession = useAuctionStore((s) => s.setSession);

  const [tab, setTab] = useState<MobileTab>("bid");
  const [nameInput, setNameInput] = useState("");
  const [selectedJoinTeam, setSelectedJoinTeam] = useState<string>("");
  const [statusMsg, setStatusMsg] = useState<{ text: string; type: "ok" | "err" } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [watchSearch, setWatchSearch] = useState("");
  const [watchFilter, setWatchFilter] = useState<"all" | "starred">("all");
  const [squadView, setSquadView] = useState<"mine" | "all">("mine");
  const [expandedTeamId, setExpandedTeamId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(Date.now());

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(id);
  }, []);

  const playersById = useMemo(
    () => (room ? getPlayerMapForRules(room.rules) : new Map<string, Player>()),
    [room]
  );

  const me = useMemo(
    () => (room && participantId ? room.participants.find((p) => p.id === participantId) : null),
    [room, participantId]
  );
  const myTeam = useMemo(
    () => (room && me?.teamId ? room.teams.find((t) => t.id === me.teamId) || null : null),
    [room, me]
  );

  const lot = room?.activeLot || null;
  const currentPlayer = lot ? playersById.get(lot.playerId) || null : null;
  const leadingTeam = lot?.leadingTeamId
    ? room?.teams.find((t) => t.id === lot.leadingTeamId) || null
    : null;

  const secondsLeft = useMemo(() => {
    if (!lot) return 0;
    if (room?.status === "paused" && lot.remainingMsOnPause !== null) {
      return Math.ceil(lot.remainingMsOnPause / 1000);
    }
    if (!lot.deadlineAt) return 0;
    return Math.max(0, Math.ceil((lot.deadlineAt - nowMs) / 1000));
  }, [lot, room?.status, nowMs]);

  // Only players still remaining in the auction — sorted A–Z so the coming order stays hidden!
  const remainingPlayers = useMemo(() => {
    if (!room) return [] as Player[];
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
  }, [room, playersById]);

  const starredRemainingCount = useMemo(() => {
    if (!myTeam) return 0;
    const starSet = new Set(myTeam.watchlistPlayerIds);
    return remainingPlayers.filter((p) => starSet.has(p.id)).length;
  }, [myTeam, remainingPlayers]);

  const watchlistFiltered = useMemo(() => {
    const q = watchSearch.trim().toLowerCase();
    const starSet = new Set(myTeam?.watchlistPlayerIds || []);
    return remainingPlayers.filter((p) => {
      if (watchFilter === "starred" && !starSet.has(p.id)) return false;
      if (!q) return true;
      return (
        p.fullName.toLowerCase().includes(q) ||
        p.primaryRole.toLowerCase().includes(q) ||
        p.country.toLowerCase().includes(q)
      );
    });
  }, [remainingPlayers, watchFilter, watchSearch, myTeam?.watchlistPlayerIds]);

  const flash = (text: string, type: "ok" | "err" = "ok") => {
    setStatusMsg({ text, type });
    setTimeout(() => setStatusMsg((cur) => (cur?.text === text ? null : cur)), 2400);
  };

  const handleJoinAndPick = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameInput.trim()) {
      flash("Enter your name first.", "err");
      return;
    }
    if (!selectedJoinTeam) {
      flash("Select an available franchise to join.", "err");
      return;
    }
    setSubmitting(true);
    const joinRes = await sendAction<{ token?: string; participantId?: string }>("join", {
      name: nameInput.trim(),
      spectator: false,
    });
    if (!joinRes.ok) {
      setSubmitting(false);
      flash(joinRes.error || "Could not join room.", "err");
      return;
    }
    if (joinRes.data?.token && joinRes.data?.participantId) {
      saveToken(upper, joinRes.data.token, joinRes.data.participantId);
      setSession(joinRes.data.participantId, joinRes.data.token);
      reconnect();
    }
    const assignRes = await sendAction("team", { action: "assign", teamId: selectedJoinTeam });
    if (!assignRes.ok) {
      flash(assignRes.error || "Could not claim selected team.", "err");
    }
    setSubmitting(false);
  };

  const handlePickTeam = async (teamId: string) => {
    const res = await sendAction("team", { action: "assign", teamId });
    if (!res.ok) flash(res.error || "Cannot select team.", "err");
    else soundEngine.haptic(25);
  };

  const handleBid = async (amount: number) => {
    if (!myTeam || !lot || submitting) return;
    setSubmitting(true);
    soundEngine.haptic(35);
    const res = await sendAction("bid", {
      teamId: myTeam.id,
      amount,
      expectedBidVersion: lot.bidVersion,
    });
    setSubmitting(false);
    if (!res.ok) {
      soundEngine.haptic([40, 40, 40]);
      flash(res.error || "Bid rejected.", "err");
    } else {
      flash(`Bid placed: ${formatINR(amount)}!`, "ok");
    }
  };

  const handlePass = async () => {
    if (!myTeam || submitting) return;
    setSubmitting(true);
    soundEngine.haptic(20);
    const res = await sendAction("pass", { teamId: myTeam.id });
    setSubmitting(false);
    if (!res.ok) flash(res.error || "Cannot pass.", "err");
    else flash("Passed on this player.", "ok");
  };

  const handleWatchToggle = async (playerId: string) => {
    const res = await sendAction("watchlist", { playerId });
    if (!res.ok) flash(res.error || "Watchlist error.", "err");
    else soundEngine.haptic(15);
  };

  if (!room) {
    return (
      <div className="min-h-dvh flex items-center justify-center p-6 text-slate-300 text-sm">
        Connecting to mobile controller {upper}…
      </div>
    );
  }

  // Inline quick-join onboarding for phone QR scans
  if (!me) {
    return (
      <div className="min-h-dvh p-4 sm:p-6 flex items-center justify-center broadcast-grid">
        <form
          onSubmit={handleJoinAndPick}
          className="stadium-panel-gold rounded-3xl p-6 w-full max-w-md space-y-5"
        >
          <div className="text-center space-y-1">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 border border-amber-400/40 px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-amber-300">
              Room {room.code}
            </div>
            <h1 className="text-2xl font-black text-white">{room.name}</h1>
            <p className="text-xs text-slate-400">
              {room.rules.mode === "legends"
                ? "Legends (170)"
                : room.rules.mode === "current"
                ? "Current (170)"
                : room.rules.mode === "normal"
                ? "Normal (170)"
                : room.rules.mode === "era-2019"
                ? "2019+ (170)"
                : room.rules.mode === "era-2022"
                ? "2022+ (170)"
                : "Auction"}{" "}
              • {formatINR(room.rules.startingPurse)} purse
            </p>
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Your Manager Name
            </span>
            <input
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="e.g. Aryan"
              required
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 text-base text-white"
            />
          </label>

          <div className="space-y-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Select Your Franchise
            </span>
            <div className="grid grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1">
              {room.teams.map((t) => {
                const taken =
                  (t.managerIds.length > 0 && !room.rules.allowSharedTeamControl) ||
                  (t.isBot && t.controlMode === "ai") ||
                  Boolean(t.reservedForParticipantId && room.participants.find((p) => p.id === t.reservedForParticipantId)?.connectionStatus === "disconnected");
                const picked = selectedJoinTeam === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    disabled={taken}
                    onClick={() => setSelectedJoinTeam(t.id)}
                    className={cn(
                      "rounded-xl border p-2.5 flex items-center gap-2 text-left transition-all cursor-pointer",
                      picked
                        ? "bg-[#C6F432]/15 border-[#C6F432]"
                        : taken
                        ? "opacity-40 border-slate-800 bg-slate-950"
                        : "bg-slate-900/70 border-slate-700"
                    )}
                  >
                    <TeamCrest
                      code={t.code}
                      primaryColor={t.primaryColor}
                      accentColor={t.accentColor}
                      size="sm"
                    />
                    <div className="min-w-0 leading-tight">
                      <div className="font-bold text-white text-xs">{t.code}</div>
                      <div className="text-[10px] text-slate-400 truncate">
                        {taken
                          ? t.isBot
                            ? "AI"
                            : "Taken"
                          : `${t.rosterPlayerIds.length} pl • ${formatINR(t.remainingPurse)}`}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || !selectedJoinTeam}
            className="w-full rounded-2xl bg-[#C6F432] hover:bg-[#d6ff52] disabled:opacity-40 disabled:cursor-not-allowed text-[#080C17] font-black py-4 text-base shadow-lg cursor-pointer"
          >
            {submitting
              ? "Joining…"
              : selectedJoinTeam
              ? "Enter Auction Floor"
              : "Select a Team to Join"}
          </button>
        </form>
      </div>
    );
  }

  // Team Dashboard Calculations
  const mySquad = myTeam
    ? myTeam.rosterPlayerIds.map((id) => playersById.get(id)).filter((p): p is Player => Boolean(p))
    : [];
  const roleCounts = myTeam ? getTeamRoleCounts(myTeam, playersById) : null;
  const overseasCount = myTeam ? getTeamOverseasCount(myTeam, playersById) : 0;
  const maxAllowed = myTeam ? getTeamMaxAllowedBid(myTeam, room.rules) : 0;
  const reservedAmt = myTeam ? getTeamReservedAmount(myTeam, room.rules) : 0;
  const incSteps = lot ? getAvailableIncrementSteps(lot.currentBid, room.rules) : [];
  const isLeading = Boolean(myTeam && lot?.leadingTeamId === myTeam.id);
  const hasPassed = Boolean(myTeam && lot?.passedTeamIds.includes(myTeam.id));
  const openEligibility =
    myTeam && currentPlayer && lot
      ? canTeamBidOnPlayer(
          myTeam,
          currentPlayer,
          lot.basePrice,
          lot.leadingTeamId,
          lot.passedTeamIds,
          room.rules,
          playersById
        )
      : { eligible: false, reason: "Select a team to bid." };

  return (
    <div className="min-h-dvh flex flex-col pb-24 broadcast-grid">
      {/* Sticky Mobile Top Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-[#060b18]/95 backdrop-blur-md px-4 py-3">
        <div className="max-w-lg mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {myTeam ? (
              <TeamCrest
                code={myTeam.code}
                primaryColor={myTeam.primaryColor}
                accentColor={myTeam.accentColor}
                size="md"
              />
            ) : (
              <div className="w-10 h-10 rounded-xl bg-slate-800 flex items-center justify-center">
                <Shield className="w-5 h-5 text-slate-400" />
              </div>
            )}
            <div className="min-w-0 leading-tight">
              <div className="font-bold text-white text-sm truncate">
                {myTeam ? myTeam.name : "Pick a Team"}
              </div>
              {myTeam ? (
                <div className="text-[11px] text-amber-300 font-bold tabular-nums">
                  {formatINR(myTeam.remainingPurse)} • {myTeam.rosterPlayerIds.length}/
                  {room.rules.maxSquadSize}
                  {room.rules.overseasLimitEnabled ? ` • OS ${overseasCount}/${room.rules.maxOverseasInSquad}` : ""}
                </div>
              ) : (
                <div className="text-[11px] text-slate-400">Room {room.code}</div>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={reconnect}
            aria-label="Reconnect live stream"
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold border shrink-0 cursor-pointer",
              connected
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                : "bg-rose-500/15 border-rose-500/40 text-rose-300"
            )}
          >
            {connected ? <Radio className="w-3 h-3" /> : <RefreshCw className="w-3 h-3" />}
            <span>{connected ? "LIVE" : "RETRY"}</span>
          </button>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 w-full max-w-lg mx-auto px-4 py-4 space-y-4">
        {/* Strict Auctioneer Role Separation Banner */}
        {me.id === room.hostParticipantId && !room.soloMode && (
          <div className="rounded-2xl bg-amber-500/15 border border-amber-400/40 px-4 py-3 text-xs text-amber-100 space-y-1">
            <div className="font-black uppercase tracking-wider text-amber-300">
              Auctioneer Mode (Read-Only Controller)
            </div>
            <p>
              In multiplayer rooms, the Auctioneer does not control a team or place bids. Use the{" "}
              <Link href={`/room/${upper}/auction`} className="underline font-bold text-amber-200">
                Broadcast Auctioneer Dashboard
              </Link>{" "}
              to run the auction.
            </p>
          </div>
        )}

        {/* Welcome Back & Missed Sales Catch-Up Banner */}
        {(me.missedSalesCount || 0) > 0 && myTeam && (
          <div className="rounded-2xl bg-emerald-500/15 border border-emerald-400/45 px-4 py-3 text-xs text-emerald-100 flex items-start justify-between gap-2">
            <div>
              <div className="font-bold text-emerald-300">
                Welcome back! You have rejoined {myTeam.name}.
              </div>
              <p className="mt-0.5 opacity-90">
                {me.missedSalesCount} player(s) sold during your absence. Your purse ({formatINR(myTeam.remainingPurse)}) and squad ({myTeam.rosterPlayerIds.length}) are synced!
              </p>
            </div>
            <button
              type="button"
              onClick={() => sendAction("participant", { action: "clear_missed" })}
              className="rounded-lg bg-emerald-500/30 px-2 py-1 text-[10px] font-bold text-white cursor-pointer shrink-0"
            >
              Got it
            </button>
          </div>
        )}

        {/* Temp AI Control Notice */}
        {myTeam?.controlMode === "temp_ai" && (
          <div className="rounded-2xl bg-sky-500/15 border border-sky-400/40 px-4 py-2.5 text-xs text-sky-200">
            AI is temporarily managing <strong>{myTeam.code}</strong> while you reconnected. Ask the Auctioneer to restore human control.
          </div>
        )}

        {statusMsg && (
          <div
            role="status"
            className={cn(
              "rounded-xl px-4 py-2.5 text-xs font-bold border text-center",
              statusMsg.type === "err"
                ? "bg-rose-500/15 border-rose-500/40 text-rose-200"
                : "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
            )}
          >
            {statusMsg.text}
          </div>
        )}

        {/* TAB 1: LIVE BIDDING PAD */}
        {tab === "bid" && (
          <div className="space-y-4">
            {!myTeam && !(me.id === room.hostParticipantId && !room.soloMode) && (
              <div className="stadium-panel rounded-2xl p-4 space-y-3">
                <div className="text-xs font-bold text-white">Pick a franchise to bid:</div>
                <div className="grid grid-cols-2 gap-2">
                  {room.teams
                    .filter(
                      (t) =>
                        !t.isBot &&
                        (t.managerIds.length === 0 || room.rules.allowSharedTeamControl) &&
                        !(
                          t.reservedForParticipantId &&
                          room.participants.find((p) => p.id === t.reservedForParticipantId)?.connectionStatus === "disconnected"
                        )
                    )
                    .map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => handlePickTeam(t.id)}
                        className="rounded-xl bg-slate-900 border border-slate-700 p-2.5 flex items-center gap-2 text-xs font-bold text-white cursor-pointer"
                      >
                        <TeamCrest code={t.code} primaryColor={t.primaryColor} accentColor={t.accentColor} size="sm" />
                        <div className="text-left leading-tight">
                          <div>{t.code}</div>
                          <div className="text-[10px] text-slate-400 font-normal">
                            {t.rosterPlayerIds.length} pl • {formatINR(t.remainingPurse)}
                          </div>
                        </div>
                      </button>
                    ))}
                </div>
              </div>
            )}

            {room.status === "lobby" ? (
              <div className="stadium-panel-gold rounded-3xl p-8 text-center space-y-3">
                <Gavel className="w-12 h-12 text-amber-400 mx-auto" />
                <h2 className="text-xl font-black text-white">Waiting for Host</h2>
                <p className="text-xs text-slate-400">
                  The auction hasn’t started yet. Your phone controller will light up automatically
                  when the first player hits the stage!
                </p>
                <Link
                  href={`/room/${upper}`}
                  className="inline-block rounded-xl bg-slate-800 px-4 py-2 text-xs font-bold text-amber-300"
                >
                  Back to Lobby
                </Link>
              </div>
            ) : room.status === "completed" ? (
              <div className="stadium-panel-gold rounded-3xl p-8 text-center space-y-4">
                <Trophy className="w-14 h-14 text-amber-400 mx-auto" />
                <h2 className="text-2xl font-black text-white">Auction Finished!</h2>
                <Link
                  href={`/room/${upper}/rankings`}
                  className="inline-flex items-center gap-2 rounded-2xl bg-amber-400 text-slate-950 font-black px-6 py-3.5 text-sm"
                >
                  <Trophy className="w-4 h-4" />
                  <span>View Final Rankings</span>
                </Link>
              </div>
            ) : currentPlayer && lot ? (
              <>
                {/* Compact Active Player Card */}
                <div className="stadium-panel-gold rounded-3xl p-4 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-widest text-slate-300 flex items-center gap-1.5">
                      <span>Lot #{lot.lotIndex} • {currentPlayer.isIndian ? "Indian" : "Overseas"}</span>
                      {lot.phase === "final_call" && (
                        <span className="rounded bg-rose-600 text-white px-1.5 py-0.5 text-[9px] font-black animate-pulse">
                          FINAL CALL
                        </span>
                      )}
                    </span>
                    <span
                      className={cn(
                        "font-mono text-xl font-black tabular-nums px-2.5 py-0.5 rounded-lg border",
                        secondsLeft <= 5
                          ? "bg-rose-500/20 border-rose-500 text-rose-300 urgent-pulse"
                          : "bg-slate-950 border-slate-700 text-white"
                      )}
                    >
                      {room.status === "paused" ? "PAUSED" : `${secondsLeft}s`}
                    </span>
                  </div>

                  <div className="flex items-center gap-3.5">
                    <PlayerAvatar player={currentPlayer} size="lg" rarityConfig={room.rules.rarityConfig} hideRating />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="text-xs text-slate-300 flex items-center gap-1.5 flex-wrap">
                        <span>{getCountryFlag(currentPlayer.country)} {currentPlayer.country}</span>
                        <RarityBadge player={currentPlayer} config={room.rules.rarityConfig} size="xs" />
                      </div>
                      <h1 className="text-xl font-black text-white leading-tight truncate">
                        {currentPlayer.fullName}
                      </h1>
                      <div className="flex flex-wrap gap-1.5 items-center">
                        <span
                          className={cn(
                            "rounded-full border px-2 py-0.5 text-[10px] font-bold",
                            getRoleMeta(currentPlayer.primaryRole).badgeClass
                          )}
                        >
                          {currentPlayer.primaryRole}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Smooth 60fps Countdown Bar */}
                  <SmoothProgressBar
                    deadlineAt={lot.phase === "final_call" ? lot.finalCallDeadlineAt ?? lot.deadlineAt : lot.deadlineAt}
                    totalSeconds={
                      lot.phase === "final_call"
                        ? Math.max(1, room.rules.finalCallSeconds ?? 3)
                        : Math.max(1, room.rules.resetSecondsOnBid || room.rules.countdownSeconds)
                    }
                    remainingMsOnPause={lot.remainingMsOnPause}
                    paused={room.status === "paused"}
                    danger={lot.phase === "final_call"}
                    className="rounded-full"
                  />

                  {/* Current Price Strip */}
                  <div className="rounded-2xl bg-slate-950/90 border border-slate-800 p-3.5 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        {leadingTeam ? "Current Bid" : "Base Price"}
                      </div>
                      <div className="text-3xl font-black text-white tabular-nums">
                        {formatINR(lot.currentBid)}
                      </div>
                    </div>
                    {leadingTeam ? (
                      <div className="text-right">
                        <div className="text-[10px] uppercase font-bold text-amber-300">Leading</div>
                        <div className="text-lg font-black text-amber-200">{leadingTeam.code}</div>
                      </div>
                    ) : (
                      <span className="text-xs font-semibold text-slate-500">Unopened</span>
                    )}
                  </div>

                  {/* Max Allowed & Reserve Info */}
                  {myTeam && (
                    <div className="flex items-center justify-between text-[11px] text-slate-400 px-1 tabular-nums">
                      <span>Max Allowed Bid: <strong className="text-slate-200">{formatINR(maxAllowed)}</strong></span>
                      {reservedAmt > 0 && (
                        <span>Reserve: <strong className="text-slate-200">{formatINR(reservedAmt)}</strong></span>
                      )}
                    </div>
                  )}
                </div>

                {/* Touch-Friendly Action Pad */}
                {myTeam && (
                  <div className="space-y-3">
                    {lot.phase === "sold" || lot.phase === "unsold" ? (
                      <div
                        className={cn(
                          "rounded-2xl border-2 p-5 text-center font-black text-2xl",
                          lot.phase === "sold"
                            ? "bg-emerald-950/70 border-emerald-400 text-emerald-200"
                            : "bg-rose-950/70 border-rose-400 text-rose-200"
                        )}
                      >
                        {lot.phase === "sold"
                          ? `SOLD TO ${lot.resultBanner?.teamCode} • ${formatINR(lot.resultBanner?.price || 0)}`
                          : "UNSOLD"}
                      </div>
                    ) : hasPassed ? (
                      <div className="rounded-2xl bg-slate-900 border border-slate-700 p-5 text-center text-sm font-semibold text-slate-400">
                        You passed on {currentPlayer.fullName}. Waiting for next player…
                      </div>
                    ) : lot.leadingTeamId === null ? (
                      /* STAGE 1: OPENING */
                      <div className="grid grid-cols-1 gap-3">
                        <button
                          type="button"
                          disabled={!openEligibility.eligible || submitting || room.status !== "running"}
                          onClick={() => handleBid(lot.basePrice)}
                          className="w-full min-h-[68px] rounded-2xl bg-[#C6F432] active:scale-[0.98] disabled:opacity-35 disabled:cursor-not-allowed text-[#080C17] font-black text-xl shadow-xl shadow-[#C6F432]/15 cursor-pointer"
                        >
                          OPEN BIDDING • {formatINR(lot.basePrice)}
                        </button>
                        {!openEligibility.eligible && openEligibility.reason && (
                          <p className="text-xs text-center text-rose-300">{openEligibility.reason}</p>
                        )}
                        <button
                          type="button"
                          disabled={submitting || room.status !== "running"}
                          onClick={handlePass}
                          className="w-full min-h-[54px] rounded-2xl bg-rose-500/20 active:scale-[0.98] border border-rose-500/50 text-rose-200 font-black text-base cursor-pointer disabled:opacity-35"
                        >
                          PASS
                        </button>
                      </div>
                    ) : (
                      /* STAGE 2: RAISING (kept in place & disabled when already leading!) */
                      <div className="space-y-2.5">
                        <div className="grid grid-cols-2 gap-2.5">
                          {incSteps.map((step) => {
                            const nextBid = lot.currentBid + step;
                            const check = canTeamBidOnPlayer(
                              myTeam,
                              currentPlayer,
                              nextBid,
                              lot.leadingTeamId,
                              lot.passedTeamIds,
                              room.rules,
                              playersById
                            );
                            return (
                              <button
                                key={step}
                                type="button"
                                disabled={isLeading || !check.eligible || submitting || room.status !== "running"}
                                onClick={() => handleBid(nextBid)}
                                className={cn(
                                  "min-h-[72px] rounded-2xl bg-[#C6F432] active:scale-[0.97] disabled:opacity-35 disabled:cursor-not-allowed text-[#080C17] font-black p-3 shadow-lg cursor-pointer",
                                  incSteps.length === 1 && "col-span-2"
                                )}
                              >
                                <div className="text-lg">+{formatINR(step)}</div>
                                <div className="text-xs font-bold opacity-80 tabular-nums">
                                  Bid {formatINR(nextBid)}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                        <button
                          type="button"
                          disabled={isLeading || submitting || room.status !== "running"}
                          onClick={handlePass}
                          className="w-full min-h-[52px] rounded-2xl bg-rose-500/20 active:scale-[0.98] disabled:opacity-35 disabled:cursor-not-allowed border border-rose-500/50 text-rose-200 font-black text-base cursor-pointer"
                        >
                          PASS
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </>
            ) : null}
          </div>
        )}

        {/* TAB 2: MY SQUAD & ALL TEAMS DASHBOARD */}
        {tab === "squad" && (
          <div className="space-y-4">
            {/* Segmented Toggle: My Squad vs All Teams */}
            <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-950/90 border border-slate-800 p-1">
              <button
                type="button"
                onClick={() => setSquadView("mine")}
                className={cn(
                  "rounded-xl py-2 text-xs font-bold transition-colors cursor-pointer",
                  squadView === "mine"
                    ? "bg-[#C6F432] text-[#080C17]"
                    : "text-slate-400 hover:text-white"
                )}
              >
                My Squad {myTeam ? `(${mySquad.length})` : ""}
              </button>
              <button
                type="button"
                onClick={() => setSquadView("all")}
                className={cn(
                  "rounded-xl py-2 text-xs font-bold transition-colors cursor-pointer",
                  squadView === "all"
                    ? "bg-[#C6F432] text-[#080C17]"
                    : "text-slate-400 hover:text-white"
                )}
              >
                All Teams ({room.teams.length})
              </button>
            </div>

            {squadView === "mine" ? (
              !myTeam ? (
                <div className="stadium-panel rounded-2xl p-6 text-center text-sm text-slate-400 space-y-2">
                  <p>Join a team to inspect your squad dashboard.</p>
                  <button
                    type="button"
                    onClick={() => setSquadView("all")}
                    className="rounded-xl bg-slate-800 px-3.5 py-2 text-xs font-bold text-[#C6F432] cursor-pointer"
                  >
                    Browse All Teams
                  </button>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2.5">
                    {[
                      ["Remaining Purse", formatINR(myTeam.remainingPurse), "text-amber-300"],
                      ["Money Spent", formatINR(myTeam.spentPurse), "text-white"],
                      ["Players / Slots", `${mySquad.length} / ${room.rules.maxSquadSize}`, "text-sky-300"],
                      [
                        "Overseas Quota",
                        room.rules.overseasLimitEnabled
                          ? `${overseasCount} / ${room.rules.maxOverseasInSquad}`
                          : `${overseasCount} (∞)`,
                        "text-emerald-300",
                      ],
                    ].map(([lbl, val, cls]) => (
                      <div key={String(lbl)} className="stadium-panel rounded-2xl p-3.5">
                        <div className="text-[10px] uppercase font-bold text-slate-400">{lbl}</div>
                        <div className={cn("text-lg font-black tabular-nums mt-0.5", cls)}>{val}</div>
                      </div>
                    ))}
                  </div>

                  {roleCounts && (
                    <div className="stadium-panel rounded-2xl p-4 space-y-2.5">
                      <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                        Role Distribution
                      </div>
                      <div className="grid grid-cols-5 gap-1.5 text-center text-[11px] font-bold">
                        <div className="rounded-xl bg-sky-500/15 py-2 text-sky-300">
                          <div>{roleCounts.Batter}</div>
                          <div className="text-[9px]">BAT</div>
                        </div>
                        <div className="rounded-xl bg-violet-500/15 py-2 text-violet-300">
                          <div>{roleCounts.Wicketkeeper}</div>
                          <div className="text-[9px]">WK</div>
                        </div>
                        <div className="rounded-xl bg-amber-500/15 py-2 text-amber-300">
                          <div>{roleCounts["All-Rounder"]}</div>
                          <div className="text-[9px]">AR</div>
                        </div>
                        <div className="rounded-xl bg-rose-500/15 py-2 text-rose-300">
                          <div>{roleCounts["Fast Bowler"]}</div>
                          <div className="text-[9px]">PACE</div>
                        </div>
                        <div className="rounded-xl bg-emerald-500/15 py-2 text-emerald-300">
                          <div>{roleCounts.Spinner}</div>
                          <div className="text-[9px]">SPIN</div>
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="stadium-panel rounded-2xl overflow-hidden divide-y divide-slate-800">
                    {mySquad.length === 0 ? (
                      <div className="p-8 text-center text-xs text-slate-500">
                        No purchases yet. Target players in your Watch tab!
                      </div>
                    ) : (
                      mySquad.map((p) => (
                        <div key={p.id} className="flex items-center justify-between gap-3 p-3 text-xs">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <PlayerAvatar player={p} size="sm" />
                            <div className="min-w-0">
                              <div className="font-bold text-white truncate">{p.fullName}</div>
                              <div className="text-[10px] text-slate-400">
                                {p.primaryRole} • {p.isIndian ? "IND" : p.country}
                              </div>
                            </div>
                          </div>
                          <span className="font-bold text-amber-300 tabular-nums shrink-0">
                            {formatINR(myTeam.rosterPurchases[p.id] || 0)}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </>
              )
            ) : (
              /* ALL TEAMS VIEW: budgets, counts, roles & expandable squads */
              <div className="space-y-2.5">
                {room.teams.map((t) => {
                  const squad = t.rosterPlayerIds
                    .map((id) => playersById.get(id))
                    .filter((p): p is Player => Boolean(p));
                  const rc = getTeamRoleCounts(t, playersById);
                  const isMine = myTeam?.id === t.id;
                  const isExpanded = expandedTeamId === t.id;
                  const managerNames = t.managerIds
                    .map((mid) => room.participants.find((p) => p.id === mid)?.name)
                    .filter(Boolean)
                    .join(", ");
                  const spentPct = Math.min(
                    100,
                    Math.round((t.spentPurse / Math.max(1, t.startingPurse)) * 100)
                  );
                  return (
                    <div
                      key={t.id}
                      className={cn(
                        "stadium-panel rounded-2xl overflow-hidden border transition-colors",
                        isMine ? "border-[#C6F432]/50" : "border-slate-800"
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedTeamId(isExpanded ? null : t.id)}
                        className="w-full p-3.5 text-left space-y-2.5 cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <TeamCrest
                              code={t.code}
                              primaryColor={t.primaryColor}
                              accentColor={t.accentColor}
                              size="sm"
                            />
                            <div className="min-w-0 leading-tight">
                              <div className="flex items-center gap-1.5">
                                <span className="font-bold text-white text-sm truncate">{t.name}</span>
                                {isMine && (
                                  <span className="rounded bg-[#C6F432] text-[#080C17] px-1.5 py-0.5 text-[9px] font-black shrink-0">
                                    YOU
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-slate-400 truncate">
                                {t.isBot
                                  ? "AI Controlled"
                                  : managerNames || "Open slot"}{" "}
                                • {squad.length}/{room.rules.maxSquadSize} players
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <div className="text-right leading-tight tabular-nums">
                              <div className="text-sm font-black text-amber-300">
                                {formatINR(t.remainingPurse)}
                              </div>
                              <div className="text-[9px] uppercase text-slate-400">
                                left · {formatINR(t.spentPurse)} spent
                              </div>
                            </div>
                            {isExpanded ? (
                              <ChevronUp className="w-4 h-4 text-slate-400" />
                            ) : (
                              <ChevronDown className="w-4 h-4 text-slate-400" />
                            )}
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all"
                              style={{ width: `${spentPct}%`, backgroundColor: t.primaryColor }}
                            />
                          </div>
                          <div className="flex flex-wrap gap-1 text-[9px] font-bold">
                            <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300">
                              BAT {rc.Batter}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-300">
                              WK {rc.Wicketkeeper}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300">
                              AR {rc["All-Rounder"]}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300">
                              PACE {rc["Fast Bowler"]}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                              SPIN {rc.Spinner}
                            </span>
                          </div>
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="border-t border-slate-800 bg-slate-950/60 divide-y divide-slate-800/80">
                          {squad.length === 0 ? (
                            <div className="p-4 text-center text-[11px] text-slate-500">
                              No players bought yet.
                            </div>
                          ) : (
                            squad.map((p) => (
                              <div
                                key={p.id}
                                className="flex items-center justify-between gap-2.5 px-3.5 py-2.5 text-xs"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <PlayerAvatar player={p} size="sm" hideRating />
                                  <div className="min-w-0">
                                    <div className="font-bold text-white truncate">{p.fullName}</div>
                                    <div className="text-[10px] text-slate-400">
                                      {p.primaryRole} • {p.isIndian ? "IND" : p.country}
                                    </div>
                                  </div>
                                </div>
                                <span className="font-bold text-amber-300 tabular-nums shrink-0">
                                  {formatINR(t.rosterPurchases[p.id] || 0)}
                                </span>
                              </div>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: REMAINING PLAYERS & PRIVATE WATCHLIST (sorted A–Z, draw order hidden) */}
        {tab === "watchlist" && (
          <div className="space-y-3">
            <div className="stadium-panel rounded-2xl p-3.5 flex items-center justify-between gap-2">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Remaining Players
                </div>
                <div className="text-2xl font-black text-[#C6F432] tabular-nums leading-tight">
                  {remainingPlayers.length}
                </div>
              </div>
              <div className="text-right text-[10px] text-slate-400 leading-snug">
                <div className="font-bold text-slate-200">Sorted A–Z</div>
                <div>Draw order hidden</div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-950/90 border border-slate-800 p-1">
              <button
                type="button"
                onClick={() => setWatchFilter("all")}
                className={cn(
                  "rounded-lg py-1.5 text-[11px] font-bold cursor-pointer",
                  watchFilter === "all" ? "bg-[#C6F432] text-[#080C17]" : "text-slate-400"
                )}
              >
                All Remaining ({remainingPlayers.length})
              </button>
              <button
                type="button"
                onClick={() => setWatchFilter("starred")}
                className={cn(
                  "rounded-lg py-1.5 text-[11px] font-bold cursor-pointer",
                  watchFilter === "starred" ? "bg-amber-400 text-[#080C17]" : "text-slate-400"
                )}
              >
                Starred ({starredRemainingCount})
              </button>
            </div>

            <div className="rounded-xl bg-sky-500/10 border border-sky-500/30 px-3.5 py-2 text-[11px] text-sky-200">
              Stars are private to <strong>{myTeam?.code || "your team"}</strong> — rival managers cannot see them.
            </div>
            <input
              type="search"
              value={watchSearch}
              onChange={(e) => setWatchSearch(e.target.value)}
              placeholder="Search remaining players…"
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white"
            />
            <div className="stadium-panel rounded-2xl divide-y divide-slate-800 max-h-[52vh] overflow-y-auto">
              {watchlistFiltered.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  {watchFilter === "starred"
                    ? "No starred remaining players yet."
                    : remainingPlayers.length === 0
                    ? "No players remaining in the auction."
                    : "No matching remaining players."}
                </div>
              ) : (
                watchlistFiltered.map((p) => {
                  const starred = Boolean(myTeam?.watchlistPlayerIds.includes(p.id));
                  return (
                    <div key={p.id} className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
                      <div className="min-w-0">
                        <div className="font-bold text-white truncate">{p.fullName}</div>
                        <div className="text-[10px] text-slate-400">
                          {p.primaryRole} • {p.country} • Base {formatINR(p.basePrice)}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!myTeam}
                        onClick={() => handleWatchToggle(p.id)}
                        aria-label={`Toggle watchlist for ${p.fullName}`}
                        className={cn(
                          "rounded-lg p-2 border cursor-pointer shrink-0",
                          starred
                            ? "bg-amber-400/20 border-amber-400 text-amber-300"
                            : "bg-slate-900 border-slate-700 text-slate-500"
                        )}
                      >
                        <Bookmark className={cn("w-4 h-4", starred && "fill-amber-300")} />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* TAB 4: RULES */}
        {tab === "rules" && (
          <div className="stadium-panel rounded-2xl p-4 space-y-2.5 text-xs">
            <h2 className="font-bold text-white text-sm mb-2">{room.rules.presetName}</h2>
            {[
              ["Mode", room.rules.mode === "legends" ? "Legends (170)" : room.rules.mode === "current" ? "Current (170)" : room.rules.mode === "normal" ? "Normal (170)" : room.rules.mode === "era-2019" ? "2019+ (170)" : room.rules.mode === "era-2022" ? "2022+ (170)" : "Auction"],
              ["Starting Purse", formatINR(room.rules.startingPurse)],
              ["Squad Size", `${room.rules.minSquadSize}–${room.rules.maxSquadSize}`],
              ["Overseas Limit", room.rules.overseasLimitEnabled ? `${room.rules.maxOverseasInSquad} squad / ${room.rules.maxOverseasInXI} XI` : "Disabled"],
              ["Bidding Style", room.rules.bidIncrementMode === "official_ipl_2027" ? "Official IPL Tiered" : "Custom Buttons"],
              ["Countdown", `${room.rules.countdownSeconds}s`],
              ["Status", room.rulesLocked ? "Locked by Host" : "Editable"],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between border-b border-slate-800 pb-2">
                <span className="text-slate-400">{k}</span>
                <span className="font-bold text-white tabular-nums">{v}</span>
              </div>
            ))}
          </div>
        )}

        {/* Collapsible Room Chat & Live WebRTC Voice on Mobile */}
        <ChatVoicePanel room={room} participantId={participantId} defaultOpen={false} />
      </main>

      {/* Bottom Safe-Area Mobile Navigation Bar */}
      <nav
        className="fixed bottom-0 inset-x-0 z-30 border-t border-slate-800 bg-[#060b18]/95 backdrop-blur-md"
        style={{ paddingBottom: "max(0.5rem, env(safe-area-inset-bottom, 0px))" }}
        aria-label="Mobile controller navigation"
      >
        <div className="max-w-lg mx-auto grid grid-cols-4 gap-1 px-2 pt-1.5">
          {[
            { key: "bid", label: "Bid", icon: Gavel },
            { key: "squad", label: "Squad", icon: Users },
            { key: "watchlist", label: "Watch", icon: Bookmark },
            { key: "rules", label: "Rules", icon: SlidersHorizontal },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key as MobileTab)}
                className={cn(
                  "flex flex-col items-center justify-center gap-0.5 rounded-xl py-2 text-[11px] font-bold transition-colors cursor-pointer",
                  active ? "text-amber-300 bg-amber-400/10" : "text-slate-400"
                )}
              >
                <Icon className="w-5 h-5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
