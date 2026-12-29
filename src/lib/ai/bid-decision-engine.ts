import {
  canTeamBidOnPlayer,
  getAvailableIncrementSteps,
} from "../auction/rules";
import type {
  ActiveLotState,
  AuctionRules,
  Player,
  TeamState,
} from "../types";
import { PlayerEvaluator } from "./player-evaluator";
import { PurseManager } from "./purse-manager";
import { RivalAnalyzer } from "./rival-analyzer";
import { RoleScarcityAnalyzer } from "./scarcity-analyzer";
import { SquadAnalyzer } from "./squad-analyzer";
import { StrategyManager } from "./strategy-manager";
import type { StructuredAIDecision } from "./types";
import { PlayerValuationEngine } from "./valuation-engine";

export interface BidDecisionInput {
  team: TeamState;
  allTeams: TeamState[];
  player: Player;
  lot: ActiveLotState;
  rules: AuctionRules;
  playersById: Map<string, Player>;
  remainingPoolPlayerIds: string[];
}

/**
 * Main AI Auction Director orchestrator.
 * Combines SquadAnalyzer, PlayerEvaluator, RoleScarcityAnalyzer, PurseManager,
 * RivalAnalyzer, StrategyManager, and PlayerValuationEngine into a single
 * deterministic, strictly rule-safe StructuredAIDecision.
 *
 * Guarantees:
 *  - Never bids on its own team's leading bid.
 *  - Never exceeds maxBid, remaining purse, mandatory reserve, squad size, or overseas caps.
 *  - Never inspects visual rarity or rival private data (watchlists/other AI maxBids).
 */
export class BidDecisionEngine {
  static decide(input: BidDecisionInput): StructuredAIDecision {
    const {
      team,
      allTeams,
      player,
      lot,
      rules,
      playersById,
      remainingPoolPlayerIds,
    } = input;

    const { strategy, difficulty } = StrategyManager.getStrategy(team, rules);
    const analysis = SquadAnalyzer.analyze(team, rules, playersById);
    const evaluation = PlayerEvaluator.evaluate(player, analysis, rules);
    const scarcity = RoleScarcityAnalyzer.analyze(remainingPoolPlayerIds, playersById);
    const pursePlan = PurseManager.plan(team, analysis, rules, player);
    const rivals = RivalAnalyzer.analyze(team, allTeams, player, lot, rules, playersById);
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

    const maxBid = valuation.maxBid;
    const confidence = Math.round(
      Math.max(
        35,
        Math.min(
          99,
          (difficulty === "expert" ? 90 : difficulty === "hard" ? 80 : difficulty === "medium" ? 68 : 54) *
            evaluation.statsReliability
        )
      )
    );

    // Leading bidder waits
    if (lot.leadingTeamId === team.id) {
      return {
        action: "WAIT",
        proposedBid: null,
        increment: 0,
        maxBid,
        priority: evaluation.priority,
        addressedRequirement: evaluation.addressedRequirement,
        remainingPurseAfter: team.remainingPurse,
        confidence,
        explanation: `Already leading the bidding (${valuation.reason})`,
        breakdown: valuation.breakdown,
      };
    }

    // Complete squad stops bidding
    if (analysis.isComplete) {
      return {
        action: "STOP",
        proposedBid: null,
        increment: 0,
        maxBid: 0,
        priority: "NONE",
        addressedRequirement: "Squad complete",
        remainingPurseAfter: team.remainingPurse,
        confidence: 100,
        explanation: `Squad is full (${analysis.currentCount}/${rules.maxSquadSize}). Stopping all bids.`,
        breakdown: { ...valuation.breakdown, finalMaxBid: 0 },
      };
    }

    const isOpening = lot.phase === "opening" || lot.leadingTeamId === null;
    if (isOpening) {
      const openingBid = lot.basePrice;
      const check = canTeamBidOnPlayer(
        team,
        player,
        openingBid,
        lot.leadingTeamId,
        lot.passedTeamIds,
        rules,
        playersById
      );
      if (!check.eligible) {
        return {
          action: "PASS",
          proposedBid: null,
          increment: 0,
          maxBid,
          priority: evaluation.priority,
          addressedRequirement: evaluation.addressedRequirement,
          remainingPurseAfter: team.remainingPurse,
          confidence: 95,
          explanation: check.reason || "Ineligible to open bidding.",
          breakdown: valuation.breakdown,
        };
      }

      if (maxBid >= openingBid) {
        return {
          action: "BID",
          proposedBid: openingBid,
          increment: 0,
          maxBid,
          priority: evaluation.priority,
          addressedRequirement: evaluation.addressedRequirement,
          remainingPurseAfter: Math.max(0, team.remainingPurse - openingBid),
          confidence,
          explanation: `Opening bid: ${valuation.reason}`,
          breakdown: valuation.breakdown,
        };
      }

      return {
        action: "PASS",
        proposedBid: null,
        increment: 0,
        maxBid,
        priority: evaluation.priority,
        addressedRequirement: evaluation.addressedRequirement,
        remainingPurseAfter: team.remainingPurse,
        confidence,
        explanation: `Valuation below base price. ${valuation.reason}`,
        breakdown: valuation.breakdown,
      };
    }

    // Raising stage (including final_call if allowed by room rules)
    if (lot.phase === "final_call" && rules.allowBidsDuringFinalCall === false) {
      return {
        action: "STOP",
        proposedBid: null,
        increment: 0,
        maxBid,
        priority: evaluation.priority,
        addressedRequirement: evaluation.addressedRequirement,
        remainingPurseAfter: team.remainingPurse,
        confidence: 100,
        explanation: "Bids disabled during FINAL CALL.",
        breakdown: valuation.breakdown,
      };
    }

    const steps = getAvailableIncrementSteps(lot.currentBid, rules);
    const chosenStep =
      (strategy.personality === "aggressive" || strategy.aggressiveness >= 80) &&
      steps.length > 1 &&
      lot.currentBid < maxBid * 0.55
        ? steps[1]
        : steps[0];

    const nextBid = lot.currentBid + chosenStep;
    const check = canTeamBidOnPlayer(
      team,
      player,
      nextBid,
      lot.leadingTeamId,
      lot.passedTeamIds,
      rules,
      playersById
    );

    if (!check.eligible) {
      return {
        action: "PASS",
        proposedBid: null,
        increment: 0,
        maxBid,
        priority: evaluation.priority,
        addressedRequirement: evaluation.addressedRequirement,
        remainingPurseAfter: team.remainingPurse,
        confidence: 95,
        explanation: check.reason || "Cannot legally raise bid.",
        breakdown: valuation.breakdown,
      };
    }

    if (nextBid <= maxBid) {
      return {
        action: "BID",
        proposedBid: nextBid,
        increment: chosenStep,
        maxBid,
        priority: evaluation.priority,
        addressedRequirement: evaluation.addressedRequirement,
        remainingPurseAfter: Math.max(0, team.remainingPurse - nextBid),
        confidence,
        explanation: `${valuation.reason}${lot.phase === "final_call" ? " Countering final call." : ""}`,
        breakdown: valuation.breakdown,
      };
    }

    // Overpriced beyond strategic ceiling -> STOP bidding cleanly
    return {
      action: "STOP",
      proposedBid: null,
      increment: 0,
      maxBid,
      priority: evaluation.priority,
      addressedRequirement: evaluation.addressedRequirement,
      remainingPurseAfter: team.remainingPurse,
      confidence,
      explanation: `Stopped at valuation ceiling (next bid exceeds max bid). ${valuation.reason}`,
      breakdown: valuation.breakdown,
    };
  }
}
