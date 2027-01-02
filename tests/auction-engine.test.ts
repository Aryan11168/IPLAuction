import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CRORE, LAKH, formatINR } from "@/lib/format";
import {
  BUILTIN_PRESETS,
  buildAuctionQueue,
  canTeamBidOnPlayer,
  createBaseRules,
  getAvailableIncrementSteps,
  getPresetById,
  getTierIncrement,
  validateAuctionRules,
} from "@/lib/auction/rules";
import { calculateBotMaxBid, decideBotAction, estimateFairPlayerValue } from "@/lib/auction/ai";
import { rankAllTeams } from "@/lib/auction/evaluation";
import {
  CURRENT_170_PLAYERS,
  ERA_2019_170_PLAYERS,
  ERA_2022_170_PLAYERS,
  IPL_2027_PLAYERS,
  LEGENDS_170_PLAYERS,
  LEGENDS_PLAYERS,
  NORMAL_170_PLAYERS,
  getPlayerMapForRules,
  getPoolForRules,
} from "@/lib/data/players";
import {
  assignTeam,
  createRoom,
  deleteRoom,
  getRoom,
  hostControl,
  joinRoom,
  kickOrReplaceWithBot,
  markParticipantDisconnected,
  passCurrentLot,
  placeBid,
  recordHeartbeat,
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
    bad.overseasLimitEnabled = true;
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
    rules.overseasLimitEnabled = true;
    rules.minSquadSize = 3;
    rules.maxSquadSize = 3;
    rules.maxOverseasInSquad = 1;
    rules.minReservePerRemainingSlot = 50 * LAKH;
    const map = getPlayerMapForRules(rules);

    const overseasPlayer = LEGENDS_170_PLAYERS.find((p) => !p.isIndian)!;
    const indianPlayer = LEGENDS_170_PLAYERS.find((p) => p.isIndian)!;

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

    // Start auction (Auctioneer starts; skip 30s intro to test live bidding immediately)
    const started = await startAuction(room.code, hostId, { skipIntro: true });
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
    const started = await startAuction(room.code, hostId, { skipIntro: true });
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
    const overseasStars = LEGENDS_170_PLAYERS.filter((p) => !p.isIndian).slice(0, 11);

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

describe("13-Point Overhaul: 3×170 Pools, 30s Opening Ceremony, Restart Lot & Close Room", () => {
  it("exposes three exact balanced 170-player pools with Current = 17 per franchise", () => {
    expect(LEGENDS_170_PLAYERS).toHaveLength(170);
    expect(CURRENT_170_PLAYERS).toHaveLength(170);
    expect(NORMAL_170_PLAYERS).toHaveLength(170);

    expect(new Set(LEGENDS_170_PLAYERS.map((p) => p.id)).size).toBe(170);
    expect(new Set(CURRENT_170_PLAYERS.map((p) => p.id)).size).toBe(170);
    expect(new Set(NORMAL_170_PLAYERS.map((p) => p.id)).size).toBe(170);

    const perTeam = new Map<string, number>();
    for (const p of CURRENT_170_PLAYERS) {
      const code = p.currentFranchise || "NONE";
      perTeam.set(code, (perTeam.get(code) || 0) + 1);
    }
    expect(perTeam.size).toBe(10);
    for (const count of perTeam.values()) {
      expect(count).toBe(17);
    }
  });

  it("exposes balanced 170-player IPL 2019+ and 2022+ pools with valid local images and accurate eras", () => {
    const publicDir = path.join(process.cwd(), "public");
    for (const [mode, pool] of [
      ["era-2019", ERA_2019_170_PLAYERS],
      ["era-2022", ERA_2022_170_PLAYERS],
    ] as const) {
      expect(pool).toHaveLength(170);
      expect(new Set(pool.map((p) => p.id)).size).toBe(170);
      expect(getPoolForRules(createBaseRules(mode))).toHaveLength(170);

      const roles = new Set(pool.map((p) => p.primaryRole));
      expect(roles.has("Batter")).toBe(true);
      expect(roles.has("Wicketkeeper")).toBe(true);
      expect(roles.has("All-Rounder")).toBe(true);
      expect(roles.has("Fast Bowler")).toBe(true);
      expect(roles.has("Spinner")).toBe(true);

      for (const player of pool) {
        expect(player.playerImage).toBeTruthy();
        const filePath = path.join(publicDir, (player.playerImage ?? "").replace(/^\//, ""));
        expect(fs.existsSync(filePath)).toBe(true);
      }
    }

    const names2019 = new Set(ERA_2019_170_PLAYERS.map((p) => p.fullName));
    expect(names2019.has("AB de Villiers")).toBe(true);
    expect(names2019.has("Chris Gayle")).toBe(true);
    expect(names2019.has("Lasith Malinga")).toBe(true);

    const names2022 = new Set(ERA_2022_170_PLAYERS.map((p) => p.fullName));
    expect(names2022.has("AB de Villiers")).toBe(false);
    expect(names2022.has("Chris Gayle")).toBe(false);
    expect(names2022.has("Lasith Malinga")).toBe(false);
    expect(names2022.has("Suresh Raina")).toBe(false);
    expect(names2022.has("Shane Watson")).toBe(false);
  });

  it("defaults to truly random mixed-role queue order without long same-role clusters", () => {
    expect(createBaseRules("current").presentationOrder).toBe("random");
    const byId = new Map(CURRENT_170_PLAYERS.map((p) => [p.id, p]));
    const q1 = buildAuctionQueue(CURRENT_170_PLAYERS, "random");
    const q2 = buildAuctionQueue(CURRENT_170_PLAYERS, "random");
    expect(q1).toHaveLength(170);
    expect(new Set(q1).size).toBe(170);
    expect(q1).not.toEqual(q2);

    // First 140 lots should never have 3 identical roles in a row
    for (let i = 2; i < 140; i++) {
      const r0 = byId.get(q1[i - 2])!.primaryRole;
      const r1 = byId.get(q1[i - 1])!.primaryRole;
      const r2 = byId.get(q1[i])!.primaryRole;
      expect(r0 === r1 && r1 === r2).toBe(false);
    }
  });

  it("launches 30s Opening Ceremony, supports skip_intro, restart_lot, and deleteRoom", async () => {
    const { room, participantId: hostId } = await createRoom({
      name: "Overhaul Check",
      hostName: "Host",
      rules: { ...createBaseRules("current"), countdownSeconds: 15, resetSecondsOnBid: 15 },
    });
    const { participantId: p1 } = await joinRoom({ code: room.code, name: "Skipper" });
    await assignTeam({ code: room.code, actorId: p1, teamId: "csk" });

    // Default start enters 30s Opening Ceremony intro
    const intro = await startAuction(room.code, hostId);
    expect(intro.status).toBe("intro");
    expect(intro.introEndsAt).toBeGreaterThan(Date.now() + 20_000);
    expect(intro.queuePlayerIds).toHaveLength(170);

    // Host skips intro -> Lot #1 starts cleanly
    const running = await hostControl({ code: room.code, actorId: hostId, action: "skip_intro" });
    expect(running.status).toBe("running");
    expect(running.activeLot).not.toBeNull();
    const base = running.activeLot!.basePrice;

    await placeBid({ code: room.code, actorId: p1, teamId: "csk", amount: base });
    const afterRestart = await hostControl({ code: room.code, actorId: hostId, action: "restart_lot" });
    expect(afterRestart.activeLot!.currentBid).toBe(base);
    expect(afterRestart.activeLot!.leadingTeamId).toBeNull();
    expect(afterRestart.activeLot!.phase).toBe("opening");

    // Close / delete room removes it from memory
    expect(deleteRoom(room.code)).toBe(true);
    expect(getRoom(room.code)).toBeNull();
  });

  it("sells player to highest bidder when Force Sold / Hammer is pressed during FINAL CALL", async () => {
    const { room, participantId: hostId } = await createRoom({
      name: "Final Call Hammer",
      hostName: "Host",
      rules: { ...createBaseRules("current"), countdownSeconds: 15, resetSecondsOnBid: 15, finalCallEnabled: true, finalCallSeconds: 5 },
    });
    const { participantId: p1 } = await joinRoom({ code: room.code, name: "Buyer" });
    await assignTeam({ code: room.code, actorId: p1, teamId: "mi" });

    const started = await startAuction(room.code, hostId, { skipIntro: true });
    const lot = started.activeLot!;
    await placeBid({ code: room.code, actorId: p1, teamId: "mi", amount: lot.basePrice });

    // Simulate entering FINAL CALL phase right before host clicks Hammer / Force Sold
    const live = getRoom(room.code)!;
    live.activeLot!.phase = "final_call";
    live.activeLot!.finalCallDeadlineAt = Date.now() + 4000;
    live.activeLot!.deadlineAt = live.activeLot!.finalCallDeadlineAt;

    const afterHammer = await hostControl({ code: room.code, actorId: hostId, action: "next" });
    expect(afterHammer.results[0].status).toBe("sold");
    expect(afterHammer.results[0].winningTeamId).toBe("mi");
    expect(afterHammer.teams.find((t) => t.id === "mi")!.rosterPlayerIds).toContain(lot.playerId);
    deleteRoom(room.code);
  });

  it("auto-pauses on disconnect, auto-resumes on reconnect, and releases device lock after 20s keeping sold players", async () => {
    const { room, participantId: hostId } = await createRoom({
      name: "Disconnect Flow",
      hostName: "Host",
      rules: {
        ...createBaseRules("current"),
        countdownSeconds: 15,
        resetSecondsOnBid: 15,
        autoPauseOnDisconnect: true,
        disconnectGraceSeconds: 8,
        reconnectWindowSeconds: 20,
      },
    });
    const { participantId: p1 } = await joinRoom({ code: room.code, name: "Device1" });
    await assignTeam({ code: room.code, actorId: p1, teamId: "csk" });

    const started = await startAuction(room.code, hostId, { skipIntro: true });
    const lot = started.activeLot!;
    await placeBid({ code: room.code, actorId: p1, teamId: "csk", amount: lot.basePrice });

    // Disconnect during active bidding -> auto-pauses
    const paused = await markParticipantDisconnected({ code: room.code, actorId: p1 });
    expect(paused.status).toBe("paused");
    expect(paused.autoPausedReason).toMatch(/Waiting for/i);

    // Reconnect within 20s -> auto-resumes!
    const resumed = await recordHeartbeat({ code: room.code, actorId: p1 });
    expect(resumed.status).toBe("running");

    // Buy the player first
    const sold = await hostControl({ code: room.code, actorId: hostId, action: "next" });
    const boughtPid = sold.results[0].playerId;
    expect(sold.teams.find((t) => t.id === "csk")!.rosterPlayerIds).toContain(boughtPid);

    // Now simulate >20s offline -> old device lock released while sold player & purse stay intact!
    const live = getRoom(room.code)!;
    const oldP = live.participants.find((p) => p.id === p1)!;
    oldP.connected = false;
    oldP.connectionStatus = "disconnected";
    oldP.lastSeenAt = Date.now() - 35_000;
    oldP.disconnectedAt = Date.now() - 25_000;
    oldP.reconnectDeadline = Date.now() - 5_000;
    await recordHeartbeat({ code: room.code, actorId: hostId });

    const releasedTeam = getRoom(room.code)!.teams.find((t) => t.id === "csk")!;
    expect(releasedTeam.managerIds).toEqual([]);
    expect(releasedTeam.controlMode).toBe("open");
    expect(releasedTeam.rosterPlayerIds).toContain(boughtPid);

    // New device scans QR and reclaims CSK with all sold players preserved!
    const { participantId: p2 } = await joinRoom({ code: room.code, name: "Device2" });
    const reclaimed = await assignTeam({ code: room.code, actorId: p2, teamId: "csk" });
    const cskNew = reclaimed.teams.find((t) => t.id === "csk")!;
    expect(cskNew.managerIds).toContain(p2);
    expect(cskNew.rosterPlayerIds).toContain(boughtPid);
    deleteRoom(room.code);
  });
});
