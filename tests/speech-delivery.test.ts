import { describe, expect, it } from "vitest";
import {
  EVENT_DELIVERY_TABLE,
  PACING_PREVIEW_SAMPLES,
  SpeechDeliveryEngine,
} from "@/lib/audio/speech-delivery-engine";

describe("SpeechDeliveryEngine — Dynamic Pacing & Escalating Countdown", () => {
  it("clamps relative speed multipliers safely to each TTS provider's supported bounds", () => {
    const thriceEleven = SpeechDeliveryEngine.resolve("going_thrice", "elevenlabs");
    expect(thriceEleven.speed).toBeLessThanOrEqual(1.2);

    const thriceAzure = SpeechDeliveryEngine.resolve("going_thrice", "azure");
    expect(thriceAzure.speed).toBe(1.4);

    const legendBrowser = SpeechDeliveryEngine.resolve("legendary_intro", "browser_fallback");
    expect(legendBrowser.speed).toBe(0.82);
  });

  it("progressively escalates speed and pitch across Going Once -> Going Twice -> Going Thrice", () => {
    const once = SpeechDeliveryEngine.resolve("going_once", "browser_fallback");
    const twice = SpeechDeliveryEngine.resolve("going_twice", "browser_fallback");
    const thrice = SpeechDeliveryEngine.resolve("going_thrice", "browser_fallback");
    expect(twice.speed).toBeGreaterThan(once.speed);
    expect(thrice.speed).toBeGreaterThan(twice.speed);
    expect(twice.pitch).toBeGreaterThan(once.pitch);
    expect(thrice.pitch).toBeGreaterThan(twice.pitch);
  });

  it("only includes Going Thrice when explicitly enabled by auction rules", () => {
    const withoutThrice = SpeechDeliveryEngine.buildCountdownSequence({
      teamLabel: "Mumbai",
      spokenPrice: "8 crore",
      includeThrice: false,
    });
    expect(withoutThrice.map((x) => x.event)).toEqual(["going_once", "going_twice"]);

    const withThrice = SpeechDeliveryEngine.buildCountdownSequence({
      teamLabel: "Mumbai",
      spokenPrice: "8 crore",
      includeThrice: true,
    });
    expect(withThrice.map((x) => x.event)).toEqual(["going_once", "going_twice", "going_thrice"]);
  });

  it("uses slower intros than normal/rapid bids and provides all 7 pacing previews", () => {
    expect(EVENT_DELIVERY_TABLE.legendary_intro.speedMultiplier).toBeLessThan(
      EVENT_DELIVERY_TABLE.player_intro.speedMultiplier
    );
    expect(EVENT_DELIVERY_TABLE.player_intro.speedMultiplier).toBeLessThan(
      EVENT_DELIVERY_TABLE.normal_bid.speedMultiplier
    );
    expect(EVENT_DELIVERY_TABLE.normal_bid.speedMultiplier).toBeLessThan(
      EVENT_DELIVERY_TABLE.rapid_bid.speedMultiplier
    );
    expect(PACING_PREVIEW_SAMPLES).toHaveLength(7);
  });
});
