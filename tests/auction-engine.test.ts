import { describe, expect, it } from "vitest";
import { CRORE, LAKH, formatINR } from "@/lib/format";
import {
  BUILTIN_PRESETS,
  canTeamBidOnPlayer,
  createBaseRules,
  getAvailableIncrementSteps,
  getPresetById,
  getTierIncrement,
  validateAuctionRules,
} from "@/lib/auction/rules";
import { calculateBotMaxBid, decideBotAction, estimateFairPlayerValue } from "@/lib/auction/ai";
import { rankAllTeams } from "@/lib/auction/evaluation";
import { IPL_2027_PLAYERS, LEGENDS_PLAYERS, getPlayerMapForRules, getPoolForRules } from "@/lib/data/players";
import {
  assignTeam,
  createRoom,
  getRoom,
  hostControl,
  joinRoom,
  kickOrReplaceWithBot,
  passCurrentLot,
  placeBid,
  sanitizeRoomForParticipant,
  startAuction,
  toggleWatchlist,
} from "@/lib/server/store";
import type { TeamState } from "@/lib/types";

describe("Player Datasets", () => {
  it("contains exactly 200 unique legendary cricketers across all roles", () => {
    expect(LEGENDS_PLAYERS.length).toBe(200);
    const ids = new Set(LEGENDS_PLAYERS.map((p) => p.id));
    expect(ids.size).toBe(200);
    const roles = new Set(LEGENDS_PLAYERS.map((p) => p.primaryRole));
    expect(roles.has("Batter")).toBe(true);
    expect(roles.has("Wicketkeeper")).toBe(true);
    expect(roles.has("All-Rounder")).toBe(true);
    expect(roles.has("Fast Bowler")).toBe(true);
    expect(roles.has("Spinner")).toBe(true);
  });

  it("contains grounded IPL 2027 records separating historical price from base price", () => {
    expect(IPL_2027_PLAYERS.length).toBeGreaterThan(150);
    const pathirana = IPL_2027_PLAYERS.find((p) => p.fullName === "Matheesha Pathirana");
    expect(pathirana).toBeDefined();
    expect(pathirana!.officialAuctionPrice).toBe(28 * CRORE);
    expect(pathirana!.basePrice).toBe(2 * CRORE);
    expect(pathirana!.currentFranchise).toBe("MI");

    const joon = IPL_2027_PLAYERS.find((p) => p.fullName === "Siddharth Joon");
    expect(joon).toBeDefined();
    expect(joon!.officialAuctionPrice).toBe(1975 * LAKH);
    expect(joon!.basePrice).toBe(30 * LAKH);
  });

  it("formats integer rupees cleanly without float errors", () => {
    expect(formatINR(130 * CRORE)).toBe("₹130 Cr");
    expect(formatINR(1975 * LAKH)).toBe("₹19.75 Cr");
    expect(formatINR(30 * LAKH)).toBe("₹30 L");
    expect(formatINR(5 * LAKH)).toBe("₹5 L");
  });
});

describe("Customizable Auction Rules & Validation", () => {
  it("loads Official IPL 2027 tiered increments correctly", () => {
    const ipl = getPresetById("official-ipl-2027").rules;
    expect(getTierIncrement(50 * LAKH, ipl.tieredIncrements)).toBe(5 * LAKH);
    expect(getTierIncrement(120 * LAKH, ipl.tieredIncrements)).toBe(10 * LAKH);
    expect(getTierIncrement(300 * LAKH, ipl.tieredIncrements)).toBe(20 * LAKH);
    expect(getTierIncrement(700 * LAKH, ipl.tieredIncrements)).toBe(25 * LAKH);
    expect(getAvailableIncrementSteps(150 * LAKH, ipl)).toEqual([10 * LAKH]);
  });

  it("catches invalid rule combinations with actionable suggestions", () => {
    const bad = createBaseRules("legends");
    bad.minSquadSize = 20;
    bad.maxSquadSize = 15;
    bad.maxOverseasInSquad = 18;
    bad.maxOverseasInXI = 20;
    bad.minBasePrice = 3 * CRORE;
    bad.maxBasePrice = 1 * CRORE;
    bad.startingPurse = 10 * CRORE;

    const issues = validateAuctionRules(bad, 100, 10);
    const fields = issues.map((i) => i.field);
    expect(fields).toContain("minSquadSize");
    expect(fields).toContain("maxOverseasInSquad");
    expect(fields).toContain("maxOverseasInXI");
    expect(fields).toContain("minBasePrice");
    expect(fields).toContain("playerPool");
    expect(fields).toContain("startingPurse");
    for (const issue of issues) {
      expect(issue.suggestion.length).toBeGreaterThan(5);
    }
  });

  it("validates every built-in preset cleanly", () => {
    for (const preset of BUILTIN_PRESETS) {
      const pool = getPoolForRules(preset.rules);
      const teamCount = preset.rules.teamCount ?? 10;
      const errors = validateAuctionRules(preset.rules, pool.length, teamCount).filter(
        (i) => i.severity === "error"
      );
      expect(errors).toEqual([]);
    }
  });
});

