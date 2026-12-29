import { describe, expect, it } from "vitest";
import {
  ACCENT_OPTIONS,
  DELIVERY_STYLE_META,
  VOICE_PREVIEW_SCRIPT,
  VOICE_PROFILES,
  getDeliveryForEvent,
} from "@/lib/audio/voice-profiles";
import { AuctioneerVoiceEngine } from "@/lib/audio/voice-engine";

describe("Premium AI Auctioneer Voice Studio", () => {
  it("preserves 6+ male and 6+ female announcer profiles across expanded library", () => {
    const males = VOICE_PROFILES.filter((v) => v.gender === "male");
    const females = VOICE_PROFILES.filter((v) => v.gender === "female");
    expect(males.length).toBeGreaterThanOrEqual(6);
    expect(females.length).toBeGreaterThanOrEqual(6);
    const ids = new Set(VOICE_PROFILES.map((v) => v.id));
    expect(ids.size).toBe(VOICE_PROFILES.length);
    expect(VOICE_PROFILES.length).toBe(22);
    expect(VOICE_PREVIEW_SCRIPT).toContain("Mumbai");
    expect(VOICE_PREVIEW_SCRIPT).toContain("SOLD");
  });

  it("supports all requested accents, languages, and 6 delivery styles", () => {
    const labels = ACCENT_OPTIONS.map((a) => a.label);
    expect(labels).toContain("Indian English");
    expect(labels).toContain("British English");
    expect(labels).toContain("American English");
    expect(labels).toContain("Australian English");
    expect(labels).toContain("Hindi");
    expect(labels.some((l) => l.includes("Hinglish"))).toBe(true);

    expect(Object.keys(DELIVERY_STYLE_META)).toEqual([
      "professional",
      "excited",
      "dramatic",
      "premium",
      "aggressive",
      "conversational",
    ]);
  });

  it("maps auction events to appropriate context-aware delivery styles", () => {
    expect(getDeliveryForEvent("player_intro")).toBe("professional");
    expect(getDeliveryForEvent("normal_bid")).toBe("conversational");
    expect(getDeliveryForEvent("battle")).toBe("excited");
    expect(getDeliveryForEvent("high_value")).toBe("aggressive");
    expect(getDeliveryForEvent("final_call")).toBe("dramatic");
    expect(getDeliveryForEvent("legendary_intro")).toBe("premium");
    expect(getDeliveryForEvent("sold")).toBe("excited");
    expect(getDeliveryForEvent("unsold")).toBe("professional");
  });

  it("supports single, alternating dual, and primary+secondary announcer routing", () => {
    const engine = new AuctioneerVoiceEngine();
    expect(engine.nextAnnouncerSlot("single_male")).toBe("primary");
    expect(engine.nextAnnouncerSlot("single_female")).toBe("primary");
    expect(engine.nextAnnouncerSlot("dual_alternating")).toBe("primary");
    expect(engine.nextAnnouncerSlot("dual_alternating")).toBe("secondary");
    expect(engine.nextAnnouncerSlot("dual_alternating")).toBe("primary");
    expect(engine.nextAnnouncerSlot("primary_secondary", false)).toBe("primary");
    expect(engine.nextAnnouncerSlot("primary_secondary", true)).toBe("secondary");
  });
});
