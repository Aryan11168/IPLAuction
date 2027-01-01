import legendsData from "@/data/legends.json";
import ipl2027Data from "@/data/ipl-2027.json";
import legends170Data from "@/data/pool-legends-170.json";
import current170Data from "@/data/pool-current-170.json";
import normal170Data from "@/data/pool-normal-170.json";
import era2019Data from "@/data/pool-2019-170.json";
import era2022Data from "@/data/pool-2022-170.json";
import {
  CANONICAL_HISTORICAL_PLAYERS,
  HISTORICAL_SEASONS,
  getHistoricalSeasonMeta,
  getSeasonPlayers,
} from "@/data/historical-ipl";
import type { SeasonPlayer } from "@/lib/data/historical-schema";
import { CRORE, LAKH } from "@/lib/format";
import type {
  AuctionRules,
  GameMode,
  HistoricalSeasonMode,
  Player,
} from "@/lib/types";
import { getActivePlayerPool } from "@/lib/auction/rules";

export const LEGENDS_PLAYERS: Player[] = legendsData as Player[];
export const IPL_2027_PLAYERS: Player[] = ipl2027Data as Player[];
export const LEGENDS_170_PLAYERS: Player[] = legends170Data as unknown as Player[];
export const CURRENT_170_PLAYERS: Player[] = current170Data as unknown as Player[];
export const NORMAL_170_PLAYERS: Player[] = normal170Data as unknown as Player[];
export const ERA_2019_170_PLAYERS: Player[] = era2019Data as unknown as Player[];
export const ERA_2022_170_PLAYERS: Player[] = era2022Data as unknown as Player[];

// Build name -> existing verified catalog entry lookup across Legends & IPL 2027
const CATALOG_BY_NAME = new Map<string, Player>();
for (const p of [...LEGENDS_PLAYERS, ...IPL_2027_PLAYERS]) {
  const k = p.fullName.toLowerCase();
  const prev = CATALOG_BY_NAME.get(k);
  if (!prev || (p.imageStatus === "verified" && prev.imageStatus !== "verified")) {
    CATALOG_BY_NAME.set(k, p);
  }
}

const CANONICAL_BY_ID = new Map(
  CANONICAL_HISTORICAL_PLAYERS.map((c) => [c.playerId, c])
);

export function isHistoricalMode(mode: GameMode): mode is HistoricalSeasonMode {
  return mode === "ipl-2022" || mode === "ipl-2023" || mode === "ipl-2024" || mode === "ipl-2025";
}

function deriveHistoricalRatings(
  sp: SeasonPlayer,
  catalogMatch?: Player
): { bat: number; bowl: number; field: number; wk: number; ovr: number } {
  if (catalogMatch) {
    return {
      bat: catalogMatch.battingRating,
      bowl: catalogMatch.bowlingRating,
      field: catalogMatch.fieldingRating,
      wk: catalogMatch.wicketkeepingRating,
      ovr: catalogMatch.overallRating,
    };
  }
  const fee = sp.effectiveHistoricalFee ?? sp.basePrice ?? 0;
  const isCapped = sp.cappedStatus === "Capped";
  const tierBonus =
    fee >= 14 * CRORE
      ? 14
      : fee >= 8 * CRORE
      ? 10
      : fee >= 4 * CRORE
      ? 7
      : fee >= 1.5 * CRORE
      ? 4
      : fee >= 50 * LAKH
      ? 2
      : 0;
  const expBonus =
    sp.priorIplMatches && sp.priorIplMatches >= 60
      ? 4
      : sp.priorIplMatches && sp.priorIplMatches >= 25
      ? 2
      : 0;
  const base = (isCapped ? 71 : 65) + tierBonus + expBonus;
  const ovr = Math.max(62, Math.min(89, base));

  switch (sp.primaryRole) {
    case "Batter":
      return { bat: Math.min(91, ovr + 4), bowl: 20, field: 76, wk: 0, ovr };
    case "Wicketkeeper":
      return { bat: Math.min(90, ovr + 2), bowl: 0, field: 74, wk: Math.min(88, ovr + 3), ovr };
    case "All-Rounder":
      return { bat: Math.min(88, ovr), bowl: Math.min(86, ovr - 2), field: 78, wk: 0, ovr };
    case "Fast Bowler":
      return { bat: 26, bowl: Math.min(91, ovr + 4), field: 74, wk: 0, ovr };
    case "Spinner":
      return { bat: 24, bowl: Math.min(91, ovr + 4), field: 75, wk: 0, ovr };
  }
}

