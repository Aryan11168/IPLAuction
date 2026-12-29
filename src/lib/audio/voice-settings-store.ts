"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type {
  AccentCode,
  AnnouncerMode,
  DeliveryStyle,
  EventRoutingSlot,
} from "./voice-profiles";
import type { CommentaryFrequency } from "./commentary";

export interface VoiceStudioSettings {
  voiceEnabled: boolean;
  announcerMode: AnnouncerMode;
  primaryProfileId: string;
  secondaryProfileId: string;
  primaryVoiceOverride: string | null;
  secondaryVoiceOverride: string | null;
  accent: AccentCode;
  deliveryStyle: DeliveryStyle;
  speed: number; // 0.75..1.35
  pitch: number; // 0.75..1.25
  expressiveness: number; // 0..1
  stability: number; // 0..1
  intensity: number; // 0..1
  pauseMs: number; // 0..800
  // New personality & entertainment controls (directly drive spoken dialogue!)
  comedyIntensity: number; // 0..1
  sarcasmLevel: number; // 0..1
  stadiumEnergy: number; // 0..1
  reactionIntensity: number; // 0..1
  // Optional multi-announcer event routing
  useEventVoiceRouting: boolean;
  eventVoiceMap: Record<EventRoutingSlot, string>;
  frequency: CommentaryFrequency;
  bidCooldownMs: number; // 0..1500
  allowBrowserFallback: boolean;
}

export const DEFAULT_EVENT_VOICE_MAP: Record<EventRoutingSlot, string> = {
  player_intro: "cricket-pro-indian",
  normal_bid: "male-young-presenter",
  battle: "cricket-high-energy-stadium",
  final_call: "cricket-deep-broadcaster",
  sold: "male-stadium-announcer",
  unsold: "cricket-calm-analyst",
  funny_reaction: "creator-samay-inspired",
};

export const DEFAULT_VOICE_STUDIO: VoiceStudioSettings = {
  voiceEnabled: false,
  announcerMode: "single_male",
  primaryProfileId: "male-cricket-commentator",
  secondaryProfileId: "female-cricket-commentator",
  primaryVoiceOverride: null,
  secondaryVoiceOverride: null,
  accent: "en-IN",
  deliveryStyle: "excited",
  speed: 1.06,
  pitch: 1.0,
  expressiveness: 0.72,
  stability: 0.45,
  intensity: 0.8,
  pauseMs: 220,
  comedyIntensity: 0.35,
  sarcasmLevel: 0.25,
  stadiumEnergy: 0.78,
  reactionIntensity: 0.72,
  useEventVoiceRouting: false,
  eventVoiceMap: { ...DEFAULT_EVENT_VOICE_MAP },
  frequency: "all_bids",
  bidCooldownMs: 450,
  allowBrowserFallback: true,
};

interface VoiceSettingsStoreState extends VoiceStudioSettings {
  update: (patch: Partial<VoiceStudioSettings>) => void;
  setEventVoice: (slot: EventRoutingSlot, profileId: string) => void;
  resetDefaults: () => void;
}

export const useVoiceStudioStore = create<VoiceSettingsStoreState>()(
  persist(
    (set) => ({
      ...DEFAULT_VOICE_STUDIO,
      update: (patch) => set((s) => ({ ...s, ...patch })),
      setEventVoice: (slot, profileId) =>
        set((s) => ({
          eventVoiceMap: { ...s.eventVoiceMap, [slot]: profileId },
        })),
      resetDefaults: () =>
        set({
          ...DEFAULT_VOICE_STUDIO,
          eventVoiceMap: { ...DEFAULT_EVENT_VOICE_MAP },
        }),
    }),
    {
      name: "aa_voice_studio_v1",
      partialize: (s) => ({
        voiceEnabled: s.voiceEnabled,
        announcerMode: s.announcerMode,
        primaryProfileId: s.primaryProfileId,
        secondaryProfileId: s.secondaryProfileId,
        primaryVoiceOverride: s.primaryVoiceOverride,
        secondaryVoiceOverride: s.secondaryVoiceOverride,
        accent: s.accent,
        deliveryStyle: s.deliveryStyle,
        speed: s.speed,
        pitch: s.pitch,
        expressiveness: s.expressiveness,
        stability: s.stability,
        intensity: s.intensity,
        pauseMs: s.pauseMs,
        comedyIntensity: s.comedyIntensity,
        sarcasmLevel: s.sarcasmLevel,
        stadiumEnergy: s.stadiumEnergy,
        reactionIntensity: s.reactionIntensity,
        useEventVoiceRouting: s.useEventVoiceRouting,
        eventVoiceMap: s.eventVoiceMap,
        frequency: s.frequency,
        bidCooldownMs: s.bidCooldownMs,
        allowBrowserFallback: s.allowBrowserFallback,
      }),
    }
  )
);
