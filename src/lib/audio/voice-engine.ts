"use client";

import type { VoiceStyle } from "./sound-engine";
import {
  DELIVERY_STYLE_META,
  type DeliveryStyle,
  type VoiceProfile,
} from "./voice-profiles";
import {
  SpeechDeliveryEngine,
  type DeliveryEventKey,
  type TtsProviderId,
} from "./speech-delivery-engine";

export type VoiceStatus = "disabled" | "ready" | "speaking" | "muted" | "unavailable";

export type CommentaryPriority = "critical" | "high" | "medium" | "low";

export interface SpeechRequest {
  text: string;
  priority?: CommentaryPriority;
  eventId?: string;
  lotIndex?: number;
  bidVersion?: number;
  deliveryEvent?: DeliveryEventKey;
  speedOverride?: number;
  pitchOverride?: number;
  style?: VoiceStyle;
  lang?: string;
  volume?: number;
  isFinalCall?: boolean;
}

interface ActiveSpeechMeta {
  generation: number;
  priority: CommentaryPriority;
  lotIndex: number | null;
  bidVersion: number | null;
  isFinalCall: boolean;
  eventId?: string;
}

const PRIORITY_RANK: Record<CommentaryPriority, number> = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

const PREFERRED_MALE_VOICES = [
  "Prabhat",
  "Rishi",
  "Daniel",
  "George",
  "Arthur",
  "Oliver",
  "Ryan",
  "Aaron",
  "Google UK English Male",
  "Microsoft Mark",
  "Microsoft David",
  "Microsoft Ravi",
  "Alex",
  "Gordon",
  "Lee",
];

/**
 * Latest-Bid-Wins, Monotonically Sequenced, Abortable Auctioneer Voice Engine.
 *
 * Key guarantees:
 *  - Outdated bid commentary (low/medium) is immediately interrupted and discarded when a newer bid arrives.
 *  - Async /api/tts fetches are AbortController-cancelled and generation-checked so stale audio NEVER plays.
 *  - Rapid bidding coalesces into a single concise announcement for the LATEST bid only.
 *  - Final-call speech is cancelled immediately if a valid late bid reopens bidding.
 *  - Critical announcements (SOLD, UNSOLD, auction ended) clear all pending bid speech first.
 *  - Events from previous lots or older bidVersions are dropped automatically.
 */
export class AuctioneerVoiceEngine {
  private queue: Array<SpeechRequest & { priority: CommentaryPriority; style: VoiceStyle; lang: string; volume: number }> = [];
  private isSpeaking = false;
  private activeMeta: ActiveSpeechMeta | null = null;
  private activeGeneration = 0;
  private activeAbort: AbortController | null = null;
  private activeAudio: HTMLAudioElement | null = null;
  private watchdog: ReturnType<typeof setTimeout> | null = null;
  private rapidTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingRapidBid: (SpeechRequest & { lotIndex: number; bidVersion: number }) | null = null;
  private bidCooldownMs = 120;

  // Monotonic server-authoritative sequence tracking
  private currentLotIndex: number | null = null;
  private latestAcceptedBidVersion = -1;
  private spokenEventIds = new Set<string>();

  private enabled = false;
  private muted = false;
  private volume = 0.95;
  private lang = "en-IN";
  private voiceStyle: VoiceStyle = "energetic";
  private serverProvider: "unknown" | "elevenlabs" | "google" | "azure" | "browser_fallback" = "unknown";
  private statusListeners = new Set<(s: VoiceStatus) => void>();
  private duckListeners = new Set<(ducked: boolean) => void>();
  private errorListeners = new Set<(msg: string | null) => void>();
  private browserVoices: SpeechSynthesisVoice[] = [];
  private selectedVoiceName: string | null = null;
  private clientBlobCache = new Map<string, Blob>();
  private readonly MAX_CLIENT_CACHE = 40;
  private allowBrowserFallback = true;
  private announcerTurn = 0;

