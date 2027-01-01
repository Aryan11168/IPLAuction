export type PlayerRole =
  | "Batter"
  | "Wicketkeeper"
  | "All-Rounder"
  | "Fast Bowler"
  | "Spinner";

export type GameMode =
  | "legends"
  | "current"
  | "normal"
  | "era-2019"
  | "era-2022"
  | "ipl-2027"
  | "ipl-2022"
  | "ipl-2023"
  | "ipl-2024"
  | "ipl-2025";

export type HistoricalSeasonMode = "ipl-2022" | "ipl-2023" | "ipl-2024" | "ipl-2025";

export type HistoricalPlayStyle = "recreate" | "draft";

export interface HistoricalAuctionRecord {
  seasonId: HistoricalSeasonMode;
  playerName: string;
  country: string;
  isIndian: boolean;
  primaryRole: PlayerRole;
  acquisitionType: "retained" | "drafted" | "auction_sold" | "unsold";
  teamCode: string | null; // null if unsold
  soldPrice: number | null; // integer rupees (null if unsold)
  basePrice: number | null; // integer rupees (null if unverified/retained)
  battingRating: number;
  bowlingRating: number;
  overallRating: number;
  note?: string;
  source: string;
}

export interface IPLSeasonMeta {
  seasonId: HistoricalSeasonMode;
  year: number;
  title: string;
  auctionType: "Mega Auction" | "Mini Auction";
  auctionDate: string;
  venue: string;
  totalPurse: number; // integer rupees
  retentionRule: string;
  rtmRule: string;
  squadMin: number;
  squadMax: number;
  maxOverseas: number;
  headlineStats: string;
  historicalPoolCountLabel: string;
  description: string;
  accentColor: string;
  sourceUrl: string;
  lastVerified: string;
  dataScopeNote: string;
}

export type PresentationOrder = "random" | "grouped_by_role" | "marquee_first";

export type BidIncrementMode = "custom" | "official_ipl_2027";

export type AIDifficulty = "easy" | "medium" | "hard" | "expert";

export type AIPersonality =
  | "balanced"
  | "aggressive"
  | "economical"
  | "star_collector"
  | "youth_builder"
  | "tactical_specialist"
  | "analytics";

export interface AIStrategyConfig {
  personality: AIPersonality;
  difficulty?: AIDifficulty;
  aggressiveness: number; // 0..100
  budgetDiscipline: number; // 0..100
  starPreference: number; // 0..100
  youthPreference: number; // 0..100
  overseasPreference: number; // 0..100
  riskTolerance: number; // 0..100
  roleBalancePriority: number; // 0..100
  biddingWarWillingness: number; // 0..100
}

export interface AIValuationBreakdown {
  baseQualityValue: number;
  squadNeedAdjustment: number;
  combinationAdjustment: number;
  scarcityAdjustment: number;
  budgetAdjustment: number;
  rivalPressureAdjustment: number;
  personalityAdjustment: number;
  difficultyAdjustment: number;
  fairValue: number;
  pursePaceCap: number;
  ruleMaxAllowed: number;
  finalMaxBid: number;
}

export interface AIDecisionLogEntry {
  id: string;
  timestamp: number;
  lotIndex: number;
  playerId: string;
  playerName: string;
  teamId: string;
  teamCode: string;
  personality: AIPersonality;
  difficulty: AIDifficulty;
  action: "BID" | "WAIT" | "PASS" | "STOP";
  proposedBid: number | null;
  maxBid: number;
  priority: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" | "NONE";
  addressedRequirement: string;
  remainingPurseAfter: number;
  confidence: number; // 0..100
  explanation: string;
  breakdown: AIValuationBreakdown;
}

export interface AISquadSnapshot {
  teamId: string;
  teamCode: string;
  personality: AIPersonality;
  difficulty: AIDifficulty;
  phase: "EARLY" | "MID" | "LATE" | "ENDGAME" | "COMPLETE";
  missingRoles: string[];
  topPriorities: string[];
  completionPct: number;
  budgetHealth: "HEALTHY" | "BALANCED" | "TIGHT" | "CRITICAL";
  lostTargetsCount: number;
  bargainSavings: number;
  lastDecisionAt: number | null;
  lastAction: "BID" | "WAIT" | "PASS" | "STOP" | null;
}

export type RoomStatus = "lobby" | "intro" | "running" | "paused" | "completed";

export type LotPhase = "idle" | "opening" | "bidding" | "final_call" | "sold" | "unsold";

export type ParticipantRole = "host" | "auctioneer" | "manager" | "spectator";

export type ConnectionStatus = "connected" | "reconnecting" | "disconnected";

export type TeamControlMode = "human" | "ai" | "open" | "temp_ai" | "host";

export type TeamAssignmentType = "human" | "ai" | "open";

