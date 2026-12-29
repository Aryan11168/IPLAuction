import { estimateFairPlayerValue } from "@/lib/auction/ai";
import { buildRecommendedLineup, selectOptimalPlayingXI } from "@/lib/auction/evaluation";
import { formatINR } from "@/lib/format";
import type { AuctionRules, Player, TeamState } from "@/lib/types";
import { defaultStatsProvider, type StatsProvider } from "./provider";
import type {
  AdvancedDepartmentKey,
  AdvancedDepartmentScore,
  AdvancedTeamEvaluation,
  CategoryWinnerEntry,
  CategoryWinners,
  CategoryWeights,
  ComparisonProfile,
  ContributorSummary,
  HeadToHeadComparison,
  ModeScoreBreakdown,
  PlayerFormatStats,
  QuestionablePurchase,
  SelectedMetrics,
  StatsFormat,
} from "./types";

export const DEFAULT_SELECTED_METRICS: SelectedMetrics = {
  runs: true,
  battingAverage: true,
  strikeRate: true,
  centuries: true,
  fifties: true,
  boundaries: true,
  sixes: true,
  consistency: true,
  finishing: true,
  wickets: true,
  bowlingAverage: true,
  economy: true,
  bowlingStrikeRate: true,
  dotBallPct: true,
  powerplay: true,
  middleOvers: true,
  deathOvers: true,
  wicketkeeping: true,
  catches: true,
  stumpings: true,
  fielding: true,
  allRound: true,
  recentForm: true,
  experience: true,
};

export const MODE_LABELS: Record<keyof CategoryWeights, string> = {
  ipl: "IPL Career",
  t20: "Overall T20",
  t20i: "T20I Career",
  odi: "ODI Career",
  test: "Test Career",
  recent_form: "Recent Form",
  overall_quality: "Player Quality",
  squad_balance: "Squad Balance",
  budget_efficiency: "Budget Efficiency",
};

