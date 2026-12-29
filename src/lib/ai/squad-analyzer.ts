import type { AuctionRules, Player, PlayerRole, TeamState } from "../types";
import type { SquadAnalysis, SquadBlueprint, SubRole } from "./types";

const ALL_SUB_ROLES: SubRole[] = [
  "opener",
  "top_order",
  "middle_order",
  "finisher",
  "wk_primary",
  "wk_backup",
  "ar_batting",
  "ar_bowling",
  "ar_pace",
  "ar_spin",
  "new_ball",
  "powerplay",
  "middle_overs",
  "death_bowler",
  "pace",
  "left_arm_pace",
  "spin",
  "leg_spin",
  "off_spin",
  "left_arm_spin",
];

/**
 * Classifies a cricketer into cricket-aware tactical sub-roles using verified
 * role, secondaryRoles, battingStyle, bowlingStyle, and career summary cues.
 * Strictly ignores visual rarity.
 */
export function classifyPlayerSubRoles(player: Player): SubRole[] {
  const tags = new Set<SubRole>();
  const secondary = player.secondaryRoles.map((r) => r.toLowerCase()).join(" ");
  const summary = (player.careerSummary || "").toLowerCase();
  const bowlStyle = (player.bowlingStyle || "").toLowerCase();
  const combined = `${secondary} ${summary}`;

  // Batting positions
  if (
    /opener|opening/.test(combined) ||
    (player.primaryRole === "Batter" && player.battingRating >= 84 && /top-order|opener/.test(combined))
  ) {
    tags.add("opener");
    tags.add("top_order");
  }
  if (/top-order|top order|no\.?\s*3|anchor/.test(combined)) {
    tags.add("top_order");
  }
  if (/middle-order|middle order|no\.?\s*4|no\.?\s*5/.test(combined)) {
    tags.add("middle_order");
  }
  if (/finisher|power-hitter|big-hitter|hard-hitter|death bat|striker/.test(combined)) {
    tags.add("finisher");
  }

  // Defaults for primary batters without explicit tags
  if (player.primaryRole === "Batter" && !tags.has("opener") && !tags.has("top_order") && !tags.has("middle_order") && !tags.has("finisher")) {
    if (player.battingRating >= 88) tags.add("top_order");
    else tags.add("middle_order");
  }

  // Wicketkeepers
  if (player.primaryRole === "Wicketkeeper" || /wicketkeeper|keeper|\bwk\b/.test(secondary)) {
    if (player.wicketkeepingRating >= 80 || player.overallRating >= 84) tags.add("wk_primary");
    else tags.add("wk_backup");
    if (!tags.has("opener") && !tags.has("top_order") && !tags.has("finisher")) {
      tags.add(player.battingRating >= 80 ? "middle_order" : "finisher");
    }
  }

  // All-rounders
  if (player.primaryRole === "All-Rounder") {
    if (player.battingRating >= player.bowlingRating) {
      tags.add("ar_batting");
      tags.add("middle_order");
    } else {
      tags.add("ar_bowling");
    }
    if (/fast|medium|seam|pace/.test(bowlStyle)) {
      tags.add("ar_pace");
      tags.add("pace");
      if (/left-arm/.test(bowlStyle)) tags.add("left_arm_pace");
    } else if (/spin|break|orthodox|chinaman|wrist/.test(bowlStyle)) {
      tags.add("ar_spin");
      tags.add("spin");
      if (/leg-break|wrist|chinaman/.test(bowlStyle)) tags.add("leg_spin");
      else if (/off-break/.test(bowlStyle)) tags.add("off_spin");
      else if (/left-arm/.test(bowlStyle)) tags.add("left_arm_spin");
    }
    if (player.battingRating >= 78 && !tags.has("finisher")) {
      tags.add("finisher");
    }
  }

  // Pace bowlers
  if (player.primaryRole === "Fast Bowler") {
    tags.add("pace");
    if (/left-arm/.test(bowlStyle)) tags.add("left_arm_pace");
    if (/death|yorker|slog/.test(combined)) tags.add("death_bowler");
    if (/powerplay|new-ball|new ball|swing/.test(combined)) {
      tags.add("powerplay");
      tags.add("new_ball");
    }
    if (!tags.has("death_bowler") && !tags.has("powerplay")) {
      if (player.bowlingRating >= 88) {
        tags.add("death_bowler");
        tags.add("new_ball");
      } else {
        tags.add("powerplay");
      }
    }
  }

  // Spin bowlers
  if (player.primaryRole === "Spinner") {
    tags.add("spin");
    tags.add("middle_overs");
    if (/leg-break|wrist|chinaman/.test(bowlStyle)) tags.add("leg_spin");
    else if (/off-break/.test(bowlStyle)) tags.add("off_spin");
    else if (/left-arm|orthodox/.test(bowlStyle)) tags.add("left_arm_spin");
    if (/powerplay/.test(combined)) tags.add("powerplay");
    if (/death/.test(combined)) tags.add("death_bowler");
  }

  return Array.from(tags);
}