function acquisitionLabel(cat: SeasonPlayer["acquisitionCategory"]): string {
  switch (cat) {
    case "RETAINED":
      return "Retained";
    case "DRAFTED":
      return "Pre-Auction Draft";
    case "AUCTION_PURCHASE":
      return "Auction Purchase";
    case "TRADED":
      return "Traded";
    case "REPLACEMENT_SIGNING":
      return "Replacement Signing";
    case "OTHER_DOCUMENTED_SIGNING":
      return "Other Documented Signing";
    case "UNSOLD":
      return "Unsold";
  }
}

/**
 * Converts normalized complete SeasonPlayer records into isolated Player objects
 * for a given historical IPL season (2022–2025).
 *
 * - playStyle === "draft" ("Complete Historical Season Player Pool"):
 *   includes ALL official squad players (retained, drafted, traded, auction buys,
 *   replacement signings, and documented signings — including bench players).
 * - playStyle === "recreate" ("Recreate Historical Auction"):
 *   includes ONLY auction-eligible players (auction purchases + unsold pool).
 *
 * Strictly separates auction basePrice, auctionPurchasePrice, retainedSalary,
 * and replacementPrice — never invents an auction price for a retained player!
 */
export function buildHistoricalSeasonPlayers(
  seasonId: HistoricalSeasonMode,
  playStyle: "recreate" | "draft" = "draft"
): Player[] {
  const meta = getHistoricalSeasonMeta(seasonId);
  const seasonPlayers = getSeasonPlayers(seasonId, playStyle);

  return seasonPlayers.map((sp) => {
    const canonical = CANONICAL_BY_ID.get(sp.playerId);
    const catalogMatch =
      CATALOG_BY_NAME.get(sp.fullName.toLowerCase()) ||
      (canonical ? CATALOG_BY_NAME.get(canonical.fullName.toLowerCase()) : undefined);
    const ratings = deriveHistoricalRatings(sp, catalogMatch);

    // Base price for auction gameplay: use official auction base price when present,
    // otherwise derive an explicit estimated tier (never overwriting retainedSalary).
    const basePrice =
      sp.basePrice ??
      (ratings.ovr >= 86
        ? 200 * LAKH
        : ratings.ovr >= 80
        ? 100 * LAKH
        : ratings.ovr >= 74
        ? 50 * LAKH
        : 20 * LAKH);

    const hasVerifiedPortrait =
      canonical?.imageStatus === "verified" && Boolean(canonical.playerImage);

    return {
      id: `${seasonId}-${sp.playerId}`,
      fullName: sp.fullName,
      country: sp.country,
      isIndian: sp.isIndian,
      era: `IPL ${meta.year}`,
      primaryRole: sp.primaryRole,
      secondaryRoles: catalogMatch?.secondaryRoles || [],
      battingStyle: sp.battingStyle || "Unverified",
      bowlingStyle: sp.bowlingStyle || "Unverified",
      age: null,
      playerImage: hasVerifiedPortrait ? canonical!.playerImage : null,
      imageAttribution: hasVerifiedPortrait
        ? canonical!.imageAttribution || "Verified local portrait"
        : "Stylized original silhouette avatar (Auction Arena)",
      imageLicence: hasVerifiedPortrait
        ? canonical!.imageLicence || "Verified"
        : "Original / Royalty-Free",
      imageStatus: hasVerifiedPortrait ? "verified" : "missing",
      basePrice,
      basePriceType: sp.basePrice ? "official" : "estimated",
      // STRICT: only actual auction winning bid goes into officialAuctionPrice.
      // Retained/drafted/traded/replacement fees remain clearly separated in careerStats!
      officialAuctionPrice: sp.auctionPurchasePrice,
      currentFranchise: sp.teamCode,
      acquisitionStatus: acquisitionLabel(sp.acquisitionCategory),
      statsType: "estimated_rating",
      careerSummary:
        sp.note ||
        `IPL ${meta.year} (${acquisitionLabel(sp.acquisitionCategory)}).`,
      careerStats: {
        season: meta.year,
        canonicalPlayerId: sp.playerId,
        acquisitionCategory: sp.acquisitionCategory,
        auctionStatus: sp.auctionStatus,
        historicalTeam: sp.teamCode,
        historicalFranchiseName: sp.franchiseName,
        inOfficialSquad: sp.inOfficialSquad,
        playedMatch: sp.playedMatch,
        withdrawn: sp.withdrawn,
        cappedStatus: sp.cappedStatus,
        priorIplMatches: sp.priorIplMatches,
        auctionPurchasePrice: sp.auctionPurchasePrice,
        retainedSalary: sp.retainedSalary,
        replacementPrice: sp.replacementPrice,
        effectiveHistoricalFee: sp.effectiveHistoricalFee,
        previousTeamCode: sp.previousTeamCode,
        cutoffYear: meta.year,
        missingFieldsCount: sp.missingFields.length,
      },
      t20Stats: {
        available: true,
        note: `Historical ${meta.year} snapshot — stats strictly capped at ${meta.year} (no future-season leakage).`,
      },
      battingRating: ratings.bat,
      bowlingRating: ratings.bowl,
      fieldingRating: ratings.field,
      wicketkeepingRating: ratings.wk,
      overallRating: ratings.ovr,
      marquee:
        ratings.ovr >= 85 ||
        (sp.effectiveHistoricalFee ?? 0) >= 12 * CRORE,
      dataSource: sp.sourceUrl,
      lastUpdated: meta.lastVerified,
    };
  });
}

