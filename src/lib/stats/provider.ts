import type { Player } from "@/lib/types";
import type {
  BattingMetrics,
  BowlingMetrics,
  FormatSourceMeta,
  OtherMetrics,
  PlayerFormatStats,
  StatsFormat,
  StatsQueryOptions,
  VerificationStatus,
} from "./types";

/**
 * Pluggable statistical data provider abstraction.
 * Allows swapping the local grounded/modeled datasets for Cricsheet ball-by-ball
 * parsers or Supabase tables without rewriting the evaluation engine.
 */
export interface StatsProvider {
  getSourceMetadata(format: StatsFormat): FormatSourceMeta;
  getAllSourceMetadata(): FormatSourceMeta[];
  getPlayerFormatStats(
    player: Player,
    format: StatsFormat,
    options?: StatsQueryOptions
  ): PlayerFormatStats;
}

export const FORMAT_SOURCES: Record<StatsFormat, FormatSourceMeta> = {
  ipl: {
    format: "ipl",
    label: "IPL Career",
    competition: "Indian Premier League",
    sourceUrl: "https://www.iplt20.com/stats",
    providerName: "Auction Arena Local Model (IPLT20 / Cricsheet schema)",
    statisticalPeriod: "2008–2026",
    lastUpdated: "2026-12-28",
    verificationStatus: "modeled_estimate",
    notes:
      "IPL-format metrics are analytically modeled from player ratings and era eligibility. Pre-IPL legends are strictly marked unavailable instead of fabricating IPL numbers.",
  },
  t20: {
    format: "t20",
    label: "Overall T20",
    competition: "Global Franchise & Domestic T20",
    sourceUrl: "https://cricsheet.org",
    providerName: "Auction Arena Local Model (Cricsheet compatible)",
    statisticalPeriod: "2003–2026",
    lastUpdated: "2026-12-28",
    verificationStatus: "modeled_estimate",
    notes:
      "Global T20 metrics incorporate league and format suitability. Pre-T20 era players are explicitly marked unavailable.",
  },
  t20i: {
    format: "t20i",
    label: "T20I Career",
    competition: "Men's T20 Internationals",
    sourceUrl: "https://cricsheet.org",
    providerName: "Auction Arena Local Model (ICC / Cricsheet schema)",
    statisticalPeriod: "2005–2026",
    lastUpdated: "2026-12-28",
    verificationStatus: "modeled_estimate",
    notes:
      "International T20 metrics are normalized with sample-size shrinkage. Uncapped domestic players and pre-T20 greats are marked unavailable.",
  },
  odi: {
    format: "odi",
    label: "ODI Career",
    competition: "One Day Internationals",
    sourceUrl: "https://www.espncricinfo.com/records",
    providerName: "Auction Arena Local Model",
    statisticalPeriod: "1971–2026",
    lastUpdated: "2026-12-28",
    verificationStatus: "modeled_estimate",
    notes:
      "ODI-format indicators reflect international white-ball pedigree; modeled estimates clearly labelled as non-official.",
  },
  test: {
    format: "test",
    label: "Test Career",
    competition: "ICC Test Matches",
    sourceUrl: "https://www.espncricinfo.com/records",
    providerName: "Auction Arena Local Model",
    statisticalPeriod: "1901–2026",
    lastUpdated: "2026-12-28",
    verificationStatus: "modeled_estimate",
    notes:
      "Red-ball Test strength metrics reward classical technique, temperament, and endurance across eras; modeled estimates clearly labelled.",
  },
};

function deterministicHash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 0xffffffff; // 0..1
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function parseStartYear(era: string): number | null {
  if (!era) return null;
  if (era.includes("IPL 2027")) return 2018;
  const m = era.match(/(\d{4})/);
  return m ? Number(m[1]) : null;
}

function parseEndYear(era: string): number {
  if (!era) return 2026;
  if (/Present|IPL 2027/i.test(era)) return 2026;
  const matches = era.match(/(\d{4})/g);
  return matches && matches.length > 0 ? Number(matches[matches.length - 1]) : 2026;
}

/**
 * Checks whether a player realistically has statistics in the requested format.
 * Crucial for honesty: pre-T20 legends (e.g., Don Bradman, Malcolm Marshall, Viv Richards)
 * return `available: false` for IPL, T20, and T20I instead of fabricated T20 figures!
 */
