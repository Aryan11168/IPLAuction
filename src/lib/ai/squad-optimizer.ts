import type { AuctionRules, Player, TeamState } from "../types";
import { SquadAnalyzer } from "./squad-analyzer";
import type { SquadOptimizationReport } from "./types";

/**
 * Evaluates an AI (or human) team's squad quality, tactical balance,
 * compliance with custom room rules, and actionable next priorities.
 */
export class SquadOptimizer {
  static evaluate(
    team: TeamState,
    rules: AuctionRules,
    playersById: Map<string, Player>
  ): SquadOptimizationReport {
    const analysis = SquadAnalyzer.analyze(team, rules, playersById);
    const complianceIssues: string[] = [];

    if (analysis.currentCount < rules.minSquadSize) {
      complianceIssues.push(`Below min squad size (${analysis.currentCount}/${rules.minSquadSize}).`);
    }
    if (analysis.currentCount > rules.maxSquadSize) {
      complianceIssues.push(`Exceeds max squad size (${analysis.currentCount}/${rules.maxSquadSize}).`);
    }
    if (rules.overseasLimitEnabled && analysis.overseasCount > rules.maxOverseasInSquad) {
      complianceIssues.push(
        `Exceeds overseas cap (${analysis.overseasCount}/${rules.maxOverseasInSquad}).`
      );
    }

    const roleKeys = Object.keys(analysis.blueprint.roleTargets) as Array<keyof typeof analysis.blueprint.roleTargets>;
    const roleRatioSum = roleKeys.reduce((sum, k) => {
      const target = Math.max(1, analysis.blueprint.roleTargets[k]);
      return sum + Math.min(1, analysis.roleCounts[k] / target);
    }, 0);
    const roleCoveragePct = Math.round((roleRatioSum / roleKeys.length) * 100);

    const subKeys = Object.keys(analysis.blueprint.subRoleTargets) as Array<keyof typeof analysis.blueprint.subRoleTargets>;
    const activeSubKeys = subKeys.filter((k) => (analysis.blueprint.subRoleTargets[k] || 0) > 0);
    const subRatioSum = activeSubKeys.reduce((sum, k) => {
      const target = Math.max(1, analysis.blueprint.subRoleTargets[k] || 1);
      return sum + Math.min(1, analysis.subRoleCounts[k] / target);
    }, 0);
    const subRoleCoveragePct = activeSubKeys.length
      ? Math.round((subRatioSum / activeSubKeys.length) * 100)
      : 100;

    const leftRightBalanceOk = analysis.leftHandBatters >= Math.min(2, analysis.blueprint.idealLeftHanders);
    const bowlingStyles = [
      analysis.subRoleCounts.pace > 0,
      analysis.subRoleCounts.left_arm_pace > 0,
      analysis.subRoleCounts.leg_spin > 0,
      analysis.subRoleCounts.off_spin > 0,
      analysis.subRoleCounts.left_arm_spin > 0,
    ].filter(Boolean).length;

    const strengths: string[] = [];
    const gaps: string[] = [];
    const recommendations: string[] = [];

    if (analysis.roleCounts.Wicketkeeper >= 1) strengths.push("Wicketkeeper secured.");
    else {
      gaps.push("Missing specialist wicketkeeper.");
      recommendations.push("Prioritize a primary wicketkeeper immediately.");
    }
    if (analysis.subRoleCounts.death_bowler >= 1) strengths.push("Death-overs pace option available.");
    else {
      gaps.push("No dedicated death bowler.");
      recommendations.push("Target a yorker/death-overs pacer.");
    }
    if (leftRightBalanceOk) strengths.push(`Good left-right batting mix (${analysis.leftHandBatters} LHB).`);
    else {
      gaps.push("Right-hand heavy batting lineup.");
      recommendations.push("Add a left-handed batter to disrupt bowling matchups.");
    }
    if (bowlingStyles >= 3) strengths.push(`Diverse bowling attack (${bowlingStyles} distinct angles).`);
    else recommendations.push("Add bowling angle variety (left-arm pace or wrist spin).");

    const spendPct = team.startingPurse > 0 ? Math.round((team.spentPurse / team.startingPurse) * 100) : 0;
    const purseEfficiencyNote = `Spent ${spendPct}% of purse for ${analysis.currentCount} players (${analysis.completionPct}% of target).`;

    const overallScore = Math.max(
      0,
      Math.min(
        100,
        Math.round(
          roleCoveragePct * 0.45 +
            subRoleCoveragePct * 0.25 +
            (leftRightBalanceOk ? 10 : 4) +
            Math.min(12, bowlingStyles * 3) +
            (complianceIssues.length === 0 ? 8 : 0)
        )
      )
    );

    return {
      overallScore,
      complianceOk: complianceIssues.length === 0,
      complianceIssues,
      roleCoveragePct,
      subRoleCoveragePct,
      leftRightBalanceOk,
      bowlingVarietyCount: bowlingStyles,
      overseasCount: analysis.overseasCount,
      indianCount: analysis.indianCount,
      purseEfficiencyNote,
      strengths,
      gaps,
      recommendations,
    };
  }
}
