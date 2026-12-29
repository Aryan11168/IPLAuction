"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Database,
  Download,
  ExternalLink,
  ImageIcon,
  RefreshCw,
  Search,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { TopNav } from "@/components/TopNav";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { PlayerProfileDialog } from "@/components/PlayerProfileDialog";
import { RarityBadge } from "@/components/RarityBadge";
import {
  IPL_2027_PLAYERS,
  LEGENDS_PLAYERS,
  getAllDatasetSources,
} from "@/lib/data/players";
import { computePlayerRarity, DEFAULT_RARITY_CONFIG } from "@/lib/rarity";
import { cn, formatINR, getCountryFlag, getRoleMeta } from "@/lib/format";
import type { GameMode, Player, RarityConfig, RarityTier } from "@/lib/types";

export default function DataSourcesPage() {
  const [mode, setMode] = useState<GameMode>("legends");
  const [query, setQuery] = useState("");
  const [role, setRole] = useState("ALL");
  const [country, setCountry] = useState("ALL");
  const [rarityFilter, setRarityFilter] = useState<string>("ALL");
  const [rarityConfig, setRarityConfig] = useState<RarityConfig>(DEFAULT_RARITY_CONFIG);
  const [imageOverrides, setImageOverrides] = useState<Record<string, string>>({});
  const [selectedPlayer, setSelectedPlayer] = useState<Player | null>(null);
  const [imgStats, setImgStats] = useState<{
    total: number;
    verified: number;
    missing: number;
    failed: number;
    needsReview: number;
    unverifiedList: Array<{ id: string; name: string; dataset: string; status: string }>;
  } | null>(null);
  const [verifyingImgs, setVerifyingImgs] = useState(false);

  const loadImageStats = () => {
    fetch("/api/images/manage", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (d.ok) setImgStats(d);
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadImageStats();
  }, []);

  const handleVerifyAllImages = async () => {
    setVerifyingImgs(true);
    try {
      const res = await fetch("/api/images/manage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "verify_all" }),
      });
      const d = await res.json();
      if (d.ok) {
        setImgStats(d);
        setImportStatus(`Image audit complete: ${d.verified}/${d.total} verified real portraits on disk.`);
      }
    } finally {
      setVerifyingImgs(false);
    }
  };
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [customImported, setCustomImported] = useState<Player[] | null>(null);

  const sources = getAllDatasetSources();
  const dataset = useMemo(() => {
    if (customImported && mode === "ipl-2027") return customImported;
    return mode === "legends" ? LEGENDS_PLAYERS : IPL_2027_PLAYERS;
  }, [mode, customImported]);

  const countries = useMemo(
    () => ["ALL", ...Array.from(new Set(dataset.map((p) => p.country))).sort()],
    [dataset]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return dataset
      .map((p) => (imageOverrides[p.id] ? { ...p, playerImage: imageOverrides[p.id] } : p))
      .filter((p) => {
        if (role !== "ALL" && p.primaryRole !== role) return false;
        if (country !== "ALL" && p.country !== country) return false;
        if (rarityFilter !== "ALL" && computePlayerRarity(p, rarityConfig).tier !== rarityFilter) return false;
        if (!q) return true;
        return (
          p.fullName.toLowerCase().includes(q) ||
          p.country.toLowerCase().includes(q) ||
          (p.currentFranchise || "").toLowerCase().includes(q)
        );
      });
  }, [dataset, query, role, country, rarityFilter, rarityConfig, imageOverrides]);

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(dataset, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `auction-arena-${mode}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!Array.isArray(parsed) || !parsed[0]?.fullName || !parsed[0]?.primaryRole) {
        setImportStatus("Invalid JSON format: expected an array of player objects with fullName and primaryRole.");
        return;
      }
      setCustomImported(parsed as Player[]);
      setMode("ipl-2027");
      setImportStatus(`Validated & previewing ${parsed.length} players from ${file.name} (ready for IPL 2028+ updates!).`);
    } catch {
      setImportStatus("Failed to parse JSON file. Check formatting.");
    }
  };

  return (
    <div className="min-h-dvh flex flex-col">
      <TopNav active="data" />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-sky-300 mb-1">
              <Database className="w-3.5 h-3.5" />
              <span>Player Catalog & Attribution</span>
            </div>
            <h1 className="text-3xl font-black text-white">Player Database & Sources</h1>
            <p className="text-sm text-slate-400 mt-1">
              Transparent sourcing for Legends (200) and IPL 2027 (193). Future-ready JSON import for IPL 2028+.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              <Download className="w-4 h-4 text-amber-300" />
              Export {mode.toUpperCase()} JSON
            </button>
            <label className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 px-3.5 py-2 text-xs font-bold text-sky-200 cursor-pointer">
              <Upload className="w-4 h-4" />
              Import JSON
              <input type="file" accept=".json" onChange={handleImportFile} className="sr-only" />
            </label>
          </div>
        </div>

        {importStatus && (
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-2.5 text-xs text-emerald-200">
            {importStatus}
          </div>
        )}

        {/* BULK IMAGE MANAGEMENT DASHBOARD */}
        {imgStats && (
          <section className="stadium-panel-gold rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-white text-base flex items-center gap-2">
                  <ImageIcon className="w-4 h-4 text-amber-300" />
                  <span>Automatic Player Image Management</span>
                </h2>
                <p className="text-xs text-slate-400">
                  Real Wikimedia Commons &amp; Wikipedia portraits verified by cricketer identity, cached permanently in <code className="text-sky-300">/public/player-images/</code>.
                </p>
              </div>
              <button
                type="button"
                onClick={handleVerifyAllImages}
                disabled={verifyingImgs}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black px-3.5 py-2 text-xs cursor-pointer"
              >
                <RefreshCw className={cn("w-3.5 h-3.5", verifyingImgs && "animate-spin")} />
                <span>{verifyingImgs ? "Verifying…" : "VERIFY ALL IMAGES"}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-center">
              {[
                ["Total Players", imgStats.total, "text-white"],
                ["Verified Real", imgStats.verified, "text-emerald-300"],
                ["Missing (Silhouette)", imgStats.missing, "text-slate-300"],
                ["Needs Review", imgStats.needsReview, "text-amber-300"],
                ["Failed", imgStats.failed, "text-rose-300"],
              ].map(([lbl, val, cls]) => (
                <div key={String(lbl)} className="rounded-xl bg-slate-950/75 border border-slate-800 p-3">
                  <div className="text-[10px] uppercase font-bold text-slate-400">{lbl}</div>
                  <div className={cn("text-xl font-black tabular-nums mt-0.5", cls)}>{val}</div>
                </div>
              ))}
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-slate-300 tabular-nums">
                <span className="flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  Portrait Coverage
                </span>
                <strong>{Math.round((imgStats.verified / Math.max(1, imgStats.total)) * 100)}%</strong>
              </div>
              <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-emerald-500 to-amber-400 transition-all"
                  style={{ width: `${Math.round((imgStats.verified / Math.max(1, imgStats.total)) * 100)}%` }}
                />
              </div>
            </div>
          </section>
        )}

        {/* Source Cards */}
        <section className="grid md:grid-cols-2 gap-4">
          {sources.map((src) => (
            <div key={src.mode} className="stadium-panel rounded-2xl p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-bold text-white text-base">{src.title}</h2>
                  <div className="text-[11px] text-slate-400">
                    {src.count} players • Updated {src.lastUpdated}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMode(src.mode)}
                  className={cn(
                    "rounded-lg px-3 py-1 text-xs font-bold border cursor-pointer",
                    mode === src.mode
                      ? "bg-amber-400 text-slate-950 border-amber-300"
                      : "bg-slate-900 text-slate-300 border-slate-700"
                  )}
                >
                  {mode === src.mode ? "Viewing" : "View"}
                </button>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">{src.notes}</p>
              <div className="flex flex-wrap gap-2">
                {src.sources.map((s) => (
                  <a
                    key={s.url}
                    href={s.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1 text-[11px] text-sky-300 hover:border-sky-400"
                  >
                    <span>{s.name}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                ))}
              </div>
            </div>
          ))}
        </section>

        {/* Search & Filters */}
        <section className="stadium-panel rounded-2xl p-4 flex flex-wrap gap-3 items-center">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search players, country, or franchise…"
              className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-sm text-white"
            />
          </div>
          <select
            value={role}
            onChange={(e) => setRole(e.target.value)}
            className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
          >
            <option value="ALL">All Roles</option>
            <option value="Batter">Batter</option>
            <option value="Wicketkeeper">Wicketkeeper</option>
            <option value="All-Rounder">All-Rounder</option>
            <option value="Fast Bowler">Fast Bowler</option>
            <option value="Spinner">Spinner</option>
          </select>
          <select
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
          >
            {countries.map((c) => (
              <option key={c} value={c}>
                {c === "ALL" ? "All Countries" : c}
              </option>
            ))}
          </select>
          <select
            value={rarityFilter}
            onChange={(e) => setRarityFilter(e.target.value)}
            aria-label="Filter by rarity"
            className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
          >
            <option value="ALL">All Rarities</option>
            <option value="legendary">Legendary</option>
            <option value="epic">Epic</option>
            <option value="rare">Rare</option>
            <option value="normal">Normal</option>
          </select>
          <span className="text-xs text-slate-400 tabular-nums">{filtered.length} shown</span>
        </section>

        {/* Player Table */}
        <section className="stadium-panel rounded-2xl overflow-hidden">
          <div tabIndex={0} role="region" aria-label="Player catalog table" className="overflow-x-auto max-h-[62vh]">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-slate-900 text-slate-400 uppercase tracking-wider text-[10px] z-10">
                <tr>
                  <th className="py-3 px-4">Player</th>
                  <th className="py-3 px-3">Role</th>
                  <th className="py-3 px-3">Country</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3 text-right">Game Base</th>
                  <th className="py-3 px-3 text-right">Hist. Price</th>
                  <th className="py-3 px-3 text-right">OVR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {filtered.map((p) => {
                  const rm = getRoleMeta(p.primaryRole);
                  return (
                    <tr
                      key={p.id}
                      onClick={() => setSelectedPlayer(p)}
                      className="hover:bg-slate-800/50 cursor-pointer"
                    >
                      <td className="py-2.5 px-4">
                        <div className="flex items-center gap-2.5">
                          <PlayerAvatar player={p} size="sm" rarityConfig={rarityConfig} />
                          <div>
                            <div className="font-bold text-white flex items-center gap-1.5 flex-wrap">
                              <span>{p.fullName}</span>
                              <RarityBadge player={p} config={rarityConfig} size="xs" />
                            </div>
                            <div className="text-[10px] text-slate-400">
                              {p.battingStyle} • {p.statsType === "estimated_rating" ? "Est. Ratings" : "Mixed + Est."}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-bold", rm.badgeClass)}>
                          {rm.short}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-slate-300">
                        {getCountryFlag(p.country)} {p.country}
                      </td>
                      <td className="py-2.5 px-3 text-slate-300">
                        {p.acquisitionStatus}
                        {p.currentFranchise ? ` (${p.currentFranchise})` : ""}
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold text-amber-300 tabular-nums">
                        {formatINR(p.basePrice)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-sky-300 tabular-nums">
                        {p.officialAuctionPrice ? formatINR(p.officialAuctionPrice) : "—"}
                      </td>
                      <td className="py-2.5 px-3 text-right font-black text-white tabular-nums">
                        {p.overallRating}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <div className="flex items-center gap-2 text-xs text-slate-400">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>
            Image Policy: Original broadcast-style silhouette avatars are rendered by default to avoid
            copyrighted image usage. Licensed or Wikimedia Commons URLs can be added via JSON import with
            attribution and licence fields preserved.
          </span>
        </div>
      </main>

      <PlayerProfileDialog
        player={selectedPlayer}
        onClose={() => setSelectedPlayer(null)}
        rarityConfig={rarityConfig}
        onManualRarityChange={(pid, tier: RarityTier | null) => {
          setRarityConfig((prev) => {
            const next = { ...prev.manualOverrides };
            if (tier === null) delete next[pid];
            else next[pid] = tier;
            return { ...prev, manualOverrides: next };
          });
        }}
        onImageUrlChange={(pid, url) => {
          setImageOverrides((prev) => ({ ...prev, [pid]: url }));
          setSelectedPlayer((cur) => (cur && cur.id === pid ? { ...cur, playerImage: url || null } : cur));
        }}
      />
    </div>
  );
}
