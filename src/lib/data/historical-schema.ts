import type { HistoricalSeasonMode, PlayerRole } from "@/lib/types";

/**
 * Normalized historical IPL data architecture.
 * Keeps a single canonical player identity across seasons while storing
 * franchise membership, acquisition records, squad changes, and stats
 * strictly isolated per IPL season (2022–2025).
 */

export type AcquisitionCategory =
  | "RETAINED"
  | "DRAFTED"
  | "AUCTION_PURCHASE"
  | "TRADED"
  | "REPLACEMENT_SIGNING"
  | "OTHER_DOCUMENTED_SIGNING"
  | "UNSOLD";

export type HistoricalAuctionStatus =
  | "RETAINED_PRE_AUCTION"
  | "DRAFTED_PRE_AUCTION"
  | "TRADED_PRE_AUCTION"
  | "SOLD_AT_AUCTION"
  | "UNSOLD_AT_AUCTION"
  | "SIGNED_AS_REPLACEMENT"
  | "WITHDRAWN"
  | "OTHER_DOCUMENTED";

export interface DataSource {
  id: string;
  name: string;
  url: string;
  scope: string;
  lastVerified: string;
  verificationStatus: "verified_official" | "verified_secondary" | "partial";
}

export interface CanonicalPlayerIdentity {
  playerId: string; // stable canonical slug across all seasons (no duplicates)
  fullName: string;
  country: string;
  isIndian: boolean;
  primaryRole: PlayerRole | null; // null if unverified
  battingStyle: string | null; // null if unverified
  bowlingStyle: string | null; // null if unverified
  playerImage: string | null;
  imageAttribution: string | null;
  imageLicence: string | null;
  imageStatus: "verified" | "missing";
  seasonsAppeared: HistoricalSeasonMode[];
}

export interface SeasonFranchise {
  seasonId: HistoricalSeasonMode;
  teamCode: string;
  teamName: string;
  city: string;
  primaryColor: string;
  accentColor: string;
  sourceId: string;
}

export interface PlayerSeasonStatistics {
  playerId: string;
  seasonId: HistoricalSeasonMode;
  priorIplMatches: number | null; // matches played BEFORE this season's auction
  seasonMatchesPlayed: number | null; // matches played IN this season (null if unverified)
  runs: number | null;
  wickets: number | null;
  status: "verified_official" | "unavailable";
  note: string;
}

export interface HistoricalSquadChange {
  id: string;
  seasonId: HistoricalSeasonMode;
  changeType: "TRADE" | "WITHDRAWAL" | "REPLACEMENT" | "OTHER_SIGNING";
  playerId: string;
  playerName: string;
  teamCode: string;
  fromTeamCode?: string | null;
  toTeamCode?: string | null;
  replacedPlayerName?: string | null;
  reason?: string | null;
  price: number | null; // integer rupees
  date: string | null;
  sourceUrl: string;
}

export interface SeasonPlayer {
  id: string; // `${seasonId}:${playerId}:${teamCode||'pool'}`
  playerId: string; // FK -> CanonicalPlayerIdentity.playerId
  seasonId: HistoricalSeasonMode;
  fullName: string;
  country: string;
  isIndian: boolean;
  primaryRole: PlayerRole;
  roleVerified: boolean;
  battingStyle: string | null;
  bowlingStyle: string | null;
  teamCode: string | null; // null only if UNSOLD
  franchiseName: string | null;
  acquisitionCategory: AcquisitionCategory;
  auctionStatus: HistoricalAuctionStatus;
  inOfficialSquad: boolean; // true for retained/drafted/traded/bought/replacement; false for unsold-only
  playedMatch: boolean | null; // null if match-level appearance wasn't verified from source
  withdrawn: boolean;
  cappedStatus: "Capped" | "Uncapped" | "Associate" | null;
  basePrice: number | null; // integer rupees (auction base price ONLY)
  auctionPurchasePrice: number | null; // integer rupees (auction winning bid ONLY)
  retainedSalary: number | null; // integer rupees (retained/drafted/traded salary ONLY)
  replacementPrice: number | null; // integer rupees (replacement signing price ONLY)
  effectiveHistoricalFee: number | null; // convenience display fee without conflating source columns
  previousTeamCode: string | null;
  priorIplMatches: number | null;
  note: string | null;
  sourceId: string;
  sourceUrl: string;
  missingFields: string[];
}

export interface SeasonVerificationReport {
  seasonId: HistoricalSeasonMode;
  year: number;
  title: string;
  totalUniquePlayers: number;
  totalOfficialSquadPlayers: number;
  countsByCategory: Record<AcquisitionCategory, number>;
  withdrawnCount: number;
  franchiseSquadCounts: Record<string, number>;
  playersWithMissingInfo: number;
  missingFieldBreakdown: Record<string, number>;
  duplicateIdentitiesCount: number;
  verifiedPortraitsCount: number;
  sourceVerificationStatus: "verified_secondary_with_official_refs";
  sources: DataSource[];
  lastVerified: string;
}

export interface HistoricalSeasonBundle {
  seasonId: HistoricalSeasonMode;
  year: number;
  franchises: SeasonFranchise[];
  players: SeasonPlayer[];
  squadChanges: HistoricalSquadChange[];
  sources: DataSource[];
  report: SeasonVerificationReport;
}