export function isLeftHandBatter(player: Player): boolean {
  return (player.battingStyle || "").toLowerCase().includes("left");
}

/**
 * Dynamically scales role targets to the room's configured squad size.
 */
export function buildRoleTargets(squadSize: number): Record<PlayerRole, number> {
  const scale = Math.max(0.4, squadSize / 15);
  return {
    Batter: Math.max(1, Math.round(4.5 * scale)),
    Wicketkeeper: Math.max(1, Math.round(2 * scale)),
    "All-Rounder": Math.max(1, Math.round(3.5 * scale)),
    "Fast Bowler": Math.max(1, Math.round(3.5 * scale)),
    Spinner: Math.max(1, Math.round(2 * scale)),
  };
}

/**
 * Builds a rule-aware pre-auction squad blueprint that never conflicts with custom rules.
 */
export function buildSquadBlueprint(rules: AuctionRules): SquadBlueprint {
  const targetSize = Math.min(
    rules.maxSquadSize,
    Math.max(rules.minSquadSize, rules.targetSquadSize || rules.minSquadSize)
  );
  const roleTargets = buildRoleTargets(targetSize);
  const maxOverseas = rules.overseasLimitEnabled
    ? Math.min(rules.maxOverseasInSquad, rules.maxSquadSize)
    : rules.maxSquadSize;

  const subRoleTargets: Partial<Record<SubRole, number>> = {
    opener: Math.max(1, Math.round((2 * targetSize) / 15)),
    middle_order: Math.max(1, Math.round((2 * targetSize) / 15)),
    finisher: Math.max(1, Math.round((2 * targetSize) / 15)),
    wk_primary: 1,
    wk_backup: targetSize >= 12 ? 1 : 0,
    ar_pace: targetSize >= 10 ? 2 : 1,
    ar_spin: targetSize >= 10 ? 1 : 0,
    powerplay: Math.max(1, Math.round((2 * targetSize) / 15)),
    death_bowler: Math.max(1, Math.round((1.5 * targetSize) / 15)),
    middle_overs: Math.max(1, Math.round((2 * targetSize) / 15)),
    left_arm_pace: targetSize >= 12 ? 1 : 0,
    leg_spin: targetSize >= 12 ? 1 : 0,
  };

  return {
    targetSize,
    minSize: rules.minSquadSize,
    maxSize: rules.maxSquadSize,
    roleTargets,
    subRoleTargets,
    maxOverseas,
    desiredDomesticCore: Math.max(0, targetSize - maxOverseas),
    idealLeftHanders: Math.max(1, Math.round((3 * targetSize) / 15)),
    needsImpactDepth: targetSize >= 16,
  };
}

const SUB_ROLE_LABELS: Record<SubRole, string> = {
  opener: "Opener",
  top_order: "Top-Order Batter",
  middle_order: "Middle-Order Batter",
  finisher: "Finisher",
  wk_primary: "Primary WK",
  wk_backup: "Backup WK",
  ar_batting: "Batting AR",
  ar_bowling: "Bowling AR",
  ar_pace: "Pace AR",
  ar_spin: "Spin AR",
  new_ball: "New-Ball Pace",
  powerplay: "Powerplay Bowler",
  middle_overs: "Middle-Overs Spinner",
  death_bowler: "Death Bowler",
  pace: "Fast Bowler",
  left_arm_pace: "Left-Arm Pace",
  spin: "Spinner",
  leg_spin: "Leg-Spinner",
  off_spin: "Off-Spinner",
  left_arm_spin: "Left-Arm Spinner",
};

export function getSubRoleLabel(sub: SubRole): string {
  return SUB_ROLE_LABELS[sub] || sub;
}