function hasFormatData(
  player: Player,
  format: StatsFormat,
  cutoffYear?: number | null
): boolean {
  const rawEndYear = parseEndYear(player.era);
  const startYear = parseStartYear(player.era) ?? 2020;

  // Strictly prevent players who had not debuted yet from appearing in historical cutoffs
  if (cutoffYear && player.era !== "IPL 2027" && startYear > cutoffYear) {
    return false;
  }

  const endYear = cutoffYear ? Math.min(rawEndYear, cutoffYear) : rawEndYear;

  if (format === "ipl") {
    if (cutoffYear && cutoffYear < 2008) return false;
    if (player.era === "IPL 2027") return true;
    // IPL started in 2008; legends retired before 2008 or without T20 careers mark unavailable
    if (endYear < 2008) return false;
    if (player.statsType === "estimated_rating" && player.t20Stats?.available === false) return false;
    // Classic non-IPL Pakistani legends retired/banned from IPL after 2008
    if (player.country === "Pakistan" && startYear >= 2009) return false;
    if (player.country === "England" && player.fullName === "Alastair Cook") return false;
    return true;
  }

  if (format === "t20" || format === "t20i") {
    if (player.era === "IPL 2027") {
      // Uncapped domestic prospects may not have T20I caps yet
      if (format === "t20i" && /uncapped/i.test(player.careerSummary)) return false;
      return true;
    }
    if (player.t20Stats?.available === false || endYear < 2004) return false;
    if (format === "t20i" && endYear < 2005) return false;
    return true;
  }

  if (format === "odi") {
    if (endYear < 1971) return false;
    if (player.era === "IPL 2027" && /uncapped/i.test(player.careerSummary)) return false;
    return true;
  }

  // Test
  if (player.era === "IPL 2027" && /uncapped/i.test(player.careerSummary)) return false;
  return true;
}

function buildBatting(player: Player, format: StatsFormat, matches: number): BattingMetrics {
  const r = player.battingRating;
  const h = deterministicHash(`${player.id}:${format}:bat`);
  const isPureBowler = player.primaryRole === "Fast Bowler" || player.primaryRole === "Spinner";
  const roleInningsFactor = isPureBowler ? 0.48 : 0.94;
  const innings = Math.max(1, Math.round(matches * roleInningsFactor));
  const isFinisher = player.secondaryRoles.some((s) => /finisher/i.test(s));

  let avgBase = 24;
  let srBase = 128;
  let hundredChance = 0.025;
  let fiftyChance = 0.16;

  if (format === "ipl" || format === "t20" || format === "t20i") {
    avgBase = 12 + (r / 100) * 32;
    srBase = 102 + (r / 100) * 56 + (isFinisher ? 9 : 0);
    hundredChance = r >= 88 ? 0.035 : r >= 80 ? 0.014 : 0.002;
    fiftyChance = r >= 88 ? 0.25 : r >= 78 ? 0.15 : 0.04;
  } else if (format === "odi") {
    avgBase = 14 + (r / 100) * 38;
    srBase = 68 + (r / 100) * 34;
    hundredChance = r >= 90 ? 0.16 : r >= 80 ? 0.08 : 0.01;
    fiftyChance = r >= 85 ? 0.30 : 0.16;
  } else {
    // Test — reward classic pre-T20 batting greats & recognize limited red-ball careers of modern T20 specialists
    const eraBonus = parseEndYear(player.era) < 2008 && player.battingRating >= 88 ? 10 : 0;
    const isModernT20Spec =
      /Suryakumar Yadav|Sunil Narine|Rashid Khan|Glenn Maxwell|Andre Russell|Kieron Pollard|Nicholas Pooran|Heinrich Klaasen|Yuzvendra Chahal|Harshal Patel|Wanindu Hasaranga|Arshdeep Singh/i.test(
        player.fullName
      );
    const t20Penalty = isModernT20Spec ? -18 : 0;
    avgBase = 12 + (r / 100) * 44 + eraBonus + t20Penalty;
    if (player.fullName === "Don Bradman") avgBase = 99.94;
    srBase = 44 + (r / 100) * 20;
    hundredChance = r >= 90 && !isModernT20Spec ? 0.24 : r >= 80 && !isModernT20Spec ? 0.11 : 0.01;
    fiftyChance = r >= 85 && !isModernT20Spec ? 0.30 : 0.12;
  }

  const average = round1(clamp(avgBase + (h - 0.5) * 4, 6, 100));
  const strikeRate = round1(clamp(srBase + (h - 0.5) * 8, 35, 190));
  const runs = Math.max(0, Math.round(innings * average * (isPureBowler ? 0.65 : 0.88)));
  const hundreds = Math.max(0, Math.round(innings * hundredChance));
  const fifties = Math.max(0, Math.round(innings * fiftyChance));
  const boundaryRatio = format === "test" ? 0.52 : 0.62;
  const sixesShare = format === "test" ? 0.04 : format === "odi" ? 0.11 : isFinisher ? 0.24 : 0.18;
  const fours = Math.max(0, Math.round((runs * boundaryRatio * (1 - sixesShare)) / 4));
  const sixes = Math.max(0, Math.round((runs * boundaryRatio * sixesShare) / 6));

  return {
    matches,
    innings,
    runs,
    average,
    strikeRate,
    hundreds,
    fifties,
    fours,
    sixes,
    consistencyIndex: Math.round(clamp(r * 0.88 + (matches > 60 ? 8 : 2), 18, 99)),
    finishingIndex: Math.round(
      clamp(isFinisher ? r * 0.96 + 6 : r * 0.72 + (player.primaryRole === "Wicketkeeper" ? 8 : 0), 15, 99)
    ),
  };
}

