import type {
  AIDifficulty,
  AIPersonality,
  AIStrategyConfig,
  AIValuationBreakdown,
  Player,
  PlayerRole,
} from "../types";

export type SubRole =
  | "opener"
  | "top_order"
  | "middle_order"
  | "finisher"
  | "wk_primary"
  | "wk_backup"
  | "ar_batting"
  | "ar_bowling"
  | "ar_pace"
  | "ar_spin"
  | "new_ball"
  | "powerplay"
  | "middle_overs"
  | "death_bowler"
  | "pace"
  | "left_arm_pace"
  | "spin"
  | "leg_spin"
  | "off_spin"
  | "left_arm_spin";

export type DecisionAction = "BID" | "WAIT" | "PASS" | "STOP";
export type PriorityLevel = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" | "NONE";
export type AuctionPhaseStage = "EARLY" | "MID" | "LATE" | "ENDGAME" | "COMPLETE";
export type BudgetHealth = "HEALTHY" | "BALANCED" | "TIGHT" | "CRITICAL";

export interface PersonalityMeta {
  id: AIPersonality;
  label: string;
  tagline: string;
  defaults: AIStrategyConfig;
}

export const PERSONALITY_PROFILES: Record<AIPersonality, PersonalityMeta> = {
  balanced: {
    id: "balanced",
    label: "Balanced Strategist",
    tagline: "Prioritizes well-rounded squads with disciplined value checks.",
    defaults: {
      personality: "balanced",
      aggressiveness: 52,
      budgetDiscipline: 62,
      starPreference: 50,
      youthPreference: 50,
      overseasPreference: 52,
      riskTolerance: 48,
      roleBalancePriority: 78,
      biddingWarWillingness: 46,
    },
  },
  aggressive: {
    id: "aggressive",
    label: "Aggressive Buyer",
    tagline: "Targets marquee match-winners early and fights hard in bidding wars.",
    defaults: {
      personality: "aggressive",
      aggressiveness: 88,
      budgetDiscipline: 32,
      starPreference: 82,
      youthPreference: 42,
      overseasPreference: 66,
      riskTolerance: 80,
      roleBalancePriority: 52,
      biddingWarWillingness: 86,
    },
  },
  economical: {
    id: "economical",
    label: "Budget Master",
    tagline: "Refuses overpays, hunts bargains, and capitalizes on late-auction depth.",
    defaults: {
      personality: "economical",
      aggressiveness: 28,
      budgetDiscipline: 92,
      starPreference: 34,
      youthPreference: 64,
      overseasPreference: 44,
      riskTolerance: 24,
      roleBalancePriority: 76,
      biddingWarWillingness: 20,
    },
  },
  star_collector: {
    id: "star_collector",
    label: "Star Collector",
    tagline: "Builds around iconic elite superstars and fills depth conservatively.",
    defaults: {
      personality: "star_collector",
      aggressiveness: 76,
      budgetDiscipline: 38,
      starPreference: 95,
      youthPreference: 26,
      overseasPreference: 72,
      riskTolerance: 72,
      roleBalancePriority: 48,
      biddingWarWillingness: 74,
    },
  },
  youth_builder: {
    id: "youth_builder",
    label: "Youth Builder",
    tagline: "Favors high-upside emerging talent, domestic depth, and multi-season value.",
    defaults: {
      personality: "youth_builder",
      aggressiveness: 46,
      budgetDiscipline: 72,
      starPreference: 36,
      youthPreference: 92,
      overseasPreference: 36,
      riskTolerance: 58,
      roleBalancePriority: 74,
      biddingWarWillingness: 44,
    },
  },
  tactical_specialist: {
    id: "tactical_specialist",
    label: "Tactical Specialist",
    tagline: "Optimizes matchups: death bowlers, finishers, L/R combos, and spin variety.",
    defaults: {
      personality: "tactical_specialist",
      aggressiveness: 58,
      budgetDiscipline: 74,
      starPreference: 56,
      youthPreference: 54,
      overseasPreference: 54,
      riskTolerance: 42,
      roleBalancePriority: 95,
      biddingWarWillingness: 52,
    },
  },
  analytics: {
    id: "analytics",
    label: "Analytics Director",
    tagline: "Pure marginal-value optimization, scarcity timing, and zero emotion.",
    defaults: {
      personality: "analytics",
      aggressiveness: 48,
      budgetDiscipline: 84,
      starPreference: 54,
      youthPreference: 62,
      overseasPreference: 48,
      riskTolerance: 34,
      roleBalancePriority: 88,
      biddingWarWillingness: 32,
    },
  },
};

export const SELECTABLE_PERSONALITIES: AIPersonality[] = [
  "balanced",
  "aggressive",
  "economical",
  "star_collector",
  "youth_builder",
  "tactical_specialist",
];

