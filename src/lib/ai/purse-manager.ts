import { getTeamMaxAllowedBid } from "../auction/rules";
import type { AuctionRules, Player, PlayerRole, TeamState } from "../types";
import type { AuctionPhaseStage, BudgetHealth, PursePlan, SquadAnalysis } from "./types";

const BASE_ROLE_BUDGET_SHARE: Record<PlayerRole, number> = {
  Batter: 0.25,
  Wicketkeeper: 0.11,
  "All-Rounder": 0.27,
  "Fast Bowler": 0.24,
  Spinner: 0.13,
};

/**
 * Manages AI purse pacing, mandatory reserves, dynamic role budget allocations,
 * contingency savings, and end-game budget health.
 */
export class PurseManager {
  static plan(
    team: TeamState,
    analysis: SquadAnalysis,
    rules: AuctionRules,
    playerForPaceCap?: Player
  ): PursePlan {
    const ruleMaxAllowed = getTeamMaxAllowedBid(team, rules);
    const remainingSlotsToMin = Math.max(0, analysis.slotsToMin);
    const remainingSlotsToMax = Math.max(0, analysis.slotsToMax);
    const denomSlots = Math.max(1, remainingSlotsToMin > 0 ? remainingSlotsToMin : Math.max(1, analysis.slotsToTarget));

    const reservePerSlot = rules.reservePerSlotEnabled
      ? rules.minReservePerRemainingSlot
      : rules.minBasePrice;
    const mandatoryReserve =
      remainingSlotsToMin > 1 ? (remainingSlotsToMin - 1) * reservePerSlot : 0;

    const spendablePurse = Math.max(0, team.remainingPurse - mandatoryReserve);
    const avgBudgetPerSlot = Math.round(team.remainingPurse / denomSlots);

    // Phase detection
    let phase: AuctionPhaseStage = "MID";
    if (analysis.isComplete) phase = "COMPLETE";
    else if (analysis.completionPct < 25) phase = "EARLY";
    else if (analysis.completionPct < 65) phase = "MID";
    else if (analysis.slotsToMin > 2) phase = "LATE";
    else phase = "ENDGAME";

    // Budget health relative to base price per remaining slot
    const healthRatio = avgBudgetPerSlot / Math.max(1, rules.minBasePrice * 2);
    let budgetHealth: BudgetHealth = "BALANCED";
    if (avgBudgetPerSlot >= rules.minBasePrice * 12) budgetHealth = "HEALTHY";
    else if (avgBudgetPerSlot >= rules.minBasePrice * 5) budgetHealth = "BALANCED";
    else if (healthRatio >= 1.1) budgetHealth = "TIGHT";
    else budgetHealth = "CRITICAL";

    // Contingency reserve kept during early/mid rounds so team doesn't stall
    const contingencyPct = phase === "EARLY" ? 0.14 : phase === "MID" ? 0.08 : 0.0;
    const contingencyReserve = Math.round(spendablePurse * contingencyPct);

    // Allocate distributable purse dynamically weighted by unfulfilled role deficits
    const distributable = Math.max(0, spendablePurse - contingencyReserve);
    const roleWeights: Record<PlayerRole, number> = { ...BASE_ROLE_BUDGET_SHARE };
    let weightSum = 0;
    for (const role of Object.keys(roleWeights) as PlayerRole[]) {
      const def = Math.max(0, analysis.roleDeficits[role]);
      roleWeights[role] = def > 0 ? BASE_ROLE_BUDGET_SHARE[role] * (1 + def * 0.45) : BASE_ROLE_BUDGET_SHARE[role] * 0.2;
      weightSum += roleWeights[role];
    }

    const roleAllocations = {} as Record<PlayerRole, number>;
    for (const role of Object.keys(roleWeights) as PlayerRole[]) {
      roleAllocations[role] = Math.round((distributable * roleWeights[role]) / Math.max(0.01, weightSum));
    }

    // Dynamic purse pace cap:
    // - Few slots left & lots of cash => allow aggressive spending up to ruleMaxAllowed
    // - Many slots left & tight cash => cap strictly near avgBudgetPerSlot
    const playerRating = playerForPaceCap?.overallRating ?? 82;
    const playerBase = playerForPaceCap?.basePrice ?? rules.minBasePrice;
    let paceMultiplier = playerRating >= 91 ? 3.2 : playerRating >= 86 ? 2.5 : 1.9;
    if (phase === "EARLY") paceMultiplier *= 0.92;
    else if (phase === "ENDGAME" || remainingSlotsToMax <= 2) paceMultiplier = 5.0;
    if (budgetHealth === "CRITICAL") paceMultiplier = Math.min(paceMultiplier, 1.35);
    else if (budgetHealth === "TIGHT") paceMultiplier = Math.min(paceMultiplier, 1.75);

    const pursePaceCap =
      remainingSlotsToMax <= 2 && analysis.slotsToMin <= 2
        ? ruleMaxAllowed
        : Math.max(
            playerBase,
            Math.min(ruleMaxAllowed, Math.round(avgBudgetPerSlot * paceMultiplier))
          );

    return {
      startingPurse: team.startingPurse,
      remainingPurse: team.remainingPurse,
      spentPurse: team.spentPurse,
      slotsToMin: remainingSlotsToMin,
      slotsToTarget: analysis.slotsToTarget,
      slotsToMax: remainingSlotsToMax,
      mandatoryReserve,
      spendablePurse,
      avgBudgetPerSlot,
      contingencyReserve,
      roleAllocations,
      budgetHealth,
      phase,
      pursePaceCap,
    };
  }
}