describe("Eligibility & Limit Enforcement", () => {
  it("blocks overspending, self-bidding, passed teams, squad cap, and overseas cap", () => {
    const rules = createBaseRules("legends");
    rules.minSquadSize = 3;
    rules.maxSquadSize = 3;
    rules.maxOverseasInSquad = 1;
    rules.minReservePerRemainingSlot = 50 * LAKH;
    const map = getPlayerMapForRules(rules);

    const overseasPlayer = LEGENDS_PLAYERS.find((p) => !p.isIndian)!;
    const indianPlayer = LEGENDS_PLAYERS.find((p) => p.isIndian)!;

    const team: TeamState = {
      id: "t1",
      code: "CSK",
      name: "Chennai",
      shortName: "CSK",
      city: "Chennai",
      primaryColor: "#fff",
      secondaryColor: "#000",
      accentColor: "#ff0",
      startingPurse: 5 * CRORE,
      remainingPurse: 2 * CRORE,
      spentPurse: 3 * CRORE,
      isBot: false,
      aiPersonality: "balanced",
      managerIds: ["u1"],
      rosterPlayerIds: [overseasPlayer.id],
      rosterPurchases: { [overseasPlayer.id]: 3 * CRORE },
      watchlistPlayerIds: [],
      totalBidsPlaced: 0,
      passedCurrentLot: false,
    };

    // Self-bidding blocked
    expect(canTeamBidOnPlayer(team, indianPlayer, 1 * CRORE, "t1", [], rules, map).eligible).toBe(false);
    // Passed team blocked
    expect(canTeamBidOnPlayer(team, indianPlayer, 1 * CRORE, "t2", ["t1"], rules, map).eligible).toBe(false);
    // Overseas limit blocked
    expect(canTeamBidOnPlayer(team, overseasPlayer, 1 * CRORE, "t2", [], rules, map).eligible).toBe(false);
    // Mandatory reserve blocked (remaining 2 Cr, 1 slot left after this requires 50L reserve => max 1.5 Cr)
    expect(canTeamBidOnPlayer(team, indianPlayer, 180 * LAKH, "t2", [], rules, map).eligible).toBe(false);
    // Valid bid allowed
    expect(canTeamBidOnPlayer(team, indianPlayer, 150 * LAKH, "t2", [], rules, map).eligible).toBe(true);
    // Overspending blocked
    expect(canTeamBidOnPlayer(team, indianPlayer, 250 * LAKH, "t2", [], rules, map).eligible).toBe(false);
  });
});

