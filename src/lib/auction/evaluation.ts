import { estimateFairPlayerValue } from "./ai";
import type {
  AuctionRules,
  DepartmentScore,
  EvaluationWeights,
  Player,
  PlayerRole,
  TeamEvaluation,
  TeamState,
} from "../types";
import type {
  BattingOrderEntry,
  BowlingCombinationSummary,
  ImpactPlayerSuggestion,
} from "../stats/types";

export const DEFAULT_EVALUATION_WEIGHTS: EvaluationWeights = {
  battingStrength: 10,
  topOrderReliability: 8,
  middleOrderStrength: 7,
  finishingAbility: 7,
  wicketkeeping: 6,
  allRounderDepth: 8,
  fastBowling: 10,
  spinBowling: 9,
  powerplayBowling: 6,
  deathOverBowling: 7,
  overseasBalance: 5,
  squadFlexibility: 5,
  budgetUtilisation: 5,
  squadCompleteness: 7,
};

function avg(nums: number[]): number {
  if (nums.length === 0) return 0;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

function topN(nums: number[], n: number): number[] {
  return [...nums].sort((a, b) => b - a).slice(0, n);
}

function hasRole(p: Player, keyword: string): boolean {
  const kw = keyword.toLowerCase();
  if (p.primaryRole.toLowerCase().includes(kw)) return true;
  return p.secondaryRoles.some((s) => s.toLowerCase().includes(kw));
}

/**
 * Selects an optimal Playing XI respecting configured overseas XI limits
 * (when overseas limits are enabled).
 */
export function selectOptimalPlayingXI(
  squad: Player[],
  rules: AuctionRules
): { playingXI: Player[]; backups: Player[] } {
  const uniqueSquad = Array.from(new Map(squad.map((p) => [p.id, p])).values());
  const maxOv = rules.overseasLimitEnabled ? rules.maxOverseasInXI : 11;
  const targetXI = Math.min(11, uniqueSquad.length);
  const picked = new Set<string>();
  const xi: Player[] = [];
  let ovCount = 0;

  const tryAdd = (candidates: Player[], limit: number) => {
    const sorted = [...candidates]
      .filter((p) => !picked.has(p.id))
      .sort((a, b) => b.overallRating - a.overallRating);
    for (const p of sorted) {
      if (xi.length >= targetXI || limit <= 0) break;
      if (!p.isIndian && ovCount >= maxOv) continue;
      picked.add(p.id);
      xi.push(p);
      if (!p.isIndian) ovCount++;
      limit--;
    }
  };

  // Core balance picks
  tryAdd(uniqueSquad.filter((p) => p.primaryRole === "Wicketkeeper"), 1);
  tryAdd(uniqueSquad.filter((p) => p.primaryRole === "Batter"), 3);
  tryAdd(uniqueSquad.filter((p) => p.primaryRole === "All-Rounder"), 2);
  tryAdd(uniqueSquad.filter((p) => p.primaryRole === "Fast Bowler"), 2);
  tryAdd(uniqueSquad.filter((p) => p.primaryRole === "Spinner"), 1);
  // Fill remaining XI slots by overall rating respecting overseas cap
  tryAdd(uniqueSquad, targetXI - xi.length);

  // If still short (only happens if Indian players ran out under strict cap), relax to fill display
  if (xi.length < targetXI) {
    const remaining = uniqueSquad
      .filter((p) => !picked.has(p.id))
      .sort((a, b) => b.overallRating - a.overallRating);
    for (const p of remaining) {
      if (xi.length >= targetXI) break;
      picked.add(p.id);
      xi.push(p);
    }
  }

  const backups = uniqueSquad
    .filter((p) => !picked.has(p.id))
    .sort((a, b) => b.overallRating - a.overallRating);

  return { playingXI: xi, backups };
}

/**
 * Arranges the selected Playing XI into a realistic T20 batting order,
 * summarizes the bowling combination, and picks a suggested Impact Player
 * from remaining squad backups without fabricating any player stats.
 */
export function buildRecommendedLineup(
  playingXI: Player[],
  backups: Player[]
): {
  recommendedBattingOrder: BattingOrderEntry[];
  bowlingCombination: BowlingCombinationSummary;
  suggestedImpactPlayer: ImpactPlayerSuggestion | null;
} {
  const isOpener = (p: Player) => hasRole(p, "Opener");
  const isFinisher = (p: Player) => hasRole(p, "Finisher");

  const openers = playingXI
    .filter((p) => (p.primaryRole === "Batter" || p.primaryRole === "Wicketkeeper") && isOpener(p))
    .sort((a, b) => b.battingRating - a.battingRating);
  const topMiddle = playingXI
    .filter(
      (p) =>
        !openers.includes(p) &&
        (p.primaryRole === "Batter" || p.primaryRole === "Wicketkeeper") &&
        !isFinisher(p)
    )
    .sort((a, b) => b.battingRating - a.battingRating);
  const finishersWK = playingXI
    .filter(
      (p) =>
        !openers.includes(p) &&
        !topMiddle.includes(p) &&
        (p.primaryRole === "Batter" || p.primaryRole === "Wicketkeeper")
    )
    .sort((a, b) => b.battingRating - a.battingRating);
  const allRounders = playingXI
    .filter((p) => p.primaryRole === "All-Rounder")
    .sort((a, b) => b.battingRating - a.battingRating);
  const bowlers = playingXI
    .filter((p) => p.primaryRole === "Fast Bowler" || p.primaryRole === "Spinner")
    .sort((a, b) => b.battingRating - a.battingRating);

  const ordered = [...openers, ...topMiddle, ...finishersWK, ...allRounders, ...bowlers];
  const recommendedBattingOrder: BattingOrderEntry[] = ordered.map((p, idx) => {
    let roleTag: string = p.primaryRole;
    if (idx < 2 && (p.primaryRole === "Batter" || p.primaryRole === "Wicketkeeper")) {
      roleTag = isOpener(p) ? "Opener" : "Top Order";
    } else if (isFinisher(p)) {
      roleTag = "Finisher";
    } else if (p.primaryRole === "Wicketkeeper") {
      roleTag = "WK-Batter";
    } else if (hasRole(p, "Death Bowler")) {
      roleTag = "Death Bowler";
    } else if (hasRole(p, "Powerplay Bowler")) {
      roleTag = "Powerplay";
    }
    return {
      position: idx + 1,
      playerId: p.id,
      playerName: p.fullName,
      primaryRole: p.primaryRole,
      roleTag,
      isOverseas: !p.isIndian,
    };
  });

  const pace = playingXI.filter((p) => p.primaryRole === "Fast Bowler");
  const spin = playingXI.filter((p) => p.primaryRole === "Spinner");
  const ars = playingXI.filter((p) => p.primaryRole === "All-Rounder");
  const powerplayOptions = playingXI
    .filter((p) => hasRole(p, "Powerplay Bowler") || p.primaryRole === "Fast Bowler")
    .sort((a, b) => b.bowlingRating - a.bowlingRating)
    .slice(0, 3)
    .map((p) => p.fullName);
  const deathOptions = playingXI
    .filter((p) => hasRole(p, "Death Bowler"))
    .sort((a, b) => b.bowlingRating - a.bowlingRating)
    .slice(0, 3)
    .map((p) => p.fullName);

  const summary =
    playingXI.length === 0
      ? "No bowlers selected yet."
      : `${pace.length} Pace • ${spin.length} Spin • ${ars.length} All-Rounder${ars.length === 1 ? "" : "s"} (${pace.length + spin.length + ars.length} bowling options)`;

  let suggestedImpactPlayer: ImpactPlayerSuggestion | null = null;
  if (backups.length > 0) {
    const bowlingCount = pace.length + spin.length;
    const batterCount = playingXI.filter(
      (p) => p.primaryRole === "Batter" || p.primaryRole === "Wicketkeeper"
    ).length;
    const needBowler = bowlingCount < 4;
    const needBatter = batterCount < 5;

    const chosen =
      (needBowler
        ? backups.find((p) => p.primaryRole === "Fast Bowler" || p.primaryRole === "Spinner")
        : needBatter
        ? backups.find((p) => p.primaryRole === "Batter" || p.primaryRole === "Wicketkeeper")
        : null) || backups[0];

    const reason = needBowler && (chosen.primaryRole === "Fast Bowler" || chosen.primaryRole === "Spinner")
      ? `Adds extra ${chosen.primaryRole.toLowerCase()} depth (Bowl ${chosen.bowlingRating}) to complement ${bowlingCount} specialist bowlers in the XI.`
      : needBatter && (chosen.primaryRole === "Batter" || chosen.primaryRole === "Wicketkeeper")
      ? `Lengthens the batting lineup (Bat ${chosen.battingRating}) alongside ${batterCount} specialist batters in the XI.`
      : `Highest-rated bench option (OVR ${chosen.overallRating}) for match-up flexibility.`;

    suggestedImpactPlayer = {
      playerId: chosen.id,
      playerName: chosen.fullName,
      primaryRole: chosen.primaryRole,
      reason,
    };
  }

  return {
    recommendedBattingOrder,
    bowlingCombination: {
      summary,
      paceCount: pace.length,
      spinCount: spin.length,
      allRounderCount: ars.length,
      powerplayOptions,
      deathOptions,
    },
    suggestedImpactPlayer,
  };
}

export function evaluateTeam(
  team: TeamState,
  playersById: Map<string, Player>,
  rules: AuctionRules,
  weights: EvaluationWeights = DEFAULT_EVALUATION_WEIGHTS
): Omit<TeamEvaluation, "rank"> {
  const uniqueIds = Array.from(new Set(team.rosterPlayerIds));
  const squad = uniqueIds
    .map((id) => playersById.get(id))
    .filter((p): p is Player => Boolean(p));

  const roleCounts: Record<PlayerRole, number> = {
    Batter: 0,
    Wicketkeeper: 0,
    "All-Rounder": 0,
    "Fast Bowler": 0,
    Spinner: 0,
  };
  let indianCount = 0;
  let overseasCount = 0;
  for (const p of squad) {
    roleCounts[p.primaryRole]++;
    if (p.isIndian) indianCount++;
    else overseasCount++;
  }

  const { playingXI, backups } = selectOptimalPlayingXI(squad, rules);
  const empty = squad.length === 0;
  const coreSlots = Math.min(11, Math.max(1, rules.minSquadSize));
  const xiFillFactor = Math.min(1, squad.length / coreSlots);

  // 1. Batting strength (scaled by XI fill factor so 1 star cannot outrank a full XI)
  const battingScores = topN(squad.map((p) => p.battingRating), 7);
  const battingStrength = empty ? 0 : Math.min(100, avg(battingScores) * (0.2 + 0.8 * xiFillFactor));

  // 2. Top order reliability
  const openers = squad.filter((p) => hasRole(p, "Opener") || p.primaryRole === "Batter");
  const topOrderReliability = openers.length
    ? Math.min(100, avg(topN(openers.map((p) => p.battingRating), 3)) * Math.min(1, openers.length / 2))
    : 0;

  // 3. Middle order strength
  const middle = squad.filter(
    (p) => p.primaryRole === "Batter" || p.primaryRole === "Wicketkeeper" || p.primaryRole === "All-Rounder"
  );
  const middleOrderStrength = middle.length
    ? Math.min(100, avg(topN(middle.map((p) => p.battingRating), 4)) * Math.min(1, middle.length / 3))
    : 0;

  // 4. Finishing ability
  const finishers = squad.filter((p) => hasRole(p, "Finisher"));
  const finishingAbility = empty
    ? 0
    : finishers.length
    ? Math.min(100, avg(topN(finishers.map((p) => p.battingRating), 3)) + Math.min(8, finishers.length * 2))
    : Math.min(58, avg(topN(squad.map((p) => p.battingRating), 2)) * 0.58 * xiFillFactor);

  // 5. Wicketkeeping (no free points if zero keepers)
  const keepers = squad.filter((p) => p.primaryRole === "Wicketkeeper" || p.wicketkeepingRating >= 60);
  const wicketkeeping = keepers.length
    ? Math.min(
        100,
        avg(topN(keepers.map((p) => p.wicketkeepingRating * 0.6 + p.battingRating * 0.4), 1)) +
          (keepers.length >= 2 ? 6 : 0)
      )
    : 0;

  // 6. All-rounder depth (no free points if zero all-rounders)
  const allRounders = squad.filter((p) => p.primaryRole === "All-Rounder" || (p.battingRating >= 60 && p.bowlingRating >= 60));
  const allRounderDepth = allRounders.length
    ? Math.min(100, avg(topN(allRounders.map((p) => (p.battingRating + p.bowlingRating) / 2), 3)) + Math.min(14, allRounders.length * 4))
    : 0;

  // 7. Fast bowling (no free points if zero pacers)
  const pacers = squad.filter((p) => p.primaryRole === "Fast Bowler" || hasRole(p, "Medium-Fast") || hasRole(p, "Fast Bowler"));
  const fastBowling = pacers.length
    ? Math.min(100, (avg(topN(pacers.map((p) => p.bowlingRating), 3)) + Math.min(8, pacers.length * 2)) * Math.min(1, pacers.length / 2))
    : 0;

  // 8. Spin bowling (no free points if zero spinners)
  const spinners = squad.filter((p) => p.primaryRole === "Spinner" || hasRole(p, "Spinner") || hasRole(p, "Orthodox") || hasRole(p, "Leg-Spinner") || hasRole(p, "Off-Spinner"));
  const spinBowling = spinners.length
    ? Math.min(100, avg(topN(spinners.map((p) => p.bowlingRating), 2)) + Math.min(8, spinners.length * 3))
    : 0;

  // 9. Powerplay bowling
  const ppBowlers = squad.filter((p) => hasRole(p, "Powerplay Bowler") || p.primaryRole === "Fast Bowler");
  const powerplayBowling = ppBowlers.length
    ? Math.min(100, avg(topN(ppBowlers.map((p) => p.bowlingRating), 2)) * Math.min(1, ppBowlers.length / 2))
    : 0;

  // 10. Death-over bowling
  const deathBowlers = squad.filter((p) => hasRole(p, "Death Bowler"));
  const deathOverBowling = empty
    ? 0
    : deathBowlers.length
    ? Math.min(100, avg(topN(deathBowlers.map((p) => p.bowlingRating), 2)) + (deathBowlers.length >= 2 ? 6 : 0))
    : pacers.length > 0
    ? Math.min(58, avg(topN(pacers.map((p) => p.bowlingRating), 2)) * 0.62)
    : 0;

  // 11. Overseas balance (DOES NOT penalize when disabled; 0 for empty squads)
  let overseasBalance = empty ? 0 : 92;
  if (!empty && rules.overseasLimitEnabled) {
    if (overseasCount > rules.maxOverseasInSquad) {
      overseasBalance = 40;
    } else if (rules.maxOverseasInSquad >= 4 && overseasCount >= 3) {
      overseasBalance = 95;
    } else {
      overseasBalance = 75 + Math.min(20, overseasCount * 5);
    }
  }

  // 12. Squad flexibility (multi-role players & bench strength adapted to squad size)
  const multiRole = squad.filter((p) => p.secondaryRoles.length > 0).length;
  const benchFactor = rules.maxSquadSize <= 11 ? (squad.length >= 11 ? 15 : Math.round(xiFillFactor * 15)) : Math.min(25, backups.length * 6);
  const squadFlexibility = empty
    ? 0
    : Math.min(
        100,
        (35 + Math.min(40, (multiRole / Math.max(1, squad.length)) * 55) + benchFactor) * xiFillFactor
      );

  // 13. Budget utilisation (scaled to configured purse)
  const utilPct = team.startingPurse > 0 ? team.spentPurse / team.startingPurse : 0;
  let budgetUtilisation = 0;
  if (!empty) {
    if (squad.length >= rules.minSquadSize) {
      if (utilPct >= 0.82 && utilPct <= 0.99) budgetUtilisation = 96;
      else if (utilPct >= 0.65) budgetUtilisation = 84;
      else budgetUtilisation = 68;
    } else {
      budgetUtilisation = Math.max(15, Math.round(utilPct * 60 * xiFillFactor));
    }
  }

  // 14. Squad completeness
  const completenessRatio = Math.min(1, squad.length / Math.max(1, rules.minSquadSize));
  const roleCoverage = [
    roleCounts.Batter >= 2,
    roleCounts.Wicketkeeper >= 1,
    roleCounts["All-Rounder"] >= 2,
    roleCounts["Fast Bowler"] >= 2,
    roleCounts.Spinner >= 1,
  ].filter(Boolean).length;
  const squadCompleteness = empty ? 0 : Math.min(100, completenessRatio * 70 + (roleCoverage / 5) * 30);

  const totalWeight = Object.values(weights).reduce((a, b) => a + b, 0) || 100;
  const rawList: Array<[keyof EvaluationWeights, string, number]> = [
    ["battingStrength", "Batting Strength", battingStrength],
    ["topOrderReliability", "Top Order", topOrderReliability],
    ["middleOrderStrength", "Middle Order", middleOrderStrength],
    ["finishingAbility", "Finishing", finishingAbility],
    ["wicketkeeping", "Wicketkeeping", wicketkeeping],
    ["allRounderDepth", "All-Rounder Depth", allRounderDepth],
    ["fastBowling", "Fast Bowling", fastBowling],
    ["spinBowling", "Spin Bowling", spinBowling],
    ["powerplayBowling", "Powerplay Bowling", powerplayBowling],
    ["deathOverBowling", "Death Bowling", deathOverBowling],
    ["overseasBalance", "Overseas Balance", overseasBalance],
    ["squadFlexibility", "Flexibility & Depth", squadFlexibility],
    ["budgetUtilisation", "Budget Utilisation", budgetUtilisation],
    ["squadCompleteness", "Squad Completeness", squadCompleteness],
  ];

  const departments: DepartmentScore[] = rawList.map(([key, label, score]) => {
    const rounded = Math.round(score);
    const weight = weights[key];
    return {
      key,
      label,
      score: rounded,
      weight,
      weightedPoints: Number(((rounded * weight) / totalWeight).toFixed(2)),
    };
  });

  const overallScore = Number(
    departments.reduce((sum, d) => sum + d.weightedPoints, 0).toFixed(1)
  );

  const sortedDeps = [...departments].sort((a, b) => b.score - a.score);
  const strongestDepartment = sortedDeps[0]?.label || "N/A";
  const weakestDepartment = sortedDeps[sortedDeps.length - 1]?.label || "N/A";

  // Awards grounded in player ratings & purse-scaled fair value
  const valued = squad.map((p) => {
    const price = team.rosterPurchases[p.id] ?? p.basePrice;
    const fairValue = estimateFairPlayerValue(p, rules);
    const valueRatio = fairValue / Math.max(1, price);
    return { player: p, price, fairValue, valueRatio, delta: price - fairValue };
  });

  const mostExpensiveRaw = [...valued].sort((a, b) => b.price - a.price)[0] || null;
  const bestValueRaw = [...valued].sort((a, b) => b.valueRatio - a.valueRatio)[0] || null;
  const overpayRaw = [...valued].sort((a, b) => b.delta - a.delta)[0] || null;
  const bestPurchaseRaw = [...valued].sort(
    (a, b) => b.player.overallRating + b.valueRatio * 8 - (a.player.overallRating + a.valueRatio * 8)
  )[0] || null;

  const tacticalStrengths = sortedDeps
    .slice(0, 3)
    .filter((d) => d.score >= 70)
    .map((d) => `${d.label} (${d.score}/100)`);
  if (tacticalStrengths.length === 0 && squad.length > 0) {
    tacticalStrengths.push(`${strongestDepartment} (${sortedDeps[0].score}/100)`);
  }

  const tacticalWeaknesses = [...departments]
    .sort((a, b) => a.score - b.score)
    .slice(0, 2)
    .filter((d) => d.score < 78)
    .map((d) => `${d.label} (${d.score}/100)`);
  if (squad.length < rules.minSquadSize) {
    tacticalWeaknesses.unshift(`Short of minimum squad size (${squad.length}/${rules.minSquadSize})`);
  }

  return {
    teamId: team.id,
    teamCode: team.code,
    teamName: team.name,
    primaryColor: team.primaryColor,
    accentColor: team.accentColor,
    overallScore,
    departments,
    strongestDepartment,
    weakestDepartment,
    bestPurchase: bestPurchaseRaw
      ? {
          playerId: bestPurchaseRaw.player.id,
          playerName: bestPurchaseRaw.player.fullName,
          price: bestPurchaseRaw.price,
          valueRatio: Number(bestPurchaseRaw.valueRatio.toFixed(2)),
        }
      : null,
    mostExpensive: mostExpensiveRaw
      ? {
          playerId: mostExpensiveRaw.player.id,
          playerName: mostExpensiveRaw.player.fullName,
          price: mostExpensiveRaw.price,
        }
      : null,
    bestValue: bestValueRaw
      ? {
          playerId: bestValueRaw.player.id,
          playerName: bestValueRaw.player.fullName,
          price: bestValueRaw.price,
          fairValue: bestValueRaw.fairValue,
        }
      : null,
    biggestOverpay:
      overpayRaw && overpayRaw.delta > 0
        ? {
            playerId: overpayRaw.player.id,
            playerName: overpayRaw.player.fullName,
            price: overpayRaw.price,
            fairValue: overpayRaw.fairValue,
          }
        : null,
    playingXI,
    backups,
    roleCounts,
    indianCount,
    overseasCount,
    spentPurse: team.spentPurse,
    remainingPurse: team.remainingPurse,
    avgPrice: squad.length > 0 ? Math.round(team.spentPurse / squad.length) : 0,
    tacticalStrengths,
    tacticalWeaknesses,
  };
}

export function rankAllTeams(
  teams: TeamState[],
  playersById: Map<string, Player>,
  rules: AuctionRules,
  weights: EvaluationWeights = DEFAULT_EVALUATION_WEIGHTS
): TeamEvaluation[] {
  const evaluated = teams.map((t) => evaluateTeam(t, playersById, rules, weights));
  evaluated.sort((a, b) => {
    if (b.overallScore !== a.overallScore) return b.overallScore - a.overallScore;
    const compA = a.departments.find((d) => d.key === "squadCompleteness")?.score ?? 0;
    const compB = b.departments.find((d) => d.key === "squadCompleteness")?.score ?? 0;
    if (compB !== compA) return compB - compA;
    if (b.remainingPurse !== a.remainingPurse) return b.remainingPurse - a.remainingPurse;
    return a.teamCode.localeCompare(b.teamCode);
  });
  let currentRank = 1;
  return evaluated.map((item, idx) => {
    if (idx > 0 && item.overallScore < evaluated[idx - 1].overallScore) {
      currentRank = idx + 1;
    }
    return {
      ...item,
      rank: currentRank,
    };
  });
}
