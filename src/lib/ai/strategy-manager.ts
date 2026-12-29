import type {
  AIDifficulty,
  AISquadSnapshot,
  AIStrategyConfig,
  AuctionRules,
  LotResult,
  Player,
  PlayerRole,
  TeamState,
} from "../types";
import { PurseManager } from "./purse-manager";
import { SquadAnalyzer } from "./squad-analyzer";
import { resolveAIStrategy } from "./types";

/**
 * Manages pre-auction strategy resolution and mid-auction dynamic adaptation:
 *  - Tracks lost targets so the AI pivots smoothly to alternative players in the same role.
 *  - Tracks bargain savings relative to estimated fair value.
 *  - Generates Auctioneer-visible AI Squad Snapshots (never exposed to rival players).
 */
export class StrategyManager {
  static getStrategy(team: TeamState, rules: AuctionRules): {
    strategy: AIStrategyConfig;
    difficulty: AIDifficulty;
  } {
    const custom = rules.aiStrategies?.[team.id] ?? team.aiStrategy;
    const difficulty =
      team.tempAiDifficulty ?? custom?.difficulty ?? rules.aiDifficulty ?? "medium";
    const strategy = resolveAIStrategy(team.aiPersonality, custom, difficulty);
    return { strategy, difficulty };
  }

  /**
   * Adapts a team's internal strategy state immediately after a lot finishes.
   * Returns updated metadata without mutating unrelated fields.
   */
  static recordLotOutcome(
    team: TeamState,
    result: LotResult,
    teamBidOnLot: boolean,
    fairValue: number
  ): void {
    if (result.status === "sold" && result.winningTeamId === team.id) {
      // Won a player! Clear lost-target urgency for this role and log bargain savings.
      if (team.aiLostTargetRoles) {
        team.aiLostTargetRoles = team.aiLostTargetRoles.filter((r) => r !== result.primaryRole);
      }
      const price = result.winningPrice || 0;
      if (fairValue > price) {
        team.aiBargainSavings = (team.aiBargainSavings || 0) + (fairValue - price);
      }
      return;
    }

    // Lost a contested target -> boost pivot urgency for the next comparable option
    if (result.status === "sold" && teamBidOnLot && result.winningTeamId !== team.id) {
      const lost = team.aiLostTargetRoles ? [...team.aiLostTargetRoles] : [];
      lost.push(result.primaryRole as PlayerRole);
      team.aiLostTargetRoles = lost.slice(-8);
    }
  }

  static hasLostTargetForRole(team: TeamState, role: PlayerRole): boolean {
    return Boolean(team.aiLostTargetRoles?.includes(role));
  }

  static buildSnapshot(
    team: TeamState,
    rules: AuctionRules,
    playersById: Map<string, Player>,
    lastAction: AISquadSnapshot["lastAction"] = null,
    lastDecisionAt: number | null = null
  ): AISquadSnapshot {
    const { strategy, difficulty } = StrategyManager.getStrategy(team, rules);
    const analysis = SquadAnalyzer.analyze(team, rules, playersById);
    const pursePlan = PurseManager.plan(team, analysis, rules);

    return {
      teamId: team.id,
      teamCode: team.code,
      personality: strategy.personality,
      difficulty,
      phase: pursePlan.phase,
      missingRoles: analysis.missingRoles,
      topPriorities: analysis.topPriorities,
      completionPct: analysis.completionPct,
      budgetHealth: pursePlan.budgetHealth,
      lostTargetsCount: team.aiLostTargetRoles?.length || 0,
      bargainSavings: team.aiBargainSavings || 0,
      lastDecisionAt,
      lastAction,
    };
  }
}