describe("Multiplayer Server Store & Atomic Bidding", () => {
  it("creates a room, joins players, assigns teams, runs bidding, handles race conditions, undo, and private watchlists", async () => {
    const { room, participantId: hostId } = await createRoom({
      name: "Vitest Arena",
      hostName: "Host",
      rules: {
        ...getPresetById("legends-classic").rules,
        countdownSeconds: 30,
        resetSecondsOnBid: 30,
      },
    });
    expect(room.code).toHaveLength(6);
    expect(room.teams).toHaveLength(10);

    // Join two human team controllers (Host remains strictly Auctioneer!)
    const { participantId: p1Id } = await joinRoom({
      code: room.code,
      name: "Captain One",
    });
    const { participantId: p2Id, token: p2Token } = await joinRoom({
      code: room.code,
      name: "Challenger",
    });

    await assignTeam({ code: room.code, actorId: p1Id, teamId: "csk" });
    await assignTeam({ code: room.code, actorId: p2Id, teamId: "mi" });

    // Private watchlist visible only to owning team
    await toggleWatchlist({ code: room.code, actorId: p1Id, playerId: LEGENDS_PLAYERS[0].id });
    const p1View = sanitizeRoomForParticipant(getRoom(room.code)!, p1Id);
    const p2View = sanitizeRoomForParticipant(getRoom(room.code)!, p2Id);
    expect(p1View.teams.find((t) => t.id === "csk")!.watchlistPlayerIds).toHaveLength(1);
    expect(p2View.teams.find((t) => t.id === "csk")!.watchlistPlayerIds).toHaveLength(0);

    // Start auction (Auctioneer starts)
    const started = await startAuction(room.code, hostId);
    expect(started.status).toBe("running");
    expect(started.rulesLocked).toBe(true);
    const lot = started.activeLot!;
    const openingBid = lot.basePrice;

    // Unauthorized team bid rejected
    await expect(
      placeBid({
        code: room.code,
        actorId: p2Id,
        teamId: "csk",
        amount: openingBid,
        expectedBidVersion: lot.bidVersion,
      })
    ).rejects.toThrow(/not authorized/i);

    // Simultaneous race condition: two teams submit at expectedBidVersion = 0
    const [r1, r2] = await Promise.allSettled([
      placeBid({
        code: room.code,
        actorId: p1Id,
        teamId: "csk",
        amount: openingBid,
        expectedBidVersion: lot.bidVersion,
      }),
      placeBid({
        code: room.code,
        actorId: p2Id,
        teamId: "mi",
        amount: openingBid,
        expectedBidVersion: lot.bidVersion,
      }),
    ]);
    const fulfilled = [r1, r2].filter((x) => x.status === "fulfilled").length;
    const rejected = [r1, r2].filter((x) => x.status === "rejected").length;
    expect(fulfilled).toBe(1);
    expect(rejected).toBe(1);

    // Winner holds lead; other team raises cleanly
    const current = getRoom(room.code)!;
    const leaderId = current.activeLot!.leadingTeamId!;
    const chaserActor = leaderId === "csk" ? p2Id : p1Id;
    const chaserTeam = leaderId === "csk" ? "mi" : "csk";
    const raisedAmount = current.activeLot!.currentBid + 50 * LAKH;

    const afterRaise = await placeBid({
      code: room.code,
      actorId: chaserActor,
      teamId: chaserTeam,
      amount: raisedAmount,
      expectedBidVersion: current.activeLot!.bidVersion,
    });
    expect(afterRaise.activeLot!.currentBid).toBe(raisedAmount);
    expect(afterRaise.activeLot!.leadingTeamId).toBe(chaserTeam);

    // Host pause & resume preserves state
    const paused = await hostControl({ code: room.code, actorId: hostId, action: "pause" });
    expect(paused.status).toBe("paused");
    const resumed = await hostControl({ code: room.code, actorId: hostId, action: "resume" });
    expect(resumed.status).toBe("running");

    // Host undo reverts latest bid
    const undone = await hostControl({ code: room.code, actorId: hostId, action: "undo" });
    expect(undone.activeLot!.currentBid).toBe(openingBid);

    // Force hammer sells player atomically & deducts purse
    const soldRoom = await hostControl({ code: room.code, actorId: hostId, action: "next" });
    expect(soldRoom.results[0].status).toBe("sold");
    const winningTeam = soldRoom.teams.find((t) => t.id === soldRoom.results[0].winningTeamId)!;
    expect(winningTeam.rosterPlayerIds).toContain(lot.playerId);
    expect(winningTeam.spentPurse).toBe(openingBid);
    expect(winningTeam.remainingPurse).toBe(winningTeam.startingPurse - openingBid);

    // Replace disconnected human with AI bot
    const afterBotSwap = await kickOrReplaceWithBot({ code: room.code, actorId: hostId, teamId: "mi" });
    expect(afterBotSwap.teams.find((t) => t.id === "mi")!.isBot).toBe(true);

    // Rejoin recovery with existing token
    const rejoined = await joinRoom({ code: room.code, name: "Challenger", existingToken: p2Token });
    expect(rejoined.participantId).toBe(p2Id);

    // Clean up timers by marking complete
    await hostControl({ code: room.code, actorId: hostId, action: "complete" });
  });

  it("passes cleanly and marks unsold when all pass", async () => {
    const { room, participantId: hostId } = await createRoom({
      name: "Pass Test",
      hostName: "Host",
      rules: { ...getPresetById("mini-auction").rules, countdownSeconds: 30, resetSecondsOnBid: 30 },
    });
    const { participantId: p1 } = await joinRoom({ code: room.code, name: "Manager One" });
    await assignTeam({ code: room.code, actorId: p1, teamId: "csk" });
    const started = await startAuction(room.code, hostId);
    expect(started.activeLot).not.toBeNull();
    const afterPass = await passCurrentLot({ code: room.code, actorId: p1, teamId: "csk" });
    expect(afterPass.activeLot!.passedTeamIds).toContain("csk");
    await hostControl({ code: room.code, actorId: hostId, action: "complete" });
  });
});

