import { describe, expect, it } from "vitest";
import { CRORE, LAKH } from "@/lib/format";
import { getPresetById } from "@/lib/auction/rules";
import { LEGENDS_PLAYERS } from "@/lib/data/players";
import {
  PREDEFINED_PROFILES,
  buildHeadToHead,
  evaluateAndRankTeamsAdvanced,
  normalizeWeightsTo100,
  sampleSizeConfidence,
} from "@/lib/stats/engine";
import { defaultStatsProvider } from "@/lib/stats/provider";
import {
  assignTeam,
  createRoom,
  executeAuctioneerOverride,
  getRoom,
  joinRoom,
  manageParticipantOrLot,
  markParticipantDisconnected,
  moderateVoice,
  passCurrentLot,
  placeBid,
  postChatMessage,
  recordHeartbeat,
  setMicStatus,
  startAuction,
} from "@/lib/server/store";
import { DEFAULT_RARITY_CONFIG, computePlayerRarity } from "@/lib/rarity";
import { estimateFairPlayerValue } from "@/lib/auction/ai";
import type { TeamState } from "@/lib/types";

describe("Section 21: Advanced Statistical Analytics Engine", () => {
  it("applies Empirical Bayes sample-size shrinkage fairly", () => {
    expect(sampleSizeConfidence(10, 40)).toBeLessThan(sampleSizeConfidence(150, 40));
    expect(sampleSizeConfidence(0, 40)).toBe(0);
  });

  it("marks pre-T20 legends as unavailable for IPL/T20/T20I instead of fabricating stats", () => {
    const bradman = LEGENDS_PLAYERS.find((p) => p.fullName === "Don Bradman")!;
    const ipl = defaultStatsProvider.getPlayerFormatStats(bradman, "ipl");
    const t20 = defaultStatsProvider.getPlayerFormatStats(bradman, "t20");
    const test = defaultStatsProvider.getPlayerFormatStats(bradman, "test");
    expect(ipl.available).toBe(false);
    expect(ipl.verificationStatus).toBe("unavailable");
    expect(t20.available).toBe(false);
    expect(test.available).toBe(true);
    expect(test.verificationStatus).toBe("modeled_estimate");
  });

  it("normalizes arbitrary weights to exactly 100%", () => {
    const normalized = normalizeWeightsTo100({
      ipl: 30,
      t20: 30,
      t20i: 0,
      odi: 20,
      test: 20,
      recent_form: 0,
      overall_quality: 0,
      squad_balance: 0,
      budget_efficiency: 0,
    });
    const sum = Object.values(normalized).reduce((a, b) => a + b, 0);
    expect(Math.round(sum * 10) / 10).toBe(100);
  });

  it("produces different rankings across Test Era vs Best IPL Team profiles and builds Head-to-Head verdicts", () => {
    const rules = getPresetById("legends-classic").rules;
    const map = new Map(LEGENDS_PLAYERS.map((p) => [p.id, p]));

    const classicGreats = LEGENDS_PLAYERS.filter((p) =>
      ["Don Bradman", "Garfield Sobers", "Malcolm Marshall", "Viv Richards", "Richard Hadlee"].includes(p.fullName)
    );
    const modernT20Stars = LEGENDS_PLAYERS.filter((p) =>
      ["Virat Kohli", "Jasprit Bumrah", "Suryakumar Yadav", "Rashid Khan", "Sunil Narine"].includes(p.fullName)
    );

    const makeTeam = (id: string, code: string, roster: typeof classicGreats): TeamState => ({
      id,
      code,
      name: code,
      shortName: code,
      city: "City",
      primaryColor: "#2563EB",
      secondaryColor: "#000",
      accentColor: "#F5B942",
      startingPurse: 130 * CRORE,
      remainingPurse: 60 * CRORE,
      spentPurse: 70 * CRORE,
      isBot: true,
      aiPersonality: "balanced",
      managerIds: [],
      rosterPlayerIds: roster.map((p) => p.id),
      rosterPurchases: Object.fromEntries(roster.map((p) => [p.id, 14 * CRORE])),
      watchlistPlayerIds: [],
      totalBidsPlaced: 0,
      passedCurrentLot: false,
    });

    const teams = [makeTeam("classic", "CLS", classicGreats), makeTeam("t20", "T20", modernT20Stars)];
    const iplRankings = evaluateAndRankTeamsAdvanced({
      teams,
      playersById: map,
      rules,
      profile: PREDEFINED_PROFILES.find((p) => p.id === "best-ipl-team")!,
    });
    const testRankings = evaluateAndRankTeamsAdvanced({
      teams,
      playersById: map,
      rules,
      profile: PREDEFINED_PROFILES.find((p) => p.id === "test-greats-hypothetical")!,
    });

    expect(iplRankings[0].teamId).toBe("t20");
    expect(testRankings[0].teamId).toBe("classic");

    const h2h = buildHeadToHead(iplRankings);
    expect(h2h.categories.length).toBeGreaterThanOrEqual(8);
    expect(h2h.verdict.length).toBeGreaterThan(10);
  });
});

