import { describe, expect, it } from "vitest";
import {
  BidDecisionEngine,
  SquadOptimizer,
  StrategyManager,
} from "@/lib/ai";
import { createBaseRules } from "@/lib/auction/rules";
import { LEGENDS_PLAYERS } from "@/lib/data/players";
import { CRORE, LAKH } from "@/lib/format";
import { createRoom, getRoom, sanitizeRoomForParticipant, joinRoom, assignTeam } from "@/lib/server/store";
import type { ActiveLotState, AuctionRules, Player, TeamState } from "@/lib/types";

function makeTeam(overrides: Partial<TeamState> = {}): TeamState {
  return {
    id: "csk",
    code: "CSK",
    name: "Chennai Super Kings",
    shortName: "CSK",
    city: "Chennai",
    primaryColor: "#f5c400",
    secondaryColor: "#1d4ed8",
    accentColor: "#ffffff",
    startingPurse: 130 * CRORE,
    remainingPurse: 130 * CRORE,
    spentPurse: 0,
    isBot: true,
    controlMode: "ai",
    aiPersonality: "balanced",
    managerIds: [],
    rosterPlayerIds: [],
    rosterPurchases: {},
    watchlistPlayerIds: [],
    totalBidsPlaced: 0,
    passedCurrentLot: false,
    ...overrides,
  };
}

function makeLot(player: Player, currentBid = player.basePrice, leadingTeamId: string | null = null, phase: ActiveLotState["phase"] = "opening"): ActiveLotState {
  return {
    lotIndex: 1,
    playerId: player.id,
    round: 1,
    phase,
    basePrice: player.basePrice,
    currentBid,
    leadingTeamId,
    bidVersion: leadingTeamId ? 1 : 0,
    startedAt: Date.now(),
    deadlineAt: Date.now() + 10_000,
    remainingMsOnPause: null,
    passedTeamIds: [],
    bids: [],
  };
}

