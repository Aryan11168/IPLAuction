"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface ThemePalette {
  id: string;
  name: string;
  mode: "dark" | "light";
  bg: string;
  secondary: string;
  card: string;
  accent: string;
  accent2: string;
  highlight: string;
  text: string;
  muted: string;
  border: string;
  glow: string;
}

export const BUILTIN_THEMES: ThemePalette[] = [
  {
    id: "obsidian-lime",
    name: "Obsidian Lime",
    mode: "dark",
    bg: "#080C17",
    secondary: "#101827",
    card: "#101827",
    accent: "#C6F432",
    accent2: "#22C55E",
    highlight: "#C6F432",
    text: "#F8FAFC",
    muted: "#94A3B8",
    border: "rgba(255, 255, 255, 0.10)",
    glow: "rgba(198, 244, 50, 0.18)",
  },
  {
    id: "midnight-arena",
    name: "Midnight Arena",
    mode: "dark",
    bg: "#101A30",
    secondary: "#1B2942",
    card: "#15233D",
    accent: "#7357E8",
    accent2: "#00C8D7",
    highlight: "#FFC247",
    text: "#F8FAFC",
    muted: "#9FB0C8",
    border: "rgba(159, 176, 200, 0.22)",
    glow: "rgba(115, 87, 232, 0.24)",
  },
  {
    id: "royal-purple",
    name: "Royal Purple",
    mode: "dark",
    bg: "#171526",
    secondary: "#30234B",
    card: "#221B3A",
    accent: "#9B6DFF",
    accent2: "#E66BCE",
    highlight: "#F4C76A",
    text: "#FAF7FF",
    muted: "#B8AED4",
    border: "rgba(184, 174, 212, 0.22)",
    glow: "rgba(155, 109, 255, 0.25)",
  },
  {
    id: "emerald-night",
    name: "Emerald Night",
    mode: "dark",
    bg: "#101E20",
    secondary: "#1D3533",
    card: "#152928",
    accent: "#20B99A",
    accent2: "#8BD8B5",
    highlight: "#E5C77A",
    text: "#F2FBF9",
    muted: "#9EC2BA",
    border: "rgba(139, 216, 181, 0.22)",
    glow: "rgba(32, 185, 154, 0.22)",
  },
  {
    id: "carbon-pro",
    name: "Carbon Pro",
    mode: "dark",
    bg: "#171B25",
    secondary: "#292F3B",
    card: "#202531",
    accent: "#E6A23C",
    accent2: "#F16D76",
    highlight: "#E8EDF5",
    text: "#F8FAFC",
    muted: "#A6B0C3",
    border: "rgba(232, 237, 245, 0.16)",
    glow: "rgba(230, 162, 60, 0.2)",
  },
  {
    id: "classic-ipl",
    name: "Classic IPL",
    mode: "dark",
    bg: "#0D1A36",
    secondary: "#172C59",
    card: "#122449",
    accent: "#2563EB",
    accent2: "#38BDF8",
    highlight: "#F5B942",
    text: "#F8FAFC",
    muted: "#A3B8D8",
    border: "rgba(148, 163, 184, 0.2)",
    glow: "rgba(245, 185, 66, 0.22)",
  },
  {
    id: "studio-light",
    name: "Light Studio",
    mode: "light",
    bg: "#EEF2F7",
    secondary: "#FFFFFF",
    card: "#FFFFFF",
    accent: "#4F46E5",
    accent2: "#0891B2",
    highlight: "#D97706",
    text: "#0F172A",
    muted: "#475569",
    border: "rgba(15, 23, 42, 0.14)",
    glow: "rgba(79, 70, 229, 0.12)",
  },
];

export type GraphicsPreset = "ultra" | "high" | "medium" | "low" | "potato";

export interface GraphicsSettings {
  preset: GraphicsPreset;
  renderScale: number; // 0.6 .. 2
  shadows: boolean;
  reflections: boolean;
  crowdAnimation: boolean;
  particles: boolean;
  antialias: boolean;
  ambientOcclusion: boolean;
  lightingQuality: "high" | "medium" | "low";
  targetFps: 30 | 60 | 90 | 120 | 0; // 0 = unlimited
  showPerfMonitor: boolean;
}

