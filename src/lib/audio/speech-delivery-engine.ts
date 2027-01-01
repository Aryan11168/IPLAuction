import type { VoiceStyle } from "./sound-engine";

export type DeliveryEventKey =
  | "player_intro"
  | "player_stats"
  | "normal_bid"
  | "team_enters"
  | "rapid_bid"
  | "battle"
  | "high_value"
  | "going_once"
  | "going_twice"
  | "going_thrice"
  | "sold"
  | "unsold"
  | "legendary_intro"
  | "auction_complete";

export type TtsProviderId = "elevenlabs" | "google" | "azure" | "browser_fallback";

export interface EventDeliverySpec {
  event: DeliveryEventKey;
  speedMultiplier: number; // relative target speed
  pitchMultiplier: number; // relative pitch multiplier
  stability: number; // 0..1
  expressiveness: number; // 0..1
  volumeBoost: number; // 0.85..1.1 (clamped to <=1.0 on playback)
  pauseBeforeMs: number;
  pauseAfterMs: number;
  concise: boolean;
  style: VoiceStyle;
  label: string;
}

export const EVENT_DELIVERY_TABLE: Record<DeliveryEventKey, EventDeliverySpec> = {
  player_intro: {
    event: "player_intro",
    speedMultiplier: 0.88,
    pitchMultiplier: 0.96,
    stability: 0.72,
    expressiveness: 0.42,
    volumeBoost: 0.98,
    pauseBeforeMs: 250,
    pauseAfterMs: 320,
    concise: false,
    style: "professional",
    label: "Slow, clear, professional",
  },
  player_stats: {
    event: "player_stats",
    speedMultiplier: 0.9,
    pitchMultiplier: 0.98,
    stability: 0.75,
    expressiveness: 0.32,
    volumeBoost: 0.95,
    pauseBeforeMs: 140,
    pauseAfterMs: 200,
    concise: false,
    style: "professional",
    label: "Informative",
  },
  normal_bid: {
    event: "normal_bid",
    speedMultiplier: 1.08,
    pitchMultiplier: 1.01,
    stability: 0.56,
    expressiveness: 0.54,
    volumeBoost: 0.98,
    pauseBeforeMs: 40,
    pauseAfterMs: 100,
    concise: false,
    style: "energetic",
    label: "Natural and energetic",
  },
  team_enters: {
    event: "team_enters",
    speedMultiplier: 1.12,
    pitchMultiplier: 1.03,
    stability: 0.48,
    expressiveness: 0.68,
    volumeBoost: 1.0,
    pauseBeforeMs: 30,
    pauseAfterMs: 90,
    concise: true,
    style: "energetic",
    label: "Excited",
  },
  rapid_bid: {
    event: "rapid_bid",
    speedMultiplier: 1.25,
    pitchMultiplier: 1.06,
    stability: 0.4,
    expressiveness: 0.76,
    volumeBoost: 1.0,
    pauseBeforeMs: 0,
    pauseAfterMs: 40,
    concise: true,
    style: "energetic",
    label: "Quick and concise",
  },
  battle: {
    event: "battle",
    speedMultiplier: 1.18,
    pitchMultiplier: 1.05,
    stability: 0.38,
    expressiveness: 0.85,
    volumeBoost: 1.04,
    pauseBeforeMs: 60,
    pauseAfterMs: 120,
    concise: true,
    style: "dramatic",
    label: "Dramatic",
  },
  high_value: {
    event: "high_value",
    speedMultiplier: 0.95,
    pitchMultiplier: 0.96,
    stability: 0.42,
    expressiveness: 0.88,
    volumeBoost: 1.06,
    pauseBeforeMs: 180,
    pauseAfterMs: 220,
    concise: false,
    style: "dramatic",
    label: "Emphasize the amount",
  },
  going_once: {
    event: "going_once",
    speedMultiplier: 1.05,
    pitchMultiplier: 1.0,
    stability: 0.4,
    expressiveness: 0.82,
    volumeBoost: 1.04,
    pauseBeforeMs: 220,
    pauseAfterMs: 360,
    concise: true,
    style: "dramatic",
    label: "Dramatic",
  },
  going_twice: {
    event: "going_twice",
    speedMultiplier: 1.2,
    pitchMultiplier: 1.07,
    stability: 0.34,
    expressiveness: 0.9,
    volumeBoost: 1.06,
    pauseBeforeMs: 180,
    pauseAfterMs: 280,
    concise: true,
    style: "dramatic",
    label: "More urgent",
  },
  going_thrice: {
    event: "going_thrice",
    speedMultiplier: 1.4,
    pitchMultiplier: 1.13,
    stability: 0.28,
    expressiveness: 0.96,
    volumeBoost: 1.08,
    pauseBeforeMs: 120,
    pauseAfterMs: 200,
    concise: true,
    style: "energetic",
    label: "Fast, intense final call",
  },
  sold: {
    event: "sold",
    speedMultiplier: 1.16,
    pitchMultiplier: 1.02,
    stability: 0.36,
    expressiveness: 0.96,
    volumeBoost: 1.1,
    pauseBeforeMs: 60,
    pauseAfterMs: 180,
    concise: true,
    style: "dramatic",
    label: "Fast, strong and emphatic",
  },
  unsold: {
    event: "unsold",
    speedMultiplier: 0.95,
    pitchMultiplier: 0.94,
    stability: 0.72,
    expressiveness: 0.36,
    volumeBoost: 0.96,
    pauseBeforeMs: 180,
    pauseAfterMs: 260,
    concise: false,
    style: "professional",
    label: "Calm and clear",
  },
  legendary_intro: {
    event: "legendary_intro",
    speedMultiplier: 0.82,
    pitchMultiplier: 0.91,
    stability: 0.45,
    expressiveness: 0.84,
    volumeBoost: 1.05,
    pauseBeforeMs: 360,
    pauseAfterMs: 480,
    concise: false,
    style: "dramatic",
    label: "Grand and cinematic",
  },
  auction_complete: {
    event: "auction_complete",
    speedMultiplier: 0.95,
    pitchMultiplier: 1.02,
    stability: 0.5,
    expressiveness: 0.82,
    volumeBoost: 1.05,
    pauseBeforeMs: 240,
    pauseAfterMs: 400,
    concise: false,
    style: "energetic",
    label: "Celebratory",
  },
};