export function getBaseDataset(
  mode: GameMode,
  playStyle: "recreate" | "draft" = "draft"
): Player[] {
  if (mode === "legends") return LEGENDS_170_PLAYERS;
  if (mode === "current") return CURRENT_170_PLAYERS;
  if (mode === "normal") return NORMAL_170_PLAYERS;
  if (mode === "era-2019") return ERA_2019_170_PLAYERS;
  if (mode === "era-2022") return ERA_2022_170_PLAYERS;
  if (isHistoricalMode(mode)) {
    return buildHistoricalSeasonPlayers(mode, playStyle);
  }
  return IPL_2027_PLAYERS;
}

export function getPoolForRules(rules: AuctionRules): Player[] {
  const base = getBaseDataset(rules.mode, rules.historicalPlayStyle || "draft");
  return getActivePlayerPool(base, rules);
}

export function getPlayerMapForRules(rules: AuctionRules): Map<string, Player> {
  const map = new Map<string, Player>();
  for (const p of getPoolForRules(rules)) {
    map.set(p.id, p);
  }
  return map;
}

export function getAllDatasetSources() {
  return [
    {
      mode: "legends" as GameMode,
      title: "Legends Auction Dataset",
      count: LEGENDS_PLAYERS.length,
      lastUpdated: "2026-12-28",
      sources: [
        { name: "ESPNcricinfo Cricketer Records", url: "https://www.espncricinfo.com/cricketers" },
      ],
      notes:
        "200 unique iconic cricketers spanning pre-T20 and modern T20 eras across 14 countries. Pre-T20 historical players carry clearly labelled estimated T20 adaptation ratings and are never presented as official T20 statistics.",
    },
    {
      mode: "ipl-2027" as GameMode,
      title: "TATA IPL 2027 Dataset",
      count: IPL_2027_PLAYERS.length,
      lastUpdated: "2026-12-28",
      sources: [
        { name: "Official IPL 2027 Auction", url: "https://www.iplt20.com/auction/2027" },
        { name: "IPL 2027 Sold Players", url: "https://www.iplt20.com/auction/2027/sold" },
        { name: "IPL 2027 Teams", url: "https://www.iplt20.com/auction/2027/teams" },
        { name: "IPL 2027 Retentions Announcement", url: "https://www.iplt20.com/news/article/tata-ipl-2027-player-retentions-announced" },
      ],
      notes:
        "Includes retained, traded, auction-sold, and notable unsold players from the Nov 18, 2026 retention window and Dec 16, 2026 Goa mini-auction. Historical officialAuctionPrice values are strictly separated from fantasy game base prices.",
    },
    ...HISTORICAL_SEASONS.map((s) => ({
      mode: s.seasonId as GameMode,
      title: s.title,
      count: getSeasonPlayers(s.seasonId, "draft").length,
      lastUpdated: s.lastVerified,
      sources: [{ name: `IPL ${s.year} Complete Squad Archive`, url: s.sourceUrl }],
      notes: s.dataScopeNote,
    })),
  ];
}
