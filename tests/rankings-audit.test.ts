import { describe, expect, it } from "vitest";
import {
  buildRecommendedLineup,
  evaluateTeam,
  rankAllTeams,
  selectOptimalPlayingXI,
} from "@/lib/auction/evaluation";
import { createBaseRules } from "@/lib/auction/rules";
import { CRORE, LAKH } from "@/lib/format";
import {
  PREDEFINED_PROFILES,
  computeCategoryWinners,
  evaluateAndRankTeamsAdvanced,
  normalizeWeightsTo100,
  scorePlayerInFormat,
} from "@/lib/stats/engine";
import { defaultStatsProvider } from "@/lib/stats/provider";
import type { Player, PlayerRole, TeamState } from "@/lib/types";

function makePlayer(
  id: string,
  fullName: string,
  role: PlayerRole,
  bat: number,
  bowl: number,
  ovr: number,
  opts: Partial<Player> = {}
): Player {
  return {
    id,
    fullName,
    country: opts.country ?? "India",
    isIndian: opts.isIndian ?? (opts.country ? opts.country === "India" : true),
    era: opts.era ?? "IPL 2027",
    primaryRole: role,
    secondaryRoles: opts.secondaryRoles ?? [],
    battingStyle: "Right-hand bat",
    bowlingStyle: role === "Spinner" ? "Right-arm leg-break" : "Right-arm fast",
    age: 27,
    playerImage: null,
    imageAttribution: "Test",
    imageLicence: "Test",
    imageStatus: "missing",
    basePrice: 100 * LAKH,
    basePriceType: "official",
    officialAuctionPrice: null,
    currentFranchise: null,
    acquisitionStatus: "Auction Pool",
    statsType: "estimated_rating",
    careerSummary: "Test player",
    careerStats: {},
    t20Stats: opts.t20Stats ?? { available: true },
    battingRating: bat,
    bowlingRating: bowl,
    fieldingRating: opts.fieldingRating ?? 80,
    wicketkeepingRating: role === "Wicketkeeper" ? 86 : 0,
    overallRating: ovr,
    dataSource: "test",
    lastUpdated: "2026-12-29",
  };
}

function makeTeam(
  id: string,
  code: string,
  name: string,
  playerIds: string[],
  playersById: Map<string, Player>,
  pricePerPlayer: number,
  controlMode: TeamState["controlMode"] = "ai",
  startingPurse = 100 * CRORE
): TeamState {
  const purchases: Record<string, number> = {};
  let spent = 0;
  for (const pid of new Set(playerIds)) {
    purchases[pid] = pricePerPlayer;
    spent += pricePerPlayer;
  }
  return {
    id,
    code,
    name,
    shortName: code,
    city: "Test City",
    primaryColor: "#f5b942",
    secondaryColor: "#111827",
    accentColor: "#000000",
    controlMode,
    isBot: controlMode === "ai",
    aiPersonality: "balanced",
    managerIds: [],
    watchlistPlayerIds: [],
    totalBidsPlaced: 0,
    passedCurrentLot: false,
    startingPurse,
    remainingPurse: Math.max(0, startingPurse - spent),
    spentPurse: spent,
    rosterPlayerIds: playerIds,
    rosterPurchases: purchases,
  };
}

function buildBalancedXI(prefix: string, ovrBoost = 0): Player[] {
  const b = (n: number) => Math.min(99, n + ovrBoost);
  return [
    makePlayer(`${prefix}-op1`, `${prefix} Opener 1`, "Batter", b(86), 15, b(85), { secondaryRoles: ["Opener"] }),
    makePlayer(`${prefix}-op2`, `${prefix} Opener 2`, "Batter", b(84), 15, b(83), { secondaryRoles: ["Opener"] }),
    makePlayer(`${prefix}-bat3`, `${prefix} Anchor`, "Batter", b(85), 18, b(84)),
    makePlayer(`${prefix}-wk`, `${prefix} Keeper`, "Wicketkeeper", b(83), 0, b(83), { secondaryRoles: ["Finisher"] }),
    makePlayer(`${prefix}-fin`, `${prefix} Finisher`, "Batter", b(84), 20, b(82), { secondaryRoles: ["Finisher"] }),
    makePlayer(`${prefix}-ar1`, `${prefix} AR 1`, "All-Rounder", b(78), b(76), b(82)),
    makePlayer(`${prefix}-ar2`, `${prefix} AR 2`, "All-Rounder", b(74), b(78), b(81)),
    makePlayer(`${prefix}-fb1`, `${prefix} Pacer 1`, "Fast Bowler", 24, b(88), b(85), { secondaryRoles: ["Powerplay Bowler", "Death Bowler"] }),
    makePlayer(`${prefix}-fb2`, `${prefix} Pacer 2`, "Fast Bowler", 20, b(84), b(82), { secondaryRoles: ["Powerplay Bowler", "Death Bowler"] }),
    makePlayer(`${prefix}-sp1`, `${prefix} Spinner 1`, "Spinner", 22, b(86), b(84)),
    makePlayer(`${prefix}-sp2`, `${prefix} Spinner 2`, "Spinner", 20, b(82), b(80)),
  ];
}

