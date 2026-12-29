import { describe, expect, it } from "vitest";
import {
  VOICE_COMEDY_SAMPLE,
  VOICE_INTRO_SAMPLE,
  VOICE_PREVIEW_SCRIPT,
  VOICE_PROFILES,
} from "@/lib/audio/voice-profiles";
import { DEFAULT_EVENT_VOICE_MAP } from "@/lib/audio/voice-settings-store";
import { CommentaryDirector } from "@/lib/audio/commentary";

describe("Creator-Inspired & Cricket Commentary Voice Collection", () => {
  it("preserves all 12 original voices and adds 2 creator-inspired + 8 cricket commentary profiles (22 total)", () => {
    expect(VOICE_PROFILES.length).toBe(22);
    const ids = new Set(VOICE_PROFILES.map((v) => v.id));
    expect(ids.size).toBe(22);

    const creators = VOICE_PROFILES.filter((v) => v.category === "creator_celebrity");
    expect(creators).toHaveLength(2);
    expect(creators.every((c) => c.licenseStatus === "inspired_style_original")).toBe(true);
    expect(creators.every((c) => c.licenseLabel.includes("Inspired Style"))).toBe(true);
    expect(creators.some((c) => c.name.includes("Samay-Inspired"))).toBe(true);
    expect(creators.some((c) => c.name.includes("Carry-Inspired"))).toBe(true);

    const cricket = VOICE_PROFILES.filter((v) => v.category === "cricket_commentary");
    expect(cricket.length).toBeGreaterThanOrEqual(8);
  });

  it("provides Standard, Comedy, and Player Intro preview scripts", () => {
    expect(VOICE_PREVIEW_SCRIPT).toContain("WHAT A BIDDING WAR!");
    expect(VOICE_PREVIEW_SCRIPT).toContain("SOLD!");
    expect(VOICE_COMEDY_SAMPLE.length).toBeGreaterThan(20);
    expect(VOICE_INTRO_SAMPLE).toContain("Virat Kohli");
  });

  it("configures multi-announcer event routing defaults pointing to valid profile IDs", () => {
    const validIds = new Set(VOICE_PROFILES.map((v) => v.id));
    for (const pid of Object.values(DEFAULT_EVENT_VOICE_MAP)) {
      expect(validIds.has(pid)).toBe(true);
    }
  });

  it("generates styled comedy & high-energy reactions driven by customization sliders", () => {
    const d = new CommentaryDirector();
    // Always returns null when comedy, sarcasm, and stadiumEnergy are all 0
    expect(
      d.generateStyledReaction({
        team: "Mumbai",
        price: "10 crore",
        comedyIntensity: 0,
        sarcasmLevel: 0,
        stadiumEnergy: 0,
      })
    ).toBeNull();
  });
});
