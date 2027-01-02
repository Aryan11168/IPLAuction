import { DEFAULT_RARITY_CONFIG } from "../rarity";
import { CRORE, FRANCHISES, LAKH, formatINR } from "../format";
import type {
  AuctionRules,
  GameMode,
  IncrementTier,
  Player,
  PlayerRole,
  PresentationOrder,
  RuleValidationIssue,
  TeamAssignmentConfig,
  TeamState,
} from "../types";

export function buildDefaultTeamAssignments(
  selectedIds: string[],
  aiDifficulty: AuctionRules["aiDifficulty"] = "medium"
): Record<string, TeamAssignmentConfig> {
  const out: Record<string, TeamAssignmentConfig> = {};
  for (const f of FRANCHISES) {
    if (!selectedIds.includes(f.id)) continue;
    out[f.id] = {
      teamId: f.id,
      controller: "ai",
      maxHumans: 1,
      allowMultipleHumans: false,
      allowAiTakeover: true,
      allowHumanTakeover: false,
      aiPersonality: f.defaultPersonality,
      aiDifficulty,
    };
  }
  return out;
}

export function getSelectedTeamIds(rules: AuctionRules): string[] {
  const validIds = new Set(FRANCHISES.map((f) => f.id));
  if (rules.selectedTeamIds && rules.selectedTeamIds.length >= 2) {
    const filtered = Array.from(new Set(rules.selectedTeamIds.filter((id) => validIds.has(id))));
    if (filtered.length >= 2 && filtered.length <= 10) return filtered;
  }
  const count = Math.max(2, Math.min(10, rules.teamCount ?? 10));
  return FRANCHISES.slice(0, count).map((f) => f.id);
}

export const OFFICIAL_IPL_2027_TIERS: IncrementTier[] = [
  { upTo: 1 * CRORE, step: 5 * LAKH },
  { upTo: 2 * CRORE, step: 10 * LAKH },
  { upTo: 5 * CRORE, step: 20 * LAKH },
  { upTo: null, step: 25 * LAKH },
];

export const OFFICIAL_BASE_PRICE_CATEGORIES: number[] = [
  30 * LAKH,
  40 * LAKH,
  50 * LAKH,
  75 * LAKH,
  1 * CRORE,
  125 * LAKH,
  150 * LAKH,
  2 * CRORE,
];

export const DEFAULT_CUSTOM_INCREMENTS: number[] = [
  25 * LAKH,
  50 * LAKH,
  75 * LAKH,
  1 * CRORE,
];

export interface RulePreset {
  id: string;
  name: string;
  description: string;
  rules: AuctionRules;
}

