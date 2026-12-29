export type StatsFormat = "ipl" | "t20" | "t20i" | "odi" | "test";

export type EvaluationModeKey =
  | "ipl"
  | "t20"
  | "t20i"
  | "odi"
  | "test"
  | "recent_form"
  | "overall_quality"
  | "squad_balance"
  | "budget_efficiency"
  | "custom";

export type VerificationStatus =
  | "verified_official"
  | "modeled_estimate"
  | "unavailable";

export interface FormatSourceMeta {
  format: StatsFormat;
  label: string;
  competition: string;
  sourceUrl: string;
  providerName: string;
  statisticalPeriod: string;
  lastUpdated: string;
  verificationStatus: VerificationStatus;
  notes: string;
}

export interface BattingMetrics {
  matches: number;
  innings: number;
  runs: number;
  average: number;
  strikeRate: number;
  hundreds: number;
  fifties: number;
  fours: number;
  sixes: number;
  consistencyIndex: number; // 0..100 normalized
  finishingIndex: number; // 0..100 normalized
}

export interface BowlingMetrics {
  matches: number;
  wickets: number;
  average: number | null;
  economy: number | null;
  strikeRate: number | null;
  dotBallPct: number | null;
  powerplayScore: number; // 0..100
  middleOverScore: number; // 0..100
  deathOverScore: number; // 0..100
}

export interface OtherMetrics {
  catches: number;
  stumpings: number;
  fieldingScore: number; // 0..100
  wicketkeepingScore: number; // 0..100
  experienceScore: number; // 0..100
  recencyScore: number; // 0..100
  availabilityScore: number; // 0..100
}

export interface PlayerFormatStats {
  playerId: string;
  format: StatsFormat;
  available: boolean;
  verificationStatus: VerificationStatus;
  sourceNote: string;
  batting: BattingMetrics | null;
  bowling: BowlingMetrics | null;
  other: OtherMetrics | null;
}

export interface SelectedMetrics {
  // Batting
  runs: boolean;
  battingAverage: boolean;
  strikeRate: boolean;
  centuries: boolean;
  fifties: boolean;
  boundaries: boolean;
  sixes: boolean;
  consistency: boolean;
  finishing: boolean;
  // Bowling
  wickets: boolean;
  bowlingAverage: boolean;
  economy: boolean;
  bowlingStrikeRate: boolean;
  dotBallPct: boolean;
  powerplay: boolean;
  middleOvers: boolean;
  deathOvers: boolean;
  // Other
  wicketkeeping: boolean;
  catches: boolean;
  stumpings: boolean;
  fielding: boolean;
  allRound: boolean;
  recentForm: boolean;
  experience: boolean;
}

export interface CategoryWeights {
  ipl: number;
  t20: number;
  t20i: number;
  odi: number;
  test: number;
  recent_form: number;
  overall_quality: number;
  squad_balance: number;
  budget_efficiency: number;
}

export interface ComparisonProfile {
  id: string;
  name: string;
  description: string;
  selectedModes: EvaluationModeKey[];
  weights: CategoryWeights; // must sum to 100
  metrics: SelectedMetrics;
  isHypothetical?: boolean;
  isCustom?: boolean;
}

export interface StatsQueryOptions {
  dataCutoffYear?: number | null;
}

export type AdvancedDepartmentKey =
  | "openingBatting"
  | "middleOrderBatting"
  | "finishing"
  | "wicketkeeping"
  | "paceBowling"
  | "spinBowling"
  | "powerplayBowling"
  | "deathBowling"
  | "allRounderDepth"
  | "benchStrength"
  | "overseasBalance"
  | "squadFlexibility"
  | "squadCompleteness"
  | "budgetEfficiency";

export interface AdvancedDepartmentScore {
  key: AdvancedDepartmentKey;
  label: string;
  score: number; // 0..100
  basis: string;
}

export interface ModeScoreBreakdown {
  key: keyof CategoryWeights;
  label: string;
  rawScore: number; // 0..100
  weight: number; // percentage 0..100
  contribution: number; // weighted contribution to overall 100-pt score
  coveragePct: number; // % of squad with available stats for this mode
  available: boolean;
}

export interface ContributorSummary {
  playerId: string;
  playerName: string;
  primaryRole: string;
  score: number;
  price: number;
  evidence: string;
}

export interface BattingOrderEntry {
  position: number;
  playerId: string;
  playerName: string;
  primaryRole: string;
  roleTag: string;
  isOverseas: boolean;
}

export interface BowlingCombinationSummary {
  summary: string;
  paceCount: number;
  spinCount: number;
  allRounderCount: number;
  powerplayOptions: string[];
  deathOptions: string[];
}

export interface ImpactPlayerSuggestion {
  playerId: string;
  playerName: string;
  primaryRole: string;
  reason: string;
}

export interface QuestionablePurchase {
  playerId: string;
  playerName: string;
  price: number;
  fairValue: number;
  overpayAmount: number;
  reason: string;
}

export interface CategoryWinnerEntry {
  key: string;
  label: string;
  teamId: string;
  teamCode: string;
  teamName: string;
  primaryColor: string;
  accentColor: string;
  valueLabel: string;
  playerName?: string;
}

export interface CategoryWinners {
  bestBatting: CategoryWinnerEntry | null;
  bestBowling: CategoryWinnerEntry | null;
  bestBalanced: CategoryWinnerEntry | null;
  strongestFinishing: CategoryWinnerEntry | null;
  bestBench: CategoryWinnerEntry | null;
  bestValue: CategoryWinnerEntry | null;
  mostExpensive: CategoryWinnerEntry | null;
  biggestBargain: CategoryWinnerEntry | null;
}

export interface AdvancedTeamEvaluation {
  teamId: string;
  teamCode: string;
  teamName: string;
  primaryColor: string;
  accentColor: string;
  controlMode?: "human" | "ai" | "open" | "host" | "temp_ai";
  rank: number;
  isTiedRank?: boolean;
  overallScore: number; // 0..100
  modeScores: ModeScoreBreakdown[];
  departments: AdvancedDepartmentScore[];
  strongestDepartment: AdvancedDepartmentScore | null;
  weakestDepartment: AdvancedDepartmentScore | null;
  topContributors: ContributorSummary[];
  bestPurchase: ContributorSummary | null;
  mostExpensive: { playerId: string; playerName: string; price: number } | null;
  bestValue: { playerId: string; playerName: string; price: number; fairValue: number; valueRatio: number } | null;
  biggestOverpay: { playerId: string; playerName: string; price: number; fairValue: number; overpayAmount: number } | null;
  questionablePurchases: QuestionablePurchase[];
  playingXIIds: string[];
  recommendedBattingOrder: BattingOrderEntry[];
  bowlingCombination: BowlingCombinationSummary;
  suggestedImpactPlayer: ImpactPlayerSuggestion | null;
  backupIds: string[];
  indianCount: number;
  overseasCount: number;
  squadSize: number;
  spentPurse: number;
  remainingPurse: number;
  dataCoverageSummary: Record<StatsFormat, { availableCount: number; total: number; status: VerificationStatus }>;
  explanation: {
    scoreSummary: string;
    rankComparison: string;
    strengthNotes: string[];
    weaknessNotes: string[];
    improvementAdvice: string[];
  };
}

export interface HeadToHeadComparison {
  teamIds: string[];
  categories: Array<{
    key: string;
    label: string;
    values: Record<string, number>;
    leaderTeamId: string | null;
  }>;
  verdict: string;
}
