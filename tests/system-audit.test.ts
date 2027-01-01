import { describe, expect, it } from "vitest";
import { createBaseRules, getAvailableIncrementSteps, getPresetById } from "@/lib/auction/rules";
import { rankAllTeams } from "@/lib/auction/evaluation";
import { getPlayerMapForRules } from "@/lib/data/players";
import { CRORE, FRANCHISES, LAKH } from "@/lib/format";
import {
  assignTeam,
  createRoom,
  executeAuctioneerOverride,
  getRoom,
  hostControl,
  joinRoom,
  passCurrentLot,
  placeBid,
  startAuction,
} from "@/lib/server/store";
import type { TeamAssignmentConfig } from "@/lib/types";

function mkAssign(
  ids: string[],
  fn: (id: string, idx: number) => TeamAssignmentConfig["controller"]
): Record<string, TeamAssignmentConfig> {
  const out: Record<string, TeamAssignmentConfig> = {};
  ids.forEach((id, idx) => {
    out[id] = {
      teamId: id,
      controller: fn(id, idx),
      maxHumans: 1,
      allowMultipleHumans: false,
      allowAiTakeover: true,
      allowHumanTakeover: false,
      aiPersonality: "balanced",
      aiDifficulty: "medium",
    };
  });
  return out;
}