export function createBaseRules(mode: GameMode = "legends"): AuctionRules {
  return {
    presetId: "default-legends",
    presetName:
      mode === "legends"
        ? "Legends Auction"
        : mode === "current"
        ? "Current Players Pool"
        : mode === "normal"
        ? "Normal (2016+) Pool"
        : mode === "era-2019"
        ? "IPL 2019+ Pool"
        : mode === "era-2022"
        ? "IPL 2022+ Pool"
        : mode === "ipl-2027"
        ? "Official IPL 2027 Rules"
        : `IPL ${mode.slice(4)} Historical Auction`,
    mode,
    historicalPlayStyle:
      mode === "ipl-2022" || mode === "ipl-2023" || mode === "ipl-2024" || mode === "ipl-2025"
        ? "draft"
        : undefined,
    dataCutoffYear:
      mode === "ipl-2022"
        ? 2022
        : mode === "ipl-2023"
        ? 2023
        : mode === "ipl-2024"
        ? 2024
        : mode === "ipl-2025"
        ? 2025
        : undefined,

    startingPurse:
      mode === "ipl-2022"
        ? 90 * CRORE
        : mode === "ipl-2023"
        ? 95 * CRORE
        : mode === "ipl-2024"
        ? 100 * CRORE
        : mode === "ipl-2025"
        ? 120 * CRORE
        : 130 * CRORE,
    allowCustomTeamPurses: false,
    customTeamPurses: {},
    reservePerSlotEnabled: true,
    minReservePerRemainingSlot: 30 * LAKH,
    maxSpendPerPlayer: null,
    allowSpendEntirePurse: false,

    minSquadSize: mode === "ipl-2027" ? 18 : mode === "legends" ? 15 : 3,
    maxSquadSize: mode === "ipl-2027" ? 25 : mode === "legends" ? 15 : 10,
    targetSquadSize: mode === "legends" ? 15 : mode === "ipl-2027" ? 18 : 6,

    overseasLimitEnabled: false,
    maxOverseasInSquad: mode === "ipl-2027" ? 8 : 6,
    maxOverseasInXI: 4,
    overseasFeeCapEnabled: mode === "ipl-2027",
    overseasFeeCapAmount: 18 * CRORE,

    minBasePrice: 30 * LAKH,
    maxBasePrice: 2 * CRORE,
    basePriceCategories: [...OFFICIAL_BASE_PRICE_CATEGORIES],
    autoBasePriceEnabled: true,
    basePriceOverrides: {},
    ratingOverrides: {},

    bidIncrementMode: mode === "ipl-2027" ? "official_ipl_2027" : "custom",
    customIncrements: [...DEFAULT_CUSTOM_INCREMENTS],
    tieredIncrements: [...OFFICIAL_IPL_2027_TIERS],
    countdownSeconds: 10,
    resetSecondsOnBid: 10,
    finalCallEnabled: true,
    finalCallSeconds: 3,
    allowBidsDuringFinalCall: true,
    autoSellAfterFinalCall: true,
    repsPerTeam: 3,
    unsoldRoundEnabled: true,
    acceleratedRoundEnabled: true,

    presentationOrder: "random",
    soundEnabled: true,
    crowdAmbienceEnabled: true,
    voiceEnabled: true,
    commentaryEnabled: true,
    allowHostPause: true,
    allowHostUndo: true,
    allowSharedTeamControl: false,
    enforceSquadBalance: true,

    teamCount: 10,
    selectedTeamIds: FRANCHISES.map((f) => f.id),
    teamAssignments: {},
    allowMultipleHumansPerTeam: false,
    humanTeamCount: 1,
    aiDifficulty: "medium",
    includedPlayerIds: null,
    excludedPlayerIds: [],
    customPlayers: [],

    autoPauseOnDisconnect: true,
    disconnectGraceSeconds: 8,
    reconnectWindowSeconds: 20,
    continueWhileDisconnected: false,
    allowTempAiTakeover: true,
    autoAiAfterTimeout: false,
    rarityConfig: JSON.parse(JSON.stringify(DEFAULT_RARITY_CONFIG)),
  };
}

