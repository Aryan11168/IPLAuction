"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  Gavel,
  QrCode,
  SlidersHorizontal,
  Sparkles,
  Trophy,
  Users,
  Bot,
  ArrowRight,
  Database,
  Play,
  Clock,
  ShieldCheck,
} from "lucide-react";
import { TopNav } from "@/components/TopNav";
import { TeamCrest } from "@/components/TeamCrest";
import { FRANCHISES } from "@/lib/format";
import { getPresetById } from "@/lib/auction/rules";
import { saveToken } from "@/store/useAuctionStore";
import type { GameMode } from "@/lib/types";

interface SavedRoomSummary {
  code: string;
  name: string;
  mode: string;
  status: string;
  participants: number;
  soldCount: number;
  updatedAt: number;
}

export default function HomePage() {
  const router = useRouter();
  const [joinCode, setJoinCode] = useState("");
  const [joinError, setJoinError] = useState<string | null>(null);
  const [savedRooms, setSavedRooms] = useState<SavedRoomSummary[]>([]);
  const [backendMode, setBackendMode] = useState<"local" | "supabase">("local");

  // Quick solo launcher
  const [soloMode, setSoloMode] = useState<GameMode>("legends");
  const [soloTeamId, setSoloTeamId] = useState<string>("csk");
  const [soloName, setSoloName] = useState("Manager");
  const [launchingSolo, setLaunchingSolo] = useState(false);

  useEffect(() => {
    fetch("/api/rooms", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (d.ok) {
          setSavedRooms(d.rooms || []);
          if (d.backendMode) setBackendMode(d.backendMode);
        }
      })
      .catch(() => {});
  }, []);

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (cleaned.length !== 6) {
      setJoinError("Enter a valid 6-character room code.");
      return;
    }
    setJoinError(null);
    router.push(`/room/${cleaned}`);
  };

  const handleQuickSolo = async () => {
    setLaunchingSolo(true);
    try {
      const preset = getPresetById(
        soloMode === "legends" ? "legends-classic" : "official-ipl-2027"
      );
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: soloMode === "legends" ? "Solo Legends Auction" : "Solo IPL 2027 Auction",
          hostName: soloName.trim() || "Manager",
          quickSolo: true,
          hostTeamId: soloTeamId,
          rules: preset.rules,
        }),
      });
      const data = await res.json();
      if (!data.ok) {
        setJoinError(data.error || "Failed to launch solo auction.");
        setLaunchingSolo(false);
        return;
      }
      saveToken(data.room.code, data.token, data.participantId);
      router.push(`/room/${data.room.code}/auction`);
    } catch {
      setJoinError("Network error launching auction.");
      setLaunchingSolo(false);
    }
  };

  return (
    <div className="min-h-dvh flex flex-col broadcast-grid">
      <TopNav active="home" backendMode={backendMode} />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-12">
        {/* HERO */}
        <section className="grid lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-6">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45 }}
              className="inline-flex items-center gap-2 rounded-full bg-amber-400/10 border border-amber-400/30 px-3.5 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-amber-300"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Real-Time 10-Franchise Cricket Auction</span>
            </motion.div>

            <motion.h1
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.05 }}
              className="text-4xl sm:text-6xl font-black tracking-tight leading-[1.06] text-white"
            >
              Own the{" "}
              <span className="bg-gradient-to-r from-amber-300 via-yellow-400 to-orange-400 bg-clip-text text-transparent">
                Gavel.
              </span>
              <br />
              Build Your Franchise.
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.1 }}
              className="text-base sm:text-lg text-slate-300 max-w-2xl leading-relaxed"
            >
              Host a live broadcast-grade IPL & Legends auction on your laptop or TV while friends
              scan a QR code to bid from their phones — or battle 9 strategic AI managers across
              fully customizable auction rules.
            </motion.p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href="/configure"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-slate-950 font-bold px-6 py-3.5 text-sm sm:text-base shadow-lg shadow-amber-500/25 transition-all"
              >
                <Gavel className="w-5 h-5" />
                <span>Create Multiplayer Room</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/data"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-800/80 hover:bg-slate-700/80 border border-slate-700 text-slate-100 font-semibold px-5 py-3.5 text-sm transition-colors"
              >
                <Database className="w-4 h-4 text-sky-400" />
                <span>Browse 393 Players</span>
              </Link>
            </div>

            {/* Join Room Code Box */}
            <form
              onSubmit={handleJoin}
              className="stadium-panel rounded-2xl p-4 flex flex-col sm:flex-row gap-3 max-w-xl"
            >
              <div className="flex items-center gap-2 text-slate-400 pl-1">
                <QrCode className="w-5 h-5 text-amber-400 shrink-0" />
                <span className="text-xs uppercase tracking-wider font-semibold whitespace-nowrap">
                  Join Room
                </span>
              </div>
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                maxLength={6}
                placeholder="Enter 6-char code"
                aria-label="6-character auction room code"
                className="flex-1 bg-slate-950/70 border border-slate-700 rounded-xl px-4 py-2.5 text-sm font-mono uppercase tracking-[0.25em] text-white placeholder:tracking-normal placeholder:font-sans placeholder:text-slate-500"
              />
              <button
                type="submit"
                className="rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold px-5 py-2.5 text-sm transition-colors cursor-pointer"
              >
                Join
              </button>
            </form>
            {joinError && (
              <p className="text-sm text-rose-400 font-medium" role="alert">
                {joinError}
              </p>
            )}
          </div>

          {/* RIGHT: QUICK SOLO LAUNCHER */}
          <motion.div
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5, delay: 0.12 }}
            className="lg:col-span-5 stadium-panel-gold rounded-3xl p-6 space-y-5"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-400/20 border border-amber-400/40 flex items-center justify-center">
                  <Bot className="w-5 h-5 text-amber-300" />
                </div>
                <div>
                  <h2 className="font-bold text-white text-lg">Quick Solo vs 9 AI Teams</h2>
                  <p className="text-xs text-slate-400">Jump straight onto the live auction floor</p>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Game Mode
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setSoloMode("legends")}
                    className={`rounded-xl border px-3 py-2.5 text-left transition-all cursor-pointer ${
                      soloMode === "legends"
                        ? "bg-amber-400/15 border-amber-400 text-white"
                        : "bg-slate-900/70 border-slate-700/70 text-slate-300 hover:border-slate-500"
                    }`}
                  >
                    <div className="text-sm font-bold">Legends</div>
                    <div className="text-[11px] text-slate-400">200 All-Time Greats</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSoloMode("ipl-2027")}
                    className={`rounded-xl border px-3 py-2.5 text-left transition-all cursor-pointer ${
                      soloMode === "ipl-2027"
                        ? "bg-amber-400/15 border-amber-400 text-white"
                        : "bg-slate-900/70 border-slate-700/70 text-slate-300 hover:border-slate-500"
                    }`}
                  >
                    <div className="text-sm font-bold">IPL 2027</div>
                    <div className="text-[11px] text-slate-400">193 Current Stars</div>
                  </button>
                </div>
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Your Manager Name
                </span>
                <input
                  type="text"
                  value={soloName}
                  onChange={(e) => setSoloName(e.target.value)}
                  maxLength={32}
                  className="w-full bg-slate-950/70 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white"
                  placeholder="Enter your name"
                />
              </label>

              <div className="space-y-1.5">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Pick Your Franchise
                </span>
                <div className="grid grid-cols-5 gap-2">
                  {FRANCHISES.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setSoloTeamId(f.id)}
                      title={f.name}
                      className={`p-1.5 rounded-xl border flex flex-col items-center gap-1 transition-all cursor-pointer ${
                        soloTeamId === f.id
                          ? "bg-amber-400/20 border-amber-400 scale-[1.03]"
                          : "bg-slate-900/60 border-slate-800 hover:border-slate-600"
                      }`}
                    >
                      <TeamCrest
                        code={f.code}
                        primaryColor={f.primaryColor}
                        accentColor={f.accentColor}
                        size="sm"
                      />
                      <span className="text-[10px] font-bold text-slate-200">{f.code}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleQuickSolo}
              disabled={launchingSolo}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 disabled:opacity-60 text-slate-950 font-black py-3.5 text-sm shadow-lg shadow-emerald-500/20 transition-all cursor-pointer"
            >
              <Play className="w-4 h-4 fill-slate-950" />
              <span>{launchingSolo ? "Preparing Auction Floor…" : "Launch Solo Auction Now"}</span>
            </button>
          </motion.div>
        </section>

        {/* FEATURE HIGHLIGHTS */}
        <section className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            {
              icon: SlidersHorizontal,
              color: "text-amber-400",
              title: "100% Customizable Rules",
              desc: "Purse, squad size (11/15/25/custom), overseas caps, tiered IPL or custom increments, and named presets.",
            },
            {
              icon: Users,
              color: "text-sky-400",
              title: "Phone QR Multiplayer",
              desc: "Scan the lobby QR code from any phone. Server-authoritative bidding prevents race conditions and overspending.",
            },
            {
              icon: Bot,
              color: "text-emerald-400",
              title: "4 AI Personalities",
              desc: "Balanced, Aggressive, Economical & Analytics bots across Easy, Medium & Hard difficulties with budget pacing.",
            },
            {
              icon: Trophy,
              color: "text-rose-400",
              title: "100-Point Squad Rankings",
              desc: "14-department evaluation engine dynamically adapts to your configured rules with Playing XI and Recharts visuals.",
            },
          ].map((feat) => (
            <div key={feat.title} className="stadium-panel rounded-2xl p-5 space-y-2.5">
              <feat.icon className={`w-6 h-6 ${feat.color}`} />
              <h3 className="font-bold text-white text-base">{feat.title}</h3>
              <p className="text-xs text-slate-400 leading-relaxed">{feat.desc}</p>
            </div>
          ))}
        </section>

        {/* SAVED / RECENT ROOMS */}
        {savedRooms.length > 0 && (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-white flex items-center gap-2">
                <Clock className="w-5 h-5 text-amber-400" />
                <span>Saved & Active Rooms</span>
              </h2>
              <span className="text-xs text-slate-400">Resume any previous auction anytime</span>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {savedRooms.map((r) => (
                <div
                  key={r.code}
                  className="stadium-panel rounded-2xl p-4 flex flex-col justify-between gap-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-white text-sm">{r.name}</div>
                      <div className="text-xs text-slate-400 mt-0.5">
                        {r.mode === "legends" ? "Legends" : "IPL 2027"} • {r.soldCount} sold •{" "}
                        {r.participants} joined
                      </div>
                    </div>
                    <span className="font-mono text-xs font-bold tracking-widest bg-amber-400/15 text-amber-300 border border-amber-400/30 rounded-md px-2 py-0.5">
                      {r.code}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">
                      Status: <span className="text-slate-200">{r.status}</span>
                    </span>
                    <div className="flex gap-1.5">
                      <Link
                        href={
                          r.status === "completed"
                            ? `/room/${r.code}/rankings`
                            : r.status === "lobby"
                            ? `/room/${r.code}`
                            : `/room/${r.code}/auction`
                        }
                        className="rounded-lg bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/40 text-amber-200 text-xs font-semibold px-3 py-1.5 transition-colors"
                      >
                        Resume
                      </Link>
                      <Link
                        href={`/room/${r.code}/play`}
                        className="rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium px-2.5 py-1.5 transition-colors"
                      >
                        Mobile
                      </Link>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* FOOTER NOTE */}
        <footer className="border-t border-slate-800/80 pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-500" />
            <span>
              Original broadcast identity. Server-authoritative integer rupee engine. Estimated
              ratings clearly labelled.
            </span>
          </div>
          <div className="flex items-center gap-4">
            <Link href="/data" className="hover:text-slate-300 transition-colors">
              Data Sources & Licences
            </Link>
            <Link href="/configure" className="hover:text-slate-300 transition-colors">
              Rules Engine
            </Link>
          </div>
        </footer>
      </main>
    </div>
  );
}