export function resolveAIStrategy(
  personality: AIPersonality,
  custom?: Partial<AIStrategyConfig>,
  roomDifficulty: AIDifficulty = "medium"
): AIStrategyConfig {
  const effectivePersonality = custom?.personality ?? personality;
  const base = PERSONALITY_PROFILES[effectivePersonality]?.defaults ?? PERSONALITY_PROFILES.balanced.defaults;
  return {
    ...base,
    ...custom,
    personality: effectivePersonality,
    difficulty: custom?.difficulty ?? roomDifficulty,
  };
}

export interface SquadBlueprint {
  targetSize: number;
  minSize: number;
  maxSize: number;
  roleTargets: Record<PlayerRole, number>;
  subRoleTargets: Partial<Record<SubRole, number>>;
  maxOverseas: number;
  desiredDomesticCore: number;
  idealLeftHanders: number;
  needsImpactDepth: boolean;
}

export interface SquadAnalysis {
  blueprint: SquadBlueprint;
  currentCount: number;
  slotsToMin: number;
  slotsToTarget: number;
  slotsToMax: number;
  roleCounts: Record<PlayerRole, number>;
  roleDeficits: Record<PlayerRole, number>;
  subRoleCounts: Record<SubRole, number>;
  subRoleDeficits: Partial<Record<SubRole, number>>;
  indianCount: number;
  overseasCount: number;
  overseasSlotsLeft: number;
  leftHandBatters: number;
  rightHandBatters: number;
  battingOptionsCount: number;
  bowlingOptionsCount: number;
  missingRoles: string[];
  topPriorities: string[];
  completionPct: number;
  isComplete: boolean;
  isOverStocked: (role: PlayerRole) => boolean;
}

export interface PlayerEvaluation {
  playerId: string;
  subRoles: SubRole[];
  cricketingAbility: number; // 0..100
  roleSuitability: number; // 0..100
  squadCompatibility: number; // 0..100 (team-specific!)
  combinationBonus: number; // -10..+20
  youthSignal: number; // 0..100 (higher = younger/emerging; neutral 50 if age unknown)
  starSignal: number; // 0..100 (quality/experience based, NEVER rarity!)
  statsReliability: number; // 0.85..1.0 discount when stats are estimated
  addressedRequirement: string;
  priority: PriorityLevel;
  isMultiRole: boolean;
  compatibilityNotes: string[];
}

export interface RoleScarcityMetric {
  role: PlayerRole;
  remainingTotal: number;
  remainingElite: number;
  remainingIndian: number;
  scarcityMultiplier: number; // 0.86..1.35
}

export interface ScarcityReport {
  totalRemaining: number;
  byRole: Record<PlayerRole, RoleScarcityMetric>;
  bySubRole: Partial<Record<SubRole, number>>;
  forPlayer: (player: Player) => {
    multiplier: number;
    qualityAlternatives: number;
    note: string;
  };
}

export interface PursePlan {
  startingPurse: number;
  remainingPurse: number;
  spentPurse: number;
  slotsToMin: number;
  slotsToTarget: number;
  slotsToMax: number;
  mandatoryReserve: number;
  spendablePurse: number;
  avgBudgetPerSlot: number;
  contingencyReserve: number;
  roleAllocations: Record<PlayerRole, number>;
  budgetHealth: BudgetHealth;
  phase: AuctionPhaseStage;
  pursePaceCap: number;
}

export interface RivalNeedSnapshot {
  teamId: string;
  teamCode: string;
  remainingPurse: number;
  slotsLeft: number;
  needsPlayerRole: boolean;
  canAffordBid: boolean;
  desperation: number; // 0..1
}

export interface RivalAnalysis {
  interestedRivalsCount: number;
  aggressiveWarRisk: number; // 0..1
  topThreatTeamCode: string | null;
  activeWarOnLot: boolean;
  snapshots: RivalNeedSnapshot[];
  note: string;
}

export interface ValuationResult {
  breakdown: AIValuationBreakdown;
  maxBid: number;
  reason: string;
}

export interface StructuredAIDecision {
  action: DecisionAction;
  proposedBid: number | null;
  increment: number;
  maxBid: number;
  priority: PriorityLevel;
  addressedRequirement: string;
  remainingPurseAfter: number;
  confidence: number; // 0..100
  explanation: string;
  breakdown: AIValuationBreakdown;
}

export interface SquadOptimizationReport {
  overallScore: number; // 0..100
  complianceOk: boolean;
  complianceIssues: string[];
  roleCoveragePct: number;
  subRoleCoveragePct: number;
  leftRightBalanceOk: boolean;
  bowlingVarietyCount: number;
  overseasCount: number;
  indianCount: number;
  purseEfficiencyNote: string;
  strengths: string[];
  gaps: string[];
  recommendations: string[];
}