export const BUILTIN_PRESETS: RulePreset[] = [
  {
    id: "legends-classic",
    name: "Legends Auction",
    description: "200 all-time greats, 15-player squad, ₹130 Cr purse, custom +25L/+50L/+75L/+1Cr increments.",
    rules: {
      ...createBaseRules("legends"),
      presetId: "legends-classic",
      presetName: "Legends Auction",
      minSquadSize: 15,
      maxSquadSize: 15,
      targetSquadSize: 15,
      maxOverseasInSquad: 6,
      maxOverseasInXI: 4,
      overseasFeeCapEnabled: false,
      bidIncrementMode: "custom",
      countdownSeconds: 15,
      resetSecondsOnBid: 15,
    },
  },
  {
    id: "official-ipl-2027",
    name: "Official IPL 2027 Rules",
    description: "₹130 Cr purse, 18–25 squad, max 8 overseas (4 in XI), ₹30L–₹2Cr base, tiered IPL increments.",
    rules: {
      ...createBaseRules("ipl-2027"),
      presetId: "official-ipl-2027",
      presetName: "Official IPL 2027 Rules",
      startingPurse: 130 * CRORE,
      minSquadSize: 18,
      maxSquadSize: 25,
      targetSquadSize: 18,
      maxOverseasInSquad: 8,
      maxOverseasInXI: 4,
      overseasFeeCapEnabled: true,
      overseasFeeCapAmount: 18 * CRORE,
      minBasePrice: 30 * LAKH,
      maxBasePrice: 2 * CRORE,
      bidIncrementMode: "official_ipl_2027",
      countdownSeconds: 15,
      resetSecondsOnBid: 15,
    },
  },
  {
    id: "mini-auction",
    name: "Mini Auction",
    description: "Fast 11-player shootout with ₹80 Cr purse and 10-second rapid-fire clock.",
    rules: {
      ...createBaseRules("ipl-2027"),
      presetId: "mini-auction",
      presetName: "Mini Auction",
      startingPurse: 80 * CRORE,
      minSquadSize: 11,
      maxSquadSize: 11,
      targetSquadSize: 11,
      maxOverseasInSquad: 4,
      maxOverseasInXI: 4,
      overseasFeeCapEnabled: false,
      bidIncrementMode: "custom",
      countdownSeconds: 10,
      resetSecondsOnBid: 10,
    },
  },
  {
    id: "budget-challenge",
    name: "Budget Challenge",
    description: "Tight ₹60 Cr purse, max ₹10 Cr spend per player, build smart value squads of 15.",
    rules: {
      ...createBaseRules("legends"),
      presetId: "budget-challenge",
      presetName: "Budget Challenge",
      startingPurse: 60 * CRORE,
      minSquadSize: 11,
      maxSquadSize: 15,
      targetSquadSize: 15,
      maxSpendPerPlayer: 10 * CRORE,
      minBasePrice: 20 * LAKH,
      maxBasePrice: 150 * LAKH,
      maxOverseasInSquad: 5,
      maxOverseasInXI: 4,
      bidIncrementMode: "custom",
      customIncrements: [10 * LAKH, 25 * LAKH, 50 * LAKH, 1 * CRORE],
      countdownSeconds: 15,
      resetSecondsOnBid: 12,
    },
  },
  {
    id: "unlimited-overseas",
    name: "Unlimited Overseas",
    description: "No overseas limits — draft a pure global dream XI with ₹150 Cr purses.",
    rules: {
      ...createBaseRules("legends"),
      presetId: "unlimited-overseas",
      presetName: "Unlimited Overseas",
      startingPurse: 150 * CRORE,
      minSquadSize: 11,
      maxSquadSize: 15,
      targetSquadSize: 15,
      overseasLimitEnabled: false,
      overseasFeeCapEnabled: false,
      bidIncrementMode: "custom",
      countdownSeconds: 15,
      resetSecondsOnBid: 15,
    },
  },
  {
    id: "custom-friends",
    name: "Custom Friends Auction",
    description: "₹100 Cr purse, 15 players, 5 overseas (3 in XI), ₹20L–₹1.5 Cr base prices.",
    rules: {
      ...createBaseRules("legends"),
      presetId: "custom-friends",
      presetName: "Custom Friends Auction",
      startingPurse: 100 * CRORE,
      minSquadSize: 15,
      maxSquadSize: 15,
      targetSquadSize: 15,
      maxOverseasInSquad: 5,
      maxOverseasInXI: 3,
      minBasePrice: 20 * LAKH,
      maxBasePrice: 150 * LAKH,
      minReservePerRemainingSlot: 20 * LAKH,
      overseasFeeCapEnabled: false,
      bidIncrementMode: "custom",
      countdownSeconds: 15,
      resetSecondsOnBid: 15,
    },
  },
  {
    id: "ipl-2022-mega",
    name: "IPL 2022 Mega Auction",
    description: "Bengaluru • Feb 2022 • ₹90 Cr purse, no RTM, 10 franchises incl. LSG & GT.",
    rules: {
      ...createBaseRules("ipl-2022"),
      presetId: "ipl-2022-mega",
      presetName: "IPL 2022 Mega Auction",
      startingPurse: 90 * CRORE,
      minSquadSize: 4,
      maxSquadSize: 12,
      targetSquadSize: 6,
      maxOverseasInSquad: 8,
      maxOverseasInXI: 4,
      overseasFeeCapEnabled: false,
      bidIncrementMode: "official_ipl_2027",
      countdownSeconds: 12,
      resetSecondsOnBid: 10,
      historicalPlayStyle: "draft",
      dataCutoffYear: 2022,
    },
  },
  {
    id: "ipl-2023-mini",
    name: "IPL 2023 Mini Auction",
    description: "Kochi • Dec 2022 • ₹95 Cr cap, Curran/Green/Stokes record shootout.",
    rules: {
      ...createBaseRules("ipl-2023"),
      presetId: "ipl-2023-mini",
      presetName: "IPL 2023 Mini Auction",
      startingPurse: 95 * CRORE,
      teamCount: 4,
      selectedTeamIds: ["pbks", "mi", "csk", "srh"],
      minSquadSize: 2,
      maxSquadSize: 8,
      targetSquadSize: 4,
      maxOverseasInSquad: 8,
      maxOverseasInXI: 4,
      overseasFeeCapEnabled: false,
      bidIncrementMode: "official_ipl_2027",
      countdownSeconds: 10,
      resetSecondsOnBid: 10,
      historicalPlayStyle: "recreate",
      dataCutoffYear: 2023,
    },
  },
  {
    id: "ipl-2024-mini",
    name: "IPL 2024 Mini Auction",
    description: "Dubai • Dec 2023 • ₹100 Cr cap, first overseas auction, Starc ₹24.75 Cr.",
    rules: {
      ...createBaseRules("ipl-2024"),
      presetId: "ipl-2024-mini",
      presetName: "IPL 2024 Mini Auction",
      startingPurse: 100 * CRORE,
      teamCount: 4,
      selectedTeamIds: ["kkr", "srh", "csk", "pbks"],
      minSquadSize: 2,
      maxSquadSize: 8,
      targetSquadSize: 4,
      maxOverseasInSquad: 8,
      maxOverseasInXI: 4,
      overseasFeeCapEnabled: false,
      bidIncrementMode: "official_ipl_2027",
      countdownSeconds: 10,
      resetSecondsOnBid: 10,
      historicalPlayStyle: "recreate",
      dataCutoffYear: 2024,
    },
  },
  {
    id: "ipl-2025-mega",
    name: "IPL 2025 Mega Auction",
    description: "Jeddah • Nov 2024 • ₹120 Cr purse, modified RTM, Pant ₹27 Cr record.",
    rules: {
      ...createBaseRules("ipl-2025"),
      presetId: "ipl-2025-mega",
      presetName: "IPL 2025 Mega Auction",
      startingPurse: 120 * CRORE,
      minSquadSize: 4,
      maxSquadSize: 12,
      targetSquadSize: 6,
      maxOverseasInSquad: 8,
      maxOverseasInXI: 4,
      overseasFeeCapEnabled: false,
      bidIncrementMode: "official_ipl_2027",
      countdownSeconds: 12,
      resetSecondsOnBid: 10,
      historicalPlayStyle: "draft",
      dataCutoffYear: 2025,
    },
  },
];

