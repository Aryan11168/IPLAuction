"use client";

import { useState } from "react";
import {
  Check,
  Cpu,
  Download,
  Monitor,
  Moon,
  Palette,
  RotateCcw,
  Save,
  Sparkles,
  Sun,
  Trash2,
  Upload,
} from "lucide-react";
import { TopNav } from "@/components/TopNav";
import { VoiceStudioPanel } from "@/components/VoiceStudioPanel";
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

export default function SettingsPage() {
  const activeThemeId = useSettingsStore((s) => s.activeThemeId);
  const customThemes = useSettingsStore((s) => s.customThemes);
  const useSystemTheme = useSettingsStore((s) => s.useSystemTheme);
  const graphics = useSettingsStore((s) => s.graphics);
  const setThemeById = useSettingsStore((s) => s.setThemeById);
  const setUseSystemTheme = useSettingsStore((s) => s.setUseSystemTheme);
  const saveCustomTheme = useSettingsStore((s) => s.saveCustomTheme);
  const deleteCustomTheme = useSettingsStore((s) => s.deleteCustomTheme);
  const resetTheme = useSettingsStore((s) => s.resetTheme);
  const setGraphicsPreset = useSettingsStore((s) => s.setGraphicsPreset);
  const updateGraphics = useSettingsStore((s) => s.updateGraphics);
  const resetGraphics = useSettingsStore((s) => s.resetGraphics);

  const currentTheme = resolveActiveTheme({ activeThemeId, customThemes, useSystemTheme });
  const [draft, setDraft] = useState<ThemePalette>({ ...currentTheme, id: "custom-draft", name: "My Custom Theme" });
  const [status, setStatus] = useState<string | null>(null);

  const flash = (msg: string) => {
    setStatus(msg);
    setTimeout(() => setStatus(null), 2600);
  };

  const handleSaveCustom = () => {
    const id = `custom-${Date.now()}`;
    const saved: ThemePalette = { ...draft, id, name: draft.name.trim() || "Custom Theme" };
    saveCustomTheme(saved);
    flash(`Saved & applied "${saved.name}".`);
  };

  const handleExportTheme = () => {
    const blob = new Blob([JSON.stringify(currentTheme, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `auction-arena-theme-${currentTheme.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportTheme = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as ThemePalette;
      if (!parsed.bg || !parsed.accent || !parsed.name) {
        flash("Invalid theme JSON file.");
        return;
      }
      saveCustomTheme({ ...parsed, id: `imported-${Date.now()}` });
      flash(`Imported & applied "${parsed.name}".`);
    } catch {
      flash("Could not parse theme JSON.");
    }
  };

  const handleAutoDetect = () => {
    const rec = autoDetectGraphicsPreset();
    setGraphicsPreset(rec);
    flash(`Auto-detected device capability: applied ${rec.toUpperCase()} graphics preset.`);
  };

  return (
    <div className="min-h-dvh flex flex-col">
      <TopNav active="settings" />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 space-y-8">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-amber-300 mb-1">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Independent Personalization</span>
          </div>
          <h1 className="text-3xl font-black tracking-tight">Themes &amp; Graphics Settings</h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            Colour themes and 3D graphics quality are saved independently and persist across sessions.
          </p>
        </div>

        {status && (
          <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-4 py-2.5 text-xs font-semibold text-emerald-300">
            {status}
          </div>
        )}

        {/* SECTION 1: COLOUR THEMES */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-bold flex items-center gap-2">
              <Palette className="w-5 h-5 text-amber-400" />
              <span>Colour Themes</span>
            </h2>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setThemeById("midnight-arena")}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-800/80 border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                <Moon className="w-3.5 h-3.5" /> Dark
              </button>
              <button
                type="button"
                onClick={() => setThemeById("studio-light")}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-800/80 border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                <Sun className="w-3.5 h-3.5" /> Light
              </button>
              <button
                type="button"
                onClick={() => setUseSystemTheme(true)}
                className={cn(
                  "inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer",
                  useSystemTheme
                    ? "bg-amber-400 text-slate-950 border-amber-300"
                    : "bg-slate-800/80 border-slate-700 text-slate-200"
                )}
              >
                <Monitor className="w-3.5 h-3.5" /> System
              </button>
              <button
                type="button"
                onClick={handleExportTheme}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-800/80 border border-slate-700 px-3 py-1.5 text-xs font-semibold text-sky-300 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Export
              </button>
              <label className="inline-flex items-center gap-1 rounded-lg bg-slate-800/80 border border-slate-700 px-3 py-1.5 text-xs font-semibold text-sky-300 cursor-pointer">
                <Upload className="w-3.5 h-3.5" /> Import
                <input type="file" accept=".json" onChange={handleImportTheme} className="sr-only" />
              </label>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[...BUILTIN_THEMES, ...customThemes].map((theme) => {
              const active = !useSystemTheme && activeThemeId === theme.id;
              const isCustom = customThemes.some((c) => c.id === theme.id);
              return (
                <div
                  key={theme.id}
                  onClick={() => {
                    setThemeById(theme.id);
                    setDraft({ ...theme });
                  }}
                  className={cn(
                    "rounded-2xl p-4 border-2 transition-all cursor-pointer space-y-3",
                    active
                      ? "border-amber-400 shadow-lg"
                      : "border-transparent hover:border-slate-500/60"
                  )}
                  style={{ background: theme.card, color: theme.text }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-bold text-sm flex items-center gap-1.5">
                      <span>{theme.name}</span>
                      {active && <Check className="w-4 h-4 text-amber-400" />}
                    </div>
                    {isCustom && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteCustomTheme(theme.id);
                        }}
                        className="text-rose-400 p-1 cursor-pointer"
                        aria-label={`Delete ${theme.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="flex gap-1.5">
                    {[theme.bg, theme.secondary, theme.accent, theme.accent2, theme.highlight].map((hex, i) => (
                      <div
                        key={i}
                        className="h-7 flex-1 rounded-lg border border-white/15"
                        style={{ backgroundColor: hex }}
                        title={hex}
                      />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Custom Theme Editor */}
          <div className="stadium-panel rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold text-base">Custom Theme Editor</h3>
              <button
                type="button"
                onClick={resetTheme}
                className="inline-flex items-center gap-1 text-xs text-slate-300 hover:text-white cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Restore Default
              </button>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <label className="sm:col-span-2 lg:col-span-4 space-y-1">
                <span className="text-[var(--text-muted)] font-semibold">Theme Name</span>
                <input
                  type="text"
                  value={draft.name}
                  onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                  className="w-full bg-slate-950/60 border border-slate-700 rounded-xl px-3 py-2 text-white"
                />
              </label>
              {(
                [
                  ["bg", "Main Background"],
                  ["secondary", "Secondary Surface"],
                  ["card", "Card Background"],
                  ["accent", "Primary Accent"],
                  ["accent2", "Secondary Accent"],
                  ["highlight", "Highlight / Gold"],
                  ["text", "Text Colour"],
                  ["muted", "Muted Text"],
                ] as Array<[keyof ThemePalette, string]>
              ).map(([k, lbl]) => (
                <label key={k} className="flex items-center justify-between gap-2 rounded-xl bg-slate-950/50 border border-slate-800 px-3 py-2">
                  <span className="text-slate-200">{lbl}</span>
                  <input
                    type="color"
                    value={String(draft[k]).startsWith("#") ? String(draft[k]) : "#101A30"}
                    onChange={(e) => setDraft((d) => ({ ...d, [k]: e.target.value }))}
                    className="w-8 h-7 rounded cursor-pointer border-0 bg-transparent"
                  />
                </label>
              ))}
            </div>
            <button
              type="button"
              onClick={handleSaveCustom}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black px-5 py-2.5 text-xs cursor-pointer"
            >
              <Save className="w-4 h-4" />
              Save &amp; Apply Custom Theme
            </button>
          </div>
        </section>

        {/* SECTION 2: AUDIO → AUCTIONEER VOICE STUDIO */}
        <VoiceStudioPanel />

        {/* SECTION 3: GRAPHICS QUALITY SETTINGS */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-bold flex items-center gap-2">
              <Cpu className="w-5 h-5 text-sky-400" />
              <span>3D Graphics &amp; Performance Settings</span>
            </h2>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleAutoDetect}
                className="rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold px-3.5 py-2 text-xs cursor-pointer"
              >
                Auto Detect Device
              </button>
              <button
                type="button"
                onClick={resetGraphics}
                className="rounded-xl bg-slate-800 border border-slate-700 text-slate-200 font-semibold px-3 py-2 text-xs cursor-pointer"
              >
                Reset Defaults
              </button>
            </div>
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
                    "rounded-2xl border-2 p-3.5 text-left transition-all cursor-pointer",
                    active
                      ? "bg-sky-500/20 border-sky-400"
                      : "stadium-panel border-transparent hover:border-slate-600"
                  )}
                >
                  <div className="font-black uppercase text-sm">{p}</div>
                  <div className="text-[10px] text-[var(--text-muted)] mt-1">
                    {info.renderScale}× DPR • {info.shadows ? "Shadows" : "No Shadows"} •{" "}
                    {info.targetFps === 0 ? "Max FPS" : `${info.targetFps} FPS`}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="stadium-panel rounded-2xl p-5 space-y-4">
            <h3 className="font-bold text-base">Individual Graphics Controls</h3>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              <label className="space-y-1.5 sm:col-span-2 lg:col-span-1">
                <div className="flex justify-between">
                  <span className="font-semibold">Render Resolution Scale</span>
                  <span className="font-bold text-sky-300 tabular-nums">{graphics.renderScale.toFixed(2)}×</span>
                </div>
                <input
                  type="range"
                  min={0.6}
                  max={2}
                  step={0.05}
                  value={graphics.renderScale}
                  onChange={(e) => updateGraphics({ renderScale: Number(e.target.value) })}
                  className="w-full accent-sky-400"
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold">Lighting Quality</span>
                <select
                  value={graphics.lightingQuality}
                  onChange={(e) => updateGraphics({ lightingQuality: e.target.value as "high" | "medium" | "low" })}
                  className="w-full bg-slate-950/70 border border-slate-700 rounded-xl px-3 py-2 text-white"
                >
                  <option value="high">High (Multi-layer spots)</option>
                  <option value="medium">Medium (Balanced)</option>
                  <option value="low">Low (Flat studio)</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="font-semibold">Target FPS Limit</span>
                <select
                  value={graphics.targetFps}
                  onChange={(e) => updateGraphics({ targetFps: Number(e.target.value) as 30 | 60 | 90 | 120 | 0 })}
                  className="w-full bg-slate-950/70 border border-slate-700 rounded-xl px-3 py-2 text-white"
                >
                  <option value={30}>30 FPS</option>
                  <option value={60}>60 FPS</option>
                  <option value={90}>90 FPS</option>
                  <option value={120}>120 FPS</option>
                  <option value={0}>Unlimited</option>
                </select>
              </label>

              {(
                [
                  ["shadows", "Dynamic Shadows"],
                  ["reflections", "Floor Reflections"],
                  ["crowdAnimation", "Animated Audience"],
                  ["particles", "Celebration Particles"],
                  ["antialias", "Anti-Aliasing (MSAA)"],
                  ["ambientOcclusion", "Ambient Occlusion"],
                  ["showPerfMonitor", "Show Live FPS Monitor in 3D"],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center justify-between gap-2 rounded-xl bg-slate-950/50 border border-slate-800 px-3.5 py-2.5 cursor-pointer"
                >
                  <span className="font-medium">{label}</span>
                  <input
                    type="checkbox"
                    checked={graphics[key]}
                    onChange={(e) => updateGraphics({ [key]: e.target.checked })}
                    className="w-4 h-4 accent-sky-400"
                  />
                </label>
              ))}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
