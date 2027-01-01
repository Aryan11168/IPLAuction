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
  Clock,
  ShieldCheck,
  X,
} from "lucide-react";
import { TopNav } from "@/components/TopNav";

interface SavedRoomSummary {
  code: string;
  name: string;
  mode: string;
  status: string;
  participants: number;
  soldCount: number;
  updatedAt: number;
}

function poolLabel(mode: string): string {
  if (mode === "legends") return "Legends · 170";
  if (mode === "current") return "Current · 170";
  if (mode === "normal") return "Normal · 170";
  if (mode === "era-2019") return "2019+ · 170";
  if (mode === "era-2022") return "2022+ · 170";
  if (mode.startsWith("ipl-")) return mode.toUpperCase();
  return mode;
}

export default function HomePage() {
  const router = useRouter();
  const [joinCode, setJoinCode] = useState("");
  const [joinError, setJoinError] = useState<string | null>(null);
  const [savedRooms, setSavedRooms] = useState<SavedRoomSummary[]>([]);
  const [backendMode, setBackendMode] = useState<"local" | "supabase">("local");
  const [closingCode, setClosingCode] = useState<string | null>(null);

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
    router.push(`/room/${cleaned}/play`);
  };

  const handleCloseRoom = async (roomCode: string) => {
    setClosingCode(roomCode);
    try {
      const res = await fetch(`/api/rooms/${roomCode}`, { method: "DELETE" });
      if (res.ok) {
        setSavedRooms((prev) => prev.filter((r) => r.code !== roomCode));
      }
    } finally {
      setClosingCode(null);
    }
  };

  return (
    <div className="min-h-dvh flex flex-col">
      <TopNav active="home" backendMode={backendMode} />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-12">
        {/* HERO — Clean dark obsidian + lime-green broadcast theme */}
        <section className="max-w-3xl mx-auto text-center space-y-6">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            className="inline-flex items-center gap-2 rounded-full bg-[#C6F432]/10 border border-[#C6F432]/30 px-4 py-1 text-xs font-bold uppercase tracking-[0.18em] text-[#C6F432]"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Live 3D Multiplayer Cricket Auction</span>
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.05 }}
            className="text-4xl sm:text-6xl font-black tracking-tight leading-[1.06] text-white"
          >
            Own the{" "}
            <span className="text-[#C6F432]">Gavel.</span>
            <br />
            Build Your Franchise.
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.1 }}
            className="text-base sm:text-lg text-slate-300 max-w-2xl mx-auto leading-relaxed"
          >
            Host a televised 3D IPL auction room with friends from laptops or phones.
            Choose from three balanced 170-player pools — <strong className="text-white">Legends</strong>,{" "}
            <strong className="text-white">Current</strong>, or <strong className="text-white">Normal</strong>.
          </motion.p>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <Link
              href="/configure"
              className="inline-flex items-center justify-center gap-2 rounded-full bg-[#C6F432] hover:bg-[#d4fa55] text-[#080C17] font-black px-7 py-3.5 text-sm sm:text-base shadow-[0_0_24px_rgba(198,244,50,0.28)] transition-all"
            >
              <Gavel className="w-5 h-5" />
              <span>Create Multiplayer Room</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              href="/data"
              className="inline-flex items-center justify-center gap-2 rounded-full bg-[#111827] hover:bg-[#1a2438] border border-white/15 text-slate-100 font-semibold px-6 py-3.5 text-sm transition-colors"
            >
              <Database className="w-4 h-4 text-[#C6F432]" />
              <span>Browse Players</span>
            </Link>
          </div>

          {/* Join Room Code Box */}
          <form
            onSubmit={handleJoin}
            className="rounded-2xl bg-[#101827] border border-white/10 p-3 flex flex-col sm:flex-row gap-2.5 max-w-lg mx-auto"
          >
            <div className="flex items-center gap-2 text-slate-400 pl-2">
              <QrCode className="w-5 h-5 text-[#C6F432] shrink-0" />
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
              className="flex-1 bg-[#080C17] border border-white/10 rounded-xl px-4 py-2.5 text-sm font-mono uppercase tracking-[0.22em] text-white placeholder:tracking-normal placeholder:font-sans placeholder:text-slate-500"
            />
            <button
              type="submit"
              className="rounded-xl bg-[#C6F432] hover:bg-[#d4fa55] text-[#080C17] font-black px-5 py-2.5 text-sm transition-colors cursor-pointer"
            >
              Join
            </button>
          </form>
          {joinError && (
            <p className="text-sm text-rose-400 font-medium" role="alert">
              {joinError}
            </p>
          )}
        </section>

        {/* 3 BALANCED 170-PLAYER POOL HIGHLIGHTS */}
        <section className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            {
              icon: SlidersHorizontal,
              color: "text-[#C6F432]",
              title: "3 Balanced Pools (170 Each)",
              desc: "Legends (IPL all-time greats), Current (17 from every IPL team), and Normal (2016 to present).",
            },
            {
              icon: Users,
              color: "text-sky-400",
              title: "QR Phone Multiplayer",
              desc: "Friends scan a QR code to control their franchise desk live from any phone or laptop.",
            },
            {
              icon: Bot,
              color: "text-emerald-400",
              title: "Smart AI Managers",
              desc: "Assign any team to Human, AI, or Open — 2 to 10 franchises with strategic purse pacing.",
            },
            {
              icon: Trophy,
              color: "text-amber-300",
              title: "3D Hall & Voice Host",
              desc: "Opens in fullscreen-ready 3D auction hall with a 30s opening ceremony and live voice commentary.",
            },
          ].map((feat) => (
            <div key={feat.title} className="rounded-2xl bg-[#101827] border border-white/10 p-5 space-y-2.5">
              <feat.icon className={`w-6 h-6 ${feat.color}`} />
              <h3 className="font-bold text-white text-base">{feat.title}</h3>
              <p className="text-xs text-slate-400 leading-relaxed">{feat.desc}</p>
            </div>
          ))}
        </section>

        {/* SAVED & ACTIVE ROOMS WITH CLOSE ROOM BUTTON */}
        {savedRooms.length > 0 && (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-white flex items-center gap-2">
                <Clock className="w-5 h-5 text-[#C6F432]" />
                <span>Saved &amp; Active Rooms</span>
              </h2>
              <span className="text-xs text-slate-400">Resume or close any room</span>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {savedRooms.map((r) => (
                <div
                  key={r.code}
                  className="rounded-2xl bg-[#101827] border border-white/10 p-4 flex flex-col justify-between gap-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-white text-sm truncate">{r.name}</div>
                      <div className="text-xs text-slate-400 mt-0.5">
                        {poolLabel(r.mode)} • {r.soldCount} sold • {r.participants} joined
                      </div>
                    </div>
                    <span className="font-mono text-xs font-bold tracking-widest bg-[#C6F432]/15 text-[#C6F432] border border-[#C6F432]/30 rounded-md px-2 py-0.5 shrink-0">
                      {r.code}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">
                      Status: <span className="text-slate-200">{r.status}</span>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Link
                        href={
                          r.status === "completed"
                            ? `/room/${r.code}/rankings`
                            : r.status === "lobby"
                            ? `/room/${r.code}`
                            : `/room/${r.code}/auction`
                        }
                        className="rounded-lg bg-[#C6F432] hover:bg-[#d4fa55] text-[#080C17] text-xs font-bold px-3 py-1.5 transition-colors"
                      >
                        Resume
                      </Link>
                      <button
                        type="button"
                        disabled={closingCode === r.code}
                        onClick={() => handleCloseRoom(r.code)}
                        className="inline-flex items-center gap-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300 text-xs font-semibold px-2.5 py-1.5 transition-colors cursor-pointer disabled:opacity-50"
                        title="Close and remove this room"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>{closingCode === r.code ? "Closing…" : "Close"}</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        <footer className="border-t border-white/[0.06] pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#C6F432]" />
            <span>Server-authoritative integer rupee engine • Original broadcast UI.</span>
          </div>
          <div className="flex items-center gap-4">
            <Link href="/data" className="hover:text-slate-300 transition-colors">
              Player Database
            </Link>
            <Link href="/configure" className="hover:text-slate-300 transition-colors">
              Create Room
            </Link>
          </div>
        </footer>
      </main>
    </div>
  );
}
