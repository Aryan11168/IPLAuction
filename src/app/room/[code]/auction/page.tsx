"use client";

import { use, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import confetti from "canvas-confetti";
import { AnimatePresence, motion } from "framer-motion";
import {
  Bot,
  FastForward,
  Gavel,
  History,
  Pause,
  Play,
  QrCode,
  Radio,
  RotateCcw,
  Search,
  SkipForward,
  Smartphone,
  Trophy,
  Undo2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { AuctionInfoPanels } from "@/components/AuctionInfoPanels";
import { AIStrategyDashboard } from "@/components/AIStrategyDashboard";
import { TeamManagementPanel } from "@/components/TeamManagementPanel";
import { ChatVoicePanel } from "@/components/ChatVoicePanel";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { PlayerProfileDialog } from "@/components/PlayerProfileDialog";
import { RarityBadge } from "@/components/RarityBadge";
import { QrCodeCard } from "@/components/QrCodeCard";
import { TeamCrest } from "@/components/TeamCrest";
import { useRoomStream } from "@/hooks/useRoomStream";
import {
  commentaryDirector,
  formatSpokenINR,
  type CommentaryFrequency,
} from "@/lib/audio/commentary";
import { crowdAudio } from "@/lib/audio/crowd-audio";
import { soundEngine, type VoiceStyle } from "@/lib/audio/sound-engine";
import { SpeechDeliveryEngine } from "@/lib/audio/speech-delivery-engine";
import { voiceEngine, type VoiceStatus } from "@/lib/audio/voice-engine";
import { computePlayerRarity, DEFAULT_RARITY_CONFIG } from "@/lib/rarity";
import {
  canTeamBidOnPlayer,
  getAvailableIncrementSteps,
  getTeamOverseasCount,
  getTeamRoleCounts,
} from "@/lib/auction/rules";
import { getPlayerMapForRules } from "@/lib/data/players";
import { cn, formatINR, getCountryFlag, getRoleMeta } from "@/lib/format";
import { useAuctionStore } from "@/store/useAuctionStore";
import type { Player, PlayerRole, TeamState } from "@/lib/types";

const AuctionHall3D = dynamic(
  () => import("@/components/AuctionHall3D").then((m) => m.AuctionHall3D),
  { ssr: false }
);

function kickTeamIdOrDefault(activeId: string | null, rowId: string, val: "vacant" | "ai" | "host") {
  return activeId === rowId ? val : "ai";
}

export default function BroadcastAuctionPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const upper = code.toUpperCase();
  const { sendAction } = useRoomStream(upper);

  const room = useAuctionStore((s) => s.room);
  const participantId = useAuctionStore((s) => s.participantId);
  const connected = useAuctionStore((s) => s.connected);

  const [nowMs, setNowMs] = useState(Date.now());
  const [muted, setMuted] = useState(false);
  const [masterVolume, setMasterVolume] = useState(0.9);
  const [voiceOn, setVoiceOn] = useState(false);
  const [voiceVolume, setVoiceVolume] = useState(0.95);
  const [sfxVolume, setSfxVolume] = useState(0.8);
  const [voiceStyle, setVoiceStyle] = useState<VoiceStyle>("energetic");
  const [voiceFrequency, setVoiceFrequency] = useState<CommentaryFrequency>("all_bids");
  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus>("disabled");
  const [mixerOpen, setMixerOpen] = useState(false);
  const [ambienceOn, setAmbienceOn] = useState(false);
  const [ambienceVolume, setAmbienceVolume] = useState(0.16);
  const [liveLine, setLiveLine] = useState<string>("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [selectedTeam, setSelectedTeam] = useState<TeamState | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("ALL");
  const [profilePlayer, setProfilePlayer] = useState<Player | null>(null);
  const [origin, setOrigin] = useState("http://localhost:3000");
  const [forceTeamId, setForceTeamId] = useState<string>("");
  const [forcePriceCr, setForcePriceCr] = useState<string>("");
  const [forceOverrideRule, setForceOverrideRule] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");
  const [kickTargetId, setKickTargetId] = useState<string | null>(null);
  const [kickTeamHandling, setKickTeamHandling] = useState<"vacant" | "ai" | "host">("ai");
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [viewMode, setViewMode] = useState<"2d" | "3d">("2d");

  const qrDialogRef = useRef<HTMLDialogElement | null>(null);
  const teamDialogRef = useRef<HTMLDialogElement | null>(null);
  const searchDialogRef = useRef<HTMLDialogElement | null>(null);
  const forceSellDialogRef = useRef<HTMLDialogElement | null>(null);
  const adminDialogRef = useRef<HTMLDialogElement | null>(null);

  // Track previous lot/bid to trigger SFX, confetti & announcements once
  const prevLotRef = useRef<number>(0);
  const prevBidRef = useRef<number>(0);
  const prevPhaseRef = useRef<string>("");
  const prevRoomStatusRef = useRef<string>("");
  const initializedRef = useRef<boolean>(false);

  // Sync Voice Engine status, ducking & user preferences
  useEffect(() => {
    const unsubStatus = voiceEngine.onStatusChange(setVoiceStatus);
    const unsubDuck = voiceEngine.onDuckChange((ducked) => {
      crowdAudio.setDucked(ducked);
      soundEngine.setAmbienceDucked(ducked);
    });
    return () => {
      unsubStatus();
      unsubDuck();
      voiceEngine.stopAll();
    };
  }, []);

  useEffect(() => {
    voiceEngine.configure({
      enabled: voiceOn,
      muted,
      volume: masterVolume * voiceVolume,
      style: voiceStyle,
    });
  }, [voiceOn, muted, masterVolume, voiceVolume, voiceStyle]);

  const handleEnableVoice = async () => {
    setVoiceOn(true);
    setMuted(false);
    await voiceEngine.unlock();
    voiceEngine.preview(
      "Auctioneer voice enabled! Welcome to Auction Arena — let the bidding begin!"
    );
  };

  useEffect(() => {
    if (typeof window !== "undefined") setOrigin(window.location.origin);
  }, []);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 120);
    return () => clearInterval(id);
  }, []);

  const playersById = useMemo(
    () => (room ? getPlayerMapForRules(room.rules) : new Map<string, Player>()),
    [room]
  );

  const currentPlayer = useMemo(() => {
    if (!room?.activeLot) return null;
    return playersById.get(room.activeLot.playerId) || null;
  }, [room, playersById]);

  const leadingTeam = useMemo(() => {
    if (!room?.activeLot?.leadingTeamId) return null;
    return room.teams.find((t) => t.id === room.activeLot!.leadingTeamId) || null;
  }, [room]);

  const me = useMemo(
    () => (room && participantId ? room.participants.find((p) => p.id === participantId) : null),
    [room, participantId]
  );
  const isHost = Boolean(room && me && me.id === room.hostParticipantId);
  const myTeam = useMemo(
    () => (room && me?.teamId ? room.teams.find((t) => t.id === me.teamId) || null : null),
    [room, me]
  );

  // Countdown calculation from authoritative server deadline
  const secondsLeft = useMemo(() => {
    if (!room?.activeLot) return 0;
    if (room.status === "paused" && room.activeLot.remainingMsOnPause !== null) {
      return Math.ceil(room.activeLot.remainingMsOnPause / 1000);
    }
    if (!room.activeLot.deadlineAt) return 0;
    return Math.max(0, Math.ceil((room.activeLot.deadlineAt - nowMs) / 1000));
  }, [room, nowMs]);

  const countdownPct = useMemo(() => {
    if (!room) return 0;
    const total = Math.max(1, room.rules.resetSecondsOnBid || room.rules.countdownSeconds);
    return Math.min(100, Math.max(0, (secondsLeft / total) * 100));
  }, [room, secondsLeft]);

  // IPL-style live commentary, spoken TTS announcements, rarity fanfare, Final Call & confetti
  useEffect(() => {
    if (!room) return;
    const sfxAllowed = !muted && room.rules.soundEnabled;
    const effSfxVol = masterVolume * sfxVolume;

    // Room status transitions (start / pause / resume / complete)
    if (prevRoomStatusRef.current && room.status !== prevRoomStatusRef.current) {
      const evStatusId = `status:${room.code}:${room.status}:${room.stateVersion}`;
      if (room.status === "paused" && commentaryDirector.canPlayEvent(evStatusId, 0, true)) {
        const line = commentaryDirector.generateLine("auction_paused", {});
        setLiveLine(line);
        if (voiceOn && !muted) voiceEngine.speak({ text: line, priority: "high", eventId: evStatusId });
      } else if (
        room.status === "running" &&
        prevRoomStatusRef.current === "paused" &&
        commentaryDirector.canPlayEvent(evStatusId, 0, true)
      ) {
        const line = commentaryDirector.generateLine("auction_resumed", {});
        setLiveLine(line);
        if (voiceOn && !muted) voiceEngine.speak({ text: line, priority: "high", eventId: evStatusId });
      } else if (
        room.status === "running" &&
        prevRoomStatusRef.current === "lobby" &&
        commentaryDirector.canPlayEvent(evStatusId, 0, true)
      ) {
        const line = commentaryDirector.generateLine("auction_start", {});
        setLiveLine(line);
        if (voiceOn && !muted) voiceEngine.speak({ text: line, priority: "high", eventId: evStatusId });
      } else if (room.status === "completed" && commentaryDirector.canPlayEvent(evStatusId, 0, true)) {
        const line = commentaryDirector.generateLine("auction_complete", {});
        setLiveLine(line);
        if (voiceOn && !muted) voiceEngine.speak({ text: line, priority: "critical", eventId: evStatusId });
      }
    }
    prevRoomStatusRef.current = room.status;

    if (!room.activeLot) return;
    const lot = room.activeLot;

    // Avoid replaying old announcements when joining/reconnecting mid-auction
    if (!initializedRef.current) {
      initializedRef.current = true;
      prevLotRef.current = lot.lotIndex;
      prevBidRef.current = lot.currentBid;
      prevPhaseRef.current = lot.phase;
      voiceEngine.resetForLot(lot.lotIndex);
      voiceEngine.supersedeBid(lot.lotIndex, lot.bidVersion);
      return;
    }

    const rarity = currentPlayer
      ? computePlayerRarity(currentPlayer, room.rules.rarityConfig || DEFAULT_RARITY_CONFIG)
      : null;

    if (lot.lotIndex !== prevLotRef.current) {
      prevLotRef.current = lot.lotIndex;
      prevBidRef.current = lot.currentBid;
      prevPhaseRef.current = lot.phase;
      // Immediately cancel any stale speech/TTS from previous lot
      voiceEngine.resetForLot(lot.lotIndex);
      const evId = `lot:${room.code}:${lot.lotIndex}:intro`;
      if (commentaryDirector.canPlayEvent(evId, 0, true)) {
        if (sfxAllowed) soundEngine.playReveal(rarity?.tier || "normal", effSfxVol);
        if (currentPlayer) {
          const spokenBase = formatSpokenINR(currentPlayer.basePrice);
          const isLegend = rarity?.tier === "legendary";
          const introText = isLegend
            ? commentaryDirector.generateLine("legendary_intro", {
                player: currentPlayer.fullName,
                price: spokenBase,
              })
            : `Up next: ${currentPlayer.fullName}. ${currentPlayer.primaryRole} from ${currentPlayer.country}. Base price ${spokenBase}.`;
          setLiveLine(introText);
          if (voiceOn && !muted) {
            voiceEngine.speak({
              text: introText,
              priority: "high",
              deliveryEvent: isLegend ? "legendary_intro" : "player_intro",
              lotIndex: lot.lotIndex,
              bidVersion: 0,
              eventId: evId,
              style: isLegend ? "dramatic" : voiceStyle,
            });
          }
        }
      }
      return;
    }

    if (lot.bidVersion > 0 && lot.currentBid !== prevBidRef.current && lot.phase === "bidding") {
      const jump = lot.currentBid - prevBidRef.current;
      const wasFinalCall = prevPhaseRef.current === "final_call";
      prevBidRef.current = lot.currentBid;
      prevPhaseRef.current = lot.phase;
      const evId = `bid:${room.code}:${lot.lotIndex}:${lot.bidVersion}`;
      const isHighVal = lot.currentBid >= 10_00_00_000;
      const isBattle = lot.bids.length >= 4;
      const isLargeJump = jump >= 75_00_000;
      const isOpening = lot.bids.length === 1;
      if (sfxAllowed) soundEngine.playBid({ highValue: isHighVal, battle: isBattle, vol: effSfxVol });

      // ALWAYS supersede older bid commentary (and cancelled final-call speech) immediately!
      voiceEngine.supersedeBid(lot.lotIndex, lot.bidVersion, wasFinalCall);

      const allowSpeak = commentaryDirector.shouldAnnounceBid(voiceFrequency, {
        isOpening,
        isBattle,
        isLargeJump,
        isHighValue: isHighVal,
        wasFinalCall,
      });

      if (allowSpeak) {
        const teamLabel = leadingTeam?.shortName || leadingTeam?.code || "Team";
        const spokenPrice = formatSpokenINR(lot.currentBid);
        const lineType = wasFinalCall
          ? "final_call_bid"
          : isOpening
          ? "opening_bid"
          : isLargeJump
          ? "large_jump"
          : isHighVal
          ? "high_value"
          : rarity?.tier === "legendary" && lot.bids.length === 2
          ? "legendary_interest"
          : isBattle
          ? "bidding_battle"
          : "team_bid";
        const line = isBattle && !wasFinalCall
          ? `${teamLabel} takes the lead with ${spokenPrice}!`
          : commentaryDirector.generateLine(lineType, {
              team: teamLabel,
              teamName: leadingTeam?.name || "Franchise",
              player: currentPlayer?.fullName,
              price: spokenPrice,
            });
        setLiveLine(line);
        if (voiceOn && !muted) {
          // Coalesce rapid bids so ONLY the latest accepted bid is spoken with context-aware pacing
          const dKey = wasFinalCall || isBattle
            ? "battle"
            : isHighVal
            ? "high_value"
            : isLargeJump
            ? "team_enters"
            : lot.bids.length >= 3
            ? "rapid_bid"
            : "normal_bid";
          voiceEngine.scheduleBidCommentary({
            text: line,
            priority: wasFinalCall || isLargeJump || isHighVal ? "medium" : "low",
            deliveryEvent: dKey,
            lotIndex: lot.lotIndex,
            bidVersion: lot.bidVersion,
            eventId: evId,
            style: voiceStyle,
            isFinalCall: wasFinalCall,
          });
        }
      }
      return;
    }

    if (lot.phase !== prevPhaseRef.current) {
      prevPhaseRef.current = lot.phase;
      const evId = `phase:${room.code}:${lot.lotIndex}:${lot.phase}`;
      if (lot.phase === "final_call" && commentaryDirector.canPlayEvent(evId, 0, true)) {
        if (sfxAllowed) soundEngine.playFinalCall(effSfxVol);
        const line = commentaryDirector.generateLine("going_once", {
          team: leadingTeam?.shortName || leadingTeam?.code,
          price: formatSpokenINR(lot.currentBid),
        });
        setLiveLine(line);
        if (voiceOn && !muted) {
          const seq = SpeechDeliveryEngine.buildCountdownSequence({
            teamLabel: leadingTeam?.shortName || leadingTeam?.code,
            spokenPrice: formatSpokenINR(lot.currentBid),
            includeThrice: (room.rules.finalCallSeconds ?? 3) >= 4,
          });
          for (const step of seq) {
            voiceEngine.speak({
              text: step.text,
              priority: "high",
              deliveryEvent: step.event,
              lotIndex: lot.lotIndex,
              bidVersion: lot.bidVersion,
              eventId: `${evId}:${step.event}`,
              isFinalCall: true,
              style: "dramatic",
            });
          }
        }
      } else if (lot.phase === "sold" && commentaryDirector.canPlayEvent(evId, 0, true)) {
        if (sfxAllowed) soundEngine.playSold(effSfxVol);
        const prefersReduced =
          typeof window !== "undefined" &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        if (!prefersReduced) {
          confetti({
            particleCount: lot.currentBid >= 10_00_00_000 ? 110 : 55,
            spread: 70,
            origin: { y: 0.58 },
            colors: ["#f5b942", "#38bdf8", "#10b981", "#ffffff"],
          });
        }
        const line = commentaryDirector.generateLine("sold", {
          teamName: leadingTeam?.name || lot.resultBanner?.teamName || "Franchise",
          player: currentPlayer?.fullName,
          price: formatSpokenINR(lot.currentBid),
        });
        setLiveLine(line);
        if (voiceOn && !muted) {
          voiceEngine.speak({
            text: line,
            priority: "critical",
            deliveryEvent: "sold",
            lotIndex: lot.lotIndex,
            eventId: evId,
            style: "dramatic",
          });
        }
      } else if (lot.phase === "unsold" && commentaryDirector.canPlayEvent(evId, 0, true)) {
        if (sfxAllowed) soundEngine.playUnsold(effSfxVol);
        const line = commentaryDirector.generateLine("unsold", { player: currentPlayer?.fullName });
        setLiveLine(line);
        if (voiceOn && !muted) {
          voiceEngine.speak({
            text: line,
            priority: "critical",
            deliveryEvent: "unsold",
            lotIndex: lot.lotIndex,
            eventId: evId,
            style: voiceStyle,
          });
        }
      }
    }
  }, [room, muted, masterVolume, sfxVolume, voiceOn, voiceStyle, voiceFrequency, currentPlayer, leadingTeam]);

  useEffect(() => {
    soundEngine.setAmbience(ambienceOn && !muted, masterVolume * ambienceVolume);
    return () => soundEngine.setAmbience(false);
  }, [ambienceOn, muted, masterVolume, ambienceVolume]);

  // Live statistics
  const stats = useMemo(() => {
    if (!room) return null;
    const sold = room.results.filter((r) => r.status === "sold");
    const unsold = room.results.filter((r) => r.status === "unsold");
    const totalSpent = sold.reduce((s, r) => s + (r.winningPrice || 0), 0);
    const highest = [...sold].sort((a, b) => (b.winningPrice || 0) - (a.winningPrice || 0))[0] || null;
    const mostActive = [...room.teams].sort((a, b) => b.totalBidsPlaced - a.totalBidsPlaced)[0] || null;
    return {
      soldCount: sold.length,
      unsoldCount: unsold.length,
      totalSpent,
      avgPrice: sold.length ? Math.round(totalSpent / sold.length) : 0,
      highest,
      mostActive,
    };
  }, [room]);

  const searchablePlayers = useMemo(() => {
    if (!room) return [];
    const q = searchQuery.trim().toLowerCase();
    return Array.from(playersById.values())
      .filter((p) => (roleFilter === "ALL" ? true : p.primaryRole === roleFilter))
      .filter(
        (p) =>
          !q ||
          p.fullName.toLowerCase().includes(q) ||
          p.country.toLowerCase().includes(q)
      )
      .slice(0, 60);
  }, [room, playersById, searchQuery, roleFilter]);

  const showToast = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback((cur) => (cur === msg ? null : cur)), 2500);
  };

  const handleControl = async (action: "pause" | "resume" | "skip" | "next" | "undo" | "unsold_round" | "complete") => {
    const res = await sendAction("control", { action });
    if (!res.ok) showToast(res.error || "Control failed");
  };

  const handleManage = async (
    action: "wait" | "continue" | "temp_ai" | "restore_human" | "host_take_control" | "forfeit" | "mark_sold" | "mark_unsold",
    extra: Record<string, unknown> = {}
  ) => {
    const res = await sendAction("participant", { action, ...extra });
    if (!res.ok) showToast(res.error || "Action failed");
  };

  const handleOverride = async (payload: Record<string, unknown>) => {
    const res = await sendAction("override", payload);
    if (!res.ok) {
      showToast(res.error || "Override rejected");
      return false;
    }
    showToast("Admin action completed & logged.");
    return true;
  };

  const disconnectedParticipants = useMemo(
    () =>
      room
        ? room.participants.filter(
            (p) =>
              p.connectionStatus === "disconnected" ||
              p.connectionStatus === "reconnecting"
          )
        : [],
    [room]
  );

  const handleHostBid = async (amount: number) => {
    if (!myTeam || !room?.activeLot) return;
    const res = await sendAction("bid", {
      teamId: myTeam.id,
      amount,
      expectedBidVersion: room.activeLot.bidVersion,
    });
    if (!res.ok) showToast(res.error || "Bid rejected");
  };

  const handleHostPass = async () => {
    if (!myTeam) return;
    const res = await sendAction("pass", { teamId: myTeam.id });
    if (!res.ok) showToast(res.error || "Cannot pass");
  };

  if (!room) {
    return (
      <div className="min-h-dvh flex items-center justify-center text-slate-300 text-sm">
        Loading live broadcast floor…
      </div>
    );
  }

  const lot = room.activeLot;
  const roleMeta = currentPlayer ? getRoleMeta(currentPlayer.primaryRole) : null;
  const incSteps =
    lot && currentPlayer ? getAvailableIncrementSteps(lot.currentBid, room.rules) : [];
  const isMyTeamLeading = Boolean(myTeam && lot?.leadingTeamId === myTeam.id);
  const myTeamPassed = Boolean(myTeam && lot?.passedTeamIds.includes(myTeam.id));
  const canOpenMyTeam = Boolean(
    myTeam &&
      currentPlayer &&
      lot &&
      lot.leadingTeamId === null &&
      canTeamBidOnPlayer(
        myTeam,
        currentPlayer,
        lot.basePrice,
        null,
        lot.passedTeamIds,
        room.rules,
        playersById
      ).eligible
  );

  return (
    <div className="min-h-dvh flex flex-col broadcast-grid overflow-x-hidden">
      {/* TOP BROADCAST HEADER */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-[#060b18]/95 backdrop-blur-md">
        <div className="max-w-[1600px] mx-auto px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link href="/" className="w-8 h-8 rounded-lg bg-amber-400 flex items-center justify-center shrink-0">
              <Gavel className="w-4 h-4 text-slate-950" />
            </Link>
            <div className="min-w-0 leading-tight">
              <div className="flex items-center gap-2">
                <span className="font-black text-white text-sm tracking-tight truncate">
                  AUCTION <span className="text-amber-400">ARENA</span>
                </span>
                <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30">
                  {room.rules.mode === "legends" ? "Legends" : "IPL 2027"} • R{room.round}
                </span>
                <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-mono text-amber-300 bg-amber-400/10 border border-amber-400/30 rounded px-1.5 py-0.5">
                  {room.code}
                </span>
              </div>
              <div className="text-[11px] text-slate-400 tabular-nums">
                Lot {Math.min(room.currentLotCursor + 1, room.queuePlayerIds.length)} /{" "}
                {room.queuePlayerIds.length} • {stats?.soldCount ?? 0} Sold •{" "}
                {stats?.unsoldCount ?? 0} Unsold
              </div>
            </div>
          </div>

          {/* Host Controls + Utility Pills */}
          <div className="flex items-center flex-wrap gap-1.5">
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-semibold border",
                connected
                  ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/30"
                  : "bg-rose-500/10 text-rose-300 border-rose-500/30"
              )}
            >
              <Radio className="w-3 h-3" />
              {connected ? "LIVE" : "RETRY"}
            </span>

            {isHost && (
              <>
                {room.status === "running" ? (
                  <button
                    type="button"
                    onClick={() => handleControl("pause")}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                  >
                    <Pause className="w-3.5 h-3.5 text-amber-300" />
                    <span className="hidden md:inline">Pause</span>
                  </button>
                ) : room.status === "paused" ? (
                  <button
                    type="button"
                    onClick={() => handleControl("resume")}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 px-2.5 py-1.5 text-xs font-bold text-slate-950 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 fill-slate-950" />
                    <span className="hidden md:inline">Resume</span>
                  </button>
                ) : null}

                {room.status !== "completed" && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleControl("undo")}
                      title="Undo last bid or sale"
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2.5 py-1.5 text-xs font-semibold text-slate-200 cursor-pointer"
                    >
                      <Undo2 className="w-3.5 h-3.5" />
                      <span className="hidden lg:inline">Undo</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleControl("skip")}
                      title="Skip player"
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2.5 py-1.5 text-xs font-semibold text-slate-200 cursor-pointer"
                    >
                      <SkipForward className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleControl("next")}
                      title="Finalize / Force hammer now"
                      className="inline-flex items-center gap-1 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/40 px-2.5 py-1.5 text-xs font-bold text-amber-200 cursor-pointer"
                    >
                      <FastForward className="w-3.5 h-3.5" />
                      <span className="hidden md:inline">Hammer</span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => adminDialogRef.current?.showModal()}
                  title="Participants, Kick/Ban & Audit Log"
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2.5 py-1.5 text-xs font-semibold text-sky-200 cursor-pointer"
                >
                  <span>Admin</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleControl("complete")}
                  title="End auction and rank teams"
                  className="inline-flex items-center gap-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 px-2.5 py-1.5 text-xs font-semibold text-rose-200 cursor-pointer"
                >
                  <Trophy className="w-3.5 h-3.5" />
                  <span className="hidden xl:inline">Finish</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setViewMode((v) => (v === "2d" ? "3d" : "2d"))}
              className={cn(
                "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-black cursor-pointer",
                viewMode === "3d"
                  ? "bg-purple-500 text-white border-purple-300"
                  : "bg-slate-800 hover:bg-slate-700 border-slate-600 text-purple-200"
              )}
            >
              <span>{viewMode === "3d" ? "2D Stage" : "3D Hall"}</span>
            </button>
            <button
              type="button"
              onClick={() => searchDialogRef.current?.showModal()}
              aria-label="Search players"
              className="rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 p-1.5 text-slate-200 cursor-pointer"
            >
              <Search className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => qrDialogRef.current?.showModal()}
              aria-label="Show QR code to join"
              className="rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 p-1.5 text-amber-300 cursor-pointer"
            >
              <QrCode className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? "Unmute sounds" : "Mute sounds"}
              className="rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 p-1.5 text-slate-200 cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
            </button>
            <Link
              href={`/room/${upper}/play`}
              className="inline-flex items-center gap-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 px-2.5 py-1.5 text-xs font-semibold text-sky-200"
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Phone</span>
            </Link>
            <Link
              href={`/room/${upper}/rankings`}
              className="inline-flex items-center gap-1 rounded-lg bg-amber-400 text-slate-950 font-bold px-2.5 py-1.5 text-xs"
            >
              <Trophy className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Rankings</span>
            </Link>
          </div>
        </div>
      </header>

      {/* Feedback Banner */}
      {feedback && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 rounded-xl bg-rose-600/95 text-white text-xs font-bold px-4 py-2 shadow-xl">
          {feedback}
        </div>
      )}

      {/* Prominent PAUSED & Disconnection Management Banner */}
      {(room.status === "paused" || disconnectedParticipants.length > 0) && (
        <div className="max-w-[1600px] w-full mx-auto px-3 sm:px-5 pt-3 space-y-2">
          {room.status === "paused" && (
            <div className="rounded-2xl bg-amber-500/15 border border-amber-400/50 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-100">
              <div className="font-bold flex items-center gap-2">
                <Pause className="w-4 h-4 text-amber-300" />
                <span>
                  AUCTION PAUSED — {room.autoPausedReason || "Timer frozen and AI paused. Highest bid & eligibility preserved."}
                </span>
              </div>
              {isHost && (
                <button
                  type="button"
                  onClick={() => handleControl("resume")}
                  className="rounded-lg bg-emerald-500 text-slate-950 font-black px-3 py-1 text-xs cursor-pointer"
                >
                  Resume Auction
                </button>
              )}
            </div>
          )}

          {isHost &&
            disconnectedParticipants.map((dp) => {
              const t = room.teams.find((x) => x.id === (dp.teamId || dp.reservedTeamId));
              const secRem = dp.reconnectDeadline
                ? Math.max(0, Math.ceil((dp.reconnectDeadline - nowMs) / 1000))
                : 0;
              return (
                <div
                  key={dp.id}
                  className="rounded-2xl bg-rose-500/15 border border-rose-500/45 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div className="text-rose-100">
                    <div className="font-black uppercase tracking-wider text-rose-300">
                      Participant Disconnected — {t ? t.name : dp.name}
                    </div>
                    <div className="text-[11px] opacity-90">
                      {dp.name} • Team RESERVED • Reconnect window:{" "}
                      <strong className="font-mono tabular-nums">
                        {Math.floor(secRem / 60)}:{String(secRem % 60).padStart(2, "0")}
                      </strong>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button type="button" onClick={() => handleManage("wait")} className="rounded-lg bg-slate-800 border border-slate-600 px-2.5 py-1 font-bold text-white cursor-pointer">
                      Wait
                    </button>
                    <button type="button" onClick={() => handleManage("continue")} className="rounded-lg bg-emerald-600 px-2.5 py-1 font-bold text-white cursor-pointer">
                      Continue
                    </button>
                    {t && (
                      <>
                        <button type="button" onClick={() => handleManage("temp_ai", { teamId: t.id, difficulty: room.rules.aiDifficulty })} className="rounded-lg bg-sky-600 px-2.5 py-1 font-bold text-white cursor-pointer">
                          Temp AI
                        </button>
                        <button type="button" onClick={() => handleManage("host_take_control", { teamId: t.id })} className="rounded-lg bg-amber-500 text-slate-950 px-2.5 py-1 font-bold cursor-pointer">
                          Host Control
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm(`Forfeit ${dp.name}'s seat and convert their team permanently to AI?`)) {
                          handleManage("forfeit", { targetParticipantId: dp.id });
                        }
                      }}
                      className="rounded-lg bg-rose-700 px-2.5 py-1 font-bold text-white cursor-pointer"
                    >
                      Forfeit
                    </button>
                  </div>
                </div>
              );
            })}
        </div>
      )}

      {/* MAIN 3-COLUMN BROADCAST GRID */}
      <main className="flex-1 max-w-[1600px] w-full mx-auto px-3 sm:px-5 py-4 grid lg:grid-cols-12 gap-4 items-start overflow-x-clip">
        {/* LEFT RAIL: Participating Franchises */}
        {!leftCollapsed && (
        <aside className="lg:col-span-3 space-y-2 order-2 lg:order-1">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-[11px] font-bold uppercase tracking-[0.18em] text-slate-400">
              {room.teams.length} Franchises
            </h2>
            <button type="button" onClick={() => setLeftCollapsed(true)} className="text-[10px] text-slate-500 hover:text-amber-300 cursor-pointer">
              Hide
            </button>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-1 gap-2">
            {room.teams.map((t) => {
              const isLeading = lot?.leadingTeamId === t.id;
              const isPassed = Boolean(lot?.passedTeamIds.includes(t.id));
              const roleCounts = getTeamRoleCounts(t, playersById);
              const ovCount = getTeamOverseasCount(t, playersById);
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setSelectedTeam(t);
                    teamDialogRef.current?.showModal();
                  }}
                  className={cn(
                    "w-full text-left rounded-xl p-2.5 border transition-all cursor-pointer",
                    isLeading
                      ? "bg-amber-400/15 border-amber-400 shadow-[0_0_24px_-8px_rgba(245,185,66,0.55)]"
                      : isPassed
                      ? "bg-slate-950/60 border-slate-800/70 opacity-60"
                      : "stadium-panel hover:border-slate-600"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <TeamCrest
                        code={t.code}
                        primaryColor={t.primaryColor}
                        accentColor={t.accentColor}
                        size="sm"
                      />
                      <div className="min-w-0 leading-tight">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-white text-xs truncate">{t.code}</span>
                          {t.isBot ? (
                            <Bot className="w-3 h-3 text-sky-400 shrink-0" />
                          ) : (
                            <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" title="Human manager" />
                          )}
                          {isLeading && (
                            <span className="text-[9px] font-black uppercase px-1 rounded bg-amber-400 text-slate-950">
                              BID
                            </span>
                          )}
                          {isPassed && !isLeading && (
                            <span className="text-[9px] font-bold uppercase px-1 rounded bg-slate-800 text-slate-400">
                              OUT
                            </span>
                          )}
                          {t.controlMode === "temp_ai" && (
                            <span className="text-[8px] font-black uppercase px-1 rounded bg-sky-500/20 text-sky-300">
                              TEMP AI
                            </span>
                          )}
                          {t.reservedForParticipantId &&
                            room.participants.find((p) => p.id === t.reservedForParticipantId)?.connectionStatus === "disconnected" && (
                              <span className="text-[8px] font-black uppercase px-1 rounded bg-rose-500/20 text-rose-300">
                                RESERVED
                              </span>
                            )}
                        </div>
                        <div className="text-[10px] text-slate-400 tabular-nums">
                          {t.rosterPlayerIds.length}/{room.rules.maxSquadSize} • OS {ovCount}
                        </div>
                      </div>
                    </div>
                    <div className="text-right leading-tight shrink-0">
                      <div className="font-bold text-amber-300 text-xs tabular-nums">
                        {formatINR(t.remainingPurse)}
                      </div>
                      <div className="text-[10px] text-slate-500 tabular-nums">
                        {Math.max(0, room.rules.maxSquadSize - t.rosterPlayerIds.length)} left
                      </div>
                    </div>
                  </div>
                  <div className="mt-1.5 flex items-center gap-1 text-[9px] font-semibold text-slate-400 tabular-nums">
                    <span className="px-1 rounded bg-sky-500/10 text-sky-300">B{roleCounts.Batter}</span>
                    <span className="px-1 rounded bg-violet-500/10 text-violet-300">W{roleCounts.Wicketkeeper}</span>
                    <span className="px-1 rounded bg-amber-500/10 text-amber-300">A{roleCounts["All-Rounder"]}</span>
                    <span className="px-1 rounded bg-rose-500/10 text-rose-300">P{roleCounts["Fast Bowler"]}</span>
                    <span className="px-1 rounded bg-emerald-500/10 text-emerald-300">S{roleCounts.Spinner}</span>
                  </div>
                </button>
              );
            })}
          </div>
          <AuctionInfoPanels
            room={room}
            playersById={playersById}
            myTeam={myTeam}
            isHost={isHost}
            onUnsoldRound={() => handleControl("unsold_round")}
          />
          {isHost && (
            <>
              <TeamManagementPanel
                room={room}
                onConfigureController={async (payload) => {
                  const res = await sendAction(`/api/rooms/${upper}/team`, {
                    action: "configure_controller",
                    ...payload,
                  });
                  if (!res.ok) setFeedback(res.error || "Could not update team controller.");
                }}
              />
              <AIStrategyDashboard room={room} />
            </>
          )}
        </aside>
        )}

        {/* CENTER STAGE: Active Player Spotlight & Bidding */}
        <section className={cn("space-y-4 order-1 lg:order-2", leftCollapsed && rightCollapsed ? "lg:col-span-12" : leftCollapsed || rightCollapsed ? "lg:col-span-9" : "lg:col-span-6")}>
          {(leftCollapsed || rightCollapsed) && (
            <div className="flex gap-2">
              {leftCollapsed && (
                <button type="button" onClick={() => setLeftCollapsed(false)} className="rounded-lg bg-slate-800 border border-slate-700 px-2.5 py-1 text-[10px] font-bold text-amber-300 cursor-pointer">
                  + Show Franchises &amp; Info Panels
                </button>
              )}
              {rightCollapsed && (
                <button type="button" onClick={() => setRightCollapsed(false)} className="rounded-lg bg-slate-800 border border-slate-700 px-2.5 py-1 text-[10px] font-bold text-sky-300 cursor-pointer">
                  + Show Bid Feed, Chat &amp; Voice
                </button>
              )}
            </div>
          )}
          {room.status === "completed" ? (
            <div className="stadium-panel-gold rounded-3xl p-10 text-center space-y-5">
              <Trophy className="w-16 h-16 text-amber-400 mx-auto" />
              <h1 className="text-3xl sm:text-4xl font-black text-white">Auction Complete!</h1>
              <p className="text-slate-300 max-w-md mx-auto text-sm">
                {stats?.soldCount} players sold for {formatINR(stats?.totalSpent || 0)} across 10
                franchises. View the 100-point squad leaderboard and tactical Playing XI reports.
              </p>
              <div className="flex flex-wrap justify-center gap-3">
                <Link
                  href={`/room/${upper}/rankings`}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-black px-6 py-3 text-sm"
                >
                  <Trophy className="w-4 h-4" />
                  <span>Open Final Team Rankings</span>
                </Link>
                {isHost && room.unsoldPlayerIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleControl("unsold_round")}
                    className="inline-flex items-center gap-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-bold px-5 py-3 text-sm cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Run Unsold Round ({room.unsoldPlayerIds.length})</span>
                  </button>
                )}
              </div>
            </div>
          ) : currentPlayer && lot ? (
            <div className="relative stadium-panel-gold rounded-3xl p-5 sm:p-7 overflow-hidden">
              {viewMode === "3d" ? (
                <div className="relative z-10 space-y-3">
                  <AuctionHall3D
                    room={room}
                    currentPlayer={currentPlayer}
                    leadingTeam={leadingTeam}
                    myTeamId={myTeam?.id || null}
                    secondsLeft={secondsLeft}
                  />
                  {lot.phase === "final_call" && (
                    <div className="rounded-xl bg-rose-600/25 border-2 border-rose-500 px-4 py-2 text-center font-black text-rose-200 tracking-[0.2em] uppercase animate-pulse">
                      ⚠ FINAL CALL — {secondsLeft}s REMAINING!
                    </div>
                  )}
                </div>
              ) : (
              <>
              {/* Background Spotlight */}
              <div
                className="pointer-events-none absolute inset-0 opacity-20"
                style={{
                  background: `radial-gradient(circle at 50% 0%, ${roleMeta?.accentHex || "#f5b942"}, transparent 65%)`,
                }}
              />

              {/* Top Lot Meta + Countdown */}
              <div className="relative z-10 flex items-center justify-between gap-3 mb-5">
                  <div className="flex items-center flex-wrap gap-2">
                  <span className="rounded-full bg-slate-950/75 border border-slate-700 px-3 py-1 text-xs font-bold text-slate-200 tabular-nums">
                    LOT #{lot.lotIndex}
                  </span>
                  {lot.phase === "final_call" && (
                    <span className="rounded-full bg-rose-600 text-white px-3 py-1 text-xs font-black uppercase tracking-widest animate-pulse">
                      ⚠ FINAL CALL
                    </span>
                  )}
                  <RarityBadge player={currentPlayer} config={room.rules.rarityConfig} size="md" />
                  <span className={cn("rounded-full border px-3 py-1 text-xs font-bold", roleMeta?.badgeClass)}>
                    {currentPlayer.primaryRole}
                  </span>
                  {currentPlayer.marquee && (
                    <span className="rounded-full bg-amber-400/20 border border-amber-400/50 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-amber-300">
                      Marquee
                    </span>
                  )}
                  <span className="rounded-full bg-slate-900 border border-slate-700 px-2.5 py-1 text-[10px] font-semibold text-slate-300">
                    {currentPlayer.isIndian ? "Indian" : "Overseas"}
                  </span>
                </div>

                {/* Live Countdown */}
                <div
                  className={cn(
                    "flex items-center gap-2 rounded-2xl border px-3.5 py-1.5 font-mono font-black text-2xl tabular-nums",
                    room.status === "paused"
                      ? "bg-slate-800 border-slate-600 text-amber-300"
                      : lot.phase === "final_call"
                      ? "bg-rose-600/35 border-rose-400 text-rose-100 urgent-pulse"
                      : secondsLeft <= 5 && (lot.phase === "opening" || lot.phase === "bidding")
                      ? "bg-rose-500/20 border-rose-500 text-rose-300 urgent-pulse"
                      : "bg-slate-950/80 border-slate-700 text-white"
                  )}
                >
                  <span>{room.status === "paused" ? "PAUSED" : `${secondsLeft}s`}</span>
                </div>
              </div>

              {/* Progress Countdown Bar */}
              <div className="relative z-10 h-1.5 rounded-full bg-slate-800 overflow-hidden mb-5">
                <div
                  className={cn(
                    "h-full transition-all duration-150",
                    secondsLeft <= 5 ? "bg-rose-500" : "bg-gradient-to-r from-amber-400 to-emerald-400"
                  )}
                  style={{ width: `${countdownPct}%` }}
                />
              </div>

              {/* Animated Player Presentation — stays crisp & bright (no mid-fade dim trap) */}
              <AnimatePresence mode="sync">
                <motion.div
                  key={currentPlayer.id}
                  initial={{ opacity: 0.92, y: 12, scale: 0.99 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ duration: 0.25 }}
                  className="relative z-10 flex flex-col sm:flex-row items-center sm:items-start gap-6"
                >
                  <button
                    type="button"
                    onClick={() => setProfilePlayer(currentPlayer)}
                    title="Inspect full player profile & format statistics"
                    className="cursor-pointer shrink-0 transition-transform hover:scale-[1.02]"
                  >
                    <PlayerAvatar player={currentPlayer} size="hero" rarityConfig={room.rules.rarityConfig} />
                  </button>

                  <div className="flex-1 min-w-0 text-center sm:text-left space-y-3">
                    <div>
                      <div className="text-sm text-slate-300 font-medium flex items-center justify-center sm:justify-start gap-2">
                        <span>{getCountryFlag(currentPlayer.country)}</span>
                        <span>{currentPlayer.country}</span>
                        <span className="text-slate-600">•</span>
                        <span>{currentPlayer.era}</span>
                      </div>
                      <h1 className="text-3xl sm:text-4xl font-black text-white tracking-tight mt-0.5 leading-tight">
                        {currentPlayer.fullName}
                      </h1>
                      <p className="text-xs text-slate-400 mt-1">{currentPlayer.careerSummary}</p>
                    </div>

                    <div className="flex flex-wrap justify-center sm:justify-start gap-2 text-[11px] text-slate-300">
                      <span className="rounded-lg bg-slate-900/90 border border-slate-800 px-2.5 py-1">
                        {currentPlayer.battingStyle}
                      </span>
                      {currentPlayer.bowlingStyle && currentPlayer.bowlingStyle !== "None" && (
                        <span className="rounded-lg bg-slate-900/90 border border-slate-800 px-2.5 py-1">
                          {currentPlayer.bowlingStyle}
                        </span>
                      )}
                      {currentPlayer.acquisitionStatus && currentPlayer.acquisitionStatus !== "Legend Pool" && (
                        <span className="rounded-lg bg-sky-500/10 border border-sky-500/30 px-2.5 py-1 text-sky-200">
                          {currentPlayer.acquisitionStatus}
                          {currentPlayer.currentFranchise ? ` (${currentPlayer.currentFranchise})` : ""}
                        </span>
                      )}
                    </div>

                    {/* Ratings Grid */}
                    <div className="grid grid-cols-4 gap-2 pt-1">
                      {[
                        ["BAT", currentPlayer.battingRating, "text-sky-300"],
                        ["BOWL", currentPlayer.bowlingRating, "text-rose-300"],
                        ["FLD", currentPlayer.fieldingRating, "text-emerald-300"],
                        ["OVR", currentPlayer.overallRating, "text-amber-300"],
                      ].map(([lbl, val, cls]) => (
                        <div
                          key={String(lbl)}
                          className="rounded-xl bg-slate-950/75 border border-slate-800 p-2 text-center"
                        >
                          <div className="text-[10px] font-bold text-slate-400">{lbl}</div>
                          <div className={cn("text-lg font-black tabular-nums", cls)}>{val}</div>
                        </div>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3 text-[11px]">
                      <span className="text-slate-400">
                        Base Price:{" "}
                        <strong className="text-white tabular-nums">
                          {formatINR(lot.basePrice)}
                        </strong>{" "}
                        <span className="text-slate-500">({currentPlayer.basePriceType})</span>
                      </span>
                      {currentPlayer.officialAuctionPrice !== null && (
                        <span className="text-sky-300">
                          Historical IPL 2027:{" "}
                          <strong className="tabular-nums">
                            {formatINR(currentPlayer.officialAuctionPrice)}
                          </strong>
                        </span>
                      )}
                      {currentPlayer.statsType === "estimated_rating" && (
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                          Est. Game Ratings
                        </span>
                      )}
                    </div>
                  </div>
                </motion.div>
              </AnimatePresence>

              {/* Current Bid Display */}
              <div className="relative z-10 mt-6 rounded-2xl bg-slate-950/85 border border-amber-400/35 p-4 sm:p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="text-center sm:text-left">
                  <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-slate-400">
                    {lot.leadingTeamId ? "Current Highest Bid" : "Opening / Base Price"}
                  </div>
                  <motion.div
                    key={lot.currentBid}
                    initial={{ scale: 1.12, color: "#fde047" }}
                    animate={{ scale: 1, color: "#ffffff" }}
                    transition={{ duration: 0.25 }}
                    className="text-4xl sm:text-5xl font-black tracking-tight tabular-nums mt-0.5"
                  >
                    {formatINR(lot.currentBid)}
                  </motion.div>
                </div>

                {leadingTeam ? (
                  <div className="flex items-center gap-3 rounded-xl bg-amber-400/15 border border-amber-400/40 px-4 py-2.5">
                    <TeamCrest
                      code={leadingTeam.code}
                      primaryColor={leadingTeam.primaryColor}
                      accentColor={leadingTeam.accentColor}
                      size="md"
                    />
                    <div className="leading-tight">
                      <div className="text-[10px] uppercase font-bold tracking-wider text-amber-300">
                        Leading Bidder
                      </div>
                      <div className="text-base font-black text-white">{leadingTeam.name}</div>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl bg-slate-900 border border-slate-700 px-4 py-2.5 text-xs font-semibold text-slate-400">
                    Waiting for opening bid…
                  </div>
                )}
              </div>

              {/* INLINE QUICK CONTROLS FOR HOST WHEN CONTROLLING A TEAM */}
              {myTeam && (lot.phase === "opening" || lot.phase === "bidding") && room.status === "running" && (
                <div className="relative z-10 mt-4 rounded-2xl bg-slate-900/85 border border-slate-700/80 p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-200 flex items-center gap-2">
                      <TeamCrest code={myTeam.code} primaryColor={myTeam.primaryColor} accentColor={myTeam.accentColor} size="sm" />
                      <span>{myTeam.name} Quick Pad</span>
                    </span>
                    <span className="text-amber-300 font-bold tabular-nums">
                      Purse: {formatINR(myTeam.remainingPurse)}
                    </span>
                  </div>
                  {isMyTeamLeading ? (
                    <div className="text-center text-xs font-bold text-emerald-300 py-2">
                      ✓ You hold the highest bid ({formatINR(lot.currentBid)})
                    </div>
                  ) : myTeamPassed ? (
                    <div className="text-center text-xs font-semibold text-slate-500 py-2">
                      You have passed on this player.
                    </div>
                  ) : lot.leadingTeamId === null ? (
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={!canOpenMyTeam}
                        onClick={() => handleHostBid(lot.basePrice)}
                        className="rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-black py-3 text-sm cursor-pointer"
                      >
                        OPEN {formatINR(lot.basePrice)}
                      </button>
                      <button
                        type="button"
                        onClick={handleHostPass}
                        className="rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 font-bold py-3 text-sm cursor-pointer"
                      >
                        PASS
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {incSteps.map((step) => {
                        const next = lot.currentBid + step;
                        const ok = canTeamBidOnPlayer(
                          myTeam,
                          currentPlayer,
                          next,
                          lot.leadingTeamId,
                          lot.passedTeamIds,
                          room.rules,
                          playersById
                        ).eligible;
                        return (
                          <button
                            key={step}
                            type="button"
                            disabled={!ok}
                            onClick={() => handleHostBid(next)}
                            className="flex-1 min-w-[110px] rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-35 text-slate-950 font-black py-2.5 px-3 text-xs cursor-pointer"
                          >
                            <div>+{formatINR(step)}</div>
                            <div className="text-[10px] font-bold opacity-80 tabular-nums">
                              → {formatINR(next)}
                            </div>
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={handleHostPass}
                        className="rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 font-bold px-4 py-2.5 text-xs cursor-pointer"
                      >
                        PASS
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* AUCTIONEER-ONLY OVERRIDE CONTROLS */}
              {isHost && (lot.phase === "opening" || lot.phase === "bidding") && (
                <div className="relative z-10 mt-3 flex flex-wrap items-center gap-2 border-t border-slate-800/80 pt-3">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300/80 mr-1">
                    Auctioneer:
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setForceTeamId(lot.leadingTeamId || room.teams[0]?.id || "");
                      setForcePriceCr(String((lot.currentBid / 10000000).toFixed(2)));
                      setForceOverrideRule(false);
                      setOverrideReason("");
                      forceSellDialogRef.current?.showModal();
                    }}
                    className="rounded-lg bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-500/40 px-2.5 py-1 text-[11px] font-bold text-emerald-200 cursor-pointer"
                  >
                    FORCE SELL
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        lot.leadingTeamId &&
                        !window.confirm(`Active bid exists (${formatINR(lot.currentBid)}). Cancel bidding and mark ${currentPlayer.fullName} UNSOLD?`)
                      ) {
                        return;
                      }
                      handleOverride({ action: "mark_unsold", reason: "Auctioneer marked unsold" });
                    }}
                    className="rounded-lg bg-rose-600/25 hover:bg-rose-600/40 border border-rose-500/40 px-2.5 py-1 text-[11px] font-bold text-rose-200 cursor-pointer"
                  >
                    MARK UNSOLD
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOverride({ action: "adjust_timer", secondsDelta: 10, reason: "+10s clock extension" })}
                    className="rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 px-2.5 py-1 text-[11px] font-bold text-sky-200 cursor-pointer"
                  >
                    +10s Timer
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const nextCr = window.prompt("Enter new current bid in Crores (e.g. 4.5):", String((lot.currentBid / 10000000).toFixed(2)));
                      if (nextCr && Number(nextCr) >= 0) {
                        handleOverride({ action: "adjust_bid", price: Math.round(Number(nextCr) * 10000000), reason: "Manual bid correction" });
                      }
                    }}
                    className="rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 px-2.5 py-1 text-[11px] font-bold text-amber-200 cursor-pointer"
                  >
                    Adjust Bid
                  </button>
                </div>
              )}

              {/* SOLD / UNSOLD STAMP OVERLAY */}
              <AnimatePresence>
                {(lot.phase === "sold" || lot.phase === "unsold") && lot.resultBanner && (
                  <motion.div
                    initial={{ opacity: 0, scale: 1.5, rotate: -10 }}
                    animate={{ opacity: 1, scale: 1, rotate: -6 }}
                    exit={{ opacity: 0, scale: 0.9 }}
                    transition={{ type: "spring", stiffness: 260, damping: 18 }}
                    className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm"
                  >
                    <div
                      className={cn(
                        "rounded-3xl border-4 px-10 py-6 text-center shadow-2xl",
                        lot.resultBanner.status === "sold"
                          ? "bg-emerald-950/90 border-emerald-400 text-emerald-200"
                          : "bg-rose-950/90 border-rose-400 text-rose-200"
                      )}
                    >
                      <div className="text-5xl sm:text-6xl font-black tracking-widest uppercase">
                        {lot.resultBanner.status === "sold" ? "SOLD!" : "UNSOLD"}
                      </div>
                      {lot.resultBanner.status === "sold" ? (
                        <>
                          <div className="text-xl font-bold text-white mt-2">
                            {lot.resultBanner.teamName}
                          </div>
                          <div className="text-3xl font-black text-amber-300 tabular-nums mt-1">
                            {formatINR(lot.resultBanner.price || 0)}
                          </div>
                          {lot.resultBanner.welfareSurplus > 0 && (
                            <div className="text-xs text-sky-300 mt-1">
                              +{formatINR(lot.resultBanner.welfareSurplus)} to player-welfare fund
                            </div>
                          )}
                        </>
                      ) : (
                        <div className="text-sm text-rose-100 mt-2">
                          Base price {formatINR(lot.basePrice)}
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
              </>
              )}
            </div>
          ) : null}

          {/* Live IPL Spoken Auctioneer Commentary & 4-Channel Audio Mixer */}
          {room.rules.commentaryEnabled && (
            <div className="stadium-panel rounded-2xl px-4 py-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <span
                    className={cn(
                      "text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded shrink-0 flex items-center gap-1",
                      voiceStatus === "speaking"
                        ? "bg-emerald-500 text-slate-950 animate-pulse"
                        : voiceStatus === "ready"
                        ? "bg-emerald-500/20 text-emerald-300"
                        : voiceStatus === "muted"
                        ? "bg-rose-500/20 text-rose-300"
                        : voiceStatus === "unavailable"
                        ? "bg-slate-700 text-slate-300"
                        : "bg-amber-400/20 text-amber-300"
                    )}
                  >
                    {voiceStatus === "speaking"
                      ? "Speaking"
                      : voiceStatus === "ready"
                      ? "Voice Ready"
                      : voiceStatus === "muted"
                      ? "Voice Muted"
                      : voiceStatus === "unavailable"
                      ? "Unavailable"
                      : "Live Mic"}
                  </span>
                  <p className="text-xs sm:text-sm text-white font-medium truncate">
                    {liveLine || room.commentaryText}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                  {!voiceOn ? (
                    <button
                      type="button"
                      onClick={handleEnableVoice}
                      className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase px-3 py-1 rounded-lg bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 shadow-md cursor-pointer"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      <span>Enable Auctioneer Voice</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setVoiceOn(false);
                        voiceEngine.stopAll();
                      }}
                      className="text-[10px] font-bold uppercase px-2 py-1 rounded border bg-emerald-500/20 border-emerald-500/40 text-emerald-300 cursor-pointer"
                    >
                      Voice ON
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setMixerOpen((v) => !v)}
                    className="text-[10px] font-bold uppercase px-2 py-1 rounded border bg-slate-800 border-slate-700 text-slate-200 hover:border-amber-400/50 cursor-pointer"
                  >
                    Audio Mixer
                  </button>
                </div>
              </div>

              {mixerOpen && (
                <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2.5 border-t border-slate-800/80 text-[10px]">
                  <label className="space-y-1">
                    <div className="flex justify-between text-slate-300">
                      <span>Master Vol</span>
                      <span className="tabular-nums text-amber-300">{Math.round(masterVolume * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={masterVolume}
                      onChange={(e) => setMasterVolume(Number(e.target.value))}
                      className="w-full accent-amber-400 h-1"
                    />
                  </label>
                  <label className="space-y-1">
                    <div className="flex justify-between text-slate-300">
                      <span>Auctioneer Voice</span>
                      <span className="tabular-nums text-emerald-300">{Math.round(voiceVolume * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={voiceVolume}
                      onChange={(e) => setVoiceVolume(Number(e.target.value))}
                      className="w-full accent-emerald-400 h-1"
                    />
                  </label>
                  <label className="space-y-1">
                    <div className="flex justify-between text-slate-300">
                      <span>Sound Effects</span>
                      <span className="tabular-nums text-sky-300">{Math.round(sfxVolume * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={sfxVolume}
                      onChange={(e) => setSfxVolume(Number(e.target.value))}
                      className="w-full accent-sky-400 h-1"
                    />
                  </label>
                  <label className="space-y-1">
                    <div className="flex justify-between text-slate-300">
                      <span>Ambience ({ambienceOn ? "ON" : "OFF"})</span>
                      <span className="tabular-nums text-violet-300">{Math.round(ambienceVolume * 100)}%</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={ambienceOn}
                        onChange={(e) => setAmbienceOn(e.target.checked)}
                        className="accent-violet-400"
                      />
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={ambienceVolume}
                        onChange={(e) => setAmbienceVolume(Number(e.target.value))}
                        className="w-full accent-violet-400 h-1"
                      />
                    </div>
                  </label>

                  <div className="sm:col-span-2 lg:col-span-4 flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800/70">
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={voiceStyle}
                        onChange={(e) => setVoiceStyle(e.target.value as VoiceStyle)}
                        aria-label="Commentary voice style"
                        className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-[10px] text-slate-200"
                      >
                        <option value="energetic">Energetic Style</option>
                        <option value="professional">Professional Style</option>
                        <option value="dramatic">Dramatic Style</option>
                      </select>
                      <select
                        value={voiceFrequency}
                        onChange={(e) => setVoiceFrequency(e.target.value as CommentaryFrequency)}
                        aria-label="Commentary frequency"
                        className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-[10px] text-slate-200"
                      >
                        <option value="all_bids">Speak Every Accepted Bid</option>
                        <option value="important_only">Important Bids &amp; Sales Only</option>
                      </select>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setVoiceOn(true);
                        setMuted(false);
                        voiceEngine.preview();
                      }}
                      className="rounded-lg bg-amber-400/20 border border-amber-400/40 text-amber-200 font-bold px-3 py-1 text-[10px] cursor-pointer"
                    >
                      Preview Auctioneer Voice
                    </button>
                    <Link
                      href="/settings"
                      className="rounded-lg bg-sky-500/15 border border-sky-400/40 text-sky-200 font-bold px-2.5 py-1 text-[10px]"
                    >
                      Voice Studio →
                    </Link>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Live Auction Stats Bar */}
          {stats && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {[
                ["Total Spent", formatINR(stats.totalSpent), "text-amber-300"],
                ["Avg Price", formatINR(stats.avgPrice), "text-sky-300"],
                ["Top Buy", stats.highest ? `${stats.highest.winningTeamCode} ${formatINR(stats.highest.winningPrice || 0)}` : "—", "text-emerald-300"],
                ["Most Active", stats.mostActive ? `${stats.mostActive.code} (${stats.mostActive.totalBidsPlaced})` : "—", "text-rose-300"],
              ].map(([lbl, val, cls]) => (
                <div key={String(lbl)} className="stadium-panel rounded-xl px-3.5 py-2.5">
                  <div className="text-[10px] uppercase font-bold tracking-wider text-slate-400">{lbl}</div>
                  <div className={cn("text-sm font-black tabular-nums mt-0.5 truncate", cls)}>{val}</div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* RIGHT RAIL: Live Bid Feed + Recent Results + Chat & Voice */}
        {!rightCollapsed && (
        <aside className="lg:col-span-3 space-y-3 order-3">
          <div className="flex justify-end px-1">
            <button type="button" onClick={() => setRightCollapsed(true)} className="text-[10px] text-slate-500 hover:text-sky-300 cursor-pointer">
              Hide Side Panel
            </button>
          </div>
          <ChatVoicePanel room={room} participantId={participantId} defaultOpen />
          <div className="stadium-panel rounded-2xl p-4 space-y-3">
            <h2 className="text-[11px] font-bold uppercase tracking-[0.18em] text-slate-400 flex items-center gap-1.5">
              <History className="w-3.5 h-3.5 text-amber-400" />
              Live Bid Feed
            </h2>
            <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
              {lot && lot.bids.length > 0 ? (
                lot.bids.map((b) => (
                  <div
                    key={b.id}
                    className={cn(
                      "rounded-xl px-3 py-2 border text-xs flex items-center justify-between gap-2",
                      b.undone
                        ? "opacity-40 line-through border-slate-800 bg-slate-950"
                        : "border-slate-800 bg-slate-900/70"
                    )}
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-white flex items-center gap-1.5">
                        <span>{b.teamCode}</span>
                        {b.isBot && (
                          <span className="text-[9px] text-sky-400 bg-sky-500/10 px-1 rounded">AI</span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {b.isOpening ? "Opening bid" : `+${formatINR(b.increment)}`}
                      </div>
                    </div>
                    <div className="font-black text-amber-300 tabular-nums">{formatINR(b.amount)}</div>
                  </div>
                ))
              ) : (
                <p className="text-xs text-slate-500 py-4 text-center">No bids yet on this lot.</p>
              )}
            </div>
          </div>

          <div className="stadium-panel rounded-2xl p-4 space-y-3">
            <h2 className="text-[11px] font-bold uppercase tracking-[0.18em] text-slate-400">
              Recent Results
            </h2>
            <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
              {room.results.length > 0 ? (
                room.results.slice(0, 14).map((r) => (
                  <div
                    key={`${r.lotIndex}-${r.playerId}`}
                    className="rounded-xl px-3 py-2 bg-slate-900/60 border border-slate-800 text-xs flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-white truncate">{r.playerName}</div>
                      <div className="text-[10px] text-slate-400">{r.primaryRole}</div>
                    </div>
                    {r.status === "sold" ? (
                      <div className="text-right shrink-0 flex items-center gap-1.5">
                        <div>
                          <div className="font-bold text-emerald-300 tabular-nums">
                            {formatINR(r.winningPrice || 0)}
                          </div>
                          <div className="text-[10px] text-slate-400 font-semibold">{r.winningTeamCode}</div>
                        </div>
                        {isHost && (
                          <button
                            type="button"
                            title="Reverse sale & refund purse"
                            onClick={() => {
                              if (window.confirm(`Reverse sale of ${r.playerName} and refund ${formatINR(r.winningPrice || 0)} to ${r.winningTeamCode}?`)) {
                                handleOverride({ action: "reverse_sale", playerId: r.playerId, reason: "Auctioneer sale reversal" });
                              }
                            }}
                            className="rounded p-1 bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    ) : (
                      <span className="text-[10px] font-bold uppercase text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded px-1.5 py-0.5">
                        Unsold
                      </span>
                    )}
                  </div>
                ))
              ) : (
                <p className="text-xs text-slate-500 py-4 text-center">Sales will appear here.</p>
              )}
            </div>
          </div>
        </aside>
        )}
      </main>

      {/* FORCE SELL DIALOG */}
      <dialog ref={forceSellDialogRef} aria-labelledby="force-sell-title" className="stadium-panel-gold rounded-2xl p-5 w-[min(94vw,460px)] m-auto text-slate-100">
        <div className="flex items-center justify-between mb-3">
          <h1 id="force-sell-title" className="text-lg font-black text-white">Force Sell Player</h1>
          <form method="dialog">
            <button type="submit" aria-label="Close" className="text-slate-400 hover:text-white cursor-pointer"><X className="w-5 h-5" /></button>
          </form>
        </div>
        {currentPlayer && lot && (
          <div className="space-y-3 text-xs">
            <p className="text-slate-300">
              Award <strong>{currentPlayer.fullName}</strong> (Current: <strong className="text-amber-300">{formatINR(lot.currentBid)}</strong>).
            </p>
            <label className="block space-y-1">
              <span className="text-slate-400 font-semibold">Winning Team</span>
              <select
                value={forceTeamId}
                onChange={(e) => setForceTeamId(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
              >
                {room.teams.map((t) => (
                  <option key={t.id} value={t.id}>{t.code} — {t.name} (Purse {formatINR(t.remainingPurse)})</option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-slate-400 font-semibold">Final Selling Price (Crores)</span>
              <input
                type="number"
                step={0.05}
                min={0}
                value={forcePriceCr}
                onChange={(e) => setForcePriceCr(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white tabular-nums"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-slate-400 font-semibold">Audit Reason</span>
              <input
                type="text"
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="e.g. Manual hammer confirmation"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
              />
            </label>
            <label className="flex items-center gap-2 text-amber-200 cursor-pointer">
              <input type="checkbox" checked={forceOverrideRule} onChange={(e) => setForceOverrideRule(e.target.checked)} className="accent-amber-400" />
              <span>Allow overriding purse/squad/overseas limit checks</span>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <form method="dialog"><button type="submit" className="rounded-xl bg-slate-800 px-4 py-2 font-semibold text-slate-200 cursor-pointer">Cancel</button></form>
              <button
                type="button"
                onClick={async () => {
                  const ok = await handleOverride({
                    action: "force_sell",
                    teamId: forceTeamId,
                    price: Math.round(Number(forcePriceCr || 0) * 10000000),
                    allowRuleOverride: forceOverrideRule,
                    reason: overrideReason || "Auctioneer force sell",
                  });
                  if (ok) forceSellDialogRef.current?.close();
                }}
                className="rounded-xl bg-emerald-500 text-slate-950 font-black px-5 py-2 cursor-pointer"
              >
                Confirm SOLD
              </button>
            </div>
          </div>
        )}
      </dialog>

      {/* ADMIN PARTICIPANT MANAGEMENT & AUDIT LOG DIALOG */}
      <dialog ref={adminDialogRef} aria-labelledby="admin-title" className="stadium-panel-gold rounded-2xl p-5 w-[min(95vw,700px)] m-auto text-slate-100">
        <div className="flex items-center justify-between mb-4">
          <h1 id="admin-title" className="text-lg font-black text-white">Auctioneer Management &amp; Audit Log</h1>
          <form method="dialog">
            <button type="submit" aria-label="Close" className="text-slate-400 hover:text-white cursor-pointer"><X className="w-5 h-5" /></button>
          </form>
        </div>
        <div className="space-y-4 max-h-[70vh] overflow-y-auto pr-1 text-xs">
          <div className="space-y-2">
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-amber-300">Participants ({room.participants.length})</h2>
            {room.participants.map((p) => {
              const t = p.teamId ? room.teams.find((x) => x.id === p.teamId) : null;
              return (
                <div key={p.id} className="rounded-xl bg-slate-950/75 border border-slate-800 p-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-white">{p.name} <span className="text-[10px] text-amber-300 uppercase">({p.role})</span></div>
                    <div className="text-[10px] text-slate-400">
                      Team: {t ? t.code : "None"} • Status: {p.connectionStatus || "connected"}
                    </div>
                  </div>
                  {p.id !== room.hostParticipantId && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <select
                        value={kickTeamIdOrDefault(kickTargetId, p.id, kickTeamHandling)}
                        onChange={(e) => {
                          setKickTargetId(p.id);
                          setKickTeamHandling(e.target.value as "vacant" | "ai" | "host");
                        }}
                        className="bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-[10px] text-white"
                      >
                        <option value="ai">Team → AI</option>
                        <option value="vacant">Team → Vacant</option>
                        <option value="host">Team → Host</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => {
                          const reason = window.prompt(`Reason for kicking ${p.name}?`, "Auctioneer moderation") || "Removed by Auctioneer";
                          handleOverride({ action: "kick", targetParticipantId: p.id, teamHandling: kickTeamHandling, reason });
                        }}
                        className="rounded bg-amber-500/20 border border-amber-500/40 px-2 py-1 text-[10px] font-bold text-amber-200 cursor-pointer"
                      >
                        Kick
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`BAN ${p.name} permanently from this room?`)) {
                            const reason = window.prompt("Ban reason:", "Violated room rules") || "Banned by Auctioneer";
                            handleOverride({ action: "ban", targetParticipantId: p.id, teamHandling: kickTeamHandling, reason });
                          }
                        }}
                        className="rounded bg-rose-600/30 border border-rose-500/50 px-2 py-1 text-[10px] font-bold text-rose-200 cursor-pointer"
                      >
                        Ban
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="space-y-2 border-t border-slate-800 pt-3">
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-sky-300">Immutable Audit Log ({(room.adminAuditLog || []).length})</h2>
            {(room.adminAuditLog || []).length === 0 ? (
              <p className="text-slate-500 text-center py-3">No administrative overrides logged yet.</p>
            ) : (
              (room.adminAuditLog || []).map((a) => (
                <div key={a.id} className="rounded-lg bg-slate-900/70 border border-slate-800 px-3 py-2 text-[11px]">
                  <div className="flex justify-between">
                    <span className="font-bold text-amber-300 uppercase">{a.action.replace("_", " ")}</span>
                    <span className="text-slate-500">{new Date(a.timestamp).toLocaleTimeString()}</span>
                  </div>
                  <div className="text-slate-200 mt-0.5">
                    <strong>{a.target}</strong>: {a.previousValue} → <span className="text-emerald-300">{a.newValue}</span>
                  </div>
                  {a.reason && <div className="text-[10px] text-slate-400">Reason: {a.reason}</div>}
                </div>
              ))
            )}
          </div>
        </div>
      </dialog>

      {/* QR DIALOG */}
      <dialog ref={qrDialogRef} aria-labelledby="qr-title" className="bg-transparent p-0 m-auto">
        <div className="relative">
          <form method="dialog">
            <button
              type="submit"
              aria-label="Close QR dialog"
              className="absolute -top-3 -right-3 z-10 w-8 h-8 rounded-full bg-slate-900 border border-slate-600 text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </form>
          <QrCodeCard url={`${origin}/room/${upper}/play`} roomCode={upper} />
        </div>
      </dialog>

      {/* TEAM SQUAD INSPECTOR DIALOG */}
      <dialog
        ref={teamDialogRef}
        aria-labelledby="team-modal-title"
        className="stadium-panel-gold rounded-2xl p-5 w-[min(94vw,620px)] m-auto text-slate-100"
      >
        {selectedTeam && (() => {
          const liveTeam = room.teams.find((x) => x.id === selectedTeam.id) || selectedTeam;
          const squad = liveTeam.rosterPlayerIds
            .map((id) => playersById.get(id))
            .filter((p): p is Player => Boolean(p));
          return (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <TeamCrest
                    code={liveTeam.code}
                    primaryColor={liveTeam.primaryColor}
                    accentColor={liveTeam.accentColor}
                    size="lg"
                  />
                  <div>
                    <h1 id="team-modal-title" className="text-lg font-black text-white">
                      {liveTeam.name}
                    </h1>
                    <p className="text-xs text-slate-400 tabular-nums">
                      Spent {formatINR(liveTeam.spentPurse)} • Remaining{" "}
                      <span className="text-amber-300 font-bold">
                        {formatINR(liveTeam.remainingPurse)}
                      </span>
                    </p>
                  </div>
                </div>
                <form method="dialog">
                  <button type="submit" aria-label="Close squad modal" className="p-1.5 text-slate-400 hover:text-white cursor-pointer">
                    <X className="w-5 h-5" />
                  </button>
                </form>
              </div>
              <div className="max-h-80 overflow-y-auto divide-y divide-slate-800 border border-slate-800 rounded-xl">
                {squad.length === 0 ? (
                  <p className="p-6 text-center text-xs text-slate-500">No players bought yet.</p>
                ) : (
                  squad.map((p) => (
                    <div key={p.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <PlayerAvatar player={p} size="sm" />
                        <div className="min-w-0">
                          <div className="font-bold text-white truncate">{p.fullName}</div>
                          <div className="text-[10px] text-slate-400">
                            {p.primaryRole} • {p.country} • OVR {p.overallRating}
                          </div>
                        </div>
                      </div>
                      <span className="font-bold text-amber-300 tabular-nums shrink-0">
                        {formatINR(liveTeam.rosterPurchases[p.id] || 0)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          );
        })()}
      </dialog>

      {/* SEARCH & FILTER DIALOG */}
      <PlayerProfileDialog
        player={profilePlayer}
        onClose={() => setProfilePlayer(null)}
        rarityConfig={room.rules.rarityConfig}
        statusLabel={
          profilePlayer && room.activeLot?.playerId === profilePlayer.id
            ? "LIVE"
            : profilePlayer && room.results.some((r) => r.playerId === profilePlayer.id && r.status === "sold")
            ? "SOLD"
            : profilePlayer && room.unsoldPlayerIds.includes(profilePlayer.id)
            ? "UNSOLD"
            : "UPCOMING"
        }
      />
      <dialog
        ref={searchDialogRef}
        aria-labelledby="search-title"
        className="stadium-panel rounded-2xl p-5 w-[min(94vw,680px)] m-auto text-slate-100"
      >
        <div className="flex items-center justify-between mb-3">
          <h1 id="search-title" className="text-lg font-bold text-white">
            Search Player Pool
          </h1>
          <form method="dialog">
            <button type="submit" aria-label="Close search" className="p-1.5 text-slate-400 hover:text-white cursor-pointer">
              <X className="w-5 h-5" />
            </button>
          </form>
        </div>
        <div className="flex flex-wrap gap-2 mb-3">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by player or country…"
            className="flex-1 min-w-[200px] bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white"
          />
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
          >
            <option value="ALL">All Roles</option>
            {(["Batter", "Wicketkeeper", "All-Rounder", "Fast Bowler", "Spinner"] as PlayerRole[]).map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
        </div>
        <div className="max-h-80 overflow-y-auto divide-y divide-slate-800 border border-slate-800 rounded-xl">
          {searchablePlayers.map((p) => {
            const soldResult = room.results.find((r) => r.playerId === p.id);
            return (
              <div key={p.id} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                <div className="min-w-0">
                  <div className="font-semibold text-white truncate">{p.fullName}</div>
                  <div className="text-[10px] text-slate-400">
                    {p.primaryRole} • {p.country} • OVR {p.overallRating} • Base {formatINR(p.basePrice)}
                  </div>
                </div>
                {soldResult ? (
                  soldResult.status === "sold" ? (
                    <span className="text-[11px] font-bold text-emerald-300 tabular-nums">
                      {soldResult.winningTeamCode} {formatINR(soldResult.winningPrice || 0)}
                    </span>
                  ) : (
                    <span className="text-[10px] font-bold text-rose-400 uppercase">Unsold</span>
                  )
                ) : (
                  <span className="text-[10px] text-slate-500 uppercase">Upcoming</span>
                )}
              </div>
            );
          })}
        </div>
      </dialog>
    </div>
  );
}
