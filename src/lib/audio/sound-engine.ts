"use client";

export type VoiceStyle = "energetic" | "professional" | "dramatic";

export interface AudioMixSettings {
  masterVolume: number; // 0..1
  sfxVolume: number; // 0..1
  commentaryVolume: number; // 0..1
  ambienceVolume: number; // 0..1
  sfxEnabled: boolean;
  commentaryEnabled: boolean;
  ambienceEnabled: boolean;
  voiceStyle: VoiceStyle;
  language: string;
}

export const DEFAULT_AUDIO_MIX: AudioMixSettings = {
  masterVolume: 0.85,
  sfxVolume: 0.8,
  commentaryVolume: 0.9,
  ambienceVolume: 0.18,
  sfxEnabled: true,
  commentaryEnabled: true,
  ambienceEnabled: false,
  voiceStyle: "energetic",
  language: "en-IN",
};

class AuctionSoundEngine {
  private ctx: AudioContext | null = null;
  private ambienceGain: GainNode | null = null;
  private ambienceOsc: OscillatorNode | null = null;
  private ambienceVolume = 0.16;
  private ambienceDucked = false;

  private getContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = "sine",
    gainLevel = 0.14,
    startOffset = 0,
    endFreq?: number
  ) {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(Math.max(0.0002, gainLevel), now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  playBid(options: { highValue?: boolean; battle?: boolean; vol?: number } = {}) {
    const v = options.vol ?? 1;
    if (options.highValue) {
      this.playTone(520, 0.12, "triangle", 0.16 * v, 0, 880);
      this.playTone(780, 0.16, "sine", 0.12 * v, 0.06, 1046);
    } else if (options.battle) {
      this.playTone(620, 0.1, "triangle", 0.14 * v, 0, 780);
      this.playTone(930, 0.12, "triangle", 0.1 * v, 0.05);
    } else {
      this.playTone(580, 0.09, "triangle", 0.13 * v, 0, 740);
      this.playTone(880, 0.1, "sine", 0.07 * v, 0.04);
    }
  }

  playTick(urgent = false, vol = 1) {
    this.playTone(urgent ? 1020 : 620, 0.055, "square", (urgent ? 0.08 : 0.035) * vol);
  }

  playFinalCall(vol = 1) {
    this.playTone(440, 0.22, "sawtooth", 0.1 * vol, 0, 392);
    this.playTone(880, 0.24, "triangle", 0.14 * vol, 0.14, 784);
    this.playTone(1046, 0.35, "sine", 0.12 * vol, 0.28);
  }

  playGavel(vol = 1) {
    this.playTone(170, 0.12, "triangle", 0.36 * vol, 0, 62);
    this.playTone(190, 0.14, "triangle", 0.32 * vol, 0.11, 58);
  }

  playSold(vol = 1) {
    this.playGavel(vol);
    this.playTone(523.25, 0.18, "triangle", 0.15 * vol, 0.18);
    this.playTone(659.25, 0.18, "triangle", 0.15 * vol, 0.28);
    this.playTone(783.99, 0.24, "triangle", 0.16 * vol, 0.38);
    this.playTone(1046.5, 0.5, "sine", 0.18 * vol, 0.5);
  }

  playUnsold(vol = 1) {
    this.playTone(260, 0.24, "sawtooth", 0.09 * vol, 0, 170);
    this.playTone(190, 0.32, "triangle", 0.14 * vol, 0.16, 110);
  }

  playReveal(rarity: "normal" | "rare" | "epic" | "legendary" = "normal", vol = 1) {
    if (rarity === "legendary") {
      // Dramatic golden brass fanfare
      this.playTone(293.66, 0.25, "sawtooth", 0.09 * vol, 0);
      this.playTone(440, 0.25, "triangle", 0.12 * vol, 0.12);
      this.playTone(587.33, 0.3, "triangle", 0.14 * vol, 0.24);
      this.playTone(880, 0.5, "sine", 0.16 * vol, 0.36);
    } else if (rarity === "epic") {
      this.playTone(329.63, 0.2, "triangle", 0.11 * vol, 0);
      this.playTone(493.88, 0.25, "triangle", 0.12 * vol, 0.12);
      this.playTone(659.25, 0.35, "sine", 0.12 * vol, 0.24);
    } else if (rarity === "rare") {
      this.playTone(392, 0.18, "sine", 0.1 * vol, 0);
      this.playTone(587.33, 0.24, "triangle", 0.1 * vol, 0.1);
    } else {
      this.playTone(260, 0.18, "sine", 0.08 * vol, 0, 392);
    }
  }

  setAmbienceDucked(ducked: boolean) {
    this.ambienceDucked = ducked;
    if (this.ctx && this.ambienceGain) {
      const target = Math.max(0.001, this.ambienceVolume * 0.08 * (ducked ? 0.3 : 1));
      this.ambienceGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.14);
    }
  }

  setAmbience(enabled: boolean, volume = 0.12) {
    this.ambienceVolume = volume;
    const ctx = this.getContext();
    if (!ctx) return;
    if (!enabled) {
      if (this.ambienceOsc) {
        try {
          this.ambienceOsc.stop();
        } catch {
          // ignore
        }
        this.ambienceOsc = null;
        this.ambienceGain = null;
      }
      return;
    }
    const targetGain = Math.max(0.001, volume * 0.08 * (this.ambienceDucked ? 0.3 : 1));
    if (!this.ambienceOsc) {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(65.41, ctx.currentTime); // subtle stadium bass bed
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(140, ctx.currentTime);
      gain.gain.setValueAtTime(targetGain, ctx.currentTime);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      this.ambienceOsc = osc;
      this.ambienceGain = gain;
    } else if (this.ambienceGain) {
      this.ambienceGain.gain.setTargetAtTime(targetGain, ctx.currentTime, 0.15);
    }
  }

  announce(
    text: string,
    opts: { volume?: number; style?: VoiceStyle; lang?: string; interrupt?: boolean } = {}
  ) {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    try {
      if (opts.interrupt) window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = opts.lang || "en-IN";
      utter.volume = Math.max(0, Math.min(1, opts.volume ?? 0.9));
      if (opts.style === "dramatic") {
        utter.rate = 0.94;
        utter.pitch = 0.88;
      } else if (opts.style === "professional") {
        utter.rate = 1.0;
        utter.pitch = 1.0;
      } else {
        // energetic IPL auctioneer cadence
        utter.rate = 1.1;
        utter.pitch = 1.06;
      }
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore speech synthesis errors on restricted browsers
    }
  }

  haptic(pattern: number | number[] = 30) {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      try {
        navigator.vibrate(pattern);
      } catch {
        // Ignore
      }
    }
  }
}

export const soundEngine = new AuctionSoundEngine();