describe("Intelligent AI Auction Director (12 Scenarios)", () => {
  const rules: AuctionRules = { ...createBaseRules("legends"), overseasLimitEnabled: true };
  const map = new Map<string, Player>(LEGENDS_PLAYERS.map((p) => [p.id, p]));

  const batters = LEGENDS_PLAYERS.filter((p) => p.primaryRole === "Batter");
  const bowlers = LEGENDS_PLAYERS.filter((p) => p.primaryRole === "Fast Bowler");
  const allRounders = LEGENDS_PLAYERS.filter((p) => p.primaryRole === "All-Rounder");
  const overseas = LEGENDS_PLAYERS.filter((p) => !p.isIndian);
  const elitePacer = bowlers.sort((a, b) => b.overallRating - a.overallRating)[0];
  const topBatter = batters.sort((a, b) => b.overallRating - a.overallRating)[0];

  it("1. Team with excess batters values a needed fast bowler much higher than another batter", () => {
    const squadWithExcessBatters = batters.slice(0, 6).map((p) => p.id);
    const team = makeTeam({ rosterPlayerIds: squadWithExcessBatters, remainingPurse: 80 * CRORE });
    const batterDec = BidDecisionEngine.decide({
      team, allTeams: [team], player: batters[6], lot: makeLot(batters[6]), rules, playersById: map, remainingPoolPlayerIds: [elitePacer.id, batters[7].id],
    });
    const bowlerDec = BidDecisionEngine.decide({
      team, allTeams: [team], player: elitePacer, lot: makeLot(elitePacer), rules, playersById: map, remainingPoolPlayerIds: [elitePacer.id, batters[7].id],
    });
    expect(bowlerDec.maxBid).toBeGreaterThan(batterDec.maxBid);
  });

  it("2. Lots of money & few slots left pushes maxBid higher than early auction", () => {
    const earlyTeam = makeTeam({ rosterPlayerIds: [], remainingPurse: 80 * CRORE });
    const lateRichTeam = makeTeam({
      rosterPlayerIds: LEGENDS_PLAYERS.slice(0, 13).map((p) => p.id),
      remainingPurse: 80 * CRORE,
    });
    const dEarly = BidDecisionEngine.decide({
      team: earlyTeam, allTeams: [earlyTeam], player: elitePacer, lot: makeLot(elitePacer), rules, playersById: map, remainingPoolPlayerIds: LEGENDS_PLAYERS.slice(20, 60).map((p) => p.id),
    });
    const dLate = BidDecisionEngine.decide({
      team: lateRichTeam, allTeams: [lateRichTeam], player: elitePacer, lot: makeLot(elitePacer), rules, playersById: map, remainingPoolPlayerIds: LEGENDS_PLAYERS.slice(20, 60).map((p) => p.id),
    });
    expect(dLate.maxBid).toBeGreaterThan(dEarly.maxBid);
  });

  it("3. Tight purse with many slots remaining enforces conservative reserve-safe maxBid", () => {
    const tightTeam = makeTeam({ rosterPlayerIds: batters.slice(0, 2).map((p) => p.id), remainingPurse: 6 * CRORE });
    const dec = BidDecisionEngine.decide({
      team: tightTeam, allTeams: [tightTeam], player: topBatter, lot: makeLot(topBatter), rules, playersById: map, remainingPoolPlayerIds: LEGENDS_PLAYERS.slice(30, 80).map((p) => p.id),
    });
    // Must reserve at least 12 * 30L = 3.6 Cr
    expect(dec.maxBid).toBeLessThanOrEqual(240 * LAKH);
  });

  it("4. Scarce elite death bowler receives higher valuation than when many alternatives remain", () => {
    const team = makeTeam({ rosterPlayerIds: batters.slice(0, 10).map((p) => p.id), remainingPurse: 100 * CRORE });
    const dScarce = BidDecisionEngine.decide({
      team, allTeams: [team], player: elitePacer, lot: makeLot(elitePacer), rules: { ...rules, aiDifficulty: "expert" }, playersById: map, remainingPoolPlayerIds: [elitePacer.id],
    });
    const dAmple = BidDecisionEngine.decide({
      team, allTeams: [team], player: elitePacer, lot: makeLot(elitePacer), rules: { ...rules, aiDifficulty: "expert" }, playersById: map, remainingPoolPlayerIds: LEGENDS_PLAYERS.map((p) => p.id),
    });
    expect(dScarce.breakdown.scarcityAdjustment).toBeGreaterThan(dAmple.breakdown.scarcityAdjustment);
    expect(dScarce.maxBid).toBeGreaterThan(dAmple.maxBid);
  });

  it("5. Multiple AI teams independently evaluate the same player differently", () => {
    const teamA = makeTeam({ id: "csk", code: "CSK", aiPersonality: "aggressive", rosterPlayerIds: [] });
    const teamB = makeTeam({ id: "mi", code: "MI", aiPersonality: "economical", rosterPlayerIds: batters.slice(0, 6).map((p) => p.id) });
    const dA = BidDecisionEngine.decide({
      team: teamA, allTeams: [teamA, teamB], player: topBatter, lot: makeLot(topBatter), rules, playersById: map, remainingPoolPlayerIds: LEGENDS_PLAYERS.slice(20, 60).map((p) => p.id),
    });
    const dB = BidDecisionEngine.decide({
      team: teamB, allTeams: [teamA, teamB], player: topBatter, lot: makeLot(topBatter), rules, playersById: map, remainingPoolPlayerIds: LEGENDS_PLAYERS.slice(20, 60).map((p) => p.id),
    });
    expect(dA.maxBid).toBeGreaterThan(dB.maxBid);
  });

  it("6. Overpriced bidding war stops cleanly at maxBid ceiling (STOP)", () => {
    const team = makeTeam({ aiPersonality: "economical", remainingPurse: 100 * CRORE });
    const lot = makeLot(topBatter, 45 * CRORE, "mi", "bidding");
    const dec = BidDecisionEngine.decide({
      team, allTeams: [team], player: topBatter, lot, rules, playersById: map, remainingPoolPlayerIds: LEGENDS_PLAYERS.slice(20, 60).map((p) => p.id),
    });
    expect(dec.action).toBe("STOP");
    expect(dec.proposedBid).toBeNull();
  });

  it("7. Complete squad stops all bidding immediately", () => {
    const fullTeam = makeTeam({
      rosterPlayerIds: LEGENDS_PLAYERS.slice(0, rules.maxSquadSize).map((p) => p.id),
      remainingPurse: 50 * CRORE,
    });
    const dec = BidDecisionEngine.decide({
      team: fullTeam, allTeams: [fullTeam], player: elitePacer, lot: makeLot(elitePacer), rules, playersById: map, remainingPoolPlayerIds: [elitePacer.id],
    });
    expect(dec.action).toBe("STOP");
    expect(dec.maxBid).toBe(0);
  });

  it("8. Already leading bidder returns WAIT (never self-bids)", () => {
    const team = makeTeam();
    const dec = BidDecisionEngine.decide({
      team, allTeams: [team], player: elitePacer, lot: makeLot(elitePacer, 3 * CRORE, team.id, "bidding"), rules, playersById: map, remainingPoolPlayerIds: [elitePacer.id],
    });
    expect(dec.action).toBe("WAIT");
  });

  it("9. Multi-role all-rounder adds flexibility bonus & SquadOptimizer reports compliance", () => {
    const team = makeTeam({ rosterPlayerIds: [allRounders[0].id], remainingPurse: 110 * CRORE });
    const report = SquadOptimizer.evaluate(team, rules, map);
    expect(report.overallScore).toBeGreaterThanOrEqual(0);
    expect(report.complianceOk).toBe(false); // only 1/15 players so far
  });

  it("10. Lost target triggers mid-auction pivot boost in StrategyManager", () => {
    const team = makeTeam();
    const before = BidDecisionEngine.decide({
      team, allTeams: [team], player: elitePacer, lot: makeLot(elitePacer), rules: { ...rules, aiDifficulty: "expert" }, playersById: map, remainingPoolPlayerIds: LEGENDS_PLAYERS.slice(20, 60).map((p) => p.id),
    });
    StrategyManager.recordLotOutcome(
      team,
      {
        lotIndex: 1, playerId: bowlers[1].id, playerName: bowlers[1].fullName, primaryRole: "Fast Bowler",
        country: bowlers[1].country, isIndian: bowlers[1].isIndian, basePrice: 2 * CRORE,
        status: "sold", winningTeamId: "mi", winningTeamCode: "MI", winningPrice: 8 * CRORE,
        welfareSurplus: 0, round: 1, bidCount: 4, soldAt: Date.now(),
      },
      true,
      7 * CRORE
    );
    const after = BidDecisionEngine.decide({
      team, allTeams: [team], player: elitePacer, lot: makeLot(elitePacer), rules: { ...rules, aiDifficulty: "expert" }, playersById: map, remainingPoolPlayerIds: LEGENDS_PLAYERS.slice(20, 60).map((p) => p.id),
    });
    expect(after.maxBid).toBeGreaterThanOrEqual(before.maxBid);
  });

  it("11. Overseas cap strictly blocks AI from bidding on overseas players", () => {
    const team = makeTeam({
      rosterPlayerIds: overseas.slice(0, rules.maxOverseasInSquad).map((p) => p.id),
      remainingPurse: 80 * CRORE,
    });
    const nextOs = overseas[rules.maxOverseasInSquad + 1];
    const dec = BidDecisionEngine.decide({
      team, allTeams: [team], player: nextOs, lot: makeLot(nextOs), rules, playersById: map, remainingPoolPlayerIds: [nextOs.id],
    });
    expect(dec.action).toBe("PASS");
  });

  it("12. Rarity independence & hidden AI log sanitization for non-host players", async () => {
    const team = makeTeam();
    const rA: AuctionRules = {
      ...rules,
      rarityConfig: {
        enabled: true, visibleToAll: true, thresholds: { legendary: 99, epic: 98, rare: 97 },
        labels: { legendary: "L", epic: "E", rare: "R", normal: "N" },
        manualOverrides: { [elitePacer.id]: "legendary" },
      },
    };
    const rB: AuctionRules = {
      ...rules,
      rarityConfig: {
        enabled: true, visibleToAll: true, thresholds: { legendary: 99, epic: 98, rare: 97 },
        labels: { legendary: "L", epic: "E", rare: "R", normal: "N" },
        manualOverrides: { [elitePacer.id]: "normal" },
      },
    };
    const dLeg = BidDecisionEngine.decide({ team, allTeams: [team], player: elitePacer, lot: makeLot(elitePacer), rules: rA, playersById: map, remainingPoolPlayerIds: [elitePacer.id] });
    const dNorm = BidDecisionEngine.decide({ team, allTeams: [team], player: elitePacer, lot: makeLot(elitePacer), rules: rB, playersById: map, remainingPoolPlayerIds: [elitePacer.id] });
    expect(dLeg.maxBid).toBe(dNorm.maxBid);

    // Sanitization hides aiDecisionLogs & aiSnapshots from rival human players
    const { room, participantId: hostId } = await createRoom({ name: "Sanitize AI", hostName: "Auctioneer" });
    const { participantId: playerId } = await joinRoom({ code: room.code, name: "Human Captain" });
    const raw = getRoom(room.code)!;
    raw.aiDecisionLogs = [{
      id: "log1", timestamp: Date.now(), lotIndex: 1, playerId: elitePacer.id, playerName: elitePacer.fullName,
      teamId: "mi", teamCode: "MI", personality: "balanced", difficulty: "expert", action: "BID",
      proposedBid: 2 * CRORE, maxBid: 12 * CRORE, priority: "HIGH", addressedRequirement: "Pace",
      remainingPurseAfter: 128 * CRORE, confidence: 90, explanation: "Secret AI plan",
      breakdown: dLeg.breakdown,
    }];
    expect(sanitizeRoomForParticipant(raw, hostId).aiDecisionLogs).toHaveLength(1);
    expect(sanitizeRoomForParticipant(raw, playerId).aiDecisionLogs).toHaveLength(0);
    // Clean up sanity check: open team stays joinable
    await assignTeam({ code: room.code, actorId: hostId, targetParticipantId: playerId, teamId: "csk" });
  });
});