describe("Final Analysis / Team Rankings Engine Audit", () => {
  const rules = {
    ...createBaseRules("ipl-2027"),
    minSquadSize: 11,
    maxSquadSize: 18,
    startingPurse: 120 * CRORE,
  };
  const balancedProfile = PREDEFINED_PROFILES.find((p) => p.id === "best-balanced")!;

  it("normalizes arbitrary/negative/NaN weights to exactly 100%", () => {
    const normalized = normalizeWeightsTo100({
      ipl: 30,
      t20: -10,
      t20i: Number.NaN,
      odi: 15,
      test: 0,
      recent_form: 5,
      overall_quality: 0,
      squad_balance: 50,
      budget_efficiency: 0,
    });
    const sum = Object.values(normalized).reduce((a, b) => a + b, 0);
    expect(Math.abs(sum - 100)).toBeLessThan(0.05);
    expect(normalized.t20).toBe(0);
    expect(normalized.t20i).toBe(0);
  });

  it("ranks a balanced squad above batting-heavy, bowling-heavy, star-heavy, and incomplete squads", () => {
    const balanced = buildBalancedXI("BAL");
    const batHeavy = Array.from({ length: 11 }, (_, i) =>
      makePlayer(`BH-${i}`, `Batter ${i}`, "Batter", 88, 12, 84, { secondaryRoles: i < 2 ? ["Opener"] : [] })
    );
    const bowlHeavy = Array.from({ length: 11 }, (_, i) =>
      makePlayer(`BW-${i}`, `Bowler ${i}`, i < 8 ? "Fast Bowler" : "Spinner", 18, 88, 84, { secondaryRoles: i < 2 ? ["Death Bowler"] : [] })
    );
    const starHeavy = [
      makePlayer("SH-0", "Superstar 1", "Batter", 96, 20, 96, { secondaryRoles: ["Opener"] }),
      makePlayer("SH-1", "Superstar 2", "Fast Bowler", 18, 96, 95, { secondaryRoles: ["Death Bowler"] }),
      ...Array.from({ length: 9 }, (_, i) =>
        makePlayer(`SH-${i + 2}`, `Filler ${i}`, "Batter", 55, 10, 56)
      ),
    ];
    const incomplete = [
      makePlayer("INC-0", "Solo Legend", "All-Rounder", 96, 95, 96, { secondaryRoles: ["Opener", "Finisher"] }),
    ];

    const allPlayers = [...balanced, ...batHeavy, ...bowlHeavy, ...starHeavy, ...incomplete];
    const map = new Map(allPlayers.map((p) => [p.id, p]));

    const teams = [
      makeTeam("t-bal", "BAL", "Balanced XI", balanced.map((p) => p.id), map, 8 * CRORE, "human", 120 * CRORE),
      makeTeam("t-bh", "BAT", "Bat Heavy", batHeavy.map((p) => p.id), map, 8 * CRORE, "ai", 120 * CRORE),
      makeTeam("t-bw", "BWL", "Bowl Heavy", bowlHeavy.map((p) => p.id), map, 8 * CRORE, "ai", 120 * CRORE),
      makeTeam("t-sh", "STR", "Star Heavy", starHeavy.map((p) => p.id), map, 8 * CRORE, "ai", 120 * CRORE),
      makeTeam("t-inc", "INC", "Incomplete 1", incomplete.map((p) => p.id), map, 5 * CRORE, "ai", 120 * CRORE),
    ];

    const ranked = evaluateAndRankTeamsAdvanced({
      teams,
      playersById: map,
      rules,
      profile: balancedProfile,
    });

    expect(ranked[0].teamCode).toBe("BAL");
    expect(ranked[ranked.length - 1].teamCode).toBe("INC");
    // Ensure missing roles really score 0 (no fake floor!)
    const batOnlyEval = ranked.find((r) => r.teamCode === "BAT")!;
    expect(batOnlyEval.departments.find((d) => d.key === "wicketkeeping")?.score).toBe(0);
    expect(batOnlyEval.departments.find((d) => d.key === "paceBowling")?.score).toBe(0);
    expect(batOnlyEval.departments.find((d) => d.key === "spinBowling")?.score).toBe(0);
    // Ensure 1-player team gets massively penalized on overall_quality & budget_efficiency too
    const incEval = ranked.find((r) => r.teamCode === "INC")!;
    expect(incEval.modeScores.find((m) => m.key === "overall_quality")!.rawScore).toBeLessThan(20);
  });

  it("rewards strong bench depth and suggests a grounded Impact Player", () => {
    const core = buildBalancedXI("B1");
    const coreWithBench = [
      ...buildBalancedXI("B2"),
      makePlayer("B2-bench1", "Bench Pacer", "Fast Bowler", 22, 82, 80, { secondaryRoles: ["Death Bowler"] }),
      makePlayer("B2-bench2", "Bench Batter", "Batter", 80, 15, 79),
      makePlayer("B2-bench3", "Bench Spinner", "Spinner", 20, 81, 79),
      makePlayer("B2-bench4", "Bench WK", "Wicketkeeper", 78, 0, 77),
    ];
    const map = new Map([...core, ...coreWithBench].map((p) => [p.id, p]));
    const teams = [
      makeTeam("t1", "CORE", "Thin XI", core.map((p) => p.id), map, 8 * CRORE, "human", 120 * CRORE),
      makeTeam("t2", "DEEP", "Deep Bench", coreWithBench.map((p) => p.id), map, 6.5 * CRORE, "ai", 120 * CRORE),
    ];
    const ranked = evaluateAndRankTeamsAdvanced({ teams, playersById: map, rules, profile: balancedProfile });
    const thin = ranked.find((r) => r.teamCode === "CORE")!;
    const deep = ranked.find((r) => r.teamCode === "DEEP")!;
    expect(deep.departments.find((d) => d.key === "benchStrength")!.score).toBeGreaterThan(
      thin.departments.find((d) => d.key === "benchStrength")!.score
    );
    expect(deep.suggestedImpactPlayer).not.toBeNull();
    expect(deep.recommendedBattingOrder[0].roleTag).toBe("Opener");
    expect(deep.bowlingCombination.paceCount).toBe(2);
    expect(deep.bowlingCombination.spinCount).toBe(2);
  });

  it("scores empty squads as 0, excludes unsold players, and prevents duplicate double-counting", () => {
    const core = buildBalancedXI("DEDUP");
    const unsold = makePlayer("UNSOLD-1", "Unsold Player", "Batter", 95, 10, 95);
    const map = new Map([...core, unsold].map((p) => [p.id, p]));
    const emptyTeam = makeTeam("t-empty", "EMP", "Empty Team", [], map, 0, "human", 120 * CRORE);
    const normalTeam = makeTeam("t-norm", "NRM", "Normal Team", core.map((p) => p.id), map, 8 * CRORE, "human", 120 * CRORE);
    const dupTeam = makeTeam("t-dup", "DUP", "Dup Team", [...core.map((p) => p.id), core[0].id, core[0].id], map, 8 * CRORE, "ai", 120 * CRORE);

    const ranked = evaluateAndRankTeamsAdvanced({
      teams: [emptyTeam, normalTeam, dupTeam],
      playersById: map,
      rules,
      profile: balancedProfile,
    });
    expect(ranked.find((r) => r.teamCode === "EMP")!.overallScore).toBe(0);
    expect(ranked.find((r) => r.teamCode === "NRM")!.overallScore).toBe(
      ranked.find((r) => r.teamCode === "DUP")!.overallScore
    );
    expect(ranked.find((r) => r.teamCode === "DUP")!.squadSize).toBe(11);
    expect(ranked.every((r) => !r.playingXIIds.includes("UNSOLD-1"))).toBe(true);

    // Legacy evaluateTeam also returns 0 for empty squad
    expect(evaluateTeam(emptyTeam, map, rules).overallScore).toBe(0);
  });

  it("handles deterministic ties with competition ranking (1, 1, 3) and Human+AI parity", () => {
    // Use identical roster IDs to verify exact mathematical ties independent of player-ID hash jitter
    const sharedPlayers = buildBalancedXI("SH");
    const weakPlayers = buildBalancedXI("WK", -10);
    const map = new Map([...sharedPlayers, ...weakPlayers].map((p) => [p.id, p]));
    // Identical players & spend, one human and one AI -> MUST tie identically!
    const tHuman = makeTeam("t-h", "AAA", "Alpha Human", sharedPlayers.map((p) => p.id), map, 8 * CRORE, "human", 120 * CRORE);
    const tAi = makeTeam("t-a", "BBB", "Beta AI", sharedPlayers.map((p) => p.id), map, 8 * CRORE, "ai", 120 * CRORE);
    const tWeak = makeTeam("t-w", "CCC", "Gamma Weak", weakPlayers.map((p) => p.id), map, 8 * CRORE, "ai", 120 * CRORE);

    const ranked = evaluateAndRankTeamsAdvanced({
      teams: [tWeak, tAi, tHuman],
      playersById: map,
      rules,
      profile: PREDEFINED_PROFILES[0],
    });
    expect(ranked[0].overallScore).toBe(ranked[1].overallScore);
    expect(ranked[0].rank).toBe(1);
    expect(ranked[1].rank).toBe(1);
    expect(ranked[0].isTiedRank).toBe(true);
    expect(ranked[2].rank).toBe(3);

    const legacy = rankAllTeams([tWeak, tAi, tHuman], map, rules);
    expect(legacy[0].rank).toBe(1);
    expect(legacy[1].rank).toBe(1);
    expect(legacy[2].rank).toBe(3);
  });

  it("scales identically for 2-team, 4-team, and 10-team rooms and computes all 8 category winners", () => {
    for (const count of [2, 4, 10]) {
      const players: Player[] = [];
      const teams: TeamState[] = [];
      const map = new Map<string, Player>();
      for (let i = 0; i < count; i++) {
        const sq = buildBalancedXI(`T${i}`, i % 3 === 0 ? 4 : 0);
        sq.forEach((p) => {
          players.push(p);
          map.set(p.id, p);
        });
        teams.push(
          makeTeam(`team-${i}`, `T${i}`, `Franchise ${i}`, sq.map((p) => p.id), map, (5 + (i % 4)) * CRORE, i % 2 === 0 ? "human" : "ai", 120 * CRORE)
        );
      }
      const ranked = evaluateAndRankTeamsAdvanced({
        teams,
        playersById: map,
        rules,
        profile: PREDEFINED_PROFILES[0],
      });
      expect(ranked).toHaveLength(count);
      const winners = computeCategoryWinners(ranked);
      expect(winners.bestBatting).not.toBeNull();
      expect(winners.bestBowling).not.toBeNull();
      expect(winners.bestBalanced).not.toBeNull();
      expect(winners.strongestFinishing).not.toBeNull();
      expect(winners.bestBench).not.toBeNull();
      expect(winners.bestValue).not.toBeNull();
      expect(winners.mostExpensive).not.toBeNull();
      expect(winners.biggestBargain).not.toBeNull();
    }
  });

  it("excludes pre-T20 legends from IPL/T20/T20I and honors historical dataCutoffYear", () => {
    const bradman = makePlayer("don-bradman", "Don Bradman", "Batter", 99, 10, 98, {
      country: "Australia",
      isIndian: false,
      era: "1928–1948",
      t20Stats: { available: false },
    });
    const iplStats = defaultStatsProvider.getPlayerFormatStats(bradman, "ipl");
    expect(iplStats.available).toBe(false);
    expect(iplStats.verificationStatus).toBe("unavailable");
    expect(scorePlayerInFormat(bradman, iplStats, PREDEFINED_PROFILES[0].metrics)).toBeNull();

    // Historical cutoff: a player debuting in 2024 must NOT have stats in 2022 cutoff
    const rookie2024 = makePlayer("rookie-24", "Rookie 2024", "Batter", 80, 10, 78, {
      era: "2024–Present",
    });
    expect(defaultStatsProvider.getPlayerFormatStats(rookie2024, "ipl", { dataCutoffYear: 2022 }).available).toBe(false);
    expect(defaultStatsProvider.getPlayerFormatStats(rookie2024, "ipl", { dataCutoffYear: 2025 }).available).toBe(true);
  });

  it("flags overpaid picks in questionablePurchases with grounded reasoning and builds lineup", () => {
    const squad = buildBalancedXI("OVP");
    const map = new Map(squad.map((p) => [p.id, p]));
    const team = makeTeam("t-ovp", "OVP", "Overpayers", squad.map((p) => p.id), map, 3 * CRORE, "human", 120 * CRORE);
    // Massively overpay one weak-ish player
    team.rosterPurchases[squad[10].id] = 35 * CRORE;
    team.spentPurse = 10 * 3 * CRORE + 35 * CRORE;
    team.remainingPurse = 120 * CRORE - team.spentPurse;

    const ranked = evaluateAndRankTeamsAdvanced({
      teams: [team],
      playersById: map,
      rules,
      profile: PREDEFINED_PROFILES[0],
    });
    expect(ranked[0].questionablePurchases.length).toBeGreaterThanOrEqual(1);
    expect(ranked[0].questionablePurchases[0].playerId).toBe(squad[10].id);
    expect(ranked[0].questionablePurchases[0].reason).toContain("above est. fair value");

    const { playingXI, backups } = selectOptimalPlayingXI(squad, rules);
    const lineup = buildRecommendedLineup(playingXI, backups);
    expect(lineup.recommendedBattingOrder).toHaveLength(11);
    expect(lineup.recommendedBattingOrder[0].position).toBe(1);
  });
});
