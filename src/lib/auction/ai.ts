import {
  BidDecisionEngine,
  PlayerEvaluator,
  PlayerValuationEngine,
  PurseManager,
  RivalAnalyzer,
  RoleScarcityAnalyzer,
  SquadAnalyzer,
  StrategyManager,
  buildRoleTargets,
  estimateFairPlayerValue as estimateFair,
} from "../ai";
import type {
  ActiveLotState,
  AuctionRules,
  Player,
  PlayerRole,
  TeamState,
} from "../types";

export interface AIDecision {
  action: "bid" | "pass" | "wait";
  amount?: number;
  increment?: number;
  maxAcceptableBid: number;
  reason: string;
}

/**
 * Computes role targets dynamically scaled to the configured squad size.
 */
export function getRoleTargets(squadSize: number): Record<PlayerRole, number> {
  return buildRoleTargets(squadSize);
}

/**
 * Estimates a player's fair auction value in integer rupees, scaled to the configured
 * starting purse. Strictly independent of player visual rarity.
 */
export function estimateFairPlayerValue(
  player: Player,
  rules: AuctionRules
): number {
  return estimateFair(player, rules);
}

/**
 * Backwards-compatible wrapper over the modular AI Auction Director valuation engine.
 */
export function calculateBotMaxBid(
  team: TeamState,
  player: Player,
  rules: AuctionRules,
  playersById: Map<string, Player>,
  remainingPoolPlayerIds: string[],
  allTeams: TeamState[] = [team],
  lot?: ActiveLotState
): { maxBid: number; reason: string } {
  const { strategy, difficulty } = StrategyManager.getStrategy(team, rules);
  const analysis = SquadAnalyzer.analyze(team, rules, playersById);
  const evaluation = PlayerEvaluator.evaluate(player, analysis, rules);
  const scarcity = RoleScarcityAnalyzer.analyze(remainingPoolPlayerIds, playersById);
  const pursePlan = PurseManager.plan(team, analysis, rules, player);
  const dummyLot: ActiveLotState = lot || {
    lotIndex: 1,
    playerId: player.id,
    round: 1,
    phase: "opening",
    basePrice: player.basePrice,
    currentBid: player.basePrice,
    leadingTeamId: null,
    bidVersion: 0,
    startedAt: Date.now(),
    deadlineAt: null,
    remainingMsOnPause: null,
    passedTeamIds: [],
    bids: [],
  };
  const rivals = RivalAnalyzer.analyze(team, allTeams, player, dummyLot, rules, playersById);
  const lostTargetRoleMatch = StrategyManager.hasLostTargetForRole(team, player.primaryRole);

  const valuation = PlayerValuationEngine.valuate({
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
  });

  return { maxBid: valuation.maxBid, reason: valuation.reason };
}

/**
 * Backwards-compatible wrapper over BidDecisionEngine.
 */
export function decideBotAction(
  team: TeamState,
  player: Player,
  lot: ActiveLotState,
  rules: AuctionRules,
  playersById: Map<string, Player>,
  remainingPoolPlayerIds: string[],
  allTeams: TeamState[] = [team]
): AIDecision {
  const d = BidDecisionEngine.decide({
    team,
    allTeams,
    player,
    lot,
    rules,
    playersById,
    remainingPoolPlayerIds,
  });

  if (d.action === "BID" && typeof d.proposedBid === "number") {
    return {
      action: "bid",
      amount: d.proposedBid,
      increment: d.increment,
      maxAcceptableBid: d.maxBid,
      reason: d.explanation,
    };
  }
  if (d.action === "WAIT") {
    return {
      action: "wait",
      maxAcceptableBid: d.maxBid,
      reason: d.explanation,
    };
  }
  return {
    action: "pass",
    maxAcceptableBid: d.maxBid,
    reason: d.explanation,
  };
}