export function getPresetById(id: string): RulePreset {
  return BUILTIN_PRESETS.find((p) => p.id === id) || BUILTIN_PRESETS[0];
}

export function getTierIncrement(currentBid: number, tiers: IncrementTier[]): number {
  const sorted = [...tiers].sort((a, b) => {
    if (a.upTo === null) return 1;
    if (b.upTo === null) return -1;
    return a.upTo - b.upTo;
  });
  for (const tier of sorted) {
    if (tier.upTo === null || currentBid < tier.upTo) {
      return Math.max(LAKH, Math.round(tier.step));
    }
  }
  return 25 * LAKH;
}

export function getAvailableIncrementSteps(currentBid: number, rules: AuctionRules): number[] {
  if (rules.bidIncrementMode === "official_ipl_2027") {
    const step = getTierIncrement(currentBid, rules.tieredIncrements);
    return [step];
  }
  return rules.customIncrements.length > 0
    ? rules.customIncrements
    : DEFAULT_CUSTOM_INCREMENTS;
}

export function getEffectiveBasePrice(player: Player, rules: AuctionRules): number {
  const override = rules.basePriceOverrides[player.id];
  if (typeof override === "number" && override > 0) {
    return Math.round(override);
  }
  if (!rules.autoBasePriceEnabled) {
    return Math.max(rules.minBasePrice, Math.min(rules.maxBasePrice, player.basePrice));
  }
  return Math.max(rules.minBasePrice, Math.min(rules.maxBasePrice, player.basePrice));
}

export function getEffectivePlayer(player: Player, rules: AuctionRules): Player {
  const ratingOverride = rules.ratingOverrides[player.id];
  const basePrice = getEffectiveBasePrice(player, rules);
  if (!ratingOverride) {
    return { ...player, basePrice };
  }
  return {
    ...player,
    ...ratingOverride,
    basePrice,
  };
}

