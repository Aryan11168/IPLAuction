"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  Mic,
  Play,
  RotateCcw,
  ShieldCheck,
  Square,
  Users,
  Volume2,
} from "lucide-react";
import { cn } from "@/lib/format";
import {
  ACCENT_OPTIONS,
  DELIVERY_STYLE_META,
  VOICE_CATEGORY_META,
  VOICE_COMEDY_SAMPLE,
  VOICE_INTRO_SAMPLE,
  VOICE_PREVIEW_SCRIPT,
  VOICE_PROFILES,
  type AccentCode,
  type AnnouncerMode,
  type DeliveryStyle,
  type EventRoutingSlot,
  type VoiceCategory,
  type VoiceProfile,
} from "@/lib/audio/voice-profiles";
import {
  PACING_PREVIEW_SAMPLES,
  type DeliveryEventKey,
} from "@/lib/audio/speech-delivery-engine";
import { useVoiceStudioStore } from "@/lib/audio/voice-settings-store";
import { voiceEngine } from "@/lib/audio/voice-engine";

interface DiscoveredVoice {
  id: string;
  name: string;
  gender: "male" | "female" | "unknown";
  accent: string;
  language: string;
  provider: "elevenlabs" | "google" | "azure";
}

const ROUTING_SLOTS: Array<{ key: EventRoutingSlot; label: string }> = [
  { key: "player_intro", label: "Player Introductions" },
  { key: "normal_bid", label: "Normal Bidding" },
  { key: "battle", label: "Intense Bidding Wars" },
  { key: "final_call", label: "Going Once / Twice / Thrice" },
  { key: "sold", label: "SOLD Announcements" },
  { key: "unsold", label: "UNSOLD Announcements" },
  { key: "funny_reaction", label: "Funny / Witty Reactions" },
];