export interface ProviderDeliveryParams {
  speed: number;
  pitch: number;
  stability: number;
  expressiveness: number;
  volumeBoost: number;
  pauseBeforeMs: number;
  pauseAfterMs: number;
  style: VoiceStyle;
  cacheKeySuffix: string;
}

const PROVIDER_SPEED_BOUNDS: Record<TtsProviderId, [number, number]> = {
  elevenlabs: [0.7, 1.2],
  google: [0.5, 2.0],
  azure: [0.65, 1.5],
  browser_fallback: [0.65, 1.6],
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export class SpeechDeliveryEngine {
  /**
   * Computes exact provider-safe delivery parameters for a given auction event,
   * respecting user tuning multipliers and provider speed bounds.
   */
  static resolve(
    event: DeliveryEventKey,
    provider: TtsProviderId,
    userPrefs: {
      baseSpeed?: number;
      basePitch?: number;
      excitement?: number; // 0..1
      pauseScale?: number; // 0..2
    } = {}
  ): ProviderDeliveryParams {
    const spec = EVENT_DELIVERY_TABLE[event];
    const [minSpd, maxSpd] = PROVIDER_SPEED_BOUNDS[provider];
    const baseSpeed = userPrefs.baseSpeed ?? 1.0;
    const basePitch = userPrefs.basePitch ?? 1.0;
    const excitement = userPrefs.excitement ?? 0.72;
    const pauseScale = userPrefs.pauseScale ?? 1.0;

    const rawSpeed = spec.speedMultiplier * baseSpeed;
    const speed = Number(clamp(rawSpeed, minSpd, maxSpd).toFixed(2));
    const pitch = Number(clamp(spec.pitchMultiplier * basePitch, 0.75, 1.3).toFixed(2));
    const expressiveness = Number(clamp(spec.expressiveness * (0.6 + excitement * 0.55), 0.1, 1.0).toFixed(2));
    const stability = Number(clamp(spec.stability - (excitement - 0.5) * 0.14, 0.2, 0.9).toFixed(2));
    const pauseBeforeMs = Math.round(spec.pauseBeforeMs * pauseScale);
    const pauseAfterMs = Math.round(spec.pauseAfterMs * pauseScale);

    return {
      speed,
      pitch,
      stability,
      expressiveness,
      volumeBoost: spec.volumeBoost,
      pauseBeforeMs,
      pauseAfterMs,
      style: spec.style,
      cacheKeySuffix: `${event}|${speed}|${pitch}|${stability}|${expressiveness}`,
    };
  }

  /**
   * Formats dialogue with subtle, natural broadcast punctuation pauses.
   * Keeps rapid bidding crisp and short without stalling.
   */
  static formatWithPauses(event: DeliveryEventKey, text: string): string {
    const trimmed = text.trim();
    if (event === "rapid_bid" || event === "team_enters") {
      return trimmed.replaceAll("...", " ").replace(/\s+/g, " ");
    }
    if (event === "sold" && /^and sold!/i.test(trimmed)) {
      return `... ${trimmed}`;
    }
    if (event === "legendary_intro") {
      return `${trimmed}...`;
    }
    return trimmed;
  }

  /**
   * Builds an escalating final-call sequence where each call gets progressively
   * faster and more urgent. Only includes "Going Thrice" when enabled in room rules.
   */
  static buildCountdownSequence(params: {
    teamLabel?: string;
    spokenPrice: string;
    includeThrice?: boolean;
  }): Array<{ event: "going_once" | "going_twice" | "going_thrice"; text: string }> {
    const seq: Array<{ event: "going_once" | "going_twice" | "going_thrice"; text: string }> = [
      {
        event: "going_once",
        text: params.teamLabel
          ? `Going once to ${params.teamLabel} at ${params.spokenPrice}!`
          : `Going once at ${params.spokenPrice}!`,
      },
      {
        event: "going_twice",
        text: `Going twice at ${params.spokenPrice}!`,
      },
    ];
    if (params.includeThrice) {
      seq.push({
        event: "going_thrice",
        text: "Going thrice! Final second!",
      });
    }
    return seq;
  }
}

export const PACING_PREVIEW_SAMPLES: Array<{
  event: DeliveryEventKey;
  title: string;
  text: string;
}> = [
  { event: "player_intro", title: "Slow Intro (0.88×)", text: "Up next, Virat Kohli. Top-order batter from India. Base price two crore rupees." },
  { event: "normal_bid", title: "Normal Bid (1.08×)", text: "Mumbai comes in at eight crore rupees!" },
  { event: "rapid_bid", title: "Rapid Bid (1.25×)", text: "Chennai responds! Nine crore!" },
  { event: "going_once", title: "Going Once (1.05×)", text: "Going once to Chennai at nine crore!" },
  { event: "going_twice", title: "Going Twice (1.20×)", text: "Going twice!" },
  { event: "going_thrice", title: "Going Thrice (1.40×)", text: "Going thrice! Final call!" },
  { event: "sold", title: "SOLD (0.95×)", text: "And SOLD! Chennai takes him home for nine crore rupees!" },
];