export interface TeamAssignmentConfig {
  teamId: string;
  controller: TeamAssignmentType; // human | ai | open
  customName?: string;
  maxHumans: number; // default 1; >1 if multiple human controllers enabled
  allowMultipleHumans: boolean;
  allowAiTakeover: boolean;
  allowHumanTakeover: boolean;
  aiPersonality: AIPersonality;
  aiDifficulty: AIDifficulty;
  aiStrategy?: Partial<AIStrategyConfig>;
}

export interface Player {
  id: string;
  fullName: string;
  country: string;
  isIndian: boolean;
  era: string;
  primaryRole: PlayerRole;
  secondaryRoles: string[];
  battingStyle: string;
  bowlingStyle: string;
  age: number | null;
  playerImage: string | null;
  imageAttribution: string;
  imageLicence: string;
  imageSource?: string;
  imageStatus?: "verified" | "missing" | "needs_review" | "failed";
  lastVerified?: string;
  basePrice: number; // integer rupees
  basePriceType: "official" | "estimated" | "custom";
  officialAuctionPrice: number | null; // integer rupees (historical info only)
  currentFranchise: string | null;
  acquisitionStatus: string;
  statsType: "official" | "mixed_t20_and_estimated" | "estimated_rating";
  careerSummary: string;
  careerStats: Record<string, string | number | boolean | null>;
  t20Stats: Record<string, string | number | boolean | null>;
  battingRating: number;
  bowlingRating: number;
  fieldingRating: number;
  wicketkeepingRating: number;
  overallRating: number;
  marquee?: boolean;
  dataSource: string;
  lastUpdated: string;
}

export interface FranchiseTemplate {
  id: string;
  code: string;
  name: string;
  shortName: string;
  city: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  defaultPersonality: AIPersonality;
}

export interface IncrementTier {
  upTo: number | null; // null means infinity (no upper bound), integer rupees
  step: number; // integer rupees
}

export type RarityTier = "legendary" | "epic" | "rare" | "normal";

export interface RarityConfig {
  enabled: boolean;
  visibleToAll: boolean;
  thresholds: {
    legendary: number; // default >= 91
    epic: number; // default >= 85
    rare: number; // default >= 78
  };
  labels: Record<RarityTier, string>;
  manualOverrides: Record<string, RarityTier>; // playerId -> manual tier
}

export interface AuctionRules {
  presetId: string;
  presetName: string;
  mode: GameMode;
  historicalPlayStyle?: HistoricalPlayStyle;
  dataCutoffYear?: number; // Enforces historical AI cutoff so future info isn't used

  // Budget
  startingPurse: number; // integer rupees
  allowCustomTeamPurses: boolean;
  customTeamPurses: Record<string, number>; // teamId -> integer rupees
  reservePerSlotEnabled: boolean;
  minReservePerRemainingSlot: number; // integer rupees
  maxSpendPerPlayer: number | null; // null = unlimited
  allowSpendEntirePurse: boolean;

  // Squad Size
  minSquadSize: number;
  maxSquadSize: number;
  targetSquadSize: number;

  // Overseas Restrictions
  overseasLimitEnabled: boolean;
  maxOverseasInSquad: number;
  maxOverseasInXI: number;
  overseasFeeCapEnabled: boolean; // IPL 2027 mini-auction rule: player payout capped, full bid deducted
  overseasFeeCapAmount: number; // default ₹18 Cr

  // Base Pricing
  minBasePrice: number; // integer rupees
  maxBasePrice: number; // integer rupees
  basePriceCategories: number[]; // integer rupees
  autoBasePriceEnabled: boolean;
  basePriceOverrides: Record<string, number>; // playerId -> integer rupees
  ratingOverrides: Record<string, Partial<Pick<Player, "battingRating" | "bowlingRating" | "fieldingRating" | "wicketkeepingRating" | "overallRating">>>;

  // Bidding Rules
  bidIncrementMode: BidIncrementMode;
  customIncrements: number[]; // integer rupees (buttons for +25L, +50L, +75L, +1Cr)
  tieredIncrements: IncrementTier[]; // official IPL style or host-defined
  countdownSeconds: number;
  resetSecondsOnBid: number;
  finalCallEnabled?: boolean;
  finalCallSeconds?: number;
  allowBidsDuringFinalCall?: boolean;
  autoSellAfterFinalCall?: boolean;
  repsPerTeam?: number; // visual representatives per table in 3D hall (3 or 4)
  unsoldRoundEnabled: boolean;
  acceleratedRoundEnabled: boolean;

  // Presentation & Controls
  presentationOrder: PresentationOrder;
  soundEnabled: boolean;
  crowdAmbienceEnabled?: boolean;
  voiceEnabled: boolean;
  commentaryEnabled: boolean;
  allowHostPause: boolean;
  allowHostUndo: boolean;
  allowSharedTeamControl: boolean;
  enforceSquadBalance: boolean;

