import type { Player, RarityConfig, RarityTier } from "./types";

export const DEFAULT_RARITY_CONFIG: RarityConfig = {
  enabled: true,
  visibleToAll: true,
  thresholds: {
    legendary: 88,
    epic: 82,
    rare: 75,
  },
  labels: {
    legendary: "LEGENDARY",
    epic: "EPIC",
    rare: "RARE",
    normal: "NORMAL",
  },
  manualOverrides: {},
};

export interface RarityInfo {
  tier: RarityTier;
  label: string;
  assignmentType: "automatic" | "manual";
  reason: string;
  hex: string;
  badgeClass: string;
  cardBorderClass: string;
  glowShadow: string;
}

const TIER_STYLES: Record<
  RarityTier,
  { hex: string; badgeClass: string; cardBorderClass: string; glowShadow: string }
> = {
  legendary: {
    hex: "#F5B942",
    badgeClass:
      "bg-gradient-to-r from-amber-400 via-yellow-300 to-orange-400 text-slate-950 border-amber-200 shadow-sm shadow-amber-400/30",
    cardBorderClass: "border-amber-400/80",
    glowShadow: "0 0 36px -6px rgba(245, 185, 66, 0.45)",
  },
  epic: {
    hex: "#A855F7",
    badgeClass:
      "bg-gradient-to-r from-purple-500 to-fuchsia-500 text-white border-purple-300/70 shadow-sm shadow-purple-500/30",
    cardBorderClass: "border-purple-400/75",
    glowShadow: "0 0 30px -6px rgba(168, 85, 247, 0.42)",
  },
  rare: {
    hex: "#38BDF8",
    badgeClass:
      "bg-sky-500/25 text-sky-200 border-sky-400/60",
    cardBorderClass: "border-sky-400/65",
    glowShadow: "0 0 22px -6px rgba(56, 189, 248, 0.35)",
  },
  normal: {
    hex: "#94A3B8",
    badgeClass:
      "bg-slate-800/90 text-slate-300 border-slate-600/70",
    cardBorderClass: "border-slate-700/80",
    glowShadow: "none",
  },
};

/**
 * Pure visual/classification rarity engine.
 * Rarity NEVER modifies player ratings, statistics, base prices, or AI valuations.
 */
export function computePlayerRarity(
  player: Player,
  config: RarityConfig = DEFAULT_RARITY_CONFIG
): RarityInfo {
  const manual = config.manualOverrides?.[player.id];
  if (manual) {
    const st = TIER_STYLES[manual];
    return {
      tier: manual,
      label: config.labels[manual] || manual.toUpperCase(),
      assignmentType: "manual",
      reason: `Manually assigned as ${config.labels[manual] || manual.toUpperCase()} by the Auctioneer.`,
      ...st,
    };
  }

  const ovr = player.overallRating;
  const th = config.thresholds;
  let tier: RarityTier = "normal";
  let reason = `OVR ${ovr} below ${th.rare} (${config.labels.normal} tier).`;

  if (ovr >= th.legendary) {
    tier = "legendary";
    reason = `OVR ${ovr} meets ${config.labels.legendary} threshold (≥${th.legendary}).`;
  } else if (ovr >= th.epic) {
    tier = "epic";
    reason = `OVR ${ovr} meets ${config.labels.epic} threshold (${th.epic}–${th.legendary - 1}).`;
  } else if (ovr >= th.rare) {
    tier = "rare";
    reason = `OVR ${ovr} meets ${config.labels.rare} threshold (${th.rare}–${th.epic - 1}).`;
  }

  const st = TIER_STYLES[tier];
  return {
    tier,
    label: config.labels[tier] || tier.toUpperCase(),
    assignmentType: "automatic",
    reason,
    ...st,
  };
}