describe("System Audit Regression Tests", () => {
  it("rejects invalid bid increments (e.g. +₹1) and accepts minimum configured step", async () => {
    const base = {
      ...getPresetById("official-ipl-2027").rules,
      teamCount: 4,
      selectedTeamIds: ["csk", "mi", "rcb", "kkr"],
      minSquadSize: 4,
      maxSquadSize: 10,
      countdownSeconds: 30,
      resetSecondsOnBid: 30,
      teamAssignments: mkAssign(["csk", "mi", "rcb", "kkr"], () => "human"),
    };
    const { room, participantId: hostId } = await createRoom({ name: "Inc Check", hostName: "Host", rules: base });
    const { participantId: p1 } = await joinRoom({ code: room.code, name: "C1" });
    const { participantId: p2 } = await joinRoom({ code: room.code, name: "C2" });
    await assignTeam({ code: room.code, actorId: p1, teamId: "csk" });
    await assignTeam({ code: room.code, actorId: p2, teamId: "mi" });

    const started = await startAuction(room.code, hostId, { skipIntro: true });
    const lot = started.activeLot!;
    await placeBid({ code: room.code, actorId: p1, teamId: "csk", amount: lot.basePrice });

    const minStep = getAvailableIncrementSteps(lot.basePrice, started.rules)[0];
    // Illegal +₹1 raise MUST be rejected
    await expect(
      placeBid({ code: room.code, actorId: p2, teamId: "mi", amount: lot.basePrice + 1 })
    ).rejects.toThrow(/increment/i);

    // Legal +minStep raise MUST succeed
    const raised = await placeBid({
      code: room.code,
      actorId: p2,
      teamId: "mi",
      amount: lot.basePrice + minStep,
    });
    expect(raised.activeLot!.currentBid).toBe(lot.basePrice + minStep);
    expect(raised.activeLot!.leadingTeamId).toBe("mi");
  });

  it("blocks Auctioneer from passing a human team's turn in multiplayer mode", async () => {
    const base = {
      ...createBaseRules("legends"),
      teamCount: 2,
      selectedTeamIds: ["csk", "mi"],
      minSquadSize: 4,
      maxSquadSize: 10,
      countdownSeconds: 30,
      resetSecondsOnBid: 30,
      teamAssignments: mkAssign(["csk", "mi"], () => "human"),
    };
    const { room, participantId: hostId } = await createRoom({ name: "Pass Guard", hostName: "Auctioneer", rules: base });
    const { participantId: p1 } = await joinRoom({ code: room.code, name: "C1" });
    await assignTeam({ code: room.code, actorId: p1, teamId: "csk" });
    await startAuction(room.code, hostId, { skipIntro: true });

    await expect(
      passCurrentLot({ code: room.code, actorId: hostId, teamId: "csk" })
    ).rejects.toThrow(/cannot pass for another team/i);
  });

  it("preserves exact remaining time when pausing & resuming during FINAL CALL", async () => {
    const base = {
      ...createBaseRules("legends"),
      teamCount: 2,
      selectedTeamIds: ["csk", "mi"],
      minSquadSize: 4,
      maxSquadSize: 10,
      countdownSeconds: 30,
      resetSecondsOnBid: 30,
      finalCallEnabled: true,
      finalCallSeconds: 5,
      teamAssignments: mkAssign(["csk", "mi"], () => "human"),
    };
    const { room, participantId: hostId } = await createRoom({ name: "FC Pause", hostName: "Host", rules: base });
    await startAuction(room.code, hostId, { skipIntro: true });

    const live = getRoom(room.code)!;
    live.activeLot!.phase = "final_call";
    live.activeLot!.finalCallDeadlineAt = Date.now() + 3200;
    live.activeLot!.deadlineAt = live.activeLot!.finalCallDeadlineAt;

    const paused = await hostControl({ code: room.code, actorId: hostId, action: "pause" });
    expect(paused.status).toBe("paused");
    expect(paused.activeLot!.deadlineAt).toBeNull();
    expect(paused.activeLot!.finalCallDeadlineAt).toBeNull();
    expect(paused.activeLot!.remainingMsOnPause).toBeGreaterThan(1500);

    const resumed = await hostControl({ code: room.code, actorId: hostId, action: "resume" });
    expect(resumed.status).toBe("running");
    expect(resumed.activeLot!.phase).toBe("final_call");
    expect(resumed.activeLot!.finalCallDeadlineAt).toBeGreaterThan(Date.now());
  });

  it("runs complete 4-human / 0-AI auction sale, reversal (single refund), and ranks exactly 4 teams", async () => {
    const ids = ["mi", "csk", "rcb", "kkr"];
    const base = {
      ...createBaseRules("legends"),
      teamCount: 4,
      selectedTeamIds: ids,
      minSquadSize: 4,
      maxSquadSize: 10,
      countdownSeconds: 30,
      resetSecondsOnBid: 30,
      teamAssignments: mkAssign(ids, () => "human"),
    };
    const { room, participantId: hostId } = await createRoom({ name: "4H Zero AI", hostName: "Host", rules: base });
    const players: string[] = [];
    for (let i = 0; i < 4; i++) {
      const j = await joinRoom({ code: room.code, name: `Player ${i + 1}` });
      await assignTeam({ code: room.code, actorId: j.participantId, teamId: ids[i] });
      players.push(j.participantId);
    }

    const started = await startAuction(room.code, hostId, { skipIntro: true });
    expect(started.teams).toHaveLength(4);
    expect(started.teams.every((t) => !t.isBot)).toBe(true);

    const lotPlayerId = started.activeLot!.playerId;
    const baseP = started.activeLot!.basePrice;
    await placeBid({ code: room.code, actorId: players[0], teamId: "mi", amount: baseP });

    // Force sell to MI for ₹5 Cr
    const sold = await executeAuctioneerOverride({
      code: room.code,
      actorId: hostId,
      action: "force_sell",
      teamId: "mi",
      price: 5 * CRORE,
    });
    expect(sold.teams.find((t) => t.id === "mi")!.remainingPurse).toBe(base.startingPurse - 5 * CRORE);

    // Reverse sale once -> exact refund
    const reversed = await executeAuctioneerOverride({
      code: room.code,
      actorId: hostId,
      action: "reverse_sale",
      playerId: lotPlayerId,
    });
    expect(reversed.teams.find((t) => t.id === "mi")!.remainingPurse).toBe(base.startingPurse);

    // Double reversal MUST fail
    await expect(
      executeAuctioneerOverride({
        code: room.code,
        actorId: hostId,
        action: "reverse_sale",
        playerId: lotPlayerId,
      })
    ).rejects.toThrow();

    // Rankings contain EXACTLY 4 teams (Auctioneer excluded)
    const rankings = rankAllTeams(reversed.teams, getPlayerMapForRules(reversed.rules), reversed.rules);
    expect(rankings).toHaveLength(4);
  });

  it("verifies 10-AI and Mixed 4H/6AI room configurations match exact counts", async () => {
    const all10 = FRANCHISES.map((f) => f.id);
    const { room: r10 } = await createRoom({
      name: "10 AI Sim",
      hostName: "Observer",
      rules: {
        ...createBaseRules("legends"),
        teamCount: 10,
        selectedTeamIds: all10,
        teamAssignments: mkAssign(all10, () => "ai"),
      },
    });
    expect(r10.teams.filter((t) => t.isBot)).toHaveLength(10);

    const { room: rMix } = await createRoom({
      name: "4H 6AI Mix",
      hostName: "Auctioneer",
      rules: {
        ...createBaseRules("legends"),
        teamCount: 10,
        selectedTeamIds: all10,
        teamAssignments: mkAssign(all10, (_, idx) => (idx < 4 ? "human" : "ai")),
      },
    });
    expect(rMix.teams.filter((t) => t.controlMode === "human")).toHaveLength(4);
    expect(rMix.teams.filter((t) => t.controlMode === "ai" && t.isBot)).toHaveLength(6);

    // Sanity check LAKH import used cleanly for integer math invariant
    expect(50 * LAKH).toBe(5_000_000);
  });
});