export function VoiceStudioPanel() {
  const s = useVoiceStudioStore();
  const [provider, setProvider] = useState<string>("checking");
  const [serverVoices, setServerVoices] = useState<DiscoveredVoice[]>([]);
  const [browserVoices, setBrowserVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [setupHint, setSetupHint] = useState<string | null>(null);
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState<VoiceCategory | "all">("all");
  const [sampleKind, setSampleKind] = useState<"standard" | "comedy" | "intro">("standard");

  useEffect(() => {
    let active = true;
    fetch("/api/tts/voices")
      .then((r) => r.json())
      .then((d) => {
        if (!active) return;
        setProvider(d.provider || "browser_fallback");
        setServerVoices(Array.isArray(d.voices) ? d.voices : []);
        setSetupHint(d.setupHint || null);
        if (!d.ok && d.error) setErrorMsg(d.error);
      })
      .catch(() => {
        if (active) setProvider("browser_fallback");
      });

    const loadLocal = () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        setBrowserVoices(window.speechSynthesis.getVoices());
      }
    };
    loadLocal();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.onvoiceschanged = loadLocal;
    }

    const unsubErr = voiceEngine.onError((msg) => setErrorMsg(msg));
    return () => {
      active = false;
      unsubErr();
      voiceEngine.stopAll();
    };
  }, []);

  const visibleProfiles =
    activeCategory === "all"
      ? VOICE_PROFILES
      : VOICE_PROFILES.filter((p) => p.category === activeCategory);

  const activeSampleText =
    sampleKind === "comedy"
      ? VOICE_COMEDY_SAMPLE
      : sampleKind === "intro"
      ? VOICE_INTRO_SAMPLE
      : VOICE_PREVIEW_SCRIPT;

  const findMatchedLabel = (profile: VoiceProfile): { label: string; isRealCloud: boolean } => {
    if (provider === "azure") {
      const m = serverVoices.find((v) => v.id === profile.azureVoice);
      if (m) return { label: `Azure: ${m.name}`, isRealCloud: true };
    }
    if (provider === "google") {
      const m = serverVoices.find((v) => v.id === profile.googleVoice);
      if (m) return { label: `Google: ${m.name}`, isRealCloud: true };
    }
    if (provider === "elevenlabs" && serverVoices.length > 0) {
      const m = serverVoices.find((v) => v.gender === profile.gender) || serverVoices[0];
      return { label: `ElevenLabs: ${m.name}`, isRealCloud: true };
    }
    for (const hint of profile.browserHints) {
      const m = browserVoices.find((v) => v.name.toLowerCase().includes(hint.toLowerCase()));
      if (m) return { label: `Browser: ${m.name}`, isRealCloud: false };
    }
    const langMatch = browserVoices.find((v) =>
      v.lang.toLowerCase().startsWith(profile.accent.slice(0, 5).toLowerCase())
    );
    if (langMatch) return { label: `Browser: ${langMatch.name}`, isRealCloud: false };
    return { label: "Default browser voice", isRealCloud: false };
  };

  const handlePreview = async (profile: VoiceProfile) => {
    setErrorMsg(null);
    if (previewingId === profile.id) {
      voiceEngine.stopAll();
      setPreviewingId(null);
      return;
    }
    setPreviewingId(profile.id);
    await voiceEngine.unlock();
    const match = findMatchedLabel(profile);
    voiceEngine.setSelectedVoiceName(
      match.isRealCloud ? null : match.label.replace(/^Browser:\s*/, "")
    );
    const cloudVoiceId =
      provider === "azure"
        ? profile.azureVoice
        : provider === "google"
        ? profile.googleVoice
        : provider === "elevenlabs"
        ? serverVoices.find((v) => v.gender === profile.gender)?.id || serverVoices[0]?.id || undefined
        : undefined;

    voiceEngine.previewProfile({
      text: activeSampleText,
      profile,
      voiceId: cloudVoiceId,
      deliveryStyle: s.deliveryStyle,
      speed: s.speed,
      pitch: s.pitch,
      stability: s.stability,
      expressiveness: s.expressiveness,
      allowBrowserFallback: s.allowBrowserFallback,
      onDone: () => setPreviewingId((cur) => (cur === profile.id ? null : cur)),
    });
  };

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Mic className="w-5 h-5 text-emerald-400" />
            <span>Audio → Auctioneer Voice Studio</span>
          </h2>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            {VOICE_PROFILES.length} voice profiles across Creator-Inspired Styles, Cricket Commentary, Sports Announcers &amp; Presenters.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            s.resetDefaults();
            setErrorMsg(null);
          }}
          className="inline-flex items-center gap-1 rounded-xl bg-slate-800 border border-slate-700 px-3 py-1.5 text-xs font-semibold cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" /> Reset Voice Defaults
        </button>
      </div>

      {/* Honest Provider Status & Ethics Banner */}
      <div
        className={cn(
          "rounded-2xl border p-4 text-xs space-y-1.5",
          provider === "browser_fallback"
            ? "bg-amber-500/10 border-amber-400/40 text-amber-100"
            : "bg-emerald-500/10 border-emerald-400/40 text-emerald-100"
        )}
      >
        <div className="font-bold flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <Volume2 className="w-4 h-4 shrink-0" />
            Active TTS Provider:{" "}
            <strong className="uppercase tracking-wider">
              {provider === "browser_fallback"
                ? "Browser SpeechSynthesis (Local Fallback)"
                : provider}
            </strong>
          </span>
          <span className="inline-flex items-center gap-1 text-[10px] font-semibold bg-black/25 px-2 py-0.5 rounded-full">
            <ShieldCheck className="w-3 h-3 text-emerald-300" />
            No Unauthorized Cloning
          </span>
        </div>
        {setupHint && <p className="opacity-90">{setupHint}</p>}
      </div>

      {errorMsg && (
        <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-4 py-2.5 text-xs text-rose-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Announcer Mode, Accent, Delivery Styles & Comedy/Energy Sliders */}
      <div className="stadium-panel rounded-2xl p-5 space-y-4">
        <div className="grid sm:grid-cols-3 gap-4 text-xs">
          <label className="space-y-1">
            <span className="font-bold text-slate-300 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-sky-400" /> Announcer Mode
            </span>
            <select
              value={s.announcerMode}
              onChange={(e) => s.update({ announcerMode: e.target.value as AnnouncerMode })}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
            >
              <option value="single_male">Single Male Announcer</option>
              <option value="single_female">Single Female Announcer</option>
              <option value="dual_alternating">Two Announcers Alternating</option>
              <option value="primary_secondary">Primary + Secondary Commentator</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="font-bold text-slate-300">Accent &amp; Language</span>
            <select
              value={s.accent}
              onChange={(e) => s.update({ accent: e.target.value as AccentCode })}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
            >
              {ACCENT_OPTIONS.map((a) => (
                <option key={a.code} value={a.code}>
                  {a.label} ({a.langTag})
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center justify-between gap-2 rounded-xl bg-slate-950/70 border border-slate-800 px-3 py-2 cursor-pointer self-end">
            <span className="font-semibold text-slate-200">Allow Browser Fallback</span>
            <input
              type="checkbox"
              checked={s.allowBrowserFallback}
              onChange={(e) => s.update({ allowBrowserFallback: e.target.checked })}
              className="accent-emerald-400"
            />
          </label>
        </div>

        {/* 6 Delivery Style Pills */}
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(DELIVERY_STYLE_META) as DeliveryStyle[]).map((styleKey) => {
            const meta = DELIVERY_STYLE_META[styleKey];
            const active = s.deliveryStyle === styleKey;
            return (
              <button
                key={styleKey}
                type="button"
                title={meta.description}
                onClick={() =>
                  s.update({
                    deliveryStyle: styleKey,
                    stability: meta.stability,
                    expressiveness: meta.expressiveness,
                  })
                }
                className={cn(
                  "px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-colors",
                  active
                    ? "bg-amber-400 text-slate-950 border-amber-300"
                    : "bg-slate-950 text-slate-300 border-slate-700 hover:border-slate-500"
                )}
              >
                {meta.label}
              </button>
            );
          })}
        </div>

        {/* Fine-Tuning + Comedy/Energy Sliders */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3.5 pt-2 border-t border-slate-800/80 text-xs">
          {[
            { key: "speed" as const, label: "Speed", min: 0.75, max: 1.35, step: 0.02, fmt: (v: number) => `${v.toFixed(2)}×` },
            { key: "pitch" as const, label: "Pitch", min: 0.75, max: 1.25, step: 0.02, fmt: (v: number) => `${v.toFixed(2)}×` },
            { key: "expressiveness" as const, label: "Expressiveness", min: 0, max: 1, step: 0.05, fmt: (v: number) => `${Math.round(v * 100)}%` },
            { key: "stability" as const, label: "Stability", min: 0, max: 1, step: 0.05, fmt: (v: number) => `${Math.round(v * 100)}%` },
            { key: "pauseMs" as const, label: "Pauses", min: 0, max: 800, step: 20, fmt: (v: number) => `${v}ms` },
            { key: "comedyIntensity" as const, label: "Comedy Intensity", min: 0, max: 1, step: 0.05, fmt: (v: number) => `${Math.round(v * 100)}%` },
            { key: "sarcasmLevel" as const, label: "Sarcasm Level", min: 0, max: 1, step: 0.05, fmt: (v: number) => `${Math.round(v * 100)}%` },
            { key: "stadiumEnergy" as const, label: "Stadium Energy", min: 0, max: 1, step: 0.05, fmt: (v: number) => `${Math.round(v * 100)}%` },
            { key: "reactionIntensity" as const, label: "Reaction Level", min: 0, max: 1, step: 0.05, fmt: (v: number) => `${Math.round(v * 100)}%` },
            { key: "bidCooldownMs" as const, label: "Bid Cooldown", min: 150, max: 1400, step: 50, fmt: (v: number) => `${v}ms` },
          ].map((ctrl) => (
            <label key={ctrl.key} className="space-y-1">
              <div className="flex justify-between text-slate-300">
                <span className="truncate">{ctrl.label}</span>
                <span className="font-bold text-amber-300 tabular-nums">{ctrl.fmt(s[ctrl.key])}</span>
              </div>
              <input
                type="range"
                min={ctrl.min}
                max={ctrl.max}
                step={ctrl.step}
                value={s[ctrl.key]}
                onChange={(e) => s.update({ [ctrl.key]: Number(e.target.value) })}
                className="w-full accent-emerald-400"
              />
            </label>
          ))}
        </div>
      </div>

      {/* Multi-Announcer Event Routing Matrix */}
      <div className="stadium-panel rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-sky-300">
              Event-to-Voice Assignment (Multi-Announcer Routing)
            </div>
            <p className="text-[10px] text-slate-400">
              Assign distinct announcers to intros, normal bids, battles, countdown, SOLD, UNSOLD, and witty reactions (only one speaks at a time).
            </p>
          </div>
          <label className="flex items-center gap-2 text-xs font-bold text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={s.useEventVoiceRouting}
              onChange={(e) => s.update({ useEventVoiceRouting: e.target.checked })}
              className="accent-sky-400"
            />
            <span>Enable Routing</span>
          </label>
        </div>

        {s.useEventVoiceRouting && (
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-[11px] pt-2 border-t border-slate-800">
            {ROUTING_SLOTS.map((slot) => (
              <label key={slot.key} className="space-y-1">
                <span className="text-slate-400 font-semibold">{slot.label}</span>
                <select
                  value={s.eventVoiceMap[slot.key]}
                  onChange={(e) => s.setEventVoice(slot.key, e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-white text-[11px]"
                >
                  {VOICE_PROFILES.map((vp) => (
                    <option key={vp.id} value={vp.id}>
                      {vp.name} ({vp.gender})
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        )}
      </div>

      {/* 7-Stage Dynamic Speech Pacing Comparison Bar */}
      <div className="stadium-panel rounded-2xl p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-amber-300">
            Test Dynamic Speech Pacing &amp; Escalating Countdown
          </span>
          <span className="text-[10px] text-slate-400">
            Click any stage to compare speed, pitch &amp; emotional emphasis
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {PACING_PREVIEW_SAMPLES.map((sample) => (
            <button
              key={sample.event}
              type="button"
              onClick={async () => {
                await voiceEngine.unlock();
                voiceEngine.speak({
                  text: sample.text,
                  priority: "critical",
                  deliveryEvent: sample.event as DeliveryEventKey,
                  speedOverride: s.speed,
                  pitchOverride: s.pitch,
                  lang: s.accent === "hinglish" ? "en-IN" : s.accent,
                });
              }}
              className="rounded-lg bg-slate-900 hover:bg-amber-400/20 border border-slate-700 hover:border-amber-400/50 px-2.5 py-1.5 text-[11px] font-bold text-slate-200 cursor-pointer transition-colors"
            >
              ▶ {sample.title}
            </button>
          ))}
        </div>
      </div>

      {/* Category Filter Tabs & Preview Sample Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setActiveCategory("all")}
            className={cn(
              "rounded-xl px-3 py-1.5 text-xs font-bold border cursor-pointer",
              activeCategory === "all"
                ? "bg-amber-400 text-slate-950 border-amber-300"
                : "bg-slate-900 text-slate-300 border-slate-700"
            )}
          >
            All Voices ({VOICE_PROFILES.length})
          </button>
          {(Object.keys(VOICE_CATEGORY_META) as VoiceCategory[]).map((cat) => {
            const count = VOICE_PROFILES.filter((v) => v.category === cat).length;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={cn(
                  "rounded-xl px-3 py-1.5 text-xs font-bold border cursor-pointer",
                  activeCategory === cat
                    ? "bg-amber-400 text-slate-950 border-amber-300"
                    : "bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500"
                )}
              >
                {VOICE_CATEGORY_META[cat].label} ({count})
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1 bg-slate-950/80 border border-slate-800 rounded-xl p-1 text-[10px]">
          <span className="px-1.5 text-slate-400 font-semibold">Sample:</span>
          {(
            [
              ["standard", "Bidding War"],
              ["comedy", "Comedy"],
              ["intro", "Player Intro"],
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setSampleKind(k)}
              className={cn(
                "px-2 py-1 rounded-lg font-bold cursor-pointer",
                sampleKind === k ? "bg-sky-500 text-slate-950" : "text-slate-300"
              )}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {/* Categorized Voice Cards Grid */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {visibleProfiles.map((profile) => {
          const isPrimary = s.primaryProfileId === profile.id;
          const isSecondary =
            (s.announcerMode === "dual_alternating" || s.announcerMode === "primary_secondary") &&
            s.secondaryProfileId === profile.id;
          const match = findMatchedLabel(profile);
          const isPlaying = previewingId === profile.id;

          return (
            <div
              key={profile.id}
              className={cn(
                "rounded-2xl border p-4 space-y-3 transition-all flex flex-col justify-between",
                isPrimary
                  ? "stadium-panel-gold border-amber-400"
                  : isSecondary
                  ? "stadium-panel border-sky-400/70"
                  : "stadium-panel hover:border-slate-600"
              )}
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-black text-white text-sm">{profile.name}</h3>
                    <div className="flex flex-wrap gap-1 mt-1">
                      <span
                        className={cn(
                          "text-[9px] font-bold uppercase px-1.5 py-0.5 rounded",
                          profile.gender === "male"
                            ? "bg-sky-500/20 text-sky-300"
                            : "bg-pink-500/20 text-pink-300"
                        )}
                      >
                        {profile.gender}
                      </span>
                      <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                        {profile.accentLabel}
                      </span>
                      <span
                        className={cn(
                          "text-[9px] font-bold px-1.5 py-0.5 rounded",
                          profile.licenseStatus === "inspired_style_original"
                            ? "bg-violet-500/20 text-violet-200 border border-violet-400/30"
                            : "bg-emerald-500/10 text-emerald-300"
                        )}
                      >
                        {profile.licenseLabel}
                      </span>
                    </div>
                  </div>
                  {(isPrimary || isSecondary) && (
                    <span
                      className={cn(
                        "inline-flex items-center gap-0.5 text-[9px] font-black uppercase px-2 py-0.5 rounded-full shrink-0",
                        isPrimary ? "bg-amber-400 text-slate-950" : "bg-sky-500 text-slate-950"
                      )}
                    >
                      <Check className="w-2.5 h-2.5" />
                      {isPrimary ? "Primary" : "Secondary"}
                    </span>
                  )}
                </div>

                <div className="text-[11px] font-semibold text-emerald-300">{profile.personality}</div>
                <p className="text-[11px] text-slate-400 leading-relaxed">{profile.description}</p>
                <div className="text-[10px] text-slate-500 font-mono truncate">
                  Mapped: {match.label}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-800/80">
                <button
                  type="button"
                  onClick={() => handlePreview(profile)}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold border cursor-pointer",
                    isPlaying
                      ? "bg-rose-500/20 border-rose-400 text-rose-200"
                      : "bg-slate-900 border-slate-700 text-white hover:border-amber-400/50"
                  )}
                >
                  {isPlaying ? <Square className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                  {isPlaying ? "Stop" : "Play Sample"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    s.update({
                      primaryProfileId: profile.id,
                      accent: profile.accent,
                      deliveryStyle: profile.defaultDelivery,
                      speed: profile.defaultSpeed,
                      pitch: profile.defaultPitch,
                    });
                  }}
                  className={cn(
                    "rounded-lg px-2.5 py-1.5 text-[11px] font-bold cursor-pointer",
                    isPrimary
                      ? "bg-amber-400 text-slate-950"
                      : "bg-amber-400/15 text-amber-200 border border-amber-400/40"
                  )}
                >
                  {isPrimary ? "Selected" : "Select Voice"}
                </button>
                {(s.announcerMode === "dual_alternating" ||
                  s.announcerMode === "primary_secondary") && (
                  <button
                    type="button"
                    onClick={() => s.update({ secondaryProfileId: profile.id })}
                    className="rounded-lg px-2 py-1.5 text-[10px] font-bold bg-sky-500/15 text-sky-200 border border-sky-500/30 cursor-pointer"
                  >
                    Set 2nd
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
