import { getTeamOverseasCount, getTeamRoleCounts } from "../auction/rules";
import type { ActiveLotState, AuctionRules, Player, TeamState } from "../types";
import { buildRoleTargets } from "./squad-analyzer";
import type { RivalAnalysis, RivalNeedSnapshot } from "./types";

/**
 * Estimates competing teams' interest and desperation using ONLY publicly visible
 * auction information: public squads, remaining purses, overseas counts, and active bids.
 * Never reads private watchlists, human notes, or other AI teams' internal valuations.
 */
export class RivalAnalyzer {
  static analyze(
    selfTeam: TeamState,
    allTeams: TeamState[],
    player: Player,
    lot: ActiveLotState,
    rules: AuctionRules,
    playersById: Map<string, Player>
  ): RivalAnalysis {
    const targets = buildRoleTargets(rules.targetSquadSize || rules.minSquadSize);
    const snapshots: RivalNeedSnapshot[] = [];
    let interestedRivalsCount = 0;
    let maxDesperation = 0;
    let topThreatTeamCode: string | null = null;

    for (const rival of allTeams) {
      if (rival.id === selfTeam.id) continue;
      // Open/unassigned teams cannot bid
      if (rival.controlMode === "open") continue;

      const slotsLeft = Math.max(0, rules.maxSquadSize - rival.rosterPlayerIds.length);
      const passed = lot.passedTeamIds.includes(rival.id);
      const roleCounts = getTeamRoleCounts(rival, playersById);
      const ovCount = getTeamOverseasCount(rival, playersById);
      const ovBlocked =
        rules.overseasLimitEnabled && !player.isIndian && ovCount >= rules.maxOverseasInSquad;

      const needsPlayerRole = roleCounts[player.primaryRole] < targets[player.primaryRole];
      const canAffordBid =
        !passed &&
        slotsLeft > 0 &&
        !ovBlocked &&
        rival.remainingPurse > lot.currentBid;

      let desperation = 0;
      if (canAffordBid) {
        const deficit = Math.max(0, targets[player.primaryRole] - roleCounts[player.primaryRole]);
        const purseFactor = Math.min(1, rival.remainingPurse / Math.max(1, rules.startingPurse * 0.55));
        desperation = Math.min(
          1,
          (needsPlayerRole ? 0.45 + deficit * 0.14 : 0.15) * (0.65 + purseFactor * 0.45)
        );
        if (needsPlayerRole || lot.leadingTeamId === rival.id) {
          interestedRivalsCount += 1;
        }
        if (desperation > maxDesperation) {
          maxDesperation = desperation;
          topThreatTeamCode = rival.code;
        }
      }

      snapshots.push({
        teamId: rival.id,
        teamCode: rival.code,
        remainingPurse: rival.remainingPurse,
        slotsLeft,
        needsPlayerRole,
        canAffordBid,
        desperation: Number(desperation.toFixed(2)),
      });
    }

    const activeWarOnLot = lot.bids.filter((b) => !b.undone).length >= 4;
    const aggressiveWarRisk = Math.min(
      1,
      interestedRivalsCount * 0.18 + (activeWarOnLot ? 0.25 : 0) + maxDesperation * 0.22
    );

    const note =
      interestedRivalsCount === 0
        ? "Low rival competition expected."
        : topThreatTeamCode
        ? `${interestedRivalsCount} rival(s) may compete; biggest threat ${topThreatTeamCode}.`
        : `${interestedRivalsCount} rival(s) need ${player.primaryRole}.`;

    return {
      interestedRivalsCount,
      aggressiveWarRisk: Number(aggressiveWarRisk.toFixed(2)),
      topThreatTeamCode,
      activeWarOnLot,
      snapshots,
      note,
    };
  }
}