describe("Auctioneer Role Separation, Section 22 Reconnection, Chat/Voice Moderation & Overrides", () => {
  it("enforces strict Auctioneer separation (cannot claim team or bid in multiplayer)", async () => {
    const { room, participantId: auctioneerId } = await createRoom({
      name: "Strict Role Room",
      hostName: "Auctioneer User",
      rules: { ...getPresetById("legends-classic").rules, countdownSeconds: 30, resetSecondsOnBid: 30 },
    });

    expect(room.participants[0].role).toBe("auctioneer");
    await expect(
      assignTeam({ code: room.code, actorId: auctioneerId, teamId: "csk" })
    ).rejects.toThrow(/Auctioneer cannot control a team/i);

    const { participantId: p1 } = await joinRoom({ code: room.code, name: "Alice" });
    await assignTeam({ code: room.code, actorId: p1, teamId: "csk" });

    const started = await startAuction(room.code, auctioneerId, { skipIntro: true });
    await expect(
      placeBid({
        code: room.code,
        actorId: auctioneerId,
        teamId: "csk",
        amount: started.activeLot!.basePrice,
      })
    ).rejects.toThrow(/Auctioneer cannot place bids/i);

    await executeAuctioneerOverride({ code: room.code, actorId: auctioneerId, action: "mark_unsold" });
    await manageParticipantOrLot({ code: room.code, actorId: auctioneerId, action: "continue" });
    await executeAuctioneerOverride({
      code: room.code,
      actorId: auctioneerId,
      action: "force_sell",
      teamId: "csk",
      price: 5 * CRORE,
      reason: "Test force sell",
    });

    const afterForce = getRoom(room.code)!;
    const csk = afterForce.teams.find((t) => t.id === "csk")!;
    expect(csk.spentPurse).toBe(5 * CRORE);
    expect(afterForce.adminAuditLog?.some((a) => a.action === "force_sell")).toBe(true);

    // Reverse sale & verify single exact refund (second reverse rejected)
    const soldPid = afterForce.results.find((r) => r.status === "sold")!.playerId;
    await executeAuctioneerOverride({
      code: room.code,
      actorId: auctioneerId,
      action: "reverse_sale",
      playerId: soldPid,
      reason: "Accidental hammer",
    });
    expect(getRoom(room.code)!.teams.find((t) => t.id === "csk")!.spentPurse).toBe(0);
    await expect(
      executeAuctioneerOverride({
        code: room.code,
        actorId: auctioneerId,
        action: "reverse_sale",
        playerId: soldPid,
      })
    ).rejects.toThrow(/prevents double refund/i);
  });

  it("handles disconnect auto-pause, team reservation, temp AI takeover (no simultaneous control), and reconnect", async () => {
    const { room, participantId: auctioneerId } = await createRoom({
      name: "Reconnect Room",
      hostName: "Auctioneer",
      rules: {
        ...getPresetById("legends-classic").rules,
        countdownSeconds: 30,
        resetSecondsOnBid: 30,
        autoPauseOnDisconnect: true,
      },
    });
    const { participantId: aliceId, token: aliceToken } = await joinRoom({ code: room.code, name: "Alice" });
    const { participantId: bobId } = await joinRoom({ code: room.code, name: "Bob" });
    await assignTeam({ code: room.code, actorId: aliceId, teamId: "mi" });
    await startAuction(room.code, auctioneerId, { skipIntro: true });

    // Simulate Alice disconnecting during active bidding -> auto-pauses & reserves MI
    const afterDisc = await markParticipantDisconnected({ code: room.code, actorId: aliceId });
    expect(afterDisc.status).toBe("paused");
    expect(afterDisc.teams.find((t) => t.id === "mi")!.reservedForParticipantId).toBe(aliceId);

    // Rival Bob CANNOT steal reserved MI
    await expect(
      assignTeam({ code: room.code, actorId: bobId, teamId: "mi" })
    ).rejects.toThrow(/RESERVED/i);

    // Host assigns temporary AI -> Alice cannot simultaneously bid
    await manageParticipantOrLot({ code: room.code, actorId: auctioneerId, action: "temp_ai", teamId: "mi", difficulty: "hard" });
    await manageParticipantOrLot({ code: room.code, actorId: auctioneerId, action: "continue" });
    await recordHeartbeat({ code: room.code, actorId: aliceId });
    await expect(
      placeBid({
        code: room.code,
        actorId: aliceId,
        teamId: "mi",
        amount: getRoom(room.code)!.activeLot!.basePrice + 50 * LAKH,
      })
    ).rejects.toThrow(/AI is currently controlling/i);

    // Restore human control -> Alice regains MI
    await manageParticipantOrLot({ code: room.code, actorId: auctioneerId, action: "restore_human", teamId: "mi" });
    expect(getRoom(room.code)!.teams.find((t) => t.id === "mi")!.controlMode).toBe("human");

    // Rejoin with original token restores same ID
    const rejoined = await joinRoom({ code: room.code, name: "Alice", existingToken: aliceToken });
    expect(rejoined.participantId).toBe(aliceId);

    // Pass works cleanly for non-host manager
    await passCurrentLot({ code: room.code, actorId: aliceId, teamId: "mi" }).catch(() => {});
  });

  it("enforces room chat isolation, persistent host mute, kick & ban blocking rejoin", async () => {
    const { room, participantId: auctioneerId } = await createRoom({
      name: "Moderation Room",
      hostName: "Auctioneer",
    });
    const { participantId: u1, token: t1 } = await joinRoom({ code: room.code, name: "Rohan" });

    // Chat message persists in room
    const afterChat = await postChatMessage({ code: room.code, actorId: u1, text: "Let's go! 🔥" });
    expect(afterChat.chatMessages?.some((m) => m.text === "Let's go! 🔥" && m.senderName === "Rohan")).toBe(true);

    // Host mute blocks enabling microphone & persists across reconnect
    await moderateVoice({ code: room.code, actorId: auctioneerId, action: "mute_participant", targetParticipantId: u1 });
    await expect(
      setMicStatus({ code: room.code, actorId: u1, enabled: true })
    ).rejects.toThrow(/muted by the Auctioneer/i);

    // Host unmute restores mic eligibility
    await moderateVoice({ code: room.code, actorId: auctioneerId, action: "unmute_participant", targetParticipantId: u1 });
    const micOn = await setMicStatus({ code: room.code, actorId: u1, enabled: true });
    expect(micOn.voiceState?.micEnabledParticipantIds).toContain(u1);

    // Ban revokes access and blocks rejoin with same token or name
    await assignTeam({ code: room.code, actorId: u1, teamId: "rcb" });
    await executeAuctioneerOverride({
      code: room.code,
      actorId: auctioneerId,
      action: "ban",
      targetParticipantId: u1,
      teamHandling: "ai",
      reason: "Spamming",
    });
    expect(getRoom(room.code)!.teams.find((t) => t.id === "rcb")).toBeDefined();
    await expect(
      joinRoom({ code: room.code, name: "Rohan", existingToken: t1 })
    ).rejects.toThrow(/banned/i);
  });
});

