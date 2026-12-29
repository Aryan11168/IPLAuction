import { CRORE, LAKH } from "../format";
import { getTeamMaxAllowedBid } from "../auction/rules";
import type {
  AIDifficulty,
  AIStrategyConfig,
  AuctionRules,
  Player,
  TeamState,
} from "../types";
import type {
  PlayerEvaluation,
  PursePlan,
  RivalAnalysis,
  ScarcityReport,
  SquadAnalysis,
  ValuationResult,
} from "./types";

function roundToFiveLakhs(amount: number): number {
  const unit = 5 * LAKH;
  return Math.round(amount / unit) * unit;
}

/**
 * Stable deterministic hash per (teamId, playerId) so valuations stay consistent
 * throughout a lot rather than jittering on every server poll.
 */
function deterministicNoise(teamId: string, playerId: string): number {
  const key = `${teamId}:${playerId}`;
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 1000) / 500 - 1; // [-1, 1]
}

/**
 * Estimates baseline fair player auction value scaled to starting purse.
 * Strictly independent of player visual rarity.
 */
export function estimateFairPlayerValue(
  player: Player,
  rules: AuctionRules
): number {
  const purseScale = rules.startingPurse / (130 * CRORE);
  const r = player.overallRating;

  let baseCr = 0.55;
  if (r >= 95) baseCr = 17.5;
  else if (r >= 92) baseCr = 13.5;
  else if (r >= 89) baseCr = 10.0;
  else if (r >= 86) baseCr = 6.8;
  else if (r >= 83) baseCr = 4.2;
  else if (r >= 80) baseCr = 2.4;
  else if (r >= 76) baseCr = 1.25;
  else baseCr = 0.65;

  // Intrinsic cricket role scarcity
  if (player.primaryRole === "All-Rounder") baseCr *= 1.18;
  else if (player.primaryRole === "Wicketkeeper") baseCr *= 1.1;
  else if (player.primaryRole === "Fast Bowler" && r >= 88) baseCr *= 1.14;

  // Domestic flexibility premium when overseas caps apply
  if (rules.overseasLimitEnabled && player.isIndian) {
    baseCr *= 1.15;
  }

  const raw = Math.round(baseCr * purseScale * CRORE);
  return Math.max(player.basePrice, roundToFiveLakhs(raw));
}

