import type { Player, PlayerRole } from "../types";
import { classifyPlayerSubRoles } from "./squad-analyzer";
import type { RoleScarcityMetric, ScarcityReport, SubRole } from "./types";

const ROLES: PlayerRole[] = [
  "Batter",
  "Wicketkeeper",
  "All-Rounder",
  "Fast Bowler",
  "Spinner",
];

/**
 * Dynamically inspects the remaining auction pool to measure supply scarcity
 * by role, sub-role, Indian/overseas, and quality tier.
 */
export class RoleScarcityAnalyzer {
  static analyze(
    remainingPoolPlayerIds: string[],
    playersById: Map<string, Player>
  ): ScarcityReport {
    const remainingPlayers: Player[] = [];
    for (const id of remainingPoolPlayerIds) {
      const p = playersById.get(id);
      if (p) remainingPlayers.push(p);
    }

    const byRole = {} as Record<PlayerRole, RoleScarcityMetric>;
    const bySubRole: Partial<Record<SubRole, number>> = {};

    for (const p of remainingPlayers) {
      for (const sr of classifyPlayerSubRoles(p)) {
        bySubRole[sr] = (bySubRole[sr] || 0) + 1;
      }
    }

    for (const role of ROLES) {
      const subset = remainingPlayers.filter((p) => p.primaryRole === role);
      const remainingElite = subset.filter((p) => p.overallRating >= 85).length;
      const remainingIndian = subset.filter((p) => p.isIndian).length;
      let scarcityMultiplier = 1.0;

      if (subset.length <= 2) scarcityMultiplier = 1.3;
      else if (remainingElite === 0 && subset.length <= 5) scarcityMultiplier = 1.24;
      else if (remainingElite <= 2) scarcityMultiplier = 1.15;
      else if (subset.length >= 16) scarcityMultiplier = 0.9;

      byRole[role] = {
        role,
        remainingTotal: subset.length,
        remainingElite,
        remainingIndian,
        scarcityMultiplier,
      };
    }

    return {
      totalRemaining: remainingPlayers.length,
      byRole,
      bySubRole,
      forPlayer: (player: Player) => {
        const qualityAlternatives = remainingPlayers.filter(
          (alt) =>
            alt.id !== player.id &&
            alt.primaryRole === player.primaryRole &&
            alt.overallRating >= player.overallRating - 2
        ).length;

        const playerSubRoles = classifyPlayerSubRoles(player);
        const rarestSubCount = playerSubRoles.reduce(
          (min, sr) => Math.min(min, bySubRole[sr] ?? 99),
          99
        );

        let multiplier = 1.0;
        let note = "Normal pool supply.";

        if (qualityAlternatives === 0 && player.overallRating >= 80) {
          multiplier = 1.28;
          note = `Last top-tier ${player.primaryRole} left in pool.`;
        } else if (qualityAlternatives <= 2 && player.overallRating >= 78) {
          multiplier = 1.16;
          note = `Scarce: only ${qualityAlternatives} comparable ${player.primaryRole}s left.`;
        } else if (rarestSubCount <= 2 && player.overallRating >= 79) {
          multiplier = 1.14;
          note = `Rare specialist profile (${rarestSubCount} left in pool).`;
        } else if (qualityAlternatives >= 10) {
          multiplier = 0.87;
          note = `Ample supply (${qualityAlternatives} similar options remaining).`;
        } else if (qualityAlternatives >= 6) {
          multiplier = 0.94;
          note = `Healthy alternatives (${qualityAlternatives} left).`;
        }

        return { multiplier, qualityAlternatives, note };
      },
    };
  }
}
