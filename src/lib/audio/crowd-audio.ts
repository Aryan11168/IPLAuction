"use client";

export type CrowdMood =
  | "calm"
  | "normal_bid"
  | "battle"
  | "final_call"
  | "sold"
  | "unsold";

/**
 * Original Procedural Web Audio Crowd Ambience & Reaction Engine.
 * Zero copyrighted recordings, zero external file 404s, instant loading,
 * DynamicsCompressor protection against clipping, smooth fade-in/out, and clean disposal.
 */
class CrowdAudioEngine {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private murmurSource: AudioBufferSourceNode | null = null;
  private murmurFilter: BiquadFilterNode | null = null;
  private murmurGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private enabled = true;
  private volume = 0.55;
  private ducked = false;
  private currentMood: CrowdMood = "calm";
  private lastBurstAt = 0;

  private ensureGraph(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.setValueAtTime(-16, this.ctx.currentTime);
      this.compressor.ratio.setValueAtTime(4, this.ctx.currentTime);
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(this.enabled ? this.volume : 0, this.ctx.currentTime);
      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    if (!this.noiseBuffer && this.ctx) {
      // 4-second pink-ish noise buffer (soft, warm, hall-like)
      const len = this.ctx.sampleRate * 4;
      const buffer = this.ctx.createBuffer(2, len, this.ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const data = buffer.getChannelData(ch);
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        for (let i = 0; i < len; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.99886 * b0 + white * 0.0555179;
          b1 = 0.99332 * b1 + white * 0.0750759;
          b2 = 0.969 * b2 + white * 0.153852;
          b3 = 0.8665 * b3 + white * 0.3104856;
          b4 = 0.55 * b4 + white * 0.5329522;
          b5 = -0.7616 * b5 - white * 0.016898;
          data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.04;
          b6 = white * 0.115926;
        }
      }
      this.noiseBuffer = buffer;
    }
    return this.ctx;
  }