export const GRAPHICS_PRESETS: Record<GraphicsPreset, GraphicsSettings> = {
  ultra: {
    preset: "ultra",
    renderScale: 2,
    shadows: true,
    reflections: true,
    crowdAnimation: true,
    particles: true,
    antialias: true,
    ambientOcclusion: true,
    lightingQuality: "high",
    targetFps: 0,
    showPerfMonitor: false,
  },
  high: {
    preset: "high",
    renderScale: 1.5,
    shadows: true,
    reflections: true,
    crowdAnimation: true,
    particles: true,
    antialias: true,
    ambientOcclusion: false,
    lightingQuality: "high",
    targetFps: 60,
    showPerfMonitor: false,
  },
  medium: {
    preset: "medium",
    renderScale: 1.15,
    shadows: false,
    reflections: false,
    crowdAnimation: false,
    particles: true,
    antialias: true,
    ambientOcclusion: false,
    lightingQuality: "medium",
    targetFps: 60,
    showPerfMonitor: false,
  },
  low: {
    preset: "low",
    renderScale: 0.9,
    shadows: false,
    reflections: false,
    crowdAnimation: false,
    particles: false,
    antialias: false,
    ambientOcclusion: false,
    lightingQuality: "low",
    targetFps: 30,
    showPerfMonitor: false,
  },
  potato: {
    preset: "potato",
    renderScale: 0.7,
    shadows: false,
    reflections: false,
    crowdAnimation: false,
    particles: false,
    antialias: false,
    ambientOcclusion: false,
    lightingQuality: "low",
    targetFps: 30,
    showPerfMonitor: false,
  },
};

export function autoDetectGraphicsPreset(): GraphicsPreset {
  if (typeof navigator === "undefined") return "high";
  const cores = navigator.hardwareConcurrency || 4;
  const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory || 4;
  if (cores >= 8 && mem >= 8) return "high";
  if (cores >= 4 && mem >= 4) return "medium";
  return "low";
}

interface SettingsState {
  activeThemeId: string;
  customThemes: ThemePalette[];
  useSystemTheme: boolean;
  graphics: GraphicsSettings;
  setThemeById: (id: string) => void;
  setUseSystemTheme: (val: boolean) => void;
  saveCustomTheme: (theme: ThemePalette) => void;
  deleteCustomTheme: (id: string) => void;
  resetTheme: () => void;
  setGraphicsPreset: (preset: GraphicsPreset) => void;
  updateGraphics: (patch: Partial<GraphicsSettings>) => void;
  resetGraphics: () => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      activeThemeId: "obsidian-lime",
      customThemes: [],
      useSystemTheme: false,
      graphics: { ...GRAPHICS_PRESETS.high },

      setThemeById: (id) => set({ activeThemeId: id, useSystemTheme: false }),
      setUseSystemTheme: (val) => set({ useSystemTheme: val }),
      saveCustomTheme: (theme) =>
        set((s) => {
          const exists = s.customThemes.some((t) => t.id === theme.id);
          return {
            customThemes: exists
              ? s.customThemes.map((t) => (t.id === theme.id ? theme : t))
              : [...s.customThemes, theme],
            activeThemeId: theme.id,
            useSystemTheme: false,
          };
        }),
      deleteCustomTheme: (id) =>
        set((s) => ({
          customThemes: s.customThemes.filter((t) => t.id !== id),
          activeThemeId: s.activeThemeId === id ? "obsidian-lime" : s.activeThemeId,
        })),
      resetTheme: () => set({ activeThemeId: "obsidian-lime", useSystemTheme: false }),

      setGraphicsPreset: (preset) =>
        set((s) => ({
          graphics: {
            ...GRAPHICS_PRESETS[preset],
            showPerfMonitor: s.graphics.showPerfMonitor,
          },
        })),
      updateGraphics: (patch) =>
        set((s) => ({
          graphics: { ...s.graphics, ...patch },
        })),
      resetGraphics: () => set({ graphics: { ...GRAPHICS_PRESETS.high } }),
    }),
    { name: "auction-arena-settings-v1" }
  )
);

export function resolveActiveTheme(state: Pick<SettingsState, "activeThemeId" | "customThemes" | "useSystemTheme">): ThemePalette {
  if (state.useSystemTheme && typeof window !== "undefined") {
    const prefersLight = window.matchMedia("(prefers-color-scheme: light)").matches;
    if (prefersLight) return BUILTIN_THEMES.find((t) => t.id === "studio-light")!;
  }
  return (
    state.customThemes.find((t) => t.id === state.activeThemeId) ||
    BUILTIN_THEMES.find((t) => t.id === state.activeThemeId) ||
    BUILTIN_THEMES[0]
  );
}
