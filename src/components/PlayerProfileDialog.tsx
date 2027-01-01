"use client";

import { useEffect, useMemo, useRef } from "react";
import { X } from "lucide-react";
import { PlayerAvatar } from "./PlayerAvatar";
import { RarityBadge } from "./RarityBadge";
import { formatINR, getCountryFlag, getRoleMeta } from "@/lib/format";
import { computePlayerRarity, DEFAULT_RARITY_CONFIG } from "@/lib/rarity";
import { defaultStatsProvider } from "@/lib/stats/provider";
import type { StatsFormat } from "@/lib/stats/types";
import type { Player, RarityConfig, RarityTier } from "@/lib/types";

interface PlayerProfileDialogProps {
  player: Player | null;
  onClose: () => void;
  rarityConfig?: RarityConfig;
  statusLabel?: string;
  hideRatings?: boolean;
  onManualRarityChange?: (playerId: string, tier: RarityTier | null) => void;
  onImageUrlChange?: (playerId: string, url: string) => void;
}

export function PlayerProfileDialog({
  player,
  onClose,
  rarityConfig = DEFAULT_RARITY_CONFIG,
  statusLabel,
  hideRatings = false,
  onManualRarityChange,
  onImageUrlChange,
}: PlayerProfileDialogProps) {
  const ref = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dlg = ref.current;
    if (!dlg) return;
    if (player && !dlg.open) dlg.showModal();
    if (!player && dlg.open) dlg.close();
  }, [player]);

  const formatRows = useMemo(() => {
    if (!player) return [];
    const formats: StatsFormat[] = ["ipl", "t20", "t20i", "odi", "test"];
    return formats.map((f) => defaultStatsProvider.getPlayerFormatStats(player, f));
  }, [player]);

  const rarity = player ? computePlayerRarity(player, rarityConfig) : null;

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="player-profile-title"
      className="stadium-panel-gold rounded-3xl p-5 sm:p-6 w-[min(95vw,720px)] m-auto text-slate-100"
    >
      {player && rarity && (
        <div className="space-y-5 max-h-[82vh] overflow-y-auto pr-1">
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4">
              <PlayerAvatar player={player} size="lg" />
              <div className="text-center sm:text-left space-y-1.5">
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                  <RarityBadge player={player} config={rarityConfig} size="md" />
                  <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${getRoleMeta(player.primaryRole).badgeClass}`}>
                    {player.primaryRole}
                  </span>
                  {statusLabel && (
                    <span className="rounded-full bg-slate-800 border border-slate-600 px-2.5 py-0.5 text-[10px] font-bold text-slate-200 uppercase">
                      {statusLabel}
                    </span>
                  )}
                </div>
                <h1 id="player-profile-title" className="text-2xl font-black text-white">
                  {player.fullName}
                </h1>
                <div className="text-xs text-slate-300">
                  {getCountryFlag(player.country)} {player.country} • {player.era} • {player.battingStyle}
                  {player.bowlingStyle && player.bowlingStyle !== "None" ? ` • ${player.bowlingStyle}` : ""}
                </div>
                <p className="text-[11px] text-slate-400">{player.careerSummary}</p>
                <div className="text-[10px] text-amber-300/90">
                  Rarity Basis ({rarity.assignmentType}): {rarity.reason}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close player profile"
              className="rounded-lg p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Ratings + Pricing (hidden from bidders during live auction!) */}
          {!hideRatings ? (
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center">
              {[
                ["BAT", player.battingRating, "text-sky-300"],
                ["BOWL", player.bowlingRating, "text-rose-300"],
                ["FLD", player.fieldingRating, "text-emerald-300"],
                ["WK", player.wicketkeepingRating, "text-violet-300"],
                ["OVR", player.overallRating, "text-amber-300"],
                ["BASE", formatINR(player.basePrice), "text-white"],
              ].map(([lbl, val, cls]) => (
                <div key={String(lbl)} className="rounded-xl bg-slate-950/80 border border-slate-800 p-2">
                  <div className="text-[9px] font-bold text-slate-400">{lbl}</div>
                  <div className={`text-sm font-black tabular-nums ${cls}`}>{val}</div>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-3 flex items-center justify-between text-xs">
              <span className="text-slate-400">Base Price</span>
              <span className="font-black text-[#C6F432] tabular-nums">{formatINR(player.basePrice)}</span>
            </div>
          )}

          {/* Format-by-format statistical breakdown */}
          <div className="space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Format Statistics (Clearly Labelled Estimates vs Unavailable)
            </h2>
            <div className="overflow-x-auto border border-slate-800 rounded-xl">
              <table className="w-full text-left text-[11px]">
                <thead className="bg-slate-900 text-slate-400 uppercase text-[10px]">
                  <tr>
                    <th className="py-2 px-3">Format</th>
                    <th className="py-2 px-2">Status</th>
                    <th className="py-2 px-2 text-right">Mat</th>
                    <th className="py-2 px-2 text-right">Runs / Avg / SR</th>
                    <th className="py-2 px-3 text-right">Wkts / Eco</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {formatRows.map((row) => (
                    <tr key={row.format}>
                      <td className="py-2 px-3 font-bold uppercase text-white">{row.format}</td>
                      <td className="py-2 px-2">
                        {row.available ? (
                          <span className="text-[10px] text-amber-300">Modeled est.</span>
                        ) : (
                          <span className="text-[10px] text-slate-500">Unavailable</span>
                        )}
                      </td>
                      <td className="py-2 px-2 text-right tabular-nums text-slate-300">
                        {row.batting?.matches ?? "—"}
                      </td>
                      <td className="py-2 px-2 text-right tabular-nums text-slate-200">
                        {row.batting
                          ? `${row.batting.runs} / ${row.batting.average} / ${row.batting.strikeRate}`
                          : "—"}
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums text-sky-300">
                        {row.bowling
                          ? `${row.bowling.wickets} / ${row.bowling.economy ?? "—"}`
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Optional Auctioneer/Admin Controls for Manual Rarity & Custom Image URL */}
          {(onManualRarityChange || onImageUrlChange) && (
            <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-3.5 space-y-2.5 text-xs">
              <div className="font-bold text-amber-300 uppercase tracking-wider text-[10px]">
                Customize Visual Identity (Independent of Ratings)
              </div>
              {onManualRarityChange && (
                <div className="flex flex-wrap gap-1.5 items-center">
                  <span className="text-slate-400 mr-1">Rarity Override:</span>
                  {(["legendary", "epic", "rare", "normal"] as RarityTier[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => onManualRarityChange(player.id, t)}
                      className={`rounded-lg px-2.5 py-1 text-[10px] font-bold uppercase border cursor-pointer ${
                        rarity.tier === t && rarity.assignmentType === "manual"
                          ? "bg-amber-400 text-slate-950 border-amber-300"
                          : "bg-slate-950 text-slate-300 border-slate-700"
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => onManualRarityChange(player.id, null)}
                    className="rounded-lg px-2.5 py-1 text-[10px] text-sky-300 hover:underline cursor-pointer"
                  >
                    Reset to Auto
                  </button>
                </div>
              )}
              {onImageUrlChange && (
                <div className="flex flex-wrap gap-2 items-center">
                  <input
                    type="url"
                    defaultValue={player.playerImage || ""}
                    placeholder="Paste verified licensed / Wikimedia Commons image URL…"
                    onBlur={(e) => onImageUrlChange(player.id, e.target.value.trim())}
                    className="flex-1 min-w-[200px] bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-[11px] text-white"
                  />
                  <label className="rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 px-3 py-1.5 text-[11px] font-bold text-sky-200 cursor-pointer shrink-0">
                    Upload Image
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const fd = new FormData();
                        fd.append("playerId", player.id);
                        fd.append("file", file);
                        const res = await fetch("/api/images/manage", { method: "POST", body: fd });
                        const d = await res.json();
                        if (d.ok && d.imageUrl) {
                          onImageUrlChange(player.id, d.imageUrl);
                        }
                      }}
                    />
                  </label>
                </div>
              )}
            </div>
          )}

          {/* Attribution Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500 border-t border-slate-800 pt-3">
            <span>Image: {player.imageAttribution} ({player.imageLicence})</span>
            <span>
              {player.officialAuctionPrice !== null
                ? `Historical IPL 2027: ${formatINR(player.officialAuctionPrice)} • `
                : ""}
              Updated {player.lastUpdated}
            </span>
          </div>
        </div>
      )}
    </dialog>
  );
}