  setDucked(ducked: boolean) {
    this.ducked = ducked;
    if (this.ctx && this.masterGain) {
      const target = this.enabled ? this.volume * (ducked ? 0.34 : 1.0) : 0;
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.14);
    }
  }

  configure(enabled: boolean, volume: number) {
    this.enabled = enabled;
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.ctx && this.masterGain) {
      const target = this.enabled ? this.volume * (this.ducked ? 0.34 : 1.0) : 0;
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.18);
    }
    if (!enabled) {
      this.stopMurmur();
    } else if (this.ctx) {
      this.startMurmur();
    }
  }

  private startMurmur() {
    const ctx = this.ensureGraph();
    if (!ctx || !this.noiseBuffer || !this.compressor || this.murmurSource) return;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(380, ctx.currentTime);
    filter.Q.setValueAtTime(0.65, ctx.currentTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, ctx.currentTime);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.compressor);
    src.start();

    this.murmurSource = src;
    this.murmurFilter = filter;
    this.murmurGain = gain;
    this.setMood(this.currentMood);
  }

  private stopMurmur() {
    if (this.murmurSource) {
      try {
        this.murmurSource.stop();
        this.murmurSource.disconnect();
      } catch {
        // ignore
      }
      this.murmurSource = null;
      this.murmurFilter = null;
      this.murmurGain = null;
    }
  }

  setMood(mood: CrowdMood) {
    this.currentMood = mood;
    if (!this.enabled) return;
    const ctx = this.ensureGraph();
    if (!ctx) return;
    if (!this.murmurSource) this.startMurmur();
    if (!this.murmurGain || !this.murmurFilter) return;

    const profiles: Record<CrowdMood, { gain: number; freq: number }> = {
      calm: { gain: 0.14, freq: 380 },
      normal_bid: { gain: 0.24, freq: 520 },
      battle: { gain: 0.44, freq: 760 },
      final_call: { gain: 0.09, freq: 260 }, // crowd hushes in anticipation
      sold: { gain: 0.56, freq: 980 },
      unsold: { gain: 0.16, freq: 300 },
    };

    const p = profiles[mood];
    this.murmurGain.gain.setTargetAtTime(p.gain, ctx.currentTime, 0.32);
    this.murmurFilter.frequency.setTargetAtTime(p.freq, ctx.currentTime, 0.38);
  }

  private playApplauseBurst(durationSec: number, clapCount: number, gainScale: number) {
    if (!this.enabled) return;
    const ctx = this.ensureGraph();
    if (!ctx || !this.noiseBuffer || !this.compressor) return;

    const now = ctx.currentTime;
    for (let i = 0; i < clapCount; i++) {
      const offset = (i / clapCount) * durationSec * (0.7 + Math.random() * 0.4);
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(1150 + Math.random() * 1100, now + offset);
      filter.Q.setValueAtTime(1.4, now + offset);

      const g = ctx.createGain();
      const peak = (0.06 + Math.random() * 0.08) * gainScale;
      g.gain.setValueAtTime(0.0001, now + offset);
      g.gain.linearRampToValueAtTime(peak, now + offset + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.14 + Math.random() * 0.12);

      src.connect(filter);
      filter.connect(g);
      g.connect(this.compressor);
      src.start(now + offset, Math.random() * 2, 0.32);
    }
  }

  private playCheerSwell(durationSec: number, gainScale: number) {
    if (!this.enabled) return;
    const ctx = this.ensureGraph();
    if (!ctx || !this.noiseBuffer || !this.compressor) return;

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.exponentialRampToValueAtTime(1020, now + durationSec * 0.35);
    filter.frequency.exponentialRampToValueAtTime(640, now + durationSec);
    filter.Q.setValueAtTime(0.95, now);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.32 * gainScale, now + 0.16);
    g.gain.setValueAtTime(0.26 * gainScale, now + durationSec * 0.55);
    g.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.compressor);
    src.start(now, Math.random() * 2, durationSec + 0.08);
  }

  playNormalBidReaction() {
    const now = Date.now();
    if (!this.enabled || now - this.lastBurstAt < 900) return;
    this.lastBurstAt = now;
    this.setMood("normal_bid");
    this.playApplauseBurst(0.65, 5, 0.45);
  }

  playBattleReaction() {
    const now = Date.now();
    if (!this.enabled || now - this.lastBurstAt < 1100) return;
    this.lastBurstAt = now;
    this.setMood("battle");
    this.playApplauseBurst(1.1, 10, 0.72);
    this.playCheerSwell(0.95, 0.55);
  }

  playMajorJumpReaction() {
    const now = Date.now();
    if (!this.enabled || now - this.lastBurstAt < 1000) return;
    this.lastBurstAt = now;
    this.setMood("battle");
    this.playCheerSwell(1.25, 0.78);
    this.playApplauseBurst(1.3, 12, 0.8);
  }

  playFinalCallHush() {
    if (!this.enabled) return;
    this.setMood("final_call");
  }

  playSoldCelebration(isHighProfile = false) {
    if (!this.enabled) return;
    this.lastBurstAt = Date.now();
    this.setMood("sold");
    this.playCheerSwell(isHighProfile ? 2.4 : 1.65, isHighProfile ? 1.0 : 0.75);
    this.playApplauseBurst(isHighProfile ? 2.6 : 1.8, isHighProfile ? 22 : 14, isHighProfile ? 0.95 : 0.72);
    window.setTimeout(() => {
      if (this.currentMood === "sold") this.setMood("calm");
    }, 2800);
  }

  playUnsoldReaction() {
    if (!this.enabled) return;
    this.lastBurstAt = Date.now();
    this.setMood("unsold");
    this.playApplauseBurst(0.55, 3, 0.2);
    window.setTimeout(() => {
      if (this.currentMood === "unsold") this.setMood("calm");
    }, 1800);
  }

  dispose() {
    this.stopMurmur();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
      this.compressor = null;
      this.masterGain = null;
      this.noiseBuffer = null;
    }
  }
}

export const crowdAudio = new CrowdAudioEngine();
