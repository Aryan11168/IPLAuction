"use client";

import { useState } from "react";
import { cn, getCountryCode, getInitials, getRoleMeta } from "@/lib/format";
import { computePlayerRarity, DEFAULT_RARITY_CONFIG } from "@/lib/rarity";
import type { Player, RarityConfig } from "@/lib/types";

interface PlayerAvatarProps {
  player: Player;
  size?: "sm" | "md" | "lg" | "hero";
  rarityConfig?: RarityConfig;
  className?: string;
  hideRating?: boolean;
}

const COUNTRY_COLORS: Record<string, [string, string]> = {
  India: ["#1d4ed8", "#0ea5e9"],
  Australia: ["#ca8a04", "#15803d"],
  England: ["#1e3a8a", "#dc2626"],
  "South Africa": ["#15803d", "#eab308"],
  "West Indies": ["#7f1d1d", "#f59e0b"],
  "New Zealand": ["#1e293b", "#64748b"],
  Pakistan: ["#065f46", "#10b981"],
  "Sri Lanka": ["#1e3a8a", "#f59e0b"],
  Afghanistan: ["#0369a1", "#dc2626"],
  Bangladesh: ["#047857", "#e11d48"],
  Zimbabwe: ["#b91c1c", "#eab308"],
  Ireland: ["#16a34a", "#0f766e"],
  Netherlands: ["#ea580c", "#1d4ed8"],
  Nepal: ["#dc2626", "#1e3a8a"],
};

const DIMENSIONS = {
  sm: "w-10 h-10 rounded-lg text-xs",
  md: "w-14 h-14 rounded-xl text-sm",
  lg: "w-24 h-24 rounded-2xl text-xl",
  hero: "w-44 h-52 sm:w-52 sm:h-64 rounded-3xl text-5xl",
};

/**
 * Displays verified licensed player image when provided, otherwise renders a crisp
 * broadcast-style stylized cricketer silhouette portrait (never a broken image).
 */
export function PlayerAvatar({
  player,
  size = "md",
  rarityConfig = DEFAULT_RARITY_CONFIG,
  className,
  hideRating = false,
}: PlayerAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [c1, c2] = COUNTRY_COLORS[player.country] || ["#334155", "#0f172a"];
  const roleMeta = getRoleMeta(player.primaryRole);
  const rarity = rarityConfig.enabled ? computePlayerRarity(player, rarityConfig) : null;
  const showImage = Boolean(player.playerImage) && !imgFailed;

  return (
    <div
      className={cn(
        "relative overflow-hidden shrink-0 flex items-center justify-center border-2 shadow-lg select-none",
        rarity ? rarity.cardBorderClass : "",
        DIMENSIONS[size],
        className
      )}
      style={{
        background: `radial-gradient(circle at 50% 25%, ${c1}cc 0%, ${c2}66 50%, #0a1122 100%)`,
        boxShadow: size === "hero" || size === "lg" ? rarity?.glowShadow : undefined,
      }}
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={player.playerImage!}
          alt={player.fullName}
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover object-top"
          loading={size === "hero" ? "eager" : "lazy"}
        />
      ) : (
        <div className="relative w-full h-full flex flex-col items-center justify-end overflow-hidden">
          {/* Subtle stadium silhouette */}
          <svg
            viewBox="0 0 120 140"
            className={cn(
              "absolute inset-x-0 bottom-0 w-full opacity-40",
              size === "hero" ? "h-[88%]" : "h-[82%]"
            )}
            fill="none"
            aria-hidden="true"
          >
            <circle cx="60" cy="44" r="22" fill="url(#silGrad)" />
            <path
              d="M18 140 C18 98 35 76 60 76 C85 76 102 98 102 140 Z"
              fill="url(#silGrad)"
            />
            <defs>
              <linearGradient id="silGrad" x1="60" y1="20" x2="60" y2="140" gradientUnits="userSpaceOnUse">
                <stop stopColor="#f8fafc" stopOpacity="0.85" />
                <stop offset="1" stopColor={roleMeta.accentHex} stopOpacity="0.3" />
              </linearGradient>
            </defs>
          </svg>
          {/* Crisp initials */}
          <span
            className={cn(
              "relative z-10 font-black tracking-tight text-white/95 drop-shadow-[0_2px_10px_rgba(0,0,0,0.8)]",
              size === "hero" ? "mb-12" : size === "lg" ? "mb-5" : "mb-1"
            )}
          >
            {getInitials(player.fullName)}
          </span>
          {size === "hero" && (
            <div className="relative z-10 w-full px-3 py-2 bg-slate-950/75 backdrop-blur-sm border-t border-white/10 flex items-center justify-between text-[11px] font-semibold tracking-wider text-slate-200">
              <span>{getCountryCode(player.country)}</span>
              <span style={{ color: roleMeta.accentHex }}>{roleMeta.short}</span>
              {!hideRating && (
                <span className="text-amber-300 tabular-nums">OVR {player.overallRating}</span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
