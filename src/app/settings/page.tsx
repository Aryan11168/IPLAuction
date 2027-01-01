"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Cpu,
  Palette,
  Play,
  RotateCcw,
  Save,
  Trash2,
  Volume2,
} from "lucide-react";
import { TopNav } from "@/components/TopNav";
import { cn } from "@/lib/format";
import {
  BUILTIN_THEMES,
  GRAPHICS_PRESETS,
  autoDetectGraphicsPreset,
  resolveActiveTheme,
  useSettingsStore,
  type GraphicsPreset,
  type ThemePalette,
} from "@/lib/settings/theme-store";
import {
  VOICE_PREVIEW_SCRIPT,
  VOICE_PROFILES,
} from "@/lib/audio/voice-profiles";
import { useVoiceStudioStore } from "@/lib/audio/voice-settings-store";
import { voiceEngine } from "@/lib/audio/voice-engine";

export default function ThemesSettingsPage() {
  const activeThemeId = useSettingsStore((s) => s.activeThemeId);
  const customThemes = useSettingsStore((s) => s.customThemes);
  const useSystemTheme = useSettingsStore((s) => s.useSystemTheme);
  const graphics = useSettingsStore((s) => s.graphics);
  const setThemeById = useSettingsStore((s) => s.setThemeById);
  const saveCustomTheme = useSettingsStore((s) => s.saveCustomTheme);
  const deleteCustomTheme = useSettingsStore((s) => s.deleteCustomTheme);
  const resetTheme = useSettingsStore((s) => s.resetTheme);
  const setGraphicsPreset = useSettingsStore((s) => s.setGraphicsPreset);
  const updateGraphics = useSettingsStore((s) => s.updateGraphics);

  const voice = useVoiceStudioStore();

  const currentTheme = resolveActiveTheme({ activeThemeId, customThemes, useSystemTheme });
  const [draft, setDraft] = useState<ThemePalette>({
    ...currentTheme,
    id: "custom-draft",
    name: "My Custom Theme",
  });
  const [editorOpen, setEditorOpen] = useState(false);
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  // Keep Custom Theme Editor synced with active theme after reload
  useEffect(() => {
    setDraft({ ...currentTheme, id: currentTheme.id });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeThemeId, useSystemTheme]);

  // Keep only Male Auctioneer Voices in the redesigned studio
  const maleProfiles = useMemo(
    () => VOICE_PROFILES.filter((v) => v.gender === "male"),
    []
  );

  const flash = (msg: string) => {
    setStatus(msg);
    setTimeout(() => setStatus((cur) => (cur === msg ? null : cur)), 2400);
  };

  const handleSaveCustom = () => {
    const id = `custom-${Date.now()}`;
    const saved: ThemePalette = { ...draft, id, name: draft.name.trim() || "Custom Theme" };
    saveCustomTheme(saved);
    flash(`Saved & applied "${saved.name}".`);
  };

  const handlePreviewVoice = async (profileId: string) => {
    const profile = maleProfiles.find((p) => p.id === profileId);
    if (!profile) return;
    setPreviewingId(profileId);
    voice.update({ announcerMode: "single_male", primaryProfileId: profileId, voiceEnabled: true });
    await voiceEngine.unlock();
    voiceEngine.previewProfile({
      text: VOICE_PREVIEW_SCRIPT,
      profile,
      deliveryStyle: profile.defaultDelivery,
      speed: voice.speed,
      pitch: voice.pitch,
      stability: voice.stability,
      expressiveness: voice.expressiveness,
      allowBrowserFallback: true,
      onDone: () => setPreviewingId(null),
    });
  };

  const obsidianLime = BUILTIN_THEMES[0];

  return (
    <div className="min-h-dvh flex flex-col bg-[#080C17] text-white">
      <TopNav active="settings" />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 space-y-8">
        {/* Clean Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-[#C6F432]">
              <Palette className="w-3.5 h-3.5" />
              <span>Appearance &amp; Audio</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-white">
              Themes
            </h1>
            <p className="text-sm text-slate-400">
              Current default theme is <strong className="text-[#C6F432]">Obsidian Lime</strong> with <strong className="text-white">Male Auctioneer Voice</strong> enabled.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              resetTheme();
              voice.update({
                announcerMode: "single_male",
                primaryProfileId: "male-cricket-commentator",
                voiceEnabled: true,
              });
              flash("Reset to Obsidian Lime + Male Auctioneer Voice.");
            }}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#101827] hover:bg-white/10 border border-white/10 px-4 py-2 text-xs font-bold text-slate-200 cursor-pointer shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset to default
          </button>
        </div>

        {status && (
          <div className="rounded-xl bg-[#C6F432]/12 border border-[#C6F432]/40 px-4 py-2.5 text-xs font-bold text-[#C6F432]">
            {status}
          </div>
        )}

        {/* 1. CURRENT THEME HERO + PALETTE GRID */}
        <section className="space-y-4">
          <div className="rounded-3xl bg-[#101827] border border-[#C6F432]/40 p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
            <div className="space-y-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#C6F432] text-[#080C17] px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider">
                <Check className="w-3 h-3" /> Active Theme
              </span>
              <h2 className="text-2xl font-black text-white">{currentTheme.name}</h2>
              <p className="text-xs text-slate-400">
                Obsidian background · crisp broadcast contrast · saved automatically across reloads.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {[currentTheme.bg, currentTheme.card, currentTheme.accent, currentTheme.accent2, currentTheme.highlight].map((hex, i) => (
                <div
                  key={i}
                  className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl border border-white/15 shadow-lg"
                  style={{ backgroundColor: hex }}
                  title={hex}
                />
              ))}
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {[obsidianLime, ...BUILTIN_THEMES.slice(1), ...customThemes].map((theme) => {
              const active = !useSystemTheme && activeThemeId === theme.id;
              const isCustom = customThemes.some((c) => c.id === theme.id);
              return (
                <button
                  key={theme.id}
                  type="button"
                  onClick={() => {
                    setThemeById(theme.id);
                    setDraft({ ...theme });
                    flash(`Applied "${theme.name}".`);
                  }}
                  className={cn(
                    "group rounded-2xl p-4 border-2 text-left transition-all cursor-pointer space-y-3",
                    active
                      ? "border-[#C6F432] shadow-[0_0_24px_rgba(198,244,50,0.14)]"
                      : "border-white/10 hover:border-white/30"
                  )}
                  style={{ background: theme.card, color: theme.text }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm truncate">{theme.name}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      {active && (
                        <span className="w-5 h-5 rounded-full bg-[#C6F432] text-[#080C17] flex items-center justify-center">
                          <Check className="w-3 h-3" strokeWidth={3} />
                        </span>
                      )}
                      {isCustom && (
                        <span
                          role="button"
                          tabIndex={0}
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteCustomTheme(theme.id);
                          }}
                          className="text-rose-400 p-0.5 hover:bg-rose-500/20 rounded"
                          aria-label={`Delete ${theme.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    {[theme.bg, theme.secondary, theme.accent, theme.highlight].map((hex, i) => (
                      <div
                        key={i}
                        className="h-6 flex-1 rounded-lg border border-white/15"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Collapsible Custom Palette Editor */}
          <div className="rounded-2xl bg-[#101827] border border-white/10 overflow-hidden">
            <button
              type="button"
              onClick={() => setEditorOpen((v) => !v)}
              className="w-full px-5 py-3.5 flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-200 hover:bg-white/[0.03] cursor-pointer"
            >
              <span>Create Custom Theme</span>
              {editorOpen ? <ChevronUp className="w-4 h-4 text-[#C6F432]" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
            </button>
            {editorOpen && (
              <div className="p-5 pt-2 border-t border-white/10 space-y-4">
                <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  <label className="sm:col-span-2 lg:col-span-4 space-y-1">
                    <span className="text-slate-400 font-semibold">Theme Name</span>
                    <input
                      type="text"
                      value={draft.name}
                      onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                      className="w-full bg-[#080C17] border border-white/15 rounded-xl px-3 py-2 text-white"
                    />
                  </label>
                  {(
                    [
                      ["bg", "Background"],
                      ["card", "Card Surface"],
                      ["accent", "Primary Accent"],
                      ["highlight", "Highlight"],
                    ] as Array<[keyof ThemePalette, string]>
                  ).map(([k, lbl]) => (
                    <label
                      key={k}
                      className="flex items-center justify-between gap-2 rounded-xl bg-[#080C17] border border-white/10 px-3 py-2"
                    >
                      <span className="text-slate-200">{lbl}</span>
                      <input
                        type="color"
                        value={String(draft[k]).startsWith("#") ? String(draft[k]) : "#080C17"}
                        onChange={(e) => setDraft((d) => ({ ...d, [k]: e.target.value }))}
                        className="w-8 h-7 rounded cursor-pointer border-0 bg-transparent"
                      />
                    </label>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={handleSaveCustom}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#C6F432] text-[#080C17] font-black px-5 py-2.5 text-xs cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  Save &amp; Apply
                </button>
              </div>
            )}
          </div>
        </section>

        {/* 2. MALE AUCTIONEER VOICE */}
        <section className="rounded-3xl bg-[#101827] border border-white/10 p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <h2 className="text-xl font-black text-white flex items-center gap-2">
                <Volume2 className="w-5 h-5 text-[#C6F432]" />
                <span>Male Auctioneer Voice</span>
              </h2>
              <p className="text-xs text-slate-400">
                Locked to male broadcast voices. Preview and pick your favorite delivery.
              </p>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-300 bg-[#080C17] border border-white/10 rounded-full px-3.5 py-1.5">
              <span>Speed</span>
              <input
                type="range"
                min={0.8}
                max={1.35}
                step={0.02}
                value={voice.speed}
                onChange={(e) => voice.update({ speed: Number(e.target.value) })}
                className="w-24 accent-[#C6F432]"
              />
              <span className="font-bold text-[#C6F432] tabular-nums w-9 text-right">
                {voice.speed.toFixed(2)}×
              </span>
            </label>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {maleProfiles.map((p) => {
              const selected = voice.primaryProfileId === p.id;
              return (
                <div
                  key={p.id}
                  onClick={() => {
                    voice.update({
                      announcerMode: "single_male",
                      primaryProfileId: p.id,
                      voiceEnabled: true,
                    });
                    flash(`Selected voice: ${p.name}`);
                  }}
                  className={cn(
                    "rounded-2xl p-4 border transition-all cursor-pointer flex flex-col justify-between gap-3",
                    selected
                      ? "bg-[#C6F432]/10 border-[#C6F432]"
                      : "bg-[#080C17] border-white/10 hover:border-white/25"
                  )}
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-white text-sm">{p.name}</span>
                      {selected && (
                        <span className="rounded-full bg-[#C6F432] text-[#080C17] text-[9px] font-black uppercase px-2 py-0.5">
                          Active
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400 line-clamp-2">{p.description}</div>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                    <span className="text-[10px] font-semibold text-slate-400 uppercase">
                      Male · {p.accent}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handlePreviewVoice(p.id);
                      }}
                      className="inline-flex items-center gap-1 rounded-full bg-white/[0.08] hover:bg-[#C6F432] hover:text-[#080C17] text-white px-3 py-1 text-[10px] font-bold transition-colors cursor-pointer"
                    >
                      <Play className="w-3 h-3" />
                      <span>{previewingId === p.id ? "Playing…" : "Preview"}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 3. COMPACT 3D GRAPHICS QUALITY */}
        <section className="rounded-3xl bg-[#101827] border border-white/10 p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-black text-white flex items-center gap-2">
              <Cpu className="w-5 h-5 text-[#C6F432]" />
              <span>3D Hall Graphics</span>
            </h2>
            <button
              type="button"
              onClick={() => {
                const rec = autoDetectGraphicsPreset();
                setGraphicsPreset(rec);
                flash(`Auto-detected device: applied ${rec.toUpperCase()} preset.`);
              }}
              className="rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-white/10 px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer"
            >
              Auto Detect
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            {(["ultra", "high", "medium", "low", "potato"] as GraphicsPreset[]).map((p) => {
              const active = graphics.preset === p;
              const info = GRAPHICS_PRESETS[p];
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => setGraphicsPreset(p)}
                  className={cn(
                    "rounded-2xl border p-3 text-left transition-all cursor-pointer",
                    active
                      ? "bg-[#C6F432]/12 border-[#C6F432] text-[#C6F432]"
                      : "bg-[#080C17] border-white/10 text-white hover:border-white/25"
                  )}
                >
                  <div className="font-black uppercase text-xs">{p}</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    {info.renderScale}× · {info.targetFps === 0 ? "Max FPS" : `${info.targetFps} FPS`}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="grid sm:grid-cols-3 gap-2.5 text-xs">
            {(
              [
                ["shadows", "Shadows"],
                ["crowdAnimation", "Animated Crowd"],
                ["showPerfMonitor", "FPS Monitor"],
              ] as const
            ).map(([key, label]) => (
              <label
                key={key}
                className="flex items-center justify-between rounded-xl bg-[#080C17] border border-white/10 px-3.5 py-2.5 cursor-pointer"
              >
                <span className="font-semibold text-slate-200">{label}</span>
                <input
                  type="checkbox"
                  checked={graphics[key]}
                  onChange={(e) => updateGraphics({ [key]: e.target.checked })}
                  className="w-4 h-4 accent-[#C6F432]"
                />
              </label>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
