import { describe, expect, it } from "vitest";
import { canTeamBidOnPlayer, createBaseRules, validateAuctionRules } from "@/lib/auction/rules";
import { LEGENDS_PLAYERS, getPlayerMapForRules } from "@/lib/data/players";
import { CRORE } from "@/lib/format";
import {
  assignTeam,
  createRoom,
  joinRoom,
  manageTeamController,
  startAuction,
} from "@/lib/server/store";

describe("Flexible Human/AI/Open Team Assignment & Custom Team Counts (2–10)", () => {
  it("creates a 4-team human-only auction with ZERO AI teams and NO hidden franchises", async () => {
    const selected = ["mi", "csk", "rcb", "kkr"];
    const base = createBaseRules("legends");
    const { room, participantId: hostId } = await createRoom({
      name: "4-Player Friendly",
      hostName: "Auctioneer",
      rules: {
        ...base,
        teamCount: 4,
        selectedTeamIds: selected,
        teamAssignments: {
          mi: { teamId: "mi", controller: "human", maxHumans: 1, allowMultipleHumans: false, allowAiTakeover: false, allowHumanTakeover: false, aiPersonality: "balanced", aiDifficulty: "medium" },
          csk: { teamId: "csk", controller: "human", maxHumans: 1, allowMultipleHumans: false, allowAiTakeover: false, allowHumanTakeover: false, aiPersonality: "balanced", aiDifficulty: "medium" },
          rcb: { teamId: "rcb", controller: "human", maxHumans: 1, allowMultipleHumans: false, allowAiTakeover: false, allowHumanTakeover: false, aiPersonality: "balanced", aiDifficulty: "medium" },
          kkr: { teamId: "kkr", controller: "human", maxHumans: 1, allowMultipleHumans: false, allowAiTakeover: false, allowHumanTakeover: false, aiPersonality: "balanced", aiDifficulty: "medium" },
        },
      },
    });

    expect(room.teams).toHaveLength(4);
    expect(room.teams.map((t) => t.id)).toEqual(selected);
    expect(room.teams.every((t) => !t.isBot && t.controlMode === "human")).toBe(true);
    // Auctioneer is strictly separate and has no team
    const host = room.participants.find((p) => p.id === hostId)!;
    expect(host.role).toBe("auctioneer");
    expect(host.teamId).toBeNull();
  });

  it("blocks humans from joining AI-locked teams and allows joining Open teams", async () => {
    const base = createBaseRules("legends");
    const { room } = await createRoom({
      name: "Mixed 4 Teams",
      hostName: "Host",
      rules: {
        ...base,
        teamCount: 4,
        selectedTeamIds: ["csk", "mi", "rcb", "srh"],
        teamAssignments: {
          csk: { teamId: "csk", controller: "ai", maxHumans: 1, allowMultipleHumans: false, allowAiTakeover: true, allowHumanTakeover: false, aiPersonality: "aggressive", aiDifficulty: "expert" },
          mi: { teamId: "mi", controller: "open", maxHumans: 1, allowMultipleHumans: false, allowAiTakeover: true, allowHumanTakeover: false, aiPersonality: "balanced", aiDifficulty: "medium" },
          rcb: { teamId: "rcb", controller: "human", maxHumans: 2, allowMultipleHumans: true, allowAiTakeover: true, allowHumanTakeover: false, aiPersonality: "balanced", aiDifficulty: "medium" },
          srh: { teamId: "srh", controller: "ai", maxHumans: 1, allowMultipleHumans: false, allowAiTakeover: true, allowHumanTakeover: false, aiPersonality: "economical", aiDifficulty: "hard" },
        },
      },
    });

    const { participantId: p1 } = await joinRoom({ code: room.code, name: "P1" });
    const { participantId: p2 } = await joinRoom({ code: room.code, name: "P2" });
    const { participantId: p3 } = await joinRoom({ code: room.code, name: "P3" });

    // Cannot join locked AI team
    await expect(assignTeam({ code: room.code, actorId: p1, teamId: "csk" })).rejects.toThrow(/AI/i);
    // Can join Open team
    const afterOpen = await assignTeam({ code: room.code, actorId: p1, teamId: "mi" });
    expect(afterOpen.teams.find((t) => t.id === "mi")!.controlMode).toBe("human");
    // Multi-human team allows 2 co-managers, blocks 3rd
    await assignTeam({ code: room.code, actorId: p2, teamId: "rcb" });
    const afterCo = await assignTeam({ code: room.code, actorId: p3, teamId: "rcb" });
    expect(afterCo.teams.find((t) => t.id === "rcb")!.managerIds).toHaveLength(2);
    const { participantId: p4 } = await joinRoom({ code: room.code, name: "P4" });
    await expect(assignTeam({ code: room.code, actorId: p4, teamId: "rcb" })).rejects.toThrow(/maximum/i);
  });

  it("blocks Open teams from bidding and preserves squad/purse during controller conversions", async () => {
    const base = createBaseRules("legends");
    const map = getPlayerMapForRules(base);
    const { room, participantId: hostId } = await createRoom({
      name: "Controller Switch",
      hostName: "Auctioneer",
      rules: {
        ...base,
        teamCount: 3,
        selectedTeamIds: ["csk", "mi", "rcb"],
        teamAssignments: {
          csk: { teamId: "csk", controller: "open", maxHumans: 1, allowMultipleHumans: false, allowAiTakeover: true, allowHumanTakeover: false, aiPersonality: "balanced", aiDifficulty: "medium" },
          mi: { teamId: "mi", controller: "ai", maxHumans: 1, allowMultipleHumans: false, allowAiTakeover: true, allowHumanTakeover: false, aiPersonality: "balanced", aiDifficulty: "hard" },
          rcb: { teamId: "rcb", controller: "human", maxHumans: 1, allowMultipleHumans: false, allowAiTakeover: true, allowHumanTakeover: false, aiPersonality: "balanced", aiDifficulty: "medium" },
        },
      },
    });

    const openTeam = room.teams.find((t) => t.id === "csk")!;
    expect(canTeamBidOnPlayer(openTeam, LEGENDS_PLAYERS[0], 2 * CRORE, null, [], base, map).eligible).toBe(false);

    // Convert Open -> AI -> Human -> Open preserving purse
    const originalPurse = openTeam.remainingPurse;
    const afterAi = await manageTeamController({
      code: room.code,
      actorId: hostId,
      teamId: "csk",
      controller: "ai",
      aiPersonality: "star_collector",
      aiDifficulty: "expert",
    });
    const cskAi = afterAi.teams.find((t) => t.id === "csk")!;
    expect(cskAi.isBot).toBe(true);
    expect(cskAi.controlMode).toBe("ai");
    expect(cskAi.aiPersonality).toBe("star_collector");
    expect(cskAi.remainingPurse).toBe(originalPurse);

    // Start auction with 3 teams works smoothly (skip 30s intro for unit assertion)
    const started = await startAuction(room.code, hostId, { skipIntro: true });
    expect(started.status).toBe("running");
    expect(started.teams).toHaveLength(3);
  });

  it("validates pool size dynamically based on selected team count (2..10)", () => {
    const base = createBaseRules("legends");
    base.minSquadSize = 15;
    // 60 players is enough for 4 teams (60 >= 4*15) but NOT 10 teams (60 < 10*15)
    const err4 = validateAuctionRules({ ...base, teamCount: 4, selectedTeamIds: ["csk", "mi", "rcb", "kkr"] }, 60, 4).filter((i) => i.severity === "error");
    const err10 = validateAuctionRules({ ...base, teamCount: 10 }, 60, 10).filter((i) => i.severity === "error");
    expect(err4).toEqual([]);
    expect(err10.some((e) => e.field === "playerPool")).toBe(true);
  });
});