  constructor() {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      this.loadBrowserVoices();
      window.speechSynthesis.onvoiceschanged = () => this.loadBrowserVoices();
    }
  }

  private loadBrowserVoices() {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    try {
      this.browserVoices = window.speechSynthesis.getVoices();
    } catch {
      this.browserVoices = [];
    }
  }

  private pickMaleVoice(lang: string): SpeechSynthesisVoice | null {
    if (this.browserVoices.length === 0) this.loadBrowserVoices();
    if (this.browserVoices.length === 0) return null;

    if (this.selectedVoiceName) {
      const explicit = this.browserVoices.find((v) => v.name === this.selectedVoiceName);
      if (explicit) return explicit;
    }

    for (const pref of PREFERRED_MALE_VOICES) {
      const match = this.browserVoices.find((v) =>
        v.name.toLowerCase().includes(pref.toLowerCase())
      );
      if (match) return match;
    }

    return (
      this.browserVoices.find((v) => v.lang.toLowerCase().startsWith(lang.toLowerCase().slice(0, 5))) ||
      this.browserVoices.find((v) => v.lang.toLowerCase().startsWith("en-gb")) ||
      this.browserVoices.find((v) => v.lang.toLowerCase().startsWith("en-in")) ||
      this.browserVoices.find((v) => v.lang.toLowerCase().startsWith("en")) ||
      this.browserVoices[0]
    );
  }

  getAvailableVoices(): SpeechSynthesisVoice[] {
    if (this.browserVoices.length === 0) this.loadBrowserVoices();
    return this.browserVoices.filter((v) => v.lang.toLowerCase().startsWith("en"));
  }

  setSelectedVoiceName(name: string | null) {
    this.selectedVoiceName = name;
  }

  setBidCooldownMs(ms: number) {
    this.bidCooldownMs = Math.max(0, Math.min(2500, ms));
  }

  getSequenceState() {
    return {
      currentLotIndex: this.currentLotIndex,
      latestAcceptedBidVersion: this.latestAcceptedBidVersion,
      pendingRapidBid: this.pendingRapidBid,
      activeMeta: this.activeMeta,
      queueLength: this.queue.length,
    };
  }

  getStatus(): VoiceStatus {
    const canSpeak =
      typeof window !== "undefined" &&
      ("speechSynthesis" in window ||
        (this.serverProvider !== "unknown" && this.serverProvider !== "browser_fallback"));
    if (!canSpeak) return "unavailable";
    if (!this.enabled) return "disabled";
    if (this.muted || this.volume <= 0.01) return "muted";
    if (this.isSpeaking) return "speaking";
    return "ready";
  }

  onStatusChange(cb: (s: VoiceStatus) => void): () => void {
    this.statusListeners.add(cb);
    cb(this.getStatus());
    return () => this.statusListeners.delete(cb);
  }

  onDuckChange(cb: (ducked: boolean) => void): () => void {
    this.duckListeners.add(cb);
    return () => this.duckListeners.delete(cb);
  }

  onError(cb: (msg: string | null) => void): () => void {
    this.errorListeners.add(cb);
    return () => this.errorListeners.delete(cb);
  }

  private emitError(msg: string | null) {
    for (const cb of this.errorListeners) cb(msg);
  }

  private setClientCache(key: string, blob: Blob) {
    if (this.clientBlobCache.has(key)) this.clientBlobCache.delete(key);
    this.clientBlobCache.set(key, blob);
    if (this.clientBlobCache.size > this.MAX_CLIENT_CACHE) {
      const oldest = this.clientBlobCache.keys().next().value;
      if (oldest) this.clientBlobCache.delete(oldest);
    }
  }

  nextAnnouncerSlot(mode: "single_male" | "single_female" | "dual_alternating" | "primary_secondary", isSecondaryRole = false): "primary" | "secondary" {
    if (mode === "dual_alternating") {
      const slot = this.announcerTurn % 2 === 0 ? "primary" : "secondary";
      this.announcerTurn += 1;
      return slot;
    }
    if (mode === "primary_secondary" && isSecondaryRole) return "secondary";
    return "primary";
  }

  previewProfile(opts: {
    text: string;
    profile: VoiceProfile;
    voiceId?: string;
    deliveryStyle: DeliveryStyle;
    speed: number;
    pitch: number;
    stability: number;
    expressiveness: number;
    allowBrowserFallback: boolean;
    onDone?: () => void;
  }) {
    this.enabled = true;
    this.muted = false;
    this.allowBrowserFallback = opts.allowBrowserFallback;
    this.emitError(null);
    const meta = DELIVERY_STYLE_META[opts.deliveryStyle];
    const mappedStyle: VoiceStyle =
      opts.deliveryStyle === "dramatic"
        ? "dramatic"
        : opts.deliveryStyle === "professional" || opts.deliveryStyle === "premium" || opts.deliveryStyle === "conversational"
        ? "professional"
        : "energetic";

    this.speak({
      text: opts.text,
      priority: "critical",
      style: mappedStyle,
      lang: opts.profile.accent === "hinglish" ? "en-IN" : opts.profile.accent,
      volume: this.volume,
    });

    if (opts.onDone) {
      const checkDone = () => {
        if (!this.isSpeaking) opts.onDone?.();
        else setTimeout(checkDone, 250);
      };
      setTimeout(checkDone, Math.max(400, 600 / Math.max(0.6, opts.speed * meta.rateMult)));
    }
  }

  private emitStatus() {
    const status = this.getStatus();
    for (const cb of this.statusListeners) cb(status);
    for (const cb of this.duckListeners) cb(this.isSpeaking && this.enabled && !this.muted);
  }

  configure(opts: {
    enabled?: boolean;
    muted?: boolean;
    volume?: number;
    style?: VoiceStyle;
    lang?: string;
    serverProvider?: "unknown" | "elevenlabs" | "google" | "azure" | "browser_fallback";
    bidCooldownMs?: number;
  }) {
    if (typeof opts.enabled === "boolean") this.enabled = opts.enabled;
    if (typeof opts.muted === "boolean") this.muted = opts.muted;
    if (typeof opts.volume === "number") this.volume = Math.max(0, Math.min(1, opts.volume));
    if (opts.style) this.voiceStyle = opts.style;
    if (opts.lang) this.lang = opts.lang;
    if (opts.serverProvider) this.serverProvider = opts.serverProvider;
    if (typeof opts.bidCooldownMs === "number") this.setBidCooldownMs(opts.bidCooldownMs);
    if (this.muted || !this.enabled) {
      this.stopAll();
    }
    this.emitStatus();
  }

  async unlock(): Promise<VoiceStatus> {
    this.enabled = true;
    this.muted = false;
    this.loadBrowserVoices();

    if (this.serverProvider === "unknown") {
      try {
        const res = await fetch("/api/tts");
        if (res.ok) {
          const data = (await res.json()) as {
            activeProvider?: "unknown" | "elevenlabs" | "google" | "azure" | "browser_fallback";
          };
          this.serverProvider = data.activeProvider || "browser_fallback";
        } else {
          this.serverProvider = "browser_fallback";
        }
      } catch {
        this.serverProvider = "browser_fallback";
      }
    }

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.resume();
      } catch {
        // ignore
      }
    }

    this.emitStatus();
    return this.getStatus();
  }

  /**
   * Immediately resets commentary state for a new player lot, cancelling all
   * pending/playing speech and aborting in-flight TTS requests from the old lot.
   */
  resetForLot(lotIndex: number) {
    this.currentLotIndex = lotIndex;
    this.latestAcceptedBidVersion = -1;
    this.clearRapidTimer();
    this.pendingRapidBid = null;
    this.stopAll();
  }

  /**
   * Marks a newer server-confirmed bid as authoritative.
   * Immediately interrupts older low/medium bid speech (and outdated final-call speech
   * when a late bid cancels final call), and drops stale queued bid entries.
   */
  supersedeBid(lotIndex: number, newBidVersion: number, cancelsFinalCall = false) {
    if (this.currentLotIndex !== null && lotIndex < this.currentLotIndex) return;
    if (this.currentLotIndex !== lotIndex) {
      this.currentLotIndex = lotIndex;
      this.latestAcceptedBidVersion = -1;
    }
    if (newBidVersion < this.latestAcceptedBidVersion) return;

    this.latestAcceptedBidVersion = newBidVersion;

    // Remove queued low/medium bid commentary or outdated final-call items
    this.queue = this.queue.filter((q) => {
      if (q.priority === "critical") return true;
      if (cancelsFinalCall && q.isFinalCall) return false;
      if (q.lotIndex === lotIndex && q.bidVersion !== undefined && q.bidVersion < newBidVersion) {
        return false;
      }
      if (q.priority === "low" || q.priority === "medium") return false;
      return true;
    });

    // Interrupt currently playing outdated bid or cancelled final-call speech
    if (this.activeMeta) {
      const olderBid =
        (this.activeMeta.priority === "low" || this.activeMeta.priority === "medium") &&
        (this.activeMeta.lotIndex === lotIndex || this.activeMeta.bidVersion !== null) &&
        (this.activeMeta.bidVersion === null || this.activeMeta.bidVersion < newBidVersion);
      const staleFinalCall = cancelsFinalCall && this.activeMeta.isFinalCall;
      if (olderBid || staleFinalCall) {
        this.stopCurrentPlaybackOnly();
      }
    }
  }

  /**
   * Coalesces rapid bidding bursts so the auctioneer NEVER falls behind.
   * Retains ONLY the latest valid bid during the cooldown window and speaks
   * it concisely once bidding slows down.
   */
  scheduleBidCommentary(req: SpeechRequest & { lotIndex: number; bidVersion: number }) {
    if (this.currentLotIndex !== null && req.lotIndex < this.currentLotIndex) return;
    if (this.currentLotIndex === req.lotIndex && req.bidVersion < this.latestAcceptedBidVersion) {
      return;
    }
    if (req.eventId && this.spokenEventIds.has(req.eventId)) return;

    this.supersedeBid(req.lotIndex, req.bidVersion, Boolean(req.isFinalCall));
    this.pendingRapidBid = req;
    this.clearRapidTimer();

    if (this.bidCooldownMs === 0) {
      this.flushPendingRapidBid();
      return;
    }

    this.rapidTimer = setTimeout(() => {
      this.flushPendingRapidBid();
    }, this.bidCooldownMs);
  }

  private flushPendingRapidBid() {
    this.clearRapidTimer();
    const pending = this.pendingRapidBid;
    this.pendingRapidBid = null;
    if (!pending) return;

    // Double-check it wasn't superseded by an even newer bid or a lot change
    if (this.currentLotIndex !== null && pending.lotIndex !== this.currentLotIndex) return;
    if (pending.bidVersion < this.latestAcceptedBidVersion) return;

    this.speak({ ...pending, priority: pending.priority || "low" });
  }

  /**
   * Speaks a prioritized announcement cleanly, discarding stale events and
   * aborting obsolete in-flight TTS generations.
   */
  speak(
    reqOrText: SpeechRequest | string,
    legacyOpts?: { urgent?: boolean; style?: VoiceStyle; lang?: string; volume?: number }
  ) {
    const req: SpeechRequest =
      typeof reqOrText === "string"
        ? {
            text: reqOrText,
            priority: legacyOpts?.urgent ? "high" : "low",
            style: legacyOpts?.style,
            lang: legacyOpts?.lang,
            volume: legacyOpts?.volume,
          }
        : reqOrText;

    if (!this.enabled || this.muted || this.volume <= 0.01) return;
    const clean = req.text.trim();
    if (!clean) return;

    const priority: CommentaryPriority = req.priority || "low";

    // Reject stale lot or stale bid sequence events
    if (
      typeof req.lotIndex === "number" &&
      this.currentLotIndex !== null &&
      req.lotIndex < this.currentLotIndex
    ) {
      return;
    }
    if (
      typeof req.lotIndex === "number" &&
      this.currentLotIndex === req.lotIndex &&
      typeof req.bidVersion === "number" &&
      req.bidVersion < this.latestAcceptedBidVersion &&
      priority !== "critical"
    ) {
      return;
    }

    // Deduplicate event IDs
    if (req.eventId) {
      if (this.spokenEventIds.has(req.eventId)) return;
      this.spokenEventIds.add(req.eventId);
      if (this.spokenEventIds.size > 600) {
        const first = this.spokenEventIds.values().next().value;
        if (first) this.spokenEventIds.delete(first);
      }
    }

    if (typeof req.lotIndex === "number") this.currentLotIndex = req.lotIndex;

    const item = {
      ...req,
      text: clean,
      priority,
      style: req.style || this.voiceStyle,
      lang: req.lang || this.lang,
      volume: Math.max(0, Math.min(1, req.volume ?? this.volume)),
    };

    const incomingRank = PRIORITY_RANK[priority];

    if (priority === "critical") {
      // SOLD / UNSOLD / Complete: wipe all pending bid commentary and play immediately
      this.clearRapidTimer();
      this.pendingRapidBid = null;
      this.queue = [item];
      this.stopCurrentPlaybackOnly();
    } else if (priority === "high") {
      // Intro / Final Call: drop low/medium chatter, interrupt lower-priority playback
      this.clearRapidTimer();
      this.pendingRapidBid = null;
      this.queue = this.queue.filter((q) => PRIORITY_RANK[q.priority] >= PRIORITY_RANK.high);
      this.queue.push(item);
      if (this.activeMeta && PRIORITY_RANK[this.activeMeta.priority] < incomingRank) {
        this.stopCurrentPlaybackOnly();
      }
    } else {
      // Low / Medium bid commentary: never interrupt high/critical announcements
      if (this.activeMeta && PRIORITY_RANK[this.activeMeta.priority] >= PRIORITY_RANK.high) {
        return;
      }
      // Keep only the single latest low/medium bid item
      this.queue = this.queue.filter((q) => PRIORITY_RANK[q.priority] >= PRIORITY_RANK.high);
      this.queue.push(item);
      if (this.activeMeta && (this.activeMeta.priority === "low" || this.activeMeta.priority === "medium")) {
        this.stopCurrentPlaybackOnly();
      }
    }

    this.pump();
  }

  preview(
    sampleText = "Ladies and gentlemen, welcome to Auction Arena! SOLD! To Mumbai Indians for 10 crore rupees!"
  ) {
    this.enabled = true;
    this.muted = false;
    this.speak({
      text: sampleText,
      priority: "critical",
      style: this.voiceStyle,
    });
  }

  private clearRapidTimer() {
    if (this.rapidTimer !== null) {
      clearTimeout(this.rapidTimer);
      this.rapidTimer = null;
    }
  }

  private clearWatchdog() {
    if (this.watchdog !== null) {
      clearTimeout(this.watchdog);
      this.watchdog = null;
    }
  }

  private stopCurrentPlaybackOnly() {
    this.activeGeneration += 1;
    this.clearWatchdog();
    if (this.activeAbort) {
      try {
        this.activeAbort.abort();
      } catch {
        // ignore
      }
      this.activeAbort = null;
    }
    if (this.activeAudio) {
      try {
        this.activeAudio.pause();
        this.activeAudio.src = "";
      } catch {
        // ignore
      }
      this.activeAudio = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    this.isSpeaking = false;
    this.activeMeta = null;
  }

  stopAll() {
    this.clearRapidTimer();
    this.pendingRapidBid = null;
    this.queue = [];
    this.stopCurrentPlaybackOnly();
    this.emitStatus();
  }

  private async pump() {
    if (this.isSpeaking || this.queue.length === 0 || !this.enabled || this.muted) return;
    const next = this.queue.shift()!;
    const myGen = ++this.activeGeneration;

    this.isSpeaking = true;
    this.activeMeta = {
      generation: myGen,
      priority: next.priority,
      lotIndex: next.lotIndex ?? this.currentLotIndex,
      bidVersion: next.bidVersion ?? null,
      isFinalCall: Boolean(next.isFinalCall),
      eventId: next.eventId,
    };
    this.emitStatus();

    const finish = () => {
      // Guard against stale callbacks from a cancelled/superseded generation
      if (this.activeGeneration !== myGen) return;
      this.clearWatchdog();
      this.activeAbort = null;
      this.activeAudio = null;
      this.isSpeaking = false;
      this.activeMeta = null;
      this.emitStatus();
      if (this.queue.length > 0) {
        setTimeout(() => this.pump(), 60);
      }
    };

    const estMs = Math.max(4000, next.text.split(/\s+/).length * 480 + 2500);
    this.watchdog = setTimeout(finish, estMs);

    const activeProv: TtsProviderId =
      this.serverProvider === "unknown" ? "browser_fallback" : this.serverProvider;
    const delivery = next.deliveryEvent
      ? SpeechDeliveryEngine.resolve(next.deliveryEvent, activeProv, {
          baseSpeed: next.speedOverride ?? 1.0,
          basePitch: next.pitchOverride ?? 1.0,
        })
      : null;
    const formattedText = next.deliveryEvent
      ? SpeechDeliveryEngine.formatWithPauses(next.deliveryEvent, next.text)
      : next.text;

    // 1. Abortable server TTS request (ElevenLabs / Google / Azure)
    if (
      this.serverProvider !== "unknown" &&
      this.serverProvider !== "browser_fallback"
    ) {
      const controller = new AbortController();
      this.activeAbort = controller;
      const fetchTimeout = setTimeout(() => {
        try {
          controller.abort();
        } catch {
          // ignore
        }
      }, 1800);
      try {
        const cacheKey = `${this.serverProvider}|${next.lang}|${delivery?.cacheKeySuffix || next.style}|${formattedText}`;
        let blob = this.clientBlobCache.get(cacheKey);
        if (!blob) {
          const res = await fetch("/api/tts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: JSON.stringify({
              text: formattedText,
              style: delivery?.style || next.style,
              lang: next.lang,
              speed: delivery?.speed,
              pitch: delivery?.pitch,
              stability: delivery?.stability,
              expressiveness: delivery?.expressiveness,
            }),
          });
          clearTimeout(fetchTimeout);

          // CRITICAL: Discard stale async TTS response if superseded while generating!
          if (this.activeGeneration !== myGen || controller.signal.aborted) {
            return;
          }

          if (!res.ok || !res.headers.get("content-type")?.includes("audio")) {
            const errJson = await res.json().catch(() => null) as { error?: string } | null;
            const errText = errJson?.error || `TTS provider (${this.serverProvider}) failed (HTTP ${res.status}).`;
            this.emitError(errText);
            if (!this.allowBrowserFallback) {
              finish();
              return;
            }
            this.speakWithBrowser(next, myGen, finish);
            return;
          }

          blob = await res.blob();
          this.setClientCache(cacheKey, blob);
        }

        if (this.activeGeneration !== myGen) return;
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        audio.volume = next.volume;
        this.activeAudio = audio;
        audio.onended = () => {
          URL.revokeObjectURL(url);
          finish();
        };
        audio.onerror = () => {
          URL.revokeObjectURL(url);
          if (this.activeGeneration !== myGen) return;
          if (this.allowBrowserFallback) this.speakWithBrowser(next, myGen, finish);
          else finish();
        };
        await audio.play();
        return;
      } catch {
        clearTimeout(fetchTimeout);
        if (this.activeGeneration !== myGen) {
          return;
        }
        // Gracefully fall back to ultra-low-latency browser SpeechSynthesis
      }
    }

    if (this.activeGeneration !== myGen) return;
    this.speakWithBrowser(
      {
        ...next,
        text: formattedText,
        speedOverride: delivery?.speed ?? next.speedOverride,
        pitchOverride: delivery?.pitch ?? next.pitchOverride,
        style: delivery?.style ?? next.style,
      },
      myGen,
      finish
    );
  }

  private speakWithBrowser(
    item: SpeechRequest & { style: VoiceStyle; lang: string; volume: number },
    myGen: number,
    done: () => void
  ) {
    if (this.activeGeneration !== myGen) return;
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      done();
      return;
    }
    try {
      window.speechSynthesis.resume();
      const utter = new SpeechSynthesisUtterance(item.text);
      const voice = this.pickMaleVoice(item.lang);
      if (voice) utter.voice = voice;
      utter.lang = voice?.lang || item.lang || "en-IN";
      utter.volume = Math.max(0.05, Math.min(1, item.volume));

      if (typeof item.speedOverride === "number") {
        utter.rate = Math.max(0.65, Math.min(1.6, item.speedOverride));
      } else if (item.style === "dramatic") {
        utter.rate = 0.94;
      } else if (item.style === "professional") {
        utter.rate = 1.02;
      } else {
        utter.rate = 1.1;
      }

      if (typeof item.pitchOverride === "number") {
        utter.pitch = Math.max(0.75, Math.min(1.3, item.pitchOverride));
      } else if (item.style === "dramatic") {
        utter.pitch = 0.88;
      } else if (item.style === "professional") {
        utter.pitch = 0.95;
      } else {
        utter.pitch = 1.0;
      }

      utter.onend = () => {
        if (this.activeGeneration === myGen) done();
      };
      utter.onerror = () => {
        if (this.activeGeneration === myGen) done();
      };
      window.speechSynthesis.speak(utter);
    } catch {
      if (this.activeGeneration === myGen) done();
    }
  }
}

export const voiceEngine = new AuctioneerVoiceEngine();