export class SquadAnalyzer {
  static analyze(
    team: TeamState,
    rules: AuctionRules,
    playersById: Map<string, Player>
  ): SquadAnalysis {
    const blueprint = buildSquadBlueprint(rules);
    const roleCounts: Record<PlayerRole, number> = {
      Batter: 0,
      Wicketkeeper: 0,
      "All-Rounder": 0,
      "Fast Bowler": 0,
      Spinner: 0,
    };

    const subRoleCounts = Object.fromEntries(
      ALL_SUB_ROLES.map((sr) => [sr, 0])
    ) as Record<SubRole, number>;

    let indianCount = 0;
    let overseasCount = 0;
    let leftHandBatters = 0;
    let rightHandBatters = 0;
    let battingOptionsCount = 0;
    let bowlingOptionsCount = 0;

    for (const pid of team.rosterPlayerIds) {
      const p = playersById.get(pid);
      if (!p) continue;
      roleCounts[p.primaryRole] += 1;
      if (p.isIndian) indianCount += 1;
      else overseasCount += 1;

      if (p.battingRating >= 55 || p.primaryRole === "Batter" || p.primaryRole === "Wicketkeeper" || p.primaryRole === "All-Rounder") {
        battingOptionsCount += 1;
        if (isLeftHandBatter(p)) leftHandBatters += 1;
        else rightHandBatters += 1;
      }
      if (p.bowlingRating >= 60 || p.primaryRole === "Fast Bowler" || p.primaryRole === "Spinner" || p.primaryRole === "All-Rounder") {
        bowlingOptionsCount += 1;
      }

      const subRoles = classifyPlayerSubRoles(p);
      for (const sr of subRoles) {
        subRoleCounts[sr] += 1;
      }
    }

    const roleDeficits: Record<PlayerRole, number> = {
      Batter: blueprint.roleTargets.Batter - roleCounts.Batter,
      Wicketkeeper: blueprint.roleTargets.Wicketkeeper - roleCounts.Wicketkeeper,
      "All-Rounder": blueprint.roleTargets["All-Rounder"] - roleCounts["All-Rounder"],
      "Fast Bowler": blueprint.roleTargets["Fast Bowler"] - roleCounts["Fast Bowler"],
      Spinner: blueprint.roleTargets.Spinner - roleCounts.Spinner,
    };

    const subRoleDeficits: Partial<Record<SubRole, number>> = {};
    for (const [k, target] of Object.entries(blueprint.subRoleTargets) as Array<[SubRole, number]>) {
      if (target > 0) {
        subRoleDeficits[k] = target - subRoleCounts[k];
      }
    }

    const missingRoles: string[] = [];
    const priorityItems: Array<{ label: string; urgency: number }> = [];

    for (const role of Object.keys(roleDeficits) as PlayerRole[]) {
      const def = roleDeficits[role];
      if (def > 0) {
        missingRoles.push(`${role} (${roleCounts[role]}/${blueprint.roleTargets[role]})`);
        priorityItems.push({
          label: role,
          urgency: def * (role === "Wicketkeeper" && roleCounts.Wicketkeeper === 0 ? 3 : 1.4),
        });
      }
    }

    for (const key of ["death_bowler", "finisher", "opener", "wk_primary", "powerplay", "leg_spin"] as SubRole[]) {
      const d = subRoleDeficits[key] ?? 0;
      if (d > 0) {
        priorityItems.push({
          label: getSubRoleLabel(key),
          urgency: d + (key === "wk_primary" || key === "death_bowler" ? 1.5 : 0.4),
        });
      }
    }

    const topPriorities = priorityItems
      .sort((a, b) => b.urgency - a.urgency)
      .slice(0, 4)
      .map((x) => x.label);

    const currentCount = team.rosterPlayerIds.length;
    const slotsToMin = Math.max(0, rules.minSquadSize - currentCount);
    const slotsToTarget = Math.max(0, blueprint.targetSize - currentCount);
    const slotsToMax = Math.max(0, rules.maxSquadSize - currentCount);
    const overseasSlotsLeft = rules.overseasLimitEnabled
      ? Math.max(0, rules.maxOverseasInSquad - overseasCount)
      : slotsToMax;

    const completionPct = Math.min(
      100,
      Math.round((currentCount / Math.max(1, blueprint.targetSize)) * 100)
    );

    return {
      blueprint,
      currentCount,
      slotsToMin,
      slotsToTarget,
      slotsToMax,
      roleCounts,
      roleDeficits,
      subRoleCounts,
      subRoleDeficits,
      indianCount,
      overseasCount,
      overseasSlotsLeft,
      leftHandBatters,
      rightHandBatters,
      battingOptionsCount,
      bowlingOptionsCount,
      missingRoles,
      topPriorities,
      completionPct,
      isComplete: slotsToMax === 0,
      isOverStocked: (role: PlayerRole) => roleCounts[role] >= blueprint.roleTargets[role] + 1,
    };
  }
}