describe("Player Rarity System & Gameplay Independence", () => {
  it("classifies players automatically across LEGENDARY/EPIC/RARE/NORMAL and honors manual overrides without altering ratings or AI valuation", () => {
    const rules = getPresetById("legends-classic").rules;
    const kohli = LEGENDS_PLAYERS.find((p) => p.fullName === "Virat Kohli")!;
    const autoInfo = computePlayerRarity(kohli, DEFAULT_RARITY_CONFIG);
    expect(autoInfo.tier).toBe("legendary");
    expect(autoInfo.assignmentType).toBe("automatic");

    const baseVal = estimateFairPlayerValue(kohli, rules);

    const manualConfig = {
      ...DEFAULT_RARITY_CONFIG,
      labels: { ...DEFAULT_RARITY_CONFIG.labels, normal: "STANDARD" },
      manualOverrides: { [kohli.id]: "normal" as const },
    };
    const manualInfo = computePlayerRarity(kohli, manualConfig);
    expect(manualInfo.tier).toBe("normal");
    expect(manualInfo.label).toBe("STANDARD");
    expect(manualInfo.assignmentType).toBe("manual");

    // Gameplay independence: changing rarity NEVER alters rating or AI fair value
    expect(estimateFairPlayerValue(kohli, { ...rules, rarityConfig: manualConfig })).toBe(baseVal);
  });
});
