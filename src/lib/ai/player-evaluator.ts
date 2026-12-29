import type { AuctionRules, Player } from "../types";
import { classifyPlayerSubRoles, getSubRoleLabel, isLeftHandBatter } from "./squad-analyzer";
import type { PlayerEvaluation, PriorityLevel, SquadAnalysis } from "./types";

/**
 * Evaluates a player specifically for a given team's squad context.
 * Strictly ignores visual player rarity (`rarityConfig` is never read).
 * Uses verified attributes & explicitly labels estimated stats confidence without fabricating numbers.
 */
export class PlayerEvaluator {
  static evaluate(
    player: Player,
    analysis: SquadAnalysis,
    rules: AuctionRules
  ): PlayerEvaluation {
    const subRoles = classifyPlayerSubRoles(player);
    const isMultiRole =
      player.primaryRole === "All-Rounder" ||
      (player.wicketkeepingRating >= 70 && player.battingRating >= 72) ||
      (player.battingRating >= 68 && player.bowlingRating >= 68);

    // A. Base cricketing ability (role-weighted, independent of rarity)
    let ability = player.overallRating;
    if (player.primaryRole === "Batter") {
      ability = player.battingRating * 0.78 + player.fieldingRating * 0.14 + player.overallRating * 0.08;
    } else if (player.primaryRole === "Wicketkeeper") {
      ability =
        player.battingRating * 0.56 +
        player.wicketkeepingRating * 0.3 +
        player.fieldingRating * 0.14;
    } else if (player.primaryRole === "All-Rounder") {
      ability =
        player.battingRating * 0.4 +
        player.bowlingRating * 0.4 +
        player.fieldingRating * 0.2;
    } else if (player.primaryRole === "Fast Bowler" || player.primaryRole === "Spinner") {
      ability = player.bowlingRating * 0.78 + player.fieldingRating * 0.12 + player.overallRating * 0.1;
    }
    const cricketingAbility = Math.max(40, Math.min(99, Math.round(ability)));

    // B. Stats reliability (gentle confidence discount when ratings are purely estimated)
    const statsReliability =
      player.statsType === "official"
        ? 1.0
        : player.statsType === "mixed_t20_and_estimated"
        ? 0.96
        : 0.93;

    // C. Youth vs Star signals (neutral 50 when age is unavailable — never fabricated!)
    let youthSignal = 50;
    if (typeof player.age === "number" && player.age > 0) {
      if (player.age <= 22) youthSignal = 95;
      else if (player.age <= 25) youthSignal = 82;
      else if (player.age <= 28) youthSignal = 65;
      else if (player.age <= 32) youthSignal = 42;
      else youthSignal = 22;
    } else if (/emerging|uncapped|young|prospect/i.test(player.careerSummary + " " + player.acquisitionStatus)) {
      youthSignal = 80;
    }

    const starSignal = Math.max(20, Math.min(100, Math.round((cricketingAbility - 65) * 3.0 + (player.marquee ? 12 : 0))));

    // D. Role suitability & team-specific squad compatibility
    const roleDeficit = analysis.roleDeficits[player.primaryRole];
    const currentInRole = analysis.roleCounts[player.primaryRole];
    const targetInRole = analysis.blueprint.roleTargets[player.primaryRole];
    let compatibility = 52;
    let roleSuitability = Math.min(99, Math.max(45, cricketingAbility));
    const notes: string[] = [];
    let addressedRequirement = `${player.primaryRole} depth`;

    if (roleDeficit >= 2) {
      compatibility += 32;
      addressedRequirement = `Primary ${player.primaryRole} (${currentInRole}/${targetInRole})`;
      notes.push(`Urgent ${player.primaryRole} gap (${currentInRole}/${targetInRole})`);
    } else if (roleDeficit === 1) {
      compatibility += 18;
      addressedRequirement = `Closing ${player.primaryRole} gap (${currentInRole}/${targetInRole})`;
      notes.push(`Fills needed ${player.primaryRole} slot`);
    } else if (roleDeficit === 0) {
      compatibility -= 10;
      addressedRequirement = `Backup ${player.primaryRole}`;
      notes.push(`Already at target ${player.primaryRole} count`);
    } else {
      compatibility -= 30;
      addressedRequirement = `Surplus ${player.primaryRole}`;
      notes.push(`Over-stocked at ${player.primaryRole} (${currentInRole}/${targetInRole})`);
    }

    // Sub-role gap matching (death bowler, finisher, opener, primary WK, etc.)
    let matchedUrgentSubRole = false;
    for (const sr of subRoles) {
      const subDef = analysis.subRoleDeficits[sr] ?? 0;
      if (subDef > 0) {
        const weight =
          sr === "wk_primary" || sr === "death_bowler"
            ? 14
            : sr === "finisher" || sr === "opener" || sr === "powerplay"
            ? 9
            : 6;
        compatibility += weight;
        roleSuitability = Math.min(99, roleSuitability + 4);
        if (!matchedUrgentSubRole) {
          addressedRequirement = `Fills ${getSubRoleLabel(sr)} need`;
          matchedUrgentSubRole = true;
        }
        notes.push(`Covers missing ${getSubRoleLabel(sr)}`);
      }
    }

    // E. Combination bonuses (L/R balance, bowling style variety, multi-role flexibility)
    let combinationBonus = 0;
    const isLHB = isLeftHandBatter(player);
    if (
      isLHB &&
      (player.primaryRole === "Batter" || player.primaryRole === "Wicketkeeper" || player.battingRating >= 72) &&
      analysis.leftHandBatters < analysis.blueprint.idealLeftHanders
    ) {
      combinationBonus += 6;
      notes.push("Adds left-hand batting balance");
    }

    if (player.primaryRole === "Fast Bowler" && subRoles.includes("left_arm_pace") && analysis.subRoleCounts.left_arm_pace === 0) {
      combinationBonus += 7;
      notes.push("Adds rare left-arm pace angle");
    }
    if (player.primaryRole === "Spinner" && subRoles.includes("leg_spin") && analysis.subRoleCounts.leg_spin === 0) {
      combinationBonus += 6;
      notes.push("Adds wrist-spin wicket-taking variety");
    }
    if (isMultiRole) {
      combinationBonus += 7;
      notes.push("Multi-role flexibility improves XI combinations");
    }

    // Overseas slot sensitivity
    if (rules.overseasLimitEnabled && !player.isIndian) {
      if (analysis.overseasSlotsLeft <= 0) {
        compatibility = 0;
        combinationBonus -= 10;
      } else if (analysis.overseasSlotsLeft === 1 && cricketingAbility < 86) {
        compatibility -= 18;
        notes.push("Preserving final overseas slot for elite quality");
      }
    } else if (rules.overseasLimitEnabled && player.isIndian && analysis.overseasSlotsLeft <= 2) {
      combinationBonus += 5;
      notes.push("Domestic flexibility with limited overseas slots");
    }

    const squadCompatibility = Math.max(0, Math.min(100, Math.round(compatibility)));

    // Priority label
    let priority: PriorityLevel = "NONE";
    if (analysis.isComplete || (rules.overseasLimitEnabled && !player.isIndian && analysis.overseasSlotsLeft <= 0)) {
      priority = "NONE";
    } else if (
      (player.primaryRole === "Wicketkeeper" && analysis.roleCounts.Wicketkeeper === 0) ||
      (roleDeficit >= 2 && cricketingAbility >= 82) ||
      (matchedUrgentSubRole && (subRoles.includes("death_bowler") || subRoles.includes("wk_primary")) && cricketingAbility >= 80)
    ) {
      priority = "CRITICAL";
    } else if (squadCompatibility >= 72 || (roleDeficit >= 1 && cricketingAbility >= 84)) {
      priority = "HIGH";
    } else if (squadCompatibility >= 48) {
      priority = "MEDIUM";
    } else if (analysis.slotsToMin > 0 || cricketingAbility >= 82) {
      priority = "LOW";
    }

    return {
      playerId: player.id,
      subRoles,
      cricketingAbility,
      roleSuitability,
      squadCompatibility,
      combinationBonus: Math.max(-10, Math.min(20, combinationBonus)),
      youthSignal,
      starSignal,
      statsReliability,
      addressedRequirement,
      priority,
      isMultiRole,
      compatibilityNotes: notes.slice(0, 4),
    };
  }
}