function buildBowling(player: Player, format: StatsFormat, matches: number): BowlingMetrics | null {
  const b = player.bowlingRating;
  if (b < 20) return null; // non-bowlers don't receive bogus bowling stats
  const h = deterministicHash(`${player.id}:${format}:bowl`);
  const isBowler = player.primaryRole === "Fast Bowler" || player.primaryRole === "Spinner";
  const isAR = player.primaryRole === "All-Rounder";
  const wpm = isBowler ? (b / 100) * 1.45 : isAR ? (b / 100) * 0.85 : 0.18;
  const formatMult = format === "test" ? 2.4 : format === "odi" ? 1.1 : 1.0;
  const wickets = Math.max(0, Math.round(matches * wpm * formatMult));

  let ecoBase: number | null = null;
  let avgBase: number;
  let srBase: number;
  let dotPct: number | null;

  if (format === "ipl" || format === "t20" || format === "t20i") {
    ecoBase = round1(clamp(10.8 - (b / 100) * 4.2 + (h - 0.5) * 0.5, 5.9, 10.6));
    avgBase = round1(clamp(46 - (b / 100) * 26 + (h - 0.5) * 3, 16, 48));
    srBase = round1(clamp(30 - (b / 100) * 13 + (h - 0.5) * 2, 13, 32));
    dotPct = round1(clamp(28 + (b / 100) * 20, 24, 52));
  } else if (format === "odi") {
    ecoBase = round1(clamp(7.2 - (b / 100) * 2.9 + (h - 0.5) * 0.3, 3.0, 6.8));
    avgBase = round1(clamp(48 - (b / 100) * 27 + (h - 0.5) * 3, 18, 48));
    srBase = round1(clamp(54 - (b / 100) * 25 + (h - 0.5) * 3, 24, 55));
    dotPct = round1(clamp(40 + (b / 100) * 20, 35, 65));
  } else {
    ecoBase = round1(clamp(4.1 - (b / 100) * 1.6, 2.0, 4.2));
    avgBase = round1(clamp(48 - (b / 100) * 28 + (h - 0.5) * 2.5, 16, 50));
    srBase = round1(clamp(82 - (b / 100) * 36 + (h - 0.5) * 4, 34, 90));
    dotPct = null;
  }

  const isPP = player.secondaryRoles.some((s) => /powerplay/i.test(s));
  const isDeath = player.secondaryRoles.some((s) => /death/i.test(s));

  return {
    matches,
    wickets,
    average: wickets > 0 ? avgBase : null,
    economy: ecoBase,
    strikeRate: wickets > 0 ? srBase : null,
    dotBallPct: dotPct,
    powerplayScore: Math.round(clamp(isPP ? b * 0.98 + 5 : b * 0.84, 20, 99)),
    middleOverScore: Math.round(clamp(player.primaryRole === "Spinner" ? b * 0.98 + 4 : b * 0.86, 20, 99)),
    deathOverScore: Math.round(clamp(isDeath ? b * 0.98 + 6 : b * 0.78, 20, 99)),
  };
}

