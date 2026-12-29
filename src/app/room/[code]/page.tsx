"use client";

import { use, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Bot,
  Eye,
  Gavel,
  Play,
  Radio,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Tv,
  UserMinus,
  Users,
  X,
} from "lucide-react";
import { QrCodeCard } from "@/components/QrCodeCard";
import { TeamCrest } from "@/components/TeamCrest";
import { useRoomStream } from "@/hooks/useRoomStream";
import { formatINR } from "@/lib/format";
import { saveToken, useAuctionStore } from "@/store/useAuctionStore";

export default function LobbyPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const upper = code.toUpperCase();
  const router = useRouter();
  const { sendAction } = useRoomStream(upper);

  const room = useAuctionStore((s) => s.room);
  const participantId = useAuctionStore((s) => s.participantId);
  const connected = useAuctionStore((s) => s.connected);
  const error = useAuctionStore((s) => s.error);
  const setSession = useAuctionStore((s) => s.setSession);

  const [joinName, setJoinName] = useState("");
  const [joinSpectator, setJoinSpectator] = useState(false);
  const [joining, setJoining] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [origin, setOrigin] = useState("http://localhost:3000");

  const rulesDialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") setOrigin(window.location.origin);
  }, []);

  // Auto-redirect participants into live auction when host starts
  useEffect(() => {
    if (room && room.status === "running") {
      // Keep lobby accessible if someone explicitly visits, show banner + button
    }
  }, [room]);

  const me = useMemo(
    () => (room && participantId ? room.participants.find((p) => p.id === participantId) : null),
    [room, participantId]
  );
  const isHost = Boolean(room && me && me.id === room.hostParticipantId);
  const joinUrl = `${origin}/room/${upper}/play`;

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinName.trim()) {
      setActionError("Enter your manager name first.");
      return;
    }
    setJoining(true);
    setActionError(null);
    const res = await sendAction<{ token?: string; participantId?: string }>("join", {
      name: joinName.trim(),
      spectator: joinSpectator,
    });
    setJoining(false);
    if (!res.ok) {
      setActionError(res.error || "Could not join room.");
      return;
    }
    if (res.data?.token && res.data?.participantId) {
      saveToken(upper, res.data.token, res.data.participantId);
      setSession(res.data.participantId, res.data.token);
    }
  };

  const handlePickTeam = async (teamId: string | null) => {
    setActionError(null);
    const res = await sendAction("team", { action: "assign", teamId });
    if (!res.ok) setActionError(res.error || "Could not assign team.");
  };

  const handleReplaceWithBot = async (teamId: string) => {
    setActionError(null);
    const res = await sendAction("team", { action: "replace_with_bot", teamId });
    if (!res.ok) setActionError(res.error || "Failed to switch team to AI.");
  };

  const handleKick = async (targetParticipantId: string) => {
    setActionError(null);
    const res = await sendAction("team", { action: "kick", targetParticipantId });
    if (!res.ok) setActionError(res.error || "Failed to remove participant.");
  };

  const handleStart = async () => {
    setActionError(null);
    const res = await sendAction("start");
    if (!res.ok) {
      setActionError(res.error || "Could not start auction.");
      return;
    }
    router.push(`/room/${upper}/auction`);
  };

  if (error && !room) {
    return (
      <div className="min-h-dvh flex items-center justify-center p-6">
        <div className="stadium-panel rounded-2xl p-8 max-w-md text-center space-y-4">
          <h1 className="text-xl font-bold text-white">Room Unavailable</h1>
          <p className="text-sm text-rose-300">{error}</p>
          <Link
            href="/"
            className="inline-flex items-center justify-center rounded-xl bg-amber-400 text-slate-950 font-bold px-5 py-2.5 text-sm"
          >
            Back to Auction Arena
          </Link>
        </div>
      </div>
    );
  }

  if (!room) {
    return (
      <div className="min-h-dvh flex items-center justify-center p-6">
        <div className="text-slate-300 text-sm animate-pulse">Connecting to lobby {upper}…</div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh broadcast-grid pb-14">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-[#060b18]/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link href="/" className="w-9 h-9 rounded-xl bg-amber-400 flex items-center justify-center shrink-0">
              <Gavel className="w-5 h-5 text-slate-950" />
            </Link>
            <div className="min-w-0">
              <h1 className="font-bold text-white text-sm sm:text-base truncate">{room.name}</h1>
              <div className="text-[11px] text-slate-400 flex items-center gap-2">
                <span className="font-mono text-amber-300 font-bold">{room.code}</span>
                <span>•</span>
                <span>{room.rules.mode === "legends" ? "Legends (200)" : "IPL 2027 (193)"}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold border ${
                connected
                  ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/30"
                  : "bg-rose-500/10 text-rose-300 border-rose-500/30"
              }`}
            >
              <Radio className="w-3 h-3" />
              {connected ? "Live" : "Reconnecting"}
            </span>
            <button
              type="button"
              onClick={() => rulesDialogRef.current?.showModal()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-200 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-amber-300" />
              <span className="hidden sm:inline">Rules</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {/* Live auction already running banner */}
        {room.status !== "lobby" && (
          <div className="stadium-panel-gold rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm text-white font-semibold">
              Auction status: <span className="uppercase text-amber-300">{room.status}</span> —{" "}
              {room.results.filter((r) => r.status === "sold").length} players sold so far.
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                href={`/room/${upper}/auction`}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 text-slate-950 font-bold px-4 py-2 text-xs"
              >
                <Tv className="w-3.5 h-3.5" />
                Open Broadcast Screen
              </Link>
              <Link
                href={`/room/${upper}/play`}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 text-slate-950 font-bold px-4 py-2 text-xs"
              >
                <Smartphone className="w-3.5 h-3.5" />
                Open Mobile Controller
              </Link>
              {room.status === "completed" && (
                <Link
                  href={`/room/${upper}/rankings`}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 text-slate-950 font-bold px-4 py-2 text-xs"
                >
                  View Rankings
                </Link>
              )}
            </div>
          </div>
        )}

        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Left: QR Code + Join Form + Controls */}
          <div className="lg:col-span-4 space-y-4">
            <QrCodeCard url={joinUrl} roomCode={room.code} />

            {/* Inline Join if not registered yet */}
            {!me && (
              <form onSubmit={handleJoin} className="stadium-panel rounded-2xl p-5 space-y-3">
                <h2 className="text-sm font-bold text-white">Join This Auction Room</h2>
                <input
                  type="text"
                  value={joinName}
                  onChange={(e) => setJoinName(e.target.value)}
                  placeholder="Your name"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white"
                />
                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={joinSpectator}
                    onChange={(e) => setJoinSpectator(e.target.checked)}
                    className="accent-amber-400"
                  />
                  <span>Join as Spectator (watch only)</span>
                </label>
                <button
                  type="submit"
                  disabled={joining}
                  className="w-full rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold py-2.5 text-sm cursor-pointer"
                >
                  {joining ? "Joining…" : "Enter Lobby"}
                </button>
              </form>
            )}

            {/* Quick launch buttons */}
            <div className="stadium-panel rounded-2xl p-4 space-y-2.5">
              {isHost && room.status === "lobby" && (
                <button
                  type="button"
                  onClick={handleStart}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-black py-3.5 text-sm shadow-lg shadow-emerald-500/20 cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-slate-950" />
                  <span>Start Live Auction</span>
                </button>
              )}
              <div className="grid grid-cols-2 gap-2">
                <Link
                  href={`/room/${upper}/auction`}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-semibold py-2.5 text-xs"
                >
                  <Tv className="w-3.5 h-3.5 text-amber-300" />
                  Host Screen
                </Link>
                <Link
                  href={`/room/${upper}/play`}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-semibold py-2.5 text-xs"
                >
                  <Smartphone className="w-3.5 h-3.5 text-sky-400" />
                  Phone Pad
                </Link>
              </div>
              {me && (
                <button
                  type="button"
                  onClick={() => handlePickTeam(null)}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 py-2 text-xs cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Switch to Spectator Mode</span>
                </button>
              )}
            </div>

            {/* Participants Roster */}
            <div className="stadium-panel rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5" />
                  Connected ({room.participants.length})
                </h2>
              </div>
              <ul className="space-y-2">
                {room.participants.map((p) => {
                  const t = room.teams.find((x) => x.id === p.teamId);
                  return (
                    <li
                      key={p.id}
                      className="flex items-center justify-between gap-2 bg-slate-900/60 border border-slate-800 rounded-xl px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-white flex items-center gap-1.5">
                          <span className="truncate">{p.name}</span>
                          {p.id === room.hostParticipantId && (
                            <span className="text-[9px] uppercase font-bold px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-300">
                              {room.soloMode ? "Host" : "Auctioneer"}
                            </span>
                          )}
                          {p.connectionStatus === "disconnected" && (
                            <span className="text-[9px] uppercase font-bold px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300">
                              Offline
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {p.id === room.hostParticipantId && !room.soloMode
                            ? "Controls Auction (No Team / No Bidding)"
                            : t
                            ? `${t.code} (${t.shortName})`
                            : "Spectator"}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                        {isHost && p.id !== room.hostParticipantId && (
                          <button
                            type="button"
                            onClick={() => handleKick(p.id)}
                            aria-label={`Remove ${p.name}`}
                            className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                          >
                            <UserMinus className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>

          {/* Right: Participating Franchise Grid */}
          <div className="lg:col-span-8 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
              <span className="font-bold uppercase tracking-wider text-amber-300">
                {room.teams.length} Participating {room.teams.length === 1 ? "Team" : "Teams"}
              </span>
              <div className="flex gap-2 tabular-nums text-[11px]">
                <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-semibold">
                  Human: {room.teams.filter((t) => (t.controlMode || (t.isBot ? "ai" : "human")) === "human").length}
                </span>
                <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 font-semibold">
                  AI: {room.teams.filter((t) => t.isBot && t.controlMode !== "open").length}
                </span>
                <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 font-semibold">
                  Open: {room.teams.filter((t) => t.controlMode === "open").length}
                </span>
              </div>
            </div>
            {actionError && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/40 px-4 py-2.5 text-xs font-medium text-rose-200" role="alert">
                {actionError}
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-3.5">
              {room.teams.map((t) => {
                const isMine = me?.teamId === t.id;
                const managers = room.participants.filter((p) => t.managerIds.includes(p.id));
                const mode = t.controlMode || (t.isBot ? "ai" : "human");
                const isAiLocked = mode === "ai" && !t.allowHumanTakeover;
                const allowMulti = Boolean(t.allowMultipleHumans ?? room.rules.allowSharedTeamControl);
                const maxH = allowMulti ? Math.max(1, t.maxHumans ?? 2) : 1;
                const canClaim =
                  Boolean(me) &&
                  !(isHost && !room.soloMode) &&
                  !isAiLocked &&
                  (!t.reservedForParticipantId || t.reservedForParticipantId === me?.id) &&
                  t.managerIds.length < maxH;

                return (
                  <div
                    key={t.id}
                    className={`rounded-2xl p-4 border transition-all flex flex-col justify-between gap-3 ${
                      isMine
                        ? "stadium-panel-gold"
                        : "stadium-panel hover:border-slate-600/80"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <TeamCrest
                          code={t.code}
                          primaryColor={t.primaryColor}
                          accentColor={t.accentColor}
                          size="lg"
                        />
                        <div className="min-w-0">
                          <h3 className="font-bold text-white text-sm sm:text-base truncate">
                            {t.name}
                          </h3>
                          <div className="text-xs text-amber-300 font-semibold tabular-nums">
                            Purse: {formatINR(t.startingPurse)}
                          </div>
                          <div className="mt-1 flex items-center flex-wrap gap-1.5 text-[11px] text-slate-400">
                            {mode === "ai" || mode === "temp_ai" ? (
                              <span className="inline-flex items-center gap-1 rounded-md bg-sky-500/15 border border-sky-500/30 px-2 py-0.5 text-sky-300 font-semibold capitalize">
                                <Bot className="w-3 h-3" />
                                AI Active • {t.aiPersonality}
                              </span>
                            ) : mode === "open" ? (
                              <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-amber-300 font-semibold">
                                Open • Waiting for player
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-emerald-300 font-semibold">
                                {managers.length > 0
                                  ? `${managers.map((m) => m.name).join(", ")} (${managers.length}/${maxH})`
                                  : `Human • Waiting (${managers.length}/${maxH})`}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                      {isMine ? (
                        <span className="text-xs font-bold text-amber-300">✓ Your Team</span>
                      ) : isHost && !room.soloMode ? (
                        <div className="flex items-center gap-1">
                          {(["human", "ai", "open"] as const).map((nextMode) => (
                            <button
                              key={nextMode}
                              type="button"
                              onClick={async () => {
                                setActionError(null);
                                const res = await sendAction(`/api/rooms/${upper}/team`, {
                                  action: "configure_controller",
                                  teamId: t.id,
                                  controller: nextMode,
                                });
                                if (!res.ok) setActionError(res.error || "Could not update team.");
                              }}
                              className={`rounded px-2 py-1 text-[10px] font-bold uppercase border cursor-pointer ${
                                mode === nextMode
                                  ? nextMode === "human"
                                    ? "bg-emerald-500 text-slate-950 border-emerald-400"
                                    : nextMode === "ai"
                                    ? "bg-sky-500 text-slate-950 border-sky-400"
                                    : "bg-amber-400 text-slate-950 border-amber-300"
                                  : "bg-slate-950 text-slate-400 border-slate-700 hover:text-white"
                              }`}
                            >
                              {nextMode}
                            </button>
                          ))}
                        </div>
                      ) : canClaim ? (
                        <button
                          type="button"
                          onClick={() => handlePickTeam(t.id)}
                          className="rounded-lg bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/40 px-3 py-1.5 text-xs font-bold text-amber-200 cursor-pointer"
                        >
                          {t.managerIds.length > 0 ? "Co-Manage Team" : "Select Team"}
                        </button>
                      ) : isAiLocked ? (
                        <span className="text-xs text-sky-400/80 font-medium">AI Locked</span>
                      ) : (
                        <span className="text-xs text-slate-500">Full</span>
                      )}

                      {isHost && !t.isBot && mode !== "ai" && room.soloMode && (
                        <button
                          type="button"
                          onClick={() => handleReplaceWithBot(t.id)}
                          className="text-[11px] text-slate-400 hover:text-sky-300 cursor-pointer"
                        >
                          Replace with AI
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </main>

      {/* Native Accessible <dialog> for Rules Inspection */}
      <dialog
        ref={rulesDialogRef}
        aria-labelledby="lobby-rules-title"
        className="stadium-panel-gold rounded-2xl p-6 w-[min(92vw,520px)] m-auto text-slate-100"
      >
        <div className="flex items-center justify-between mb-4">
          <h1 id="lobby-rules-title" className="text-lg font-bold text-white">
            Auction Rules — {room.rules.presetName}
          </h1>
          <form method="dialog">
            <button
              type="submit"
              aria-label="Close rules dialog"
              className="rounded-lg p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </form>
        </div>
        <dl className="space-y-2.5 text-sm">
          {[
            ["Mode", room.rules.mode === "legends" ? "Legends (200 greats)" : "Current IPL 2027"],
            ["Starting Purse", formatINR(room.rules.startingPurse)],
            ["Squad Size", `${room.rules.minSquadSize} – ${room.rules.maxSquadSize} players`],
            ["Overseas Limit", room.rules.overseasLimitEnabled ? `${room.rules.maxOverseasInSquad} squad / ${room.rules.maxOverseasInXI} in XI` : "Unlimited"],
            ["Overseas Fee Cap", room.rules.overseasFeeCapEnabled ? formatINR(room.rules.overseasFeeCapAmount) : "Disabled"],
            ["Base Price Range", `${formatINR(room.rules.minBasePrice)} – ${formatINR(room.rules.maxBasePrice)}`],
            ["Bidding Mode", room.rules.bidIncrementMode === "official_ipl_2027" ? "Official IPL 2027 Tiered" : "Custom Increments"],
            ["Countdown / Reset", `${room.rules.countdownSeconds}s / ${room.rules.resetSecondsOnBid}s`],
            ["AI Difficulty", room.rules.aiDifficulty.toUpperCase()],
            ["Rules Status", room.rulesLocked ? "Locked" : "Editable by Host"],
          ].map(([k, v]) => (
            <div key={k} className="flex justify-between border-b border-slate-800 pb-2 text-xs">
              <dt className="text-slate-400">{k}</dt>
              <dd className="font-bold text-white tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
      </dialog>
    </div>
  );
}