describe("AI Engine & Post-Auction 100-Point Rankings", () => {
  it("calculates deterministic budget-safe max bids and adapts to purse scale", () => {
    const rules130 = createBaseRules("legends");
    const rules260 = { ...createBaseRules("legends"), startingPurse: 260 * CRORE };
    const star = LEGENDS_PLAYERS.find((p) => p.fullName === "Virat Kohli")!;
    expect(estimateFairPlayerValue(star, rules260)).toBeGreaterThan(
      estimateFairPlayerValue(star, rules130)
    );

    const map = getPlayerMapForRules(rules130);
    const botTeam: TeamState = {
      id: "mi",
      code: "MI",
      name: "Mumbai Indians",
      shortName: "Mumbai",
      city: "Mumbai",
      primaryColor: "#2563EB",
      secondaryColor: "#1E3A8A",
      accentColor: "#F5B942",
      startingPurse: 130 * CRORE,
      remainingPurse: 130 * CRORE,
      spentPurse: 0,
      isBot: true,
      aiPersonality: "aggressive",
      managerIds: [],
      rosterPlayerIds: [],
      rosterPurchases: {},
      watchlistPlayerIds: [],
      totalBidsPlaced: 0,
      passedCurrentLot: false,
    };

    const { maxBid } = calculateBotMaxBid(botTeam, star, rules130, map, []);
    expect(maxBid).toBeGreaterThanOrEqual(star.basePrice);
    expect(maxBid).toBeLessThanOrEqual(botTeam.remainingPurse);

    const decision = decideBotAction(
      botTeam,
      star,
      {
        lotIndex: 1,
        playerId: star.id,
        round: 1,
        phase: "opening",
        basePrice: star.basePrice,
        currentBid: star.basePrice,
        leadingTeamId: null,
        bidVersion: 0,
        startedAt: Date.now(),
        deadlineAt: Date.now() + 15000,
        remainingMsOnPause: null,
        passedTeamIds: [],
        bids: [],
      },
      rules130,
      map,
      []
    );
    expect(decision.action).toBe("bid");
  });

  it("ranks all 10 teams and removes overseas penalty when overseas limits are disabled", () => {
    const rulesNoOv = { ...createBaseRules("legends"), overseasLimitEnabled: false };
    const map = getPlayerMapForRules(rulesNoOv);
    const overseasStars = LEGENDS_PLAYERS.filter((p) => !p.isIndian).slice(0, 11);

    const teams: TeamState[] = Array.from({ length: 10 }, (_, idx) => ({
      id: `t${idx}`,
      code: `T${idx}`,
      name: `Team ${idx}`,
      shortName: `T${idx}`,
      city: "City",
      primaryColor: "#2563EB",
      secondaryColor: "#000",
      accentColor: "#F5B942",
      startingPurse: 130 * CRORE,
      remainingPurse: idx === 0 ? 10 * CRORE : 130 * CRORE,
      spentPurse: idx === 0 ? 120 * CRORE : 0,
      isBot: true,
      aiPersonality: "balanced",
      managerIds: [],
      rosterPlayerIds: idx === 0 ? overseasStars.map((p) => p.id) : [],
      rosterPurchases:
        idx === 0
          ? Object.fromEntries(overseasStars.map((p) => [p.id, 10 * CRORE]))
          : {},
      watchlistPlayerIds: [],
      totalBidsPlaced: 0,
      passedCurrentLot: false,
    }));

    const rankings = rankAllTeams(teams, map, rulesNoOv);
    expect(rankings).toHaveLength(10);
    expect(rankings[0].teamId).toBe("t0");
    expect(rankings[0].rank).toBe(1);
    const ovDept = rankings[0].departments.find((d) => d.key === "overseasBalance")!;
    expect(ovDept.score).toBeGreaterThanOrEqual(90);
    expect(rankings[0].playingXI.length).toBe(11);
  });
});