export function getActivePlayerPool(basePlayers: Player[], rules: AuctionRules): Player[] {
  const excluded = new Set(rules.excludedPlayerIds);
  const included = rules.includedPlayerIds ? new Set(rules.includedPlayerIds) : null;
  const combined = [...basePlayers, ...rules.customPlayers];

  return combined
    .filter((p) => !excluded.has(p.id))
    .filter((p) => (included ? included.has(p.id) || rules.customPlayers.some((c) => c.id === p.id) : true))
    .map((p) => getEffectivePlayer(p, rules));
}

export function validateAuctionRules(rules: AuctionRules, poolSize: number, teamCount?: number): RuleValidationIssue[] {
  const issues: RuleValidationIssue[] = [];
  const selectedIds = getSelectedTeamIds(rules);
  const effectiveTeamCount = teamCount ?? rules.teamCount ?? selectedIds.length;

  if (effectiveTeamCount < 2 || effectiveTeamCount > 10) {
    issues.push({
      field: "teamCount",
      severity: "error",
      message: `Number of participating teams (${effectiveTeamCount}) must be between 2 and 10.`,
      suggestion: "Choose between 2 and 10 participating franchises.",
    });
  }
  if (rules.selectedTeamIds && rules.selectedTeamIds.length !== effectiveTeamCount) {
    issues.push({
      field: "selectedTeamIds",
      severity: "error",
      message: `Selected franchise count (${rules.selectedTeamIds.length}) must match participating team count (${effectiveTeamCount}).`,
      suggestion: `Select exactly ${effectiveTeamCount} franchises in Team Assignment.`,
    });
  }

  if (rules.minSquadSize < 1 || rules.maxSquadSize < 1) {
    issues.push({
      field: "squadSize",
      severity: "error",
      message: "Squad sizes must be at least 1 player.",
      suggestion: "Set minimum squad size to 11 or 15.",
    });
  }

  if (rules.minSquadSize > rules.maxSquadSize) {
    issues.push({
      field: "minSquadSize",
      severity: "error",
      message: `Minimum squad size (${rules.minSquadSize}) cannot exceed maximum squad size (${rules.maxSquadSize}).`,
      suggestion: `Lower minimum to ≤ ${rules.maxSquadSize} or raise maximum to ≥ ${rules.minSquadSize}.`,
    });
  }

  if (rules.targetSquadSize < rules.minSquadSize || rules.targetSquadSize > rules.maxSquadSize) {
    issues.push({
      field: "targetSquadSize",
      severity: "warning",
      message: `Target squad size (${rules.targetSquadSize}) is outside [${rules.minSquadSize}, ${rules.maxSquadSize}].`,
      suggestion: `Set target between ${rules.minSquadSize} and ${rules.maxSquadSize}.`,
    });
  }

  if (rules.overseasLimitEnabled) {
    if (rules.maxOverseasInSquad > rules.maxSquadSize) {
      issues.push({
        field: "maxOverseasInSquad",
        severity: "error",
        message: `Maximum overseas players (${rules.maxOverseasInSquad}) cannot exceed maximum squad size (${rules.maxSquadSize}).`,
        suggestion: `Set overseas squad limit to ≤ ${rules.maxSquadSize}.`,
      });
    }
    if (rules.maxOverseasInXI > rules.maxOverseasInSquad) {
      issues.push({
        field: "maxOverseasInXI",
        severity: "error",
        message: `Playing XI overseas limit (${rules.maxOverseasInXI}) cannot exceed squad overseas limit (${rules.maxOverseasInSquad}).`,
        suggestion: `Lower Playing XI limit to ≤ ${rules.maxOverseasInSquad}.`,
      });
    }
    if (rules.maxOverseasInXI > 11) {
      issues.push({
        field: "maxOverseasInXI",
        severity: "error",
        message: "Playing XI overseas limit cannot exceed 11 players.",
        suggestion: "Use 4 (official IPL) or any number from 0 to 11.",
      });
    }
  }

  if (rules.minBasePrice > rules.maxBasePrice) {
    issues.push({
      field: "minBasePrice",
      severity: "error",
      message: `Minimum base price (${formatINR(rules.minBasePrice)}) cannot exceed maximum base price (${formatINR(rules.maxBasePrice)}).`,
      suggestion: `Lower minimum base price to ≤ ${formatINR(rules.maxBasePrice)}.`,
    });
  }

  const requiredPlayers = rules.minSquadSize * effectiveTeamCount;
  if (poolSize < requiredPlayers) {
    const maxAchievable = Math.floor(poolSize / Math.max(1, effectiveTeamCount));
    issues.push({
      field: "playerPool",
      severity: "error",
      message: `Player pool (${poolSize}) is too small for ${effectiveTeamCount} teams × ${rules.minSquadSize} minimum players (${requiredPlayers} needed).`,
      suggestion: `Reduce minimum squad size to ≤ ${Math.max(1, maxAchievable)} or re-include excluded players.`,
    });
  }

  const minBudgetNeeded = rules.minSquadSize * rules.minBasePrice;
  if (rules.startingPurse < minBudgetNeeded) {
    issues.push({
      field: "startingPurse",
      severity: "error",
      message: `Starting purse (${formatINR(rules.startingPurse)}) cannot afford ${rules.minSquadSize} players at minimum base price (${formatINR(rules.minBasePrice)} each = ${formatINR(minBudgetNeeded)}).`,
      suggestion: `Raise starting purse to at least ${formatINR(minBudgetNeeded)} or lower minimum base price.`,
    });
  }

  if (rules.maxSpendPerPlayer !== null && rules.maxSpendPerPlayer < rules.maxBasePrice) {
    issues.push({
      field: "maxSpendPerPlayer",
      severity: "warning",
      message: `Max spend per player (${formatINR(rules.maxSpendPerPlayer)}) is lower than maximum base price (${formatINR(rules.maxBasePrice)}). High-tier players may be unbiddable.`,
      suggestion: `Raise max spend per player to ≥ ${formatINR(rules.maxBasePrice)} or remove cap.`,
    });
  }

  if (rules.countdownSeconds < 5 || rules.countdownSeconds > 120) {
    issues.push({
      field: "countdownSeconds",
      severity: "error",
      message: "Countdown duration must be between 5 and 120 seconds.",
      suggestion: "Choose 10s, 15s, 20s, or 30s.",
    });
  }

  if (rules.bidIncrementMode === "custom" && rules.customIncrements.length === 0) {
    issues.push({
      field: "customIncrements",
      severity: "error",
      message: "Custom bidding mode requires at least one increment value.",
      suggestion: "Use +₹25L, +₹50L, +₹75L, +₹1Cr.",
    });
  }

  return issues;
}

