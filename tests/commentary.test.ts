import { describe, expect, it } from "vitest";
import { ALL_COMMENTARY_COUNT, CommentaryDirector } from "@/lib/audio/commentary";

describe("IPL-Style Dynamic Commentary Engine", () => {
  it("provides well over 20 unique commentary phrases", () => {
    expect(ALL_COMMENTARY_COUNT).toBeGreaterThanOrEqual(35);
  });

  it("dynamically inserts custom team names, player names, and exact prices", () => {
    const dir = new CommentaryDirector();
    const bidLine = dir.generateLine("team_bid", { team: "Jaipur Jaguars", price: "₹8.5 Cr" });
    expect(bidLine).toContain("Jaipur Jaguars");

    const soldLine = dir.generateLine("sold", { teamName: "Mumbai Indians", price: "₹28 Cr" });
    expect(soldLine).toContain("SOLD!");
    expect(soldLine).toContain("Mumbai Indians");
    expect(soldLine).toContain("₹28 Cr");

    const unsoldLine = dir.generateLine("unsold", { player: "Test Batter" });
    expect(unsoldLine.toLowerCase()).toContain("unsold");
    expect(unsoldLine).toContain("Test Batter");

    const fcBid = dir.generateLine("final_call_bid", { team: "Delhi", price: "₹5 Cr" });
    expect(fcBid).toContain("Delhi");
  });

  it("deduplicates event IDs so reconnected users never replay old commentary", () => {
    const dir = new CommentaryDirector();
    expect(dir.canPlayEvent("evt-101", 0, true)).toBe(true);
    expect(dir.canPlayEvent("evt-101", 0, true)).toBe(false);
    expect(dir.canPlayEvent("evt-102", 0, true)).toBe(true);
  });
});