export const PREDEFINED_PROFILES: ComparisonProfile[] = [
  {
    id: "best-ipl-team",
    name: "Best IPL Team",
    description: "Heavily weights IPL career performance, squad balance, and recent T20 form.",
    selectedModes: ["ipl", "recent_form", "squad_balance", "budget_efficiency"],
    weights: { ipl: 55, t20: 10, t20i: 0, odi: 0, test: 0, recent_form: 15, overall_quality: 0, squad_balance: 15, budget_efficiency: 5 },
    metrics: { ...DEFAULT_SELECTED_METRICS },
  },
  {
    id: "best-t20-team",
    name: "Best T20 Team",
    description: "Combines global T20, IPL, and T20I credentials with death & powerplay impact.",
    selectedModes: ["ipl", "t20", "t20i", "recent_form", "squad_balance"],
    weights: { ipl: 25, t20: 35, t20i: 20, odi: 0, test: 0, recent_form: 10, overall_quality: 0, squad_balance: 10, budget_efficiency: 0 },
    metrics: { ...DEFAULT_SELECTED_METRICS },
  },
  {
    id: "best-international",
    name: "Best International Team",
    description: "Celebrates all-format international stature across T20I, ODI, and Test cricket.",
    selectedModes: ["t20i", "odi", "test", "overall_quality"],
    weights: { ipl: 0, t20: 0, t20i: 25, odi: 35, test: 30, recent_form: 0, overall_quality: 10, squad_balance: 0, budget_efficiency: 0 },
    metrics: { ...DEFAULT_SELECTED_METRICS },
  },
  {
    id: "best-recent-form",
    name: "Best Recent Form",
    description: "Prioritizes active modern stars and current availability over historical legacy.",
    selectedModes: ["recent_form", "ipl", "t20", "squad_balance"],
    weights: { ipl: 20, t20: 15, t20i: 0, odi: 0, test: 0, recent_form: 50, overall_quality: 5, squad_balance: 10, budget_efficiency: 0 },
    metrics: { ...DEFAULT_SELECTED_METRICS },
  },
  {
    id: "best-balanced",
    name: "Best Balanced Squad",
    description: "Rewards role coverage, bench depth, flexibility, and well-rounded playing XIs.",
    selectedModes: ["squad_balance", "overall_quality", "ipl", "budget_efficiency"],
    weights: { ipl: 15, t20: 10, t20i: 0, odi: 0, test: 0, recent_form: 10, overall_quality: 15, squad_balance: 40, budget_efficiency: 10 },
    metrics: { ...DEFAULT_SELECTED_METRICS },
  },
  {
    id: "best-value",
    name: "Best Value for Money",
    description: "Measures statistical output per crore spent and smart budget pacing.",
    selectedModes: ["budget_efficiency", "ipl", "squad_balance", "overall_quality"],
    weights: { ipl: 15, t20: 0, t20i: 0, odi: 0, test: 0, recent_form: 0, overall_quality: 25, squad_balance: 15, budget_efficiency: 45 },
    metrics: { ...DEFAULT_SELECTED_METRICS },
  },
  {
    id: "test-greats-hypothetical",
    name: "What-If: Test Cricket Era",
    description: "Hypothetical red-ball comparison — dramatically elevates pre-T20 Test legends.",
    selectedModes: ["test", "odi", "overall_quality"],
    weights: { ipl: 0, t20: 0, t20i: 0, odi: 20, test: 65, recent_form: 0, overall_quality: 15, squad_balance: 0, budget_efficiency: 0 },
    metrics: { ...DEFAULT_SELECTED_METRICS },
    isHypothetical: true,
  },
];

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function avg(arr: number[]): number {
  if (arr.length === 0) return 0;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

function topN(arr: number[], n: number): number[] {
  return [...arr].sort((a, b) => b - a).slice(0, n);
}

/**
 * Sample-size shrinkage (Empirical Bayes):
 * Ensures 500 runs in 10 matches doesn't automatically outrank 5,000 runs in 150 matches.
 * k = prior pseudo-matches needed to reach 50% confidence.
 */
export function sampleSizeConfidence(matches: number, k = 30): number {
  if (matches <= 0) return 0;
  return matches / (matches + k);
}

/**
 * Normalizes weights so that they sum to exactly 100%.
 */
export function normalizeWeightsTo100(weights: CategoryWeights): CategoryWeights {
  const keys = Object.keys(PREDEFINED_PROFILES[0].weights) as Array<keyof CategoryWeights>;
  const safeVal = (k: keyof CategoryWeights) => {
    const raw = Number(weights?.[k]);
    return Number.isFinite(raw) ? Math.max(0, raw) : 0;
  };
  const total = keys.reduce((s, k) => s + safeVal(k), 0);
  if (total === 0) {
    return { ...PREDEFINED_PROFILES[0].weights };
  }
  const scaled = {} as CategoryWeights;
  let running = 0;
  keys.forEach((k, i) => {
    if (i === keys.length - 1) {
      scaled[k] = Math.max(0, Math.round((100 - running) * 10) / 10);
    } else {
      const val = Math.round(((safeVal(k) / total) * 100) * 10) / 10;
      scaled[k] = val;
      running += val;
    }
  });
  return scaled;
}

function safeNum(v: number | null | undefined): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/**
 * Role-aware individual player statistical score for a single format.
 * Returns null if the player has no available statistics in that format.
 */
export function scorePlayerInFormat(
  player: Player,
  stats: PlayerFormatStats,
  metrics: SelectedMetrics
): number | null {
  if (!stats.available || !stats.batting || !stats.other) return null;
  const bat = stats.batting;
  const bowl = stats.bowling;
  const oth = stats.other;
  const isTest = stats.format === "test";
  const isODI = stats.format === "odi";

  // Confidence factor shrinks small-sample outliers toward league prior (52)
  const k = isTest ? 22 : isODI ? 35 : 40;
  const conf = sampleSizeConfidence(Math.max(0, safeNum(bat.matches) ?? 0), k);

  // Batting component
  const batParts: number[] = [];
  if (metrics.runs && safeNum(bat.runs) !== null) {
    const cap = isTest ? 11000 : isODI ? 12000 : stats.format === "t20" ? 9000 : 6000;
    batParts.push(clamp((bat.runs / cap) * 100, 0, 100));
  }
  if (metrics.battingAverage && safeNum(bat.average) !== null) {
    const maxAvg = isTest ? 58 : isODI ? 52 : 42;
    batParts.push(clamp((bat.average / maxAvg) * 100, 0, 100));
  }
  if (metrics.strikeRate && safeNum(bat.strikeRate) !== null) {
    const targetSR = isTest ? 65 : isODI ? 102 : 158;
    batParts.push(clamp((bat.strikeRate / targetSR) * 100, 0, 100));
  }
  if (metrics.centuries && safeNum(bat.hundreds) !== null) {
    const max100 = isTest ? 32 : isODI ? 28 : 5;
    batParts.push(clamp((bat.hundreds / max100) * 100, 0, 100));
  }
  if (metrics.fifties && safeNum(bat.fifties) !== null) {
    const max50 = isTest ? 50 : isODI ? 60 : 40;
    batParts.push(clamp((bat.fifties / max50) * 100, 0, 100));
  }
  if (metrics.boundaries && safeNum(bat.fours) !== null) {
    const max4 = isTest ? 1100 : 520;
    batParts.push(clamp((bat.fours / max4) * 100, 0, 100));
  }
  if (metrics.sixes && safeNum(bat.sixes) !== null) {
    const max6 = isTest ? 65 : isODI ? 220 : 260;
    batParts.push(clamp((bat.sixes / max6) * 100, 0, 100));
  }
  if (metrics.consistency && safeNum(bat.consistencyIndex) !== null) batParts.push(bat.consistencyIndex);
  if (metrics.finishing && !isTest && safeNum(bat.finishingIndex) !== null) batParts.push(bat.finishingIndex);

  const rawBatScore = batParts.length > 0 ? avg(batParts) : player.battingRating;
  const shrunkBatScore = conf * rawBatScore + (1 - conf) * 52;

  // Bowling component (only applied to players who bowl; missing fields excluded, not turned into 0)
  let shrunkBowlScore = 0;
  if (bowl) {
    const bowlParts: number[] = [];
    if (metrics.wickets && safeNum(bowl.wickets) !== null) {
      const capW = isTest ? 420 : isODI ? 280 : stats.format === "t20" ? 280 : 180;
      bowlParts.push(clamp((bowl.wickets / capW) * 100, 0, 100));
    }
    const bAvg = safeNum(bowl.average);
    if (metrics.bowlingAverage && bAvg !== null) {
      bowlParts.push(clamp(((45 - bAvg) / 26) * 100, 10, 100));
    }
    const bEco = safeNum(bowl.economy);
    if (metrics.economy && bEco !== null) {
      const ceiling = isTest ? 4.2 : isODI ? 6.8 : 10.2;
      const floor = isTest ? 2.1 : isODI ? 3.4 : 6.2;
      bowlParts.push(clamp(((ceiling - bEco) / (ceiling - floor)) * 100, 10, 100));
    }
    const bSr = safeNum(bowl.strikeRate);
    if (metrics.bowlingStrikeRate && bSr !== null) {
      const ceiling = isTest ? 86 : isODI ? 55 : 31;
      const floor = isTest ? 38 : isODI ? 26 : 14;
      bowlParts.push(clamp(((ceiling - bSr) / (ceiling - floor)) * 100, 10, 100));
    }
    const bDot = safeNum(bowl.dotBallPct);
    if (metrics.dotBallPct && bDot !== null) {
      bowlParts.push(clamp((bDot / 50) * 100, 15, 100));
    }
    if (metrics.powerplay && safeNum(bowl.powerplayScore) !== null) bowlParts.push(bowl.powerplayScore);
    if (metrics.middleOvers && safeNum(bowl.middleOverScore) !== null) bowlParts.push(bowl.middleOverScore);
    if (metrics.deathOvers && !isTest && safeNum(bowl.deathOverScore) !== null) bowlParts.push(bowl.deathOverScore);

    const rawBowl = bowlParts.length > 0 ? avg(bowlParts) : player.bowlingRating;
    shrunkBowlScore = conf * rawBowl + (1 - conf) * 50;
  }

  // Other component
  const othParts: number[] = [];
  if (metrics.fielding && safeNum(oth.fieldingScore) !== null) othParts.push(oth.fieldingScore);
  if (metrics.catches && safeNum(oth.catches) !== null && bat.matches > 0) {
    othParts.push(clamp((oth.catches / Math.max(15, bat.matches * 0.55)) * 100, 10, 100));
  }
  if (metrics.experience && safeNum(oth.experienceScore) !== null) othParts.push(oth.experienceScore);
  if (metrics.recentForm && safeNum(oth.recencyScore) !== null) othParts.push(oth.recencyScore);
  const othScore = othParts.length > 0 ? avg(othParts) : player.fieldingRating;

  // Role-specific weighting avoids double counting and respects player duties
  let finalScore: number;
  switch (player.primaryRole) {
    case "Batter":
      finalScore = shrunkBatScore * 0.84 + othScore * 0.16;
      break;
    case "Wicketkeeper": {
      const wkScore = metrics.wicketkeeping && safeNum(oth.wicketkeepingScore) !== null
        ? oth.wicketkeepingScore
        : player.wicketkeepingRating;
      finalScore = shrunkBatScore * 0.58 + wkScore * 0.28 + othScore * 0.14;
      break;
    }
    case "All-Rounder": {
      const arWeight = metrics.allRound ? 0.44 : 0.38;
      finalScore = shrunkBatScore * arWeight + shrunkBowlScore * arWeight + othScore * (1 - arWeight * 2);
      break;
    }
    case "Fast Bowler":
    case "Spinner":
      finalScore = shrunkBowlScore * 0.82 + othScore * 0.12 + shrunkBatScore * 0.06;
      break;
  }

  return clamp(Math.round(finalScore * 10) / 10, 5, 100);
}

function hasRoleTag(p: Player, tag: string): boolean {
  const re = new RegExp(tag, "i");
  return re.test(p.primaryRole) || p.secondaryRoles.some((r) => re.test(r));
}

function evaluateDepartments(
  team: TeamState,
  squad: Player[],
  rules: AuctionRules,
  backupsCount: number
): AdvancedDepartmentScore[] {
  const empty = squad.length === 0;
  const coreSlots = Math.min(11, Math.max(1, rules.minSquadSize));
  const fillRatio = Math.min(1, squad.length / Math.max(1, rules.minSquadSize));
  const xiFill = Math.min(1, squad.length / coreSlots);

  const openerBat = squad.filter((p) => hasRoleTag(p, "opener") || p.primaryRole === "Batter");
  const middleBat = squad.filter(
    (p) =>
      p.primaryRole === "Batter" ||
      p.primaryRole === "Wicketkeeper" ||
      p.primaryRole === "All-Rounder"
  );
  const finishers = squad.filter((p) => hasRoleTag(p, "finisher"));
  const keepers = squad.filter((p) => p.primaryRole === "Wicketkeeper" || p.wicketkeepingRating >= 60);
  const pacers = squad.filter((p) => p.primaryRole === "Fast Bowler" || hasRoleTag(p, "medium-fast"));
  const spinners = squad.filter((p) => p.primaryRole === "Spinner" || hasRoleTag(p, "spinner|orthodox"));
  const pp = squad.filter((p) => hasRoleTag(p, "powerplay") || p.primaryRole === "Fast Bowler");
  const death = squad.filter((p) => hasRoleTag(p, "death"));
  const ars = squad.filter((p) => p.primaryRole === "All-Rounder");
  const pureBatters = squad.filter((p) => p.primaryRole === "Batter");

  const overseasCount = squad.filter((p) => !p.isIndian).length;
  const ovScore = empty
    ? 0
    : !rules.overseasLimitEnabled
    ? 92
    : overseasCount > rules.maxOverseasInSquad
    ? 35
    : rules.maxOverseasInSquad >= 4 && overseasCount >= 3
    ? 95
    : 75 + Math.min(20, overseasCount * 5);

  const multiRole = squad.filter((p) => p.secondaryRoles.length > 0).length;
  const utilPct = team.startingPurse > 0 ? team.spentPurse / team.startingPurse : 0;
  const budgetEff = empty
    ? 0
    : squad.length >= rules.minSquadSize
    ? utilPct >= 0.8 && utilPct <= 0.99
      ? 94
      : utilPct >= 0.6
      ? 82
      : 70
    : Math.max(15, Math.round(utilPct * 65 * xiFill));

  const roleCoverageCount = [
    pureBatters.length >= 2,
    keepers.length >= 1,
    ars.length >= 2,
    pacers.length >= 2,
    spinners.length >= 1,
  ].filter(Boolean).length;
  const completenessScore = empty
    ? 0
    : Math.round(clamp(fillRatio * 68 + (roleCoverageCount / 5) * 32, 0, 100));

  const benchScore = empty
    ? 0
    : rules.maxSquadSize <= 11
    ? squad.length >= 11
      ? 82
      : Math.round(xiFill * 68)
    : Math.round(clamp(backupsCount * 16 + (backupsCount > 0 ? 32 : 12), 0, 100));

  const flexScore = empty
    ? 0
    : Math.round(clamp((35 + (multiRole / Math.max(1, squad.length)) * 60) * xiFill, 0, 100));

  const defs: Array<[AdvancedDepartmentKey, string, number, string]> = [
    [
      "openingBatting",
      "Opening Batting",
      openerBat.length
        ? Math.round(clamp(avg(topN(openerBat.map((p) => p.battingRating), 2)) * Math.min(1, openerBat.length / 2), 0, 100))
        : 0,
      `${openerBat.length} top-order option(s)`,
    ],
    [
      "middleOrderBatting",
      "Middle-Order Batting",
      middleBat.length
        ? Math.round(clamp(avg(topN(middleBat.map((p) => p.battingRating), 4)) * Math.min(1, middleBat.length / 3), 0, 100))
        : 0,
      `Top 4 middle-order ratings (${middleBat.length} avail.)`,
    ],
    [
      "finishing",
      "Finishing Ability",
      empty
        ? 0
        : finishers.length
        ? Math.round(clamp(avg(topN(finishers.map((p) => p.battingRating), 2)) + Math.min(8, finishers.length * 2), 0, 100))
        : Math.round(clamp(avg(topN(squad.map((p) => p.battingRating), 2)) * 0.56 * xiFill, 0, 56)),
      `${finishers.length} specialist finisher(s)`,
    ],
    [
      "wicketkeeping",
      "Wicketkeeping",
      keepers.length
        ? Math.round(clamp(avg(topN(keepers.map((p) => p.wicketkeepingRating * 0.6 + p.battingRating * 0.4), 1)) + (keepers.length >= 2 ? 6 : 0), 0, 100))
        : 0,
      keepers.length ? `${keepers.length} keeper(s)` : "No wicketkeeper (missing role)",
    ],
    [
      "paceBowling",
      "Pace Bowling",
      pacers.length
        ? Math.round(clamp((avg(topN(pacers.map((p) => p.bowlingRating), 3)) + Math.min(8, pacers.length * 2)) * Math.min(1, pacers.length / 2), 0, 100))
        : 0,
      pacers.length ? `${pacers.length} pace option(s)` : "No specialist pacers",
    ],
    [
      "spinBowling",
      "Spin Bowling",
      spinners.length
        ? Math.round(clamp(avg(topN(spinners.map((p) => p.bowlingRating), 2)) + Math.min(8, spinners.length * 3), 0, 100))
        : 0,
      spinners.length ? `${spinners.length} spin option(s)` : "No specialist spinners",
    ],
    [
      "powerplayBowling",
      "Powerplay Bowling",
      pp.length
        ? Math.round(clamp(avg(topN(pp.map((p) => p.bowlingRating), 2)) * Math.min(1, pp.length / 2), 0, 100))
        : 0,
      pp.length ? `${pp.length} new-ball option(s)` : "No powerplay specialists",
    ],
    [
      "deathBowling",
      "Death Bowling",
      empty
        ? 0
        : death.length
        ? Math.round(clamp(avg(topN(death.map((p) => p.bowlingRating), 2)) + (death.length >= 2 ? 6 : 0), 0, 100))
        : pacers.length > 0
        ? Math.round(clamp(avg(topN(pacers.map((p) => p.bowlingRating), 2)) * 0.58, 0, 58))
        : 0,
      `${death.length} death specialist(s)`,
    ],
    [
      "allRounderDepth",
      "All-Rounder Depth",
      ars.length
        ? Math.round(clamp(avg(topN(ars.map((p) => (p.battingRating + p.bowlingRating) / 2), 3)) + Math.min(14, ars.length * 4), 0, 100))
        : 0,
      ars.length ? `${ars.length} all-rounder(s)` : "No all-rounders",
    ],
    ["benchStrength", "Bench Strength", benchScore, `${backupsCount} backup(s)`],
    [
      "overseasBalance",
      "Overseas Balance",
      ovScore,
      empty
        ? "Empty squad"
        : rules.overseasLimitEnabled
        ? `${overseasCount}/${rules.maxOverseasInSquad} overseas`
        : "Limits disabled (no penalty)",
    ],
    ["squadFlexibility", "Squad Flexibility", flexScore, `${multiRole} multi-role player(s)`],
    [
      "squadCompleteness",
      "Squad Completeness",
      completenessScore,
      `${squad.length}/${rules.minSquadSize} min slots • ${roleCoverageCount}/5 core roles`,
    ],
    ["budgetEfficiency", "Budget Efficiency", budgetEff, `${Math.round(utilPct * 100)}% purse used`],
  ];

  return defs.map(([key, label, score, basis]) => ({ key, label, score, basis }));
}

export function evaluateAndRankTeamsAdvanced(params: {
  teams: TeamState[];
  playersById: Map<string, Player>;
  rules: AuctionRules;
  profile: ComparisonProfile;
  provider?: StatsProvider;
}): AdvancedTeamEvaluation[] {
  const { teams, playersById, rules, profile, provider = defaultStatsProvider } = params;
  const weights = normalizeWeightsTo100(profile.weights);
  const formats: StatsFormat[] = ["ipl", "t20", "t20i", "odi", "test"];
  const coreSlots = Math.min(11, Math.max(1, rules.minSquadSize));
  const statsOptions = { dataCutoffYear: rules.dataCutoffYear ?? null };

  const rawEvals = teams.map((team) => {
    // Deduplicate roster IDs to guarantee zero double-counting of any player
    const uniqueRosterIds = Array.from(new Set(team.rosterPlayerIds));
    const squad = uniqueRosterIds
      .map((id) => playersById.get(id))
      .filter((p): p is Player => Boolean(p));
    const { playingXI, backups } = selectOptimalPlayingXI(squad, rules);
    const { recommendedBattingOrder, bowlingCombination, suggestedImpactPlayer } =
      buildRecommendedLineup(playingXI, backups);
    const xiFillFactor = squad.length === 0 ? 0 : Math.min(1, squad.length / coreSlots);

    const dataCoverageSummary = {} as AdvancedTeamEvaluation["dataCoverageSummary"];
    const formatRawScores: Record<StatsFormat, { score: number; coveragePct: number; available: boolean }> = {
      ipl: { score: 0, coveragePct: 0, available: false },
      t20: { score: 0, coveragePct: 0, available: false },
      t20i: { score: 0, coveragePct: 0, available: false },
      odi: { score: 0, coveragePct: 0, available: false },
      test: { score: 0, coveragePct: 0, available: false },
    };

    const contributorAccum = new Map<string, { scoreSum: number; count: number; evidence: string }>();

    for (const fmt of formats) {
      const scored: Array<{ p: Player; s: number; st: PlayerFormatStats }> = [];
      let statusSeen: PlayerFormatStats["verificationStatus"] = "unavailable";
      for (const p of squad) {
        const st = provider.getPlayerFormatStats(p, fmt, statsOptions);
        const s = scorePlayerInFormat(p, st, profile.metrics);
        if (s !== null) {
          scored.push({ p, s, st });
          statusSeen =
            statusSeen === "verified_official" || st.verificationStatus === "verified_official"
              ? "verified_official"
              : st.verificationStatus;
          const cur = contributorAccum.get(p.id) || { scoreSum: 0, count: 0, evidence: "" };
          cur.scoreSum += s * (weights[fmt] > 0 ? weights[fmt] / 25 : 0.25);
          cur.count += 1;
          if (!cur.evidence && st.batting) {
            cur.evidence =
              st.bowling && (p.primaryRole === "Fast Bowler" || p.primaryRole === "Spinner")
                ? `${fmt.toUpperCase()}: ${st.bowling.wickets} wkts @ ${st.bowling.economy ?? "—"} eco (${st.bowling.matches}m)`
                : `${fmt.toUpperCase()}: ${st.batting.runs} runs @ ${st.batting.average} avg, SR ${st.batting.strikeRate} (${st.batting.matches}m)`;
          }
          contributorAccum.set(p.id, cur);
        }
      }

      dataCoverageSummary[fmt] = {
        availableCount: scored.length,
        total: squad.length,
        status: scored.length > 0 ? statusSeen : "unavailable",
      };

      const coveragePct = squad.length > 0 ? Math.round((scored.length / squad.length) * 100) : 0;
      // Denominator uses at least coreSlots so a 1-player superstar team cannot outscore a full XI
      const topSum = topN(scored.map((x) => x.s), coreSlots).reduce((a, b) => a + b, 0);
      const denom = Math.max(Math.min(scored.length, coreSlots), Math.min(coreSlots, squad.length));
      const coreAvg = scored.length > 0 ? (topSum / Math.max(1, denom)) * xiFillFactor : 0;
      // Gentle penalty if fewer than 80% of squad has stats in this format
      const adjusted = scored.length > 0 ? coreAvg * (0.72 + 0.28 * Math.min(1, coveragePct / 80)) : 0;

      formatRawScores[fmt] = {
        score: Math.round(adjusted * 10) / 10,
        coveragePct,
        available: scored.length > 0,
      };
    }

    // Recent Form score — strictly exclude players with missing recency data (never substitute 40)
    const recentScores: number[] = [];
    for (const p of squad) {
      const t20 = provider.getPlayerFormatStats(p, "t20", statsOptions);
      if (t20.other && safeNum(t20.other.recencyScore) !== null) {
        recentScores.push(t20.other.recencyScore);
      } else {
        const test = provider.getPlayerFormatStats(p, "test", statsOptions);
        if (test.other && safeNum(test.other.recencyScore) !== null) {
          recentScores.push(test.other.recencyScore);
        }
      }
    }
    const recentFormScore =
      recentScores.length > 0
        ? Math.round(avg(topN(recentScores, coreSlots)) * xiFillFactor * 10) / 10
        : 0;

    // Overall Quality score (scaled by XI fill factor so incomplete squads cannot dominate)
    const qualityScore =
      squad.length > 0
        ? Math.round(avg(topN(squad.map((p) => p.overallRating), coreSlots)) * xiFillFactor * 10) / 10
        : 0;

    // Departments — exclude budgetEfficiency from balanceScore to eliminate double-counting!
    const departments = evaluateDepartments(team, squad, rules, backups.length);
    const balanceDepartments = departments.filter((d) => d.key !== "budgetEfficiency");
    const balanceScore =
      squad.length === 0 ? 0 : Math.round(avg(balanceDepartments.map((d) => d.score)) * 10) / 10;

    // Budget Efficiency (output per rupee spent relative to fair value, gated by squad fill)
    const valued = squad.map((p) => {
      const price = team.rosterPurchases[p.id] ?? p.basePrice;
      const fairValue = estimateFairPlayerValue(p, rules);
      const valueRatio = fairValue / Math.max(1, price);
      return { p, price, fairValue, valueRatio, overpay: price - fairValue };
    });
    const avgRatio = valued.length > 0 ? avg(valued.map((v) => clamp(v.valueRatio, 0.35, 2.2))) : 0;
    const budgetEffScore =
      squad.length > 0
        ? Math.round(clamp(avgRatio * 68 * (0.25 + 0.75 * xiFillFactor), 5, 98) * 10) / 10
        : 0;

    const rawModeMap: Record<keyof CategoryWeights, { rawScore: number; coveragePct: number; available: boolean }> = {
      ipl: { rawScore: formatRawScores.ipl.score, coveragePct: formatRawScores.ipl.coveragePct, available: formatRawScores.ipl.available },
      t20: { rawScore: formatRawScores.t20.score, coveragePct: formatRawScores.t20.coveragePct, available: formatRawScores.t20.available },
      t20i: { rawScore: formatRawScores.t20i.score, coveragePct: formatRawScores.t20i.coveragePct, available: formatRawScores.t20i.available },
      odi: { rawScore: formatRawScores.odi.score, coveragePct: formatRawScores.odi.coveragePct, available: formatRawScores.odi.available },
      test: { rawScore: formatRawScores.test.score, coveragePct: formatRawScores.test.coveragePct, available: formatRawScores.test.available },
      recent_form: {
        rawScore: recentFormScore,
        coveragePct: squad.length > 0 ? Math.round((recentScores.length / squad.length) * 100) : 0,
        available: recentScores.length > 0,
      },
      overall_quality: { rawScore: qualityScore, coveragePct: squad.length > 0 ? 100 : 0, available: squad.length > 0 },
      squad_balance: { rawScore: balanceScore, coveragePct: squad.length > 0 ? 100 : 0, available: squad.length > 0 },
      budget_efficiency: { rawScore: budgetEffScore, coveragePct: squad.length > 0 ? 100 : 0, available: squad.length > 0 },
    };

    const modeScores: ModeScoreBreakdown[] = (Object.keys(weights) as Array<keyof CategoryWeights>).map((key) => {
      const m = rawModeMap[key];
      const weight = weights[key];
      return {
        key,
        label: MODE_LABELS[key],
        rawScore: m.rawScore,
        weight,
        contribution: Math.round(((m.rawScore * weight) / 100) * 100) / 100,
        coveragePct: m.coveragePct,
        available: m.available,
      };
    });

    const overallScore = Math.round(modeScores.reduce((s, m) => s + m.contribution, 0) * 10) / 10;

    const sortedDeps = [...departments].sort((a, b) => b.score - a.score);
    const strongestDepartment = sortedDeps[0] || null;
    const weakestDepartment = sortedDeps[sortedDeps.length - 1] || null;

    const valuedById = new Map(valued.map((v) => [v.p.id, v]));
    const topContributors: ContributorSummary[] = squad
      .map((p) => {
        const acc = contributorAccum.get(p.id);
        return {
          playerId: p.id,
          playerName: p.fullName,
          primaryRole: p.primaryRole,
          score: acc && acc.count > 0 ? Math.round((acc.scoreSum / acc.count) * 10) / 10 : p.overallRating,
          price: team.rosterPurchases[p.id] ?? p.basePrice,
          evidence: acc?.evidence || `Rating: OVR ${p.overallRating} (${p.battingRating} bat / ${p.bowlingRating} bowl)`,
        };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 4);

    // Best purchase blends quality & value ratio rather than just raw highest contributor
    const bestPurchaseCandidate = [...valued].sort((a, b) => {
      const scoreA = a.p.overallRating + clamp(a.valueRatio, 0.4, 2.0) * 8;
      const scoreB = b.p.overallRating + clamp(b.valueRatio, 0.4, 2.0) * 8;
      return scoreB - scoreA;
    })[0];
    const bestPurchase: ContributorSummary | null = bestPurchaseCandidate
      ? {
          playerId: bestPurchaseCandidate.p.id,
          playerName: bestPurchaseCandidate.p.fullName,
          primaryRole: bestPurchaseCandidate.p.primaryRole,
          score: Math.round((valuedById.get(bestPurchaseCandidate.p.id)?.valueRatio ?? 1) * 100) / 100,
          price: bestPurchaseCandidate.price,
          evidence: `OVR ${bestPurchaseCandidate.p.overallRating} acquired for ${formatINR(bestPurchaseCandidate.price)} (est. fair value ${formatINR(bestPurchaseCandidate.fairValue)})`,
        }
      : null;

    const mostExpensiveRaw = [...valued].sort((a, b) => b.price - a.price)[0] || null;
    const bestValueRaw = [...valued].sort((a, b) => b.valueRatio - a.valueRatio)[0] || null;
    const overpayRaw = [...valued].sort((a, b) => b.overpay - a.overpay)[0] || null;

    const questionablePurchases: QuestionablePurchase[] = valued
      .filter((v) => v.overpay > 0 && v.price > v.fairValue * 1.15)
      .sort((a, b) => b.overpay - a.overpay)
      .slice(0, 3)
      .map((v) => {
        const pctOver = Math.round(((v.price - v.fairValue) / Math.max(1, v.fairValue)) * 100);
        return {
          playerId: v.p.id,
          playerName: v.p.fullName,
          price: v.price,
          fairValue: v.fairValue,
          overpayAmount: v.overpay,
          reason: `Paid ${formatINR(v.price)} (${pctOver}% above est. fair value ${formatINR(v.fairValue)}) for OVR ${v.p.overallRating} ${v.p.primaryRole}.`,
        };
      });

    return {
      teamId: team.id,
      teamCode: team.code,
      teamName: team.name,
      primaryColor: team.primaryColor,
      accentColor: team.accentColor,
      controlMode: team.controlMode,
      overallScore,
      modeScores,
      departments,
      strongestDepartment,
      weakestDepartment,
      topContributors,
      bestPurchase,
      mostExpensive: mostExpensiveRaw
        ? { playerId: mostExpensiveRaw.p.id, playerName: mostExpensiveRaw.p.fullName, price: mostExpensiveRaw.price }
        : null,
      bestValue: bestValueRaw
        ? {
            playerId: bestValueRaw.p.id,
            playerName: bestValueRaw.p.fullName,
            price: bestValueRaw.price,
            fairValue: bestValueRaw.fairValue,
            valueRatio: Math.round(bestValueRaw.valueRatio * 100) / 100,
          }
        : null,
      biggestOverpay:
        overpayRaw && overpayRaw.overpay > 0
          ? {
              playerId: overpayRaw.p.id,
              playerName: overpayRaw.p.fullName,
              price: overpayRaw.price,
              fairValue: overpayRaw.fairValue,
              overpayAmount: overpayRaw.overpay,
            }
          : null,
      questionablePurchases,
      playingXIIds: playingXI.map((p) => p.id),
      recommendedBattingOrder,
      bowlingCombination,
      suggestedImpactPlayer,
      backupIds: backups.map((p) => p.id),
      indianCount: squad.filter((p) => p.isIndian).length,
      overseasCount: squad.filter((p) => !p.isIndian).length,
      squadSize: squad.length,
      spentPurse: team.spentPurse,
      remainingPurse: team.remainingPurse,
      dataCoverageSummary,
    };
  });

  // Deterministic tie-breaking: overallScore -> completeness -> balance -> quality -> purse -> code
  rawEvals.sort((a, b) => {
    if (b.overallScore !== a.overallScore) return b.overallScore - a.overallScore;
    const compA = a.departments.find((d) => d.key === "squadCompleteness")?.score ?? 0;
    const compB = b.departments.find((d) => d.key === "squadCompleteness")?.score ?? 0;
    if (compB !== compA) return compB - compA;
    const balA = a.modeScores.find((m) => m.key === "squad_balance")?.rawScore ?? 0;
    const balB = b.modeScores.find((m) => m.key === "squad_balance")?.rawScore ?? 0;
    if (balB !== balA) return balB - balA;
    const qA = a.modeScores.find((m) => m.key === "overall_quality")?.rawScore ?? 0;
    const qB = b.modeScores.find((m) => m.key === "overall_quality")?.rawScore ?? 0;
    if (qB !== qA) return qB - qA;
    if (b.remainingPurse !== a.remainingPurse) return b.remainingPurse - a.remainingPurse;
    return a.teamCode.localeCompare(b.teamCode);
  });

  let currentRank = 1;
  return rawEvals.map((ev, idx) => {
    if (idx > 0 && ev.overallScore < rawEvals[idx - 1].overallScore) {
      currentRank = idx + 1;
    }
    const isTiedRank =
      (idx > 0 && rawEvals[idx - 1].overallScore === ev.overallScore) ||
      (idx < rawEvals.length - 1 && rawEvals[idx + 1].overallScore === ev.overallScore);
    const rank = currentRank;
    const above = idx > 0 ? rawEvals[idx - 1] : null;
    const below = idx < rawEvals.length - 1 ? rawEvals[idx + 1] : null;
    const activeModes = ev.modeScores.filter((m) => m.weight > 0).sort((a, b) => b.contribution - a.contribution);

    const scoreSummary =
      ev.squadSize === 0
        ? `${ev.teamName} has not purchased any players yet, resulting in a score of ${ev.overallScore}/100.`
        : `${ev.teamName} scored ${ev.overallScore}/100 under "${profile.name}", driven primarily by ${activeModes
            .slice(0, 2)
            .map((m) =>
              m.available
                ? `${m.label} (${m.rawScore}/100 × ${m.weight}% = ${m.contribution} pts)`
                : `${m.label} (N/A — no eligible data)`
            )
            .join(" and ")}.`;

    let rankComparison = "";
    if (isTiedRank) {
      rankComparison = `Tied on ${ev.overallScore}/100; ordered by squad completeness, balance, and remaining purse.`;
    } else if (above && below) {
      rankComparison = `Trails #${idx} ${above.teamCode} by ${(above.overallScore - ev.overallScore).toFixed(1)} pts and leads #${idx + 2} ${below.teamCode} by ${(ev.overallScore - below.overallScore).toFixed(1)} pts.`;
    } else if (!above && below) {
      rankComparison = `Leads #2 ${below.teamCode} by ${(ev.overallScore - below.overallScore).toFixed(1)} pts under this profile.`;
    } else if (above) {
      rankComparison = `Trails #${idx} ${above.teamCode} by ${(above.overallScore - ev.overallScore).toFixed(1)} pts.`;
    }

    const strengthNotes = [...ev.departments]
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map((d) => `${d.label}: ${d.score}/100 (${d.basis})`);

    const weaknessNotes = [...ev.departments]
      .sort((a, b) => a.score - b.score)
      .slice(0, 2)
      .map((d) => `${d.label}: ${d.score}/100 (${d.basis})`);

    const improvementAdvice: string[] = [];
    if (ev.squadSize < rules.minSquadSize) {
      improvementAdvice.push(`Fill ${rules.minSquadSize - ev.squadSize} remaining mandatory squad slot(s) with remaining ${formatINR(ev.remainingPurse)}.`);
    }
    if (ev.weakestDepartment && ev.weakestDepartment.score < 70) {
      improvementAdvice.push(`Target stronger specialists to shore up ${ev.weakestDepartment.label} (${ev.weakestDepartment.score}/100).`);
    }
    if (ev.biggestOverpay) {
      improvementAdvice.push(`Avoid overpaying: ${ev.biggestOverpay.playerName} went for ${formatINR(ev.biggestOverpay.price)} vs est. fair value ${formatINR(ev.biggestOverpay.fairValue)}.`);
    }
    if (improvementAdvice.length === 0) {
      improvementAdvice.push("Well-balanced squad across departments under the active profile.");
    }

    return {
      ...ev,
      rank,
      isTiedRank,
      explanation: {
        scoreSummary,
        rankComparison,
        strengthNotes,
        weaknessNotes,
        improvementAdvice,
      },
    };
  });
}

export function computeCategoryWinners(
  rankings: AdvancedTeamEvaluation[]
): CategoryWinners {
  const withPlayers = rankings.filter((r) => r.squadSize > 0);
  if (withPlayers.length === 0) {
    return {
      bestBatting: null,
      bestBowling: null,
      bestBalanced: null,
      strongestFinishing: null,
      bestBench: null,
      bestValue: null,
      mostExpensive: null,
      biggestBargain: null,
    };
  }
  const dep = (t: AdvancedTeamEvaluation, k: AdvancedDepartmentKey) =>
    t.departments.find((d) => d.key === k)?.score ?? 0;

  const pickTeam = (
    key: string,
    label: string,
    scoreFn: (t: AdvancedTeamEvaluation) => number
  ): CategoryWinnerEntry => {
    const winner = [...withPlayers].sort((a, b) => scoreFn(b) - scoreFn(a) || a.teamCode.localeCompare(b.teamCode))[0];
    return {
      key,
      label,
      teamId: winner.teamId,
      teamCode: winner.teamCode,
      teamName: winner.teamName,
      primaryColor: winner.primaryColor,
      accentColor: winner.accentColor,
      valueLabel: `${Math.round(scoreFn(winner) * 10) / 10}/100`,
    };
  };

  const expWinner = [...withPlayers]
    .filter((t) => t.mostExpensive)
    .sort((a, b) => (b.mostExpensive?.price ?? 0) - (a.mostExpensive?.price ?? 0))[0];

  const bargainWinner = [...withPlayers]
    .filter((t) => t.bestValue)
    .sort((a, b) => (b.bestValue?.valueRatio ?? 0) - (a.bestValue?.valueRatio ?? 0))[0];

  return {
    bestBatting: pickTeam("bestBatting", "Best Batting", (t) => (dep(t, "openingBatting") + dep(t, "middleOrderBatting") + dep(t, "finishing")) / 3),
    bestBowling: pickTeam("bestBowling", "Best Bowling", (t) => (dep(t, "paceBowling") + dep(t, "spinBowling") + dep(t, "deathBowling")) / 3),
    bestBalanced: pickTeam("bestBalanced", "Best Balanced", (t) => t.modeScores.find((m) => m.key === "squad_balance")?.rawScore ?? 0),
    strongestFinishing: pickTeam("strongestFinishing", "Strongest Finishing", (t) => dep(t, "finishing")),
    bestBench: pickTeam("bestBench", "Best Bench Depth", (t) => dep(t, "benchStrength")),
    bestValue: pickTeam("bestValue", "Best Value Team", (t) => t.modeScores.find((m) => m.key === "budget_efficiency")?.rawScore ?? 0),
    mostExpensive: expWinner?.mostExpensive
      ? {
          key: "mostExpensive",
          label: "Most Expensive Buy",
          teamId: expWinner.teamId,
          teamCode: expWinner.teamCode,
          teamName: expWinner.teamName,
          primaryColor: expWinner.primaryColor,
          accentColor: expWinner.accentColor,
          valueLabel: formatINR(expWinner.mostExpensive.price),
          playerName: expWinner.mostExpensive.playerName,
        }
      : null,
    biggestBargain: bargainWinner?.bestValue
      ? {
          key: "biggestBargain",
          label: "Biggest Bargain",
          teamId: bargainWinner.teamId,
          teamCode: bargainWinner.teamCode,
          teamName: bargainWinner.teamName,
          primaryColor: bargainWinner.primaryColor,
          accentColor: bargainWinner.accentColor,
          valueLabel: `${bargainWinner.bestValue.valueRatio}× value (${formatINR(bargainWinner.bestValue.price)})`,
          playerName: bargainWinner.bestValue.playerName,
        }
      : null,
  };
}

export function buildHeadToHead(
  selectedTeams: AdvancedTeamEvaluation[]
): HeadToHeadComparison {
  const categories: HeadToHeadComparison["categories"] = [];

  const addCat = (key: string, label: string, getter: (t: AdvancedTeamEvaluation) => number) => {
    const values: Record<string, number> = {};
    let bestId: string | null = null;
    let bestVal = -Infinity;
    for (const t of selectedTeams) {
      const v = Math.round(getter(t) * 10) / 10;
      values[t.teamId] = v;
      if (v > bestVal) {
        bestVal = v;
        bestId = t.teamId;
      }
    }
    categories.push({ key, label, values, leaderTeamId: bestId });
  };

  const dep = (t: AdvancedTeamEvaluation, k: AdvancedDepartmentKey) =>
    t.departments.find((d) => d.key === k)?.score || 0;
  const mode = (t: AdvancedTeamEvaluation, k: keyof CategoryWeights) =>
    t.modeScores.find((m) => m.key === k)?.rawScore || 0;

  addCat("batting", "Batting Strength", (t) => (dep(t, "openingBatting") + dep(t, "middleOrderBatting") + dep(t, "finishing")) / 3);
  addCat("bowling", "Bowling Strength", (t) => (dep(t, "paceBowling") + dep(t, "spinBowling") + dep(t, "deathBowling")) / 3);
  addCat("allRound", "All-Rounder Depth", (t) => dep(t, "allRounderDepth"));
  addCat("wk", "Wicketkeeping", (t) => dep(t, "wicketkeeping"));
  addCat("depth", "Squad Depth", (t) => dep(t, "benchStrength"));
  addCat("overseas", "Overseas Balance", (t) => dep(t, "overseasBalance"));
  addCat("ipl", "IPL Career", (t) => mode(t, "ipl"));
  addCat("t20", "Overall T20", (t) => mode(t, "t20"));
  addCat("budget", "Budget Efficiency", (t) => mode(t, "budget_efficiency"));

  const leaderCounts: Record<string, number> = {};
  for (const c of categories) {
    if (c.leaderTeamId) leaderCounts[c.leaderTeamId] = (leaderCounts[c.leaderTeamId] || 0) + 1;
  }
  const sorted = [...selectedTeams].sort((a, b) => b.overallScore - a.overallScore);
  const verdict =
    sorted.length >= 2
      ? `${sorted[0].teamName} edges this comparison (${sorted[0].overallScore} vs ${sorted[1].overallScore}), winning ${leaderCounts[sorted[0].teamId] || 0} of ${categories.length} statistical categories.`
      : "Select at least two teams to compare head-to-head.";

  return {
    teamIds: selectedTeams.map((t) => t.teamId),
    categories,
    verdict,
  };
}