export function getTeamOverseasCount(team: TeamState, playersById: Map<string, Player>): number {
  let count = 0;
  for (const pid of team.rosterPlayerIds) {
    const p = playersById.get(pid);
    if (p && !p.isIndian) count++;
  }
  return count;
}

export function getTeamRoleCounts(
  team: TeamState,
  playersById: Map<string, Player>
): Record<PlayerRole, number> {
  const counts: Record<PlayerRole, number> = {
    Batter: 0,
    Wicketkeeper: 0,
    "All-Rounder": 0,
    "Fast Bowler": 0,
    Spinner: 0,
  };
  for (const pid of team.rosterPlayerIds) {
    const p = playersById.get(pid);
    if (p) counts[p.primaryRole]++;
  }
  return counts;
}

export function getTeamReservedAmount(team: TeamState, rules: AuctionRules): number {
  if (!rules.reservePerSlotEnabled || rules.allowSpendEntirePurse) return 0;
  const currentCount = team.rosterPlayerIds.length;
  // Remaining slots needed AFTER winning the current player
  const minRemainingAfterThis = Math.max(0, rules.minSquadSize - (currentCount + 1));
  return minRemainingAfterThis * Math.max(0, rules.minReservePerRemainingSlot);
}

export function getTeamMaxAllowedBid(
  team: TeamState,
  rules: AuctionRules
): number {
  const reserved = getTeamReservedAmount(team, rules);
  let maxAllowed = Math.max(0, team.remainingPurse - reserved);
  if (rules.maxSpendPerPlayer !== null && rules.maxSpendPerPlayer > 0) {
    maxAllowed = Math.min(maxAllowed, rules.maxSpendPerPlayer);
  }
  return maxAllowed;
}

export interface EligibilityCheck {
  eligible: boolean;
  reason?: string;
}