  // AI & Players
  teamCount?: number; // 2..10 participating franchises (default 10)
  selectedTeamIds?: string[]; // exact franchise IDs participating in this room
  teamAssignments?: Record<string, TeamAssignmentConfig>; // per-franchise Human/AI/Open config
  allowMultipleHumansPerTeam?: boolean;
  humanTeamCount: number;
  aiDifficulty: AIDifficulty;
  aiStrategies?: Record<string, Partial<AIStrategyConfig>>; // teamId -> custom AI director knobs
  includedPlayerIds: string[] | null; // null = all
  excludedPlayerIds: string[];
  customPlayers: Player[];

  // Section 22: Disconnection, Reconnection & Pause Policies
  autoPauseOnDisconnect: boolean;
  disconnectGraceSeconds: number; // default 10s before marking disconnected
  reconnectWindowSeconds: number; // default 120s (2 minutes)
  continueWhileDisconnected: boolean;
  allowTempAiTakeover: boolean;
  autoAiAfterTimeout: boolean;

  // Player Rarity Visual System (independent of ratings/gameplay)
  rarityConfig?: RarityConfig;
}

export interface RuleValidationIssue {
  field: string;
  severity: "error" | "warning";
  message: string;
  suggestion: string;
}

export interface EvaluationWeights {
  battingStrength: number;
  topOrderReliability: number;
  middleOrderStrength: number;
  finishingAbility: number;
  wicketkeeping: number;
  allRounderDepth: number;
  fastBowling: number;
  spinBowling: number;
  powerplayBowling: number;
  deathOverBowling: number;
  overseasBalance: number;
  squadFlexibility: number;
  budgetUtilisation: number;
  squadCompleteness: number;
}

export interface RoomParticipant {
  id: string;
  name: string;
  role: ParticipantRole;
  teamId: string | null;
  reservedTeamId?: string | null; // preserves original team across disconnects
  lastTeamId?: string | null; // remembers team after 20s device release for Make AI / Remove UI
  ready: boolean;
  connected: boolean;
  connectionStatus?: ConnectionStatus;
  lastSeenAt: number;
  disconnectedAt?: number | null;
  reconnectDeadline?: number | null;
  missedSalesCount?: number;
  missedLotIds?: string[];
  isBot?: boolean;
}

export interface TeamState {
  id: string;
  code: string;
  name: string;
  shortName: string;
  city: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  startingPurse: number;
  remainingPurse: number;
  spentPurse: number;
  isBot: boolean;
  controlMode?: TeamControlMode; // human | ai | open | temp_ai | host
  configuredController?: TeamAssignmentType; // initial/locked assignment type
  maxHumans?: number;
  allowMultipleHumans?: boolean;
  allowAiTakeover?: boolean;
  allowHumanTakeover?: boolean;
  tempAiDifficulty?: AIDifficulty | null;
  reservedForParticipantId?: string | null;
  aiPersonality: AIPersonality;
  aiStrategy?: AIStrategyConfig;
  aiLostTargetRoles?: PlayerRole[];
  aiBargainSavings?: number;
  managerIds: string[];
  rosterPlayerIds: string[];
  rosterPurchases: Record<string, number>; // playerId -> soldPrice
  watchlistPlayerIds: string[];
  totalBidsPlaced: number;
  passedCurrentLot: boolean;
}

export interface BidRecord {
  id: string;
  lotIndex: number;
  playerId: string;
  playerName: string;
  teamId: string;
  teamCode: string;
  teamName: string;
  amount: number; // integer rupees
  increment: number; // integer rupees
  timestamp: number;
  isOpening: boolean;
  isBot: boolean;
  undone?: boolean;
}

export interface LotResult {
  lotIndex: number;
  playerId: string;
  playerName: string;
  primaryRole: PlayerRole;
  country: string;
  isIndian: boolean;
  basePrice: number;
  status: "sold" | "unsold";
  winningTeamId: string | null;
  winningTeamCode: string | null;
  winningPrice: number | null;
  welfareSurplus: number; // amount above overseas fee cap, if enabled
  round: number; // 1 = main, 2 = unsold/accelerated
  bidCount: number;
  soldAt: number;
}