export class PlayerValuationEngine {
  static valuate(params: {
    team: TeamState;
    player: Player;
    strategy: AIStrategyConfig;
    difficulty: AIDifficulty;
    evaluation: PlayerEvaluation;
    analysis: SquadAnalysis;
    scarcity: ScarcityReport;
    pursePlan: PursePlan;
    rivals: RivalAnalysis;
    rules: AuctionRules;
    lostTargetRoleMatch: boolean;
  }): ValuationResult {
    const {
      team,
      player,
      strategy,
      difficulty,
      evaluation,
      analysis,
      scarcity,
      pursePlan,
      rivals,
      rules,
      lostTargetRoleMatch,
    } = params;

    const fairValue = estimateFairPlayerValue(player, rules);
    const baseQualityValue = roundToFiveLakhs(fairValue * evaluation.statsReliability);

    // 1. Squad Need Adjustment (driven by roleBalancePriority knob)
    const balanceWeight = 0.65 + (strategy.roleBalancePriority / 100) * 0.7; // 0.65..1.35
    const roleDeficit = analysis.roleDeficits[player.primaryRole];
    let needMult = 0;
    if (roleDeficit >= 2) needMult = 0.26 * balanceWeight;
    else if (roleDeficit === 1) needMult = 0.12 * balanceWeight;
    else if (roleDeficit === 0) needMult = -0.22 * balanceWeight;
    else needMult = -0.52 * balanceWeight;

    if (lostTargetRoleMatch && roleDeficit >= 1) {
      needMult += 0.1; // Fallback pivot after losing an earlier target in the same role
    }
    const squadNeedAdjustment = roundToFiveLakhs(baseQualityValue * needMult);

    // 2. Combination & Multi-Role Adjustment
    const comboMult = evaluation.combinationBonus * 0.01;
    const combinationAdjustment = roundToFiveLakhs(baseQualityValue * comboMult);

    // 3. Remaining Pool Scarcity Adjustment (scaled by difficulty awareness)
    const scarcityInfo = scarcity.forPlayer(player);
    const scarcitySensitivity =
      difficulty === "expert"
        ? 1.15
        : difficulty === "hard"
        ? 1.0
        : difficulty === "medium"
        ? 0.55
        : 0.15;
    const scarcityAdjustment = roundToFiveLakhs(
      baseQualityValue * (scarcityInfo.multiplier - 1) * scarcitySensitivity
    );

    // 4. Personality & Custom Strategy Adjustment
    const aggDelta = (strategy.aggressiveness - 50) / 220; // -0.22..+0.22
    const disciplineDelta = (50 - strategy.budgetDiscipline) / 280; // -0.18..+0.18
    const starDelta =
      evaluation.starSignal >= 65 ? ((strategy.starPreference - 50) / 160) : 0;
    const youthDelta =
      evaluation.youthSignal >= 70
        ? ((strategy.youthPreference - 50) / 180)
        : evaluation.youthSignal <= 35 && strategy.youthPreference >= 75
        ? -0.12
        : 0;
    const overseasDelta =
      !player.isIndian && rules.overseasLimitEnabled
        ? (strategy.overseasPreference - 50) / 240
        : 0;

    let personalityMult = aggDelta + disciplineDelta + starDelta + youthDelta + overseasDelta;
    if (strategy.personality === "economical") personalityMult -= 0.08;
    if (strategy.personality === "aggressive" && evaluation.cricketingAbility >= 85) personalityMult += 0.08;
    if (strategy.personality === "star_collector" && evaluation.cricketingAbility >= 87) personalityMult += 0.12;

    const personalityAdjustment = roundToFiveLakhs(baseQualityValue * personalityMult);

    // 5. Rival Pressure Adjustment (war discipline vs willingness)
    const warWillingness = strategy.biddingWarWillingness / 100;
    let rivalMult = 0;
    if (rivals.activeWarOnLot) {
      rivalMult = warWillingness >= 0.6 ? 0.08 : -0.07 * (strategy.budgetDiscipline / 100);
    } else if (rivals.interestedRivalsCount >= 3 && evaluation.priority === "CRITICAL") {
      rivalMult = 0.05;
    }
    const rivalPressureAdjustment = roundToFiveLakhs(baseQualityValue * rivalMult);

    // 6. Budget Pacing Adjustment
    let budgetMult = 0;
    if (pursePlan.budgetHealth === "CRITICAL") budgetMult = -0.35;
    else if (pursePlan.budgetHealth === "TIGHT") budgetMult = -0.18;
    else if (pursePlan.budgetHealth === "HEALTHY" && analysis.slotsToMax <= 4 && roleDeficit >= 1) {
      budgetMult = 0.22; // Lots of cash, few slots left -> push harder for quality
    }
    const budgetAdjustment = roundToFiveLakhs(baseQualityValue * budgetMult);

    // 7. Difficulty Accuracy & Controlled Noise
    let varianceScale = 0.12;
    let diffBias = 0;
    if (difficulty === "easy") {
      varianceScale = 0.26;
      diffBias = -0.12;
    } else if (difficulty === "medium") {
      varianceScale = 0.12;
      diffBias = 0;
    } else if (difficulty === "hard") {
      varianceScale = 0.06;
      diffBias = 0.04;
    } else {
      // expert: razor-sharp deterministic valuation, disciplined against overpay
      varianceScale = 0.025;
      diffBias = 0.06;
    }
    const noise = deterministicNoise(team.id, player.id) * varianceScale;
    const preDiffTotal = Math.max(
      0,
      baseQualityValue +
        squadNeedAdjustment +
        combinationAdjustment +
        scarcityAdjustment +
        personalityAdjustment +
        rivalPressureAdjustment +
        budgetAdjustment
    );
    const difficultyAdjustment = roundToFiveLakhs(preDiffTotal * (diffBias + noise));

    // Clamp strictly by rule maximum & purse pace cap
    const ruleMaxAllowed = getTeamMaxAllowedBid(team, rules);
    const rawTotal = Math.max(0, preDiffTotal + difficultyAdjustment);
    const finalMaxBid = Math.min(
      ruleMaxAllowed,
      pursePlan.pursePaceCap,
      roundToFiveLakhs(rawTotal)
    );

    const reasons: string[] = [];
    if (evaluation.compatibilityNotes.length > 0) {
      reasons.push(evaluation.compatibilityNotes[0]);
    }
    if (scarcityInfo.multiplier >= 1.12) {
      reasons.push(scarcityInfo.note);
    } else if (scarcityInfo.multiplier <= 0.9) {
      reasons.push(scarcityInfo.note);
    }
    if (lostTargetRoleMatch && roleDeficit >= 1) {
      reasons.push(`Pivot target after losing previous ${player.primaryRole}.`);
    }
    if (pursePlan.budgetHealth === "CRITICAL" || pursePlan.budgetHealth === "TIGHT") {
      reasons.push(`Purse discipline (${pursePlan.budgetHealth.toLowerCase()} budget).`);
    } else if (budgetMult > 0) {
      reasons.push("Strong purse flexibility for remaining slots.");
    }
    if (reasons.length === 0) reasons.push(evaluation.addressedRequirement);

    return {
      breakdown: {
        baseQualityValue,
        squadNeedAdjustment,
        combinationAdjustment,
        scarcityAdjustment,
        budgetAdjustment,
        rivalPressureAdjustment,
        personalityAdjustment,
        difficultyAdjustment,
        fairValue,
        pursePaceCap: pursePlan.pursePaceCap,
        ruleMaxAllowed,
        finalMaxBid,
      },
      maxBid: finalMaxBid,
      reason: reasons.join(" "),
    };
  }
}