export function canTeamBidOnPlayer(
  team: TeamState,
  player: Player,
  bidAmount: number,
  leadingTeamId: string | null,
  passedTeamIds: string[],
  rules: AuctionRules,
  playersById: Map<string, Player>
): EligibilityCheck {
  if (team.controlMode === "open") {
    return { eligible: false, reason: "Open team has no active controller yet." };
  }
  if (leadingTeamId === team.id) {
    return { eligible: false, reason: "You are already the highest bidder." };
  }
  if (passedTeamIds.includes(team.id)) {
    return { eligible: false, reason: "Your team has passed on this player." };
  }
  if (team.rosterPlayerIds.length >= rules.maxSquadSize) {
    return { eligible: false, reason: `Squad limit (${rules.maxSquadSize}) reached.` };
  }
  if (rules.overseasLimitEnabled && !player.isIndian) {
    const currentOverseas = getTeamOverseasCount(team, playersById);
    if (currentOverseas >= rules.maxOverseasInSquad) {
      return {
        eligible: false,
        reason: `Overseas squad limit (${rules.maxOverseasInSquad}) reached.`,
      };
    }
  }
  if (bidAmount > team.remainingPurse) {
    return {
      eligible: false,
      reason: `Insufficient purse (${formatINR(team.remainingPurse)} remaining).`,
    };
  }
  const maxAllowed = getTeamMaxAllowedBid(team, rules);
  if (bidAmount > maxAllowed) {
    if (rules.maxSpendPerPlayer !== null && bidAmount > rules.maxSpendPerPlayer) {
      return {
        eligible: false,
        reason: `Exceeds max spend per player (${formatINR(rules.maxSpendPerPlayer)}).`,
      };
    }
    const reserved = getTeamReservedAmount(team, rules);
    return {
      eligible: false,
      reason: `Must reserve ${formatINR(reserved)} for remaining minimum squad slots.`,
    };
  }
  return { eligible: true };
}

export function shuffleWithSeed<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function balancedRandomShuffle(players: Player[]): Player[] {
  const buckets = new Map<PlayerRole, Player[]>();
  for (const p of shuffleWithSeed(players)) {
    const list = buckets.get(p.primaryRole) || [];
    list.push(p);
    buckets.set(p.primaryRole, list);
  }

  const result: Player[] = [];
  let prev1: PlayerRole | null = null;
  let prev2: PlayerRole | null = null;

  while (result.length < players.length) {
    const availableRoles = Array.from(buckets.entries()).filter(([, list]) => list.length > 0);
    if (availableRoles.length === 0) break;

    // Prefer roles not seen in the last 2 picks, then not equal to the previous pick
    let candidates = availableRoles.filter(([role]) => role !== prev1 && role !== prev2);
    if (candidates.length === 0) {
      candidates = availableRoles.filter(([role]) => role !== prev1);
    }
    if (candidates.length === 0) {
      candidates = availableRoles;
    }

    // Weighted random pick by remaining count so rare roles stay spread across the full auction
    const totalWeight = candidates.reduce((sum, [, list]) => sum + list.length, 0);
    let r = Math.random() * totalWeight;
    let chosenEntry = candidates[candidates.length - 1];
    for (const entry of candidates) {
      r -= entry[1].length;
      if (r <= 0) {
        chosenEntry = entry;
        break;
      }
    }

    const picked = chosenEntry[1].pop()!;
    result.push(picked);
    prev2 = prev1;
    prev1 = picked.primaryRole;
  }

  return result;
}

export function buildAuctionQueue(
  players: Player[],
  order: PresentationOrder
): string[] {
  const roleOrder: PlayerRole[] = [
    "Batter",
    "Wicketkeeper",
    "All-Rounder",
    "Fast Bowler",
    "Spinner",
  ];

  if (order === "random") {
    return balancedRandomShuffle(players).map((p) => p.id);
  }

  if (order === "grouped_by_role") {
    const result: string[] = [];
    for (const role of roleOrder) {
      const group = players.filter((p) => p.primaryRole === role);
      result.push(...shuffleWithSeed(group).map((p) => p.id));
    }
    return result;
  }

  // marquee_first: marquees mixed first, then rest mixed cleanly across roles (no role blocks)
  const marquees = balancedRandomShuffle(
    players.filter((p) => p.marquee || p.overallRating >= 91)
  );
  const marqueeIds = new Set(marquees.map((p) => p.id));
  const rest = balancedRandomShuffle(players.filter((p) => !marqueeIds.has(p.id)));
  return [...marquees, ...rest].map((p) => p.id);
}