function buildOther(
  player: Player,
  format: StatsFormat,
  matches: number,
  cutoffYear?: number | null
): OtherMetrics {
  const isWK = player.primaryRole === "Wicketkeeper" || player.wicketkeepingRating >= 55;
  const refYear = cutoffYear ?? 2026;
  const rawEndYear = parseEndYear(player.era);
  const endYear = Math.min(rawEndYear, refYear);
  const yearsSinceActive = Math.max(0, refYear - endYear);
  const recencyBase =
    player.era === "IPL 2027"
      ? 72 + (player.overallRating - 72) * 0.9
      : yearsSinceActive <= 2
      ? 68 + (player.overallRating - 72) * 0.85
      : yearsSinceActive <= 8
      ? 52 + (player.overallRating - 72) * 0.6
      : 38; // retired pre-modern players clearly show lower recent-form index

  const experienceBase = clamp(Math.log10(matches + 1) * 44, 15, 99);
  const catches = Math.round(matches * (isWK ? 0.68 : 0.42) * (player.fieldingRating / 85));
  const stumpings = isWK ? Math.round(matches * (format === "test" ? 0.14 : 0.22)) : 0;

  return {
    catches,
    stumpings,
    fieldingScore: player.fieldingRating,
    wicketkeepingScore: isWK ? Math.max(40, player.wicketkeepingRating) : 0,
    experienceScore: Math.round(experienceBase),
    recencyScore: Math.round(clamp(recencyBase, 20, 96)),
    availabilityScore: yearsSinceActive <= 1 ? 95 : yearsSinceActive <= 8 ? 72 : 45,
  };
}

function estimateMatches(
  player: Player,
  format: StatsFormat,
  cutoffYear?: number | null
): number {
  const h = deterministicHash(`${player.id}:${format}:m`);
  const startYear = parseStartYear(player.era) ?? 2019;
  const rawEndYear = parseEndYear(player.era);
  const endYear = cutoffYear ? Math.min(rawEndYear, cutoffYear) : rawEndYear;
  const span = Math.max(1, endYear - startYear + 1);
  const isYouth = /uncapped|u-19|prospect/i.test(player.careerSummary);

  if (isYouth) {
    return format === "ipl" ? Math.round(4 + h * 14) : Math.round(12 + h * 26);
  }

  switch (format) {
    case "ipl":
      return Math.round(clamp(span * (8 + h * 5), 8, 265));
    case "t20":
      return Math.round(clamp(span * (15 + h * 9), 15, 480));
    case "t20i":
      return Math.round(clamp(span * (5 + h * 5), 5, 160));
    case "odi":
      return Math.round(clamp(span * (11 + h * 6), 10, 463));
    case "test": {
      if (
        /Suryakumar Yadav|Sunil Narine|Rashid Khan|Kieron Pollard|Nicholas Pooran|Yuzvendra Chahal|Harshal Patel|Arshdeep Singh/i.test(
          player.fullName
        )
      ) {
        return Math.round(clamp(1 + h * 7, 1, 10));
      }
      return Math.round(clamp(span * (5.5 + h * 3.5), 4, 200));
    }
  }
}

export class LocalModeledStatsProvider implements StatsProvider {
  getSourceMetadata(format: StatsFormat): FormatSourceMeta {
    return FORMAT_SOURCES[format];
  }

  getAllSourceMetadata(): FormatSourceMeta[] {
    return Object.values(FORMAT_SOURCES);
  }

  getPlayerFormatStats(
    player: Player,
    format: StatsFormat,
    options?: StatsQueryOptions
  ): PlayerFormatStats {
    const cutoffYear = options?.dataCutoffYear ?? null;
    const available = hasFormatData(player, format, cutoffYear);
    if (!available) {
      return {
        playerId: player.id,
        format,
        available: false,
        verificationStatus: "unavailable" as VerificationStatus,
        sourceNote: cutoffYear
          ? `No official ${format.toUpperCase()} record for ${player.fullName} (${player.era}) as of ${cutoffYear}. Excluded from scoring.`
          : `No official ${format.toUpperCase()} record for ${player.fullName} (${player.era}). Excluded from ${format.toUpperCase()} scoring instead of fabricating stats.`,
        batting: null,
        bowling: null,
        other: null,
      };
    }

    const matches = estimateMatches(player, format, cutoffYear);
    return {
      playerId: player.id,
      format,
      available: true,
      verificationStatus: "modeled_estimate",
      sourceNote: cutoffYear
        ? `Modeled ${format.toUpperCase()} estimate capped at historical cutoff ${cutoffYear} (${player.era}). Not raw official ball-by-ball totals.`
        : `Modeled ${format.toUpperCase()} estimate derived from player career profile & era (${player.era}). Not raw official ball-by-ball totals.`,
      batting: buildBatting(player, format, matches),
      bowling: buildBowling(player, format, matches),
      other: buildOther(player, format, matches, cutoffYear),
    };
  }
}

export const defaultStatsProvider: StatsProvider = new LocalModeledStatsProvider();
