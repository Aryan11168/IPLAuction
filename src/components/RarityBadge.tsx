"use client";

import { Crown, Gem, Sparkles, Circle } from "lucide-react";
import { cn } from "@/lib/format";
import { computePlayerRarity, DEFAULT_RARITY_CONFIG } from "@/lib/rarity";
import type { Player, RarityConfig } from "@/lib/types";

interface RarityBadgeProps {
  player: Player;
  config?: RarityConfig;
  size?: "xs" | "sm" | "md";
  className?: string;
}

export function RarityBadge({
  player,
  config = DEFAULT_RARITY_CONFIG,
  size = "sm",
  className,
}: RarityBadgeProps) {
  if (!config.enabled) return null;
  const info = computePlayerRarity(player, config);

  const Icon =
    info.tier === "legendary"
      ? Crown
      : info.tier === "epic"
      ? Sparkles
      : info.tier === "rare"
      ? Gem
      : Circle;

  return (
    <span
      title={info.reason}
      className={cn(
        "inline-flex items-center gap-1 rounded-full border font-black uppercase tracking-wider shrink-0",
        size === "xs" && "px-1.5 py-0.5 text-[8px]",
        size === "sm" && "px-2 py-0.5 text-[9px]",
        size === "md" && "px-3 py-1 text-[11px]",
        info.badgeClass,
        className
      )}
    >
      <Icon className={cn(size === "xs" ? "w-2.5 h-2.5" : size === "sm" ? "w-2.5 h-2.5" : "w-3.5 h-3.5")} />
      <span>{info.label}</span>
    </span>
  );
}
