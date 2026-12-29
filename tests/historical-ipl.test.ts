import { describe, expect, it } from "vitest";
import {
  CANONICAL_HISTORICAL_PLAYERS,
  HISTORICAL_SEASONS,
  getAllSeasonVerificationReports,
  getHistoricalSeasonMeta,
  getRecordsForSeason,
  getSeasonPlayers,
  getSeasonSquadChanges,
} from "@/data/historical-ipl";
import {
  buildHistoricalSeasonPlayers,
  getPoolForRules,
  isHistoricalMode,
} from "@/lib/data/players";
import { decideBotAction } from "@/lib/auction/ai";
import { getPresetById, validateAuctionRules } from "@/lib/auction/rules";
import { CRORE, LAKH } from "@/lib/format";
import { createRoom } from "@/lib/server/store";
import type { HistoricalSeasonMode } from "@/lib/types";

describe("Complete Historical IPL Squad Pools (2022, 2023, 2024, 2025)", () => {
  it("loads all 4 seasons with complete 10-franchise squads (>240 players each) and zero duplicates", () => {
    expect(HISTORICAL_SEASONS).toHaveLength(4);
    expect(getHistoricalSeasonMeta("ipl-2022").totalPurse).toBe(90 * CRORE);
    expect(getHistoricalSeasonMeta("ipl-2023").totalPurse).toBe(95 * CRORE);
    expect(getHistoricalSeasonMeta("ipl-2024").totalPurse).toBe(100 * CRORE);
    expect(getHistoricalSeasonMeta("ipl-2025").totalPurse).toBe(120 * CRORE);
    expect(CANONICAL_HISTORICAL_PLAYERS.length).toBeGreaterThan(350);

    const reports = getAllSeasonVerificationReports();
    expect(reports).toHaveLength(4);
    for (const rep of reports) {
      expect(rep.totalOfficialSquadPlayers).toBeGreaterThanOrEqual(240);
      expect(rep.duplicateIdentitiesCount).toBe(0);
      expect(Object.keys(rep.franchiseSquadCounts)).toHaveLength(10);
      for (const [, count] of Object.entries(rep.franchiseSquadCounts)) {
        expect(count).toBeGreaterThanOrEqual(20);
      }
      // Guarantee zero placeholder names ("N/a", "—", etc.)
      const players = getSeasonPlayers(rep.seasonId, "draft");
      expect(players.every((p) => !/n\/a|none|tbd|^\W+$/i.test(p.fullName.trim()))).toBe(true);
      const changes = getSeasonSquadChanges(rep.seasonId);
      expect(changes.every((c) => !/n\/a|none|tbd|^\W+$/i.test(c.playerName.trim()))).toBe(true);
    }
  });

  it("includes retained, drafted, traded, auction purchases, and replacement signings separately", () => {
    const p22 = getSeasonPlayers("ipl-2022", "draft");
    expect(p22.some((x) => x.acquisitionCategory === "RETAINED" && x.fullName === "Virat Kohli" && x.retainedSalary === 15 * CRORE && x.auctionPurchasePrice === null)).toBe(true);
    expect(p22.some((x) => x.acquisitionCategory === "DRAFTED" && x.teamCode === "LSG" && x.fullName === "KL Rahul")).toBe(true);
    expect(p22.some((x) => x.acquisitionCategory === "AUCTION_PURCHASE" && x.fullName === "Ishan Kishan" && x.auctionPurchasePrice === 15.25 * CRORE)).toBe(true);
    expect(p22.some((x) => x.acquisitionCategory === "REPLACEMENT_SIGNING" && x.fullName === "Matheesha Pathirana" && x.teamCode === "CSK")).toBe(true);
    expect(p22.some((x) => x.acquisitionCategory === "UNSOLD" && x.fullName === "Suresh Raina")).toBe(true);

    const p23 = getSeasonPlayers("ipl-2023", "draft");
    expect(p23.filter((x) => x.acquisitionCategory === "RETAINED").length).toBeGreaterThan(140);
    expect(p23.filter((x) => x.acquisitionCategory === "TRADED").length).toBeGreaterThanOrEqual(5);
    expect(p23.filter((x) => x.acquisitionCategory === "REPLACEMENT_SIGNING").length).toBeGreaterThanOrEqual(15);

    const p24 = getSeasonPlayers("ipl-2024", "draft");
    expect(p24.some((x) => x.acquisitionCategory === "TRADED" && x.fullName === "Hardik Pandya" && x.teamCode === "MI")).toBe(true);
    expect(p24.some((x) => x.acquisitionCategory === "TRADED" && x.fullName === "Cameron Green" && x.teamCode === "RCB")).toBe(true);
    expect(getSeasonSquadChanges("ipl-2024").some((c) => c.changeType === "TRADE")).toBe(true);
    expect(getSeasonSquadChanges("ipl-2024").some((c) => c.changeType === "REPLACEMENT")).toBe(true);

    const p25 = getSeasonPlayers("ipl-2025", "draft");
    expect(p25.some((x) => x.acquisitionCategory === "RETAINED" && x.fullName === "Heinrich Klaasen" && x.retainedSalary === 23 * CRORE)).toBe(true);
    expect(p25.some((x) => x.acquisitionCategory === "AUCTION_PURCHASE" && x.fullName === "Rishabh Pant" && x.auctionPurchasePrice === 27 * CRORE)).toBe(true);
    expect(p25.filter((x) => x.acquisitionCategory === "REPLACEMENT_SIGNING").length).toBeGreaterThanOrEqual(20);

    // Backwards-compatible legacy view still works
    expect(getRecordsForSeason("ipl-2025").length).toBeGreaterThanOrEqual(240);
  });

  it("maintains single canonical player identity across seasons and isolates retained salaries from auction bids", () => {
    const seasons: HistoricalSeasonMode[] = ["ipl-2022", "ipl-2023", "ipl-2024", "ipl-2025"];
    const kohliIds = seasons.map((sid) => {
      const k = getSeasonPlayers(sid, "draft").find((p) => p.fullName === "Virat Kohli")!;
      expect(k.auctionPurchasePrice).toBeNull();
      expect(k.retainedSalary).not.toBeNull();
      return k.playerId;
    });
    expect(new Set(kohliIds).size).toBe(1);

    const kohli25 = buildHistoricalSeasonPlayers("ipl-2025", "draft").find((p) => p.fullName === "Virat Kohli")!;
    expect(kohli25.officialAuctionPrice).toBeNull(); // MUST NOT invent auction price for retained player!
    expect(kohli25.careerStats.retainedSalary).toBe(21 * CRORE);
    expect(kohli25.careerStats.cutoffYear).toBe(2025);
  });

  it("strictly separates Mode A (Complete Squad Pool) from Mode B (Recreate Original Auction)", () => {
    const complete22 = buildHistoricalSeasonPlayers("ipl-2022", "draft");
    const recreate22 = buildHistoricalSeasonPlayers("ipl-2022", "recreate");
    expect(complete22.length).toBeGreaterThan(recreate22.length);
    expect(recreate22.every((p) => p.acquisitionStatus === "Auction Purchase" || p.acquisitionStatus === "Unsold")).toBe(true);
    expect(complete22.some((p) => p.acquisitionStatus === "Retained")).toBe(true);
    expect(complete22.some((p) => p.acquisitionStatus === "Pre-Auction Draft")).toBe(true);
    expect(complete22.some((p) => p.acquisitionStatus === "Replacement Signing")).toBe(true);

    const p24 = buildHistoricalSeasonPlayers("ipl-2024", "recreate");
    const starc = p24.find((p) => p.fullName === "Mitchell Starc")!;
    expect(starc.officialAuctionPrice).toBe(24.75 * CRORE);
    expect(starc.currentFranchise).toBe("KKR");
    expect(isHistoricalMode("ipl-2024")).toBe(true);
    expect(isHistoricalMode("legends")).toBe(false);
  });

  it("validates all 4 historical presets and confirms AI Director bids on retained players in Mode A", async () => {
    for (const id of ["ipl-2022-mega", "ipl-2023-mini", "ipl-2024-mini", "ipl-2025-mega"]) {
      const preset = getPresetById(id);
      const pool = getPoolForRules(preset.rules);
      const teamCount = preset.rules.teamCount ?? 10;
      const errors = validateAuctionRules(preset.rules, pool.length, teamCount).filter((i) => i.severity === "error");
      expect(errors).toEqual([]);
      expect(preset.rules.dataCutoffYear).toBeGreaterThanOrEqual(2022);
      expect(preset.rules.dataCutoffYear).toBeLessThanOrEqual(2025);
    }

    const rules25 = {
      ...getPresetById("ipl-2025-mega").rules,
      historicalPlayStyle: "draft" as const,
    };
    const { room } = await createRoom({
      name: "2025 Complete Squad Test",
      hostName: "Auctioneer",
      rules: rules25,
    });
    expect(room.rules.mode).toBe("ipl-2025");
    expect(room.rules.startingPurse).toBe(120 * CRORE);

    const pool25 = getPoolForRules(room.rules);
    const map25 = new Map(pool25.map((p) => [p.id, p]));
    const kohli = pool25.find((p) => p.fullName === "Virat Kohli")!;
    expect(kohli.acquisitionStatus).toBe("Retained");

    // AI Auction Director must be able to bid on retained players in Complete Squad Pool mode
    const aiDecision = decideBotAction(
      room.teams[0],
      kohli,
      {
        lotIndex: 1,
        playerId: kohli.id,
        round: 1,
        phase: "bidding",
        basePrice: 200 * LAKH,
        currentBid: 200 * LAKH,
        leadingTeamId: null,
        bidVersion: 0,
        startedAt: Date.now(),
        deadlineAt: null,
        remainingMsOnPause: null,
        passedTeamIds: [],
        bids: [],
      },
      room.rules,
      map25,
      pool25.map((p) => p.id),
      room.teams
    );
    expect(aiDecision.action).toBe("bid");
    expect(aiDecision.maxAcceptableBid).toBeGreaterThan(200 * LAKH);
  });
});
