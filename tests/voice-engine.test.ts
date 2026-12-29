import { describe, expect, it } from "vitest";
import {
  ALL_COMMENTARY_COUNT,
  CommentaryDirector,
  formatSpokenINR,
} from "@/lib/audio/commentary";
import { CRORE, LAKH } from "@/lib/format";

describe("Auctioneer Voice & Spoken Commentary Engine", () => {
  it("formats rupee amounts naturally for spoken TTS", () => {
    expect(formatSpokenINR(0)).toBe("zero rupees");
    expect(formatSpokenINR(2 * CRORE)).toBe("2 crore");
    expect(formatSpokenINR(19 * CRORE + 75 * LAKH)).toBe("19 crore 75 lakh");
    expect(formatSpokenINR(50 * LAKH)).toBe("50 lakh");
  });

  it("includes 45+ unique lines across every requested spoken auction category", () => {
    expect(ALL_COMMENTARY_COUNT).toBeGreaterThanOrEqual(45);
    const d = new CommentaryDirector();
    expect(d.generateLine("auction_start", {})).toMatch(/auction/i);
    expect(d.generateLine("legendary_intro", { player: "Sachin Tendulkar", price: "2 crore" })).toContain("Sachin Tendulkar");
    expect(d.generateLine("team_bid", { team: "Mumbai", price: "5 crore" })).toContain("Mumbai");
    expect(d.generateLine("going_once", { team: "Chennai", price: "8 crore" })).toMatch(/going once/i);
    expect(d.generateLine("going_twice", { price: "8 crore" })).toMatch(/going twice/i);
    expect(d.generateLine("sold", { teamName: "Royal Challengers Bengaluru", player: "Virat Kohli", price: "18 crore" })).toMatch(/SOLD/i);
    expect(d.generateLine("unsold", { player: "Test Player" })).toMatch(/unsold/i);
    expect(d.generateLine("auction_paused", {})).toMatch(/paused/i);
    expect(d.generateLine("auction_resumed", {})).toMatch(/resumes/i);
    expect(d.generateLine("auction_complete", {})).toMatch(/complete/i);
  });

  it("respects commentary frequency filtering and event-ID deduplication", () => {
    const d = new CommentaryDirector();
    expect(
      d.shouldAnnounceBid("all_bids", {
        isOpening: false, isBattle: false, isLargeJump: false, isHighValue: false, wasFinalCall: false,
      })
    ).toBe(true);
    expect(
      d.shouldAnnounceBid("important_only", {
        isOpening: false, isBattle: false, isLargeJump: false, isHighValue: false, wasFinalCall: false,
      })
    ).toBe(false);
    expect(
      d.shouldAnnounceBid("important_only", {
        isOpening: false, isBattle: true, isLargeJump: false, isHighValue: false, wasFinalCall: false,
      })
    ).toBe(true);

    expect(d.canPlayEvent("ev-1", 0, true)).toBe(true);
    expect(d.canPlayEvent("ev-1", 0, true)).toBe(false);
  });
});