export interface AuctionEventLog {
  id: string;
  timestamp: number;
  type:
    | "room_created"
    | "participant_joined"
    | "participant_left"
    | "participant_disconnected"
    | "participant_reconnected"
    | "participant_forfeited"
    | "team_assigned"
    | "team_replaced_by_bot"
    | "temp_ai_assigned"
    | "human_control_restored"
    | "host_take_control"
    | "host_transferred"
    | "rules_updated"
    | "auction_started"
    | "lot_presented"
    | "bid_placed"
    | "team_passed"
    | "player_sold"
    | "player_unsold"
    | "bid_undone"
    | "sale_undone"
    | "auction_paused"
    | "auction_resumed"
    | "lot_skipped"
    | "unsold_round_started"
    | "auction_completed"
    | "commentary";
  actor: string;
  message: string;
  meta?: Record<string, unknown>;
}

export interface ActiveLotState {
  lotIndex: number;
  playerId: string;
  round: number;
  phase: LotPhase;
  basePrice: number;
  currentBid: number;
  leadingTeamId: string | null;
  bidVersion: number;
  startedAt: number;
  deadlineAt: number | null;
  finalCallStartedAt?: number | null;
  finalCallDeadlineAt?: number | null;
  timerVersion?: number;
  remainingMsOnPause: number | null;
  passedTeamIds: string[];
  bids: BidRecord[];
  resultBanner?: {
    status: "sold" | "unsold";
    teamCode: string | null;
    teamName: string | null;
    price: number | null;
    welfareSurplus: number;
    until: number;
  } | null;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderRole: ParticipantRole | "system";
  teamCode: string | null;
  teamName: string | null;
  text: string;
  timestamp: number;
  isSystem?: boolean;
}

export interface VoiceState {
  enabledForRoom: boolean; // auctioneer can disable voice for whole room
  allMutedByHost: boolean; // mute-everyone state
  hostMutedParticipantIds: string[]; // persists across refresh/reconnect
  micEnabledParticipantIds: string[]; // live mic-on indicator
}

export interface VoiceSignalPayload {
  id: string;
  fromParticipantId: string;
  toParticipantId: string;
  type: "offer" | "answer" | "ice" | "join_voice" | "leave_voice";
  data?: unknown;
  timestamp: number;
}

export interface AdminAuditEntry {
  id: string;
  timestamp: number;
  action:
    | "force_sell"
    | "mark_unsold"
    | "reverse_sale"
    | "adjust_bid"
    | "adjust_timer"
    | "kick_participant"
    | "ban_participant"
    | "reassign_team"
    | "controller_changed"
    | "ai_takeover"
    | "rule_override";
  auctioneer: string;
  target: string;
  previousValue: string;
  newValue: string;
  reason?: string;
}

export interface AuctionRoomState {
  id: string;
  code: string;
  name: string;
  hostParticipantId: string;
  soloMode?: boolean; // false/undefined = strict multiplayer Auctioneer (no team/bidding), true = Quick Solo player vs 9 AI
  autoPausedReason?: string | null;
  createdAt: number;
  updatedAt: number;
  status: RoomStatus;
  introEndsAt?: number | null;
  rulesLocked: boolean;
  round: number;
  rules: AuctionRules;
  participants: RoomParticipant[];
  bannedTokens?: string[];
  bannedNames?: string[];
  teams: TeamState[];
  queuePlayerIds: string[];
  currentLotCursor: number;
  unsoldPlayerIds: string[];
  activeLot: ActiveLotState | null;
  results: LotResult[];
  allBids: BidRecord[];
  events: AuctionEventLog[];
  adminAuditLog?: AdminAuditEntry[];
  aiDecisionLogs?: AIDecisionLogEntry[]; // Auctioneer-only (sanitized for non-host players)
  aiSnapshots?: Record<string, AISquadSnapshot>; // Auctioneer-only (sanitized for non-host players)
  chatMessages?: ChatMessage[];
  voiceState?: VoiceState;
  commentaryText: string;
  stateVersion: number;
  backendMode: "local" | "supabase";
}

export interface DepartmentScore {
  key: keyof EvaluationWeights;
  label: string;
  score: number; // 0..100 normalized
  weight: number;
  weightedPoints: number;
}

export interface TeamEvaluation {
  teamId: string;
  teamCode: string;
  teamName: string;
  primaryColor: string;
  accentColor: string;
  rank: number;
  overallScore: number; // 0..100
  departments: DepartmentScore[];
  strongestDepartment: string;
  weakestDepartment: string;
  bestPurchase: { playerId: string; playerName: string; price: number; valueRatio: number } | null;
  mostExpensive: { playerId: string; playerName: string; price: number } | null;
  bestValue: { playerId: string; playerName: string; price: number; fairValue: number } | null;
  biggestOverpay: { playerId: string; playerName: string; price: number; fairValue: number } | null;
  playingXI: Player[];
  backups: Player[];
  roleCounts: Record<PlayerRole, number>;
  indianCount: number;
  overseasCount: number;
  spentPurse: number;
  remainingPurse: number;
  avgPrice: number;
  tacticalStrengths: string[];
  tacticalWeaknesses: string[];
}
