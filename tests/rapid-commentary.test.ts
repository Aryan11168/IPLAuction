import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuctioneerVoiceEngine } from "@/lib/audio/voice-engine";

function createMockSpeech() {
  const spoken: string[] = [];
  let cancels = 0;
  let lastUtter: { onend?: (() => void) | null } | null = null;
  const mock = {
    getVoices: () => [{ name: "Daniel", lang: "en-GB" }],
    onvoiceschanged: null,
    resume: () => {},
    cancel: () => {
      cancels += 1;
    },
    speak: (u: { text: string; onend?: (() => void) | null }) => {
      spoken.push(u.text);
      lastUtter = u;
    },
  };
  return {
    spoken,
    getCancels: () => cancels,
    finishCurrent: () => lastUtter?.onend?.(),
    install: () => {
      vi.stubGlobal("window", {
        speechSynthesis: mock,
        setTimeout,
        clearTimeout,
      });
      vi.stubGlobal(
        "SpeechSynthesisUtterance",
        class {
          text: string;
          lang = "";
          volume = 1;
          rate = 1;
          pitch = 1;
          voice: unknown = null;
          onend: (() => void) | null = null;
          onerror: (() => void) | null = null;
          constructor(t: string) {
            this.text = t;
          }
        }
      );
    },
  };
}

describe("Latest-Bid-Wins Rapid Bidding Commentary Engine", () => {
  let speech: ReturnType<typeof createMockSpeech>;
  let engine: AuctioneerVoiceEngine;

  beforeEach(() => {
    vi.useFakeTimers();
    speech = createMockSpeech();
    speech.install();
    engine = new AuctioneerVoiceEngine();
    engine.configure({
      enabled: true,
      muted: false,
      volume: 1,
      serverProvider: "browser_fallback",
      bidCooldownMs: 400,
    });
    engine.resetForLot(1);
  });

  afterEach(() => {
    engine.stopAll();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("1. Speaks one normal bid cleanly after cooldown", () => {
    engine.scheduleBidCommentary({ text: "MI bids 5 crore!", lotIndex: 1, bidVersion: 1, eventId: "b1" });
    vi.advanceTimersByTime(450);
    expect(speech.spoken).toEqual(["MI bids 5 crore!"]);
  });

  it("2. Two bids within 1 second speak ONLY the latest bid", () => {
    engine.scheduleBidCommentary({ text: "MI bids 5 crore!", lotIndex: 1, bidVersion: 1, eventId: "b1" });
    vi.advanceTimersByTime(150);
    engine.scheduleBidCommentary({ text: "CSK takes the lead with 6 crore!", lotIndex: 1, bidVersion: 2, eventId: "b2" });
    vi.advanceTimersByTime(450);
    expect(speech.spoken).toEqual(["CSK takes the lead with 6 crore!"]);
  });

  it("3 & 4 & 5. Five and ten rapid bids from different teams speak ONLY the latest (#10)", () => {
    const teams = ["MI", "CSK", "RCB", "KKR", "SRH", "DC", "RR", "PBKS", "GT", "LSG"];
    for (let i = 1; i <= 10; i++) {
      engine.scheduleBidCommentary({
        text: `${teams[i - 1]} takes the lead with ${i + 4} crore!`,
        lotIndex: 1,
        bidVersion: i,
        eventId: `rapid-${i}`,
      });
      vi.advanceTimersByTime(80);
    }
    vi.advanceTimersByTime(500);
    expect(speech.spoken).toEqual(["LSG takes the lead with 14 crore!"]);
  });

  it("6. Interrupts outdated low-priority speech immediately when a newer bid arrives", () => {
    engine.speak({ text: "MI bids 5 crore!", priority: "low", lotIndex: 1, bidVersion: 1, eventId: "b1" });
    expect(speech.spoken).toEqual(["MI bids 5 crore!"]);
    const cancelsBefore = speech.getCancels();

    engine.supersedeBid(1, 2);
    expect(speech.getCancels()).toBeGreaterThan(cancelsBefore);
    engine.speak({ text: "KKR takes the lead with 8 crore!", priority: "low", lotIndex: 1, bidVersion: 2, eventId: "b2" });
    expect(speech.spoken[speech.spoken.length - 1]).toBe("KKR takes the lead with 8 crore!");
  });

  it("7. Discards stale async /api/tts response when a newer bid supersedes it mid-generation", async () => {
    let resolveFirst!: (v: Response) => void;
    const firstFetch = new Promise<Response>((r) => {
      resolveFirst = r;
    });
    const fetchMock = vi.fn().mockImplementationOnce(() => firstFetch);
    vi.stubGlobal("fetch", fetchMock);

    engine.configure({ serverProvider: "elevenlabs" });
    engine.speak({ text: "Old bid 5 crore", priority: "low", lotIndex: 1, bidVersion: 1, eventId: "old" });

    // Newer bid arrives while /api/tts is still generating audio!
    engine.supersedeBid(1, 2);
    const playSpy = vi.fn();
    vi.stubGlobal("Audio", class { play = playSpy; pause = vi.fn(); src = ""; volume = 1; });

    // Now the stale first TTS response resolves
    resolveFirst(new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { "Content-Type": "audio/mpeg" } }));
    await Promise.resolve();
    await Promise.resolve();
    expect(playSpy).not.toHaveBeenCalled();
  });

  it("8. New valid bid during final-call cancels outdated final-call speech immediately", () => {
    engine.speak({ text: "Going once!", priority: "high", lotIndex: 1, bidVersion: 3, isFinalCall: true, eventId: "fc1" });
    expect(speech.spoken).toEqual(["Going once!"]);
    const cancelsBefore = speech.getCancels();

    engine.supersedeBid(1, 4, true);
    expect(speech.getCancels()).toBeGreaterThan(cancelsBefore);
  });

  it("9. SOLD clears pending rapid bid commentary and speaks immediately (critical priority)", () => {
    engine.scheduleBidCommentary({ text: "MI bids 7 crore!", lotIndex: 1, bidVersion: 5, eventId: "b5" });
    engine.speak({ text: "SOLD! To CSK for 7 crore!", priority: "critical", lotIndex: 1, eventId: "sold-1" });
    vi.advanceTimersByTime(600);
    expect(speech.spoken).toEqual(["SOLD! To CSK for 7 crore!"]);
  });

  it("10. Next player introduction cancels previous lot pending speech", () => {
    engine.scheduleBidCommentary({ text: "Old lot bid", lotIndex: 1, bidVersion: 2, eventId: "old-bid" });
    engine.resetForLot(2);
    vi.advanceTimersByTime(600);
    expect(speech.spoken).toEqual([]);
    engine.speak({ text: "Up next: Virat Kohli!", priority: "high", lotIndex: 2, eventId: "intro-2" });
    expect(speech.spoken).toEqual(["Up next: Virat Kohli!"]);
  });

  it("11 & 12. Ignores out-of-order older bidVersions and duplicate event IDs", () => {
    engine.supersedeBid(1, 5);
    engine.scheduleBidCommentary({ text: "Stale bid 2", lotIndex: 1, bidVersion: 2, eventId: "b2" });
    engine.speak({ text: "Stale direct bid 3", priority: "low", lotIndex: 1, bidVersion: 3, eventId: "b3" });
    vi.advanceTimersByTime(500);
    expect(speech.spoken).toEqual([]);

    engine.speak({ text: "CSK takes the lead with 9 crore!", priority: "low", lotIndex: 1, bidVersion: 6, eventId: "dup-6" });
    engine.speak({ text: "CSK takes the lead with 9 crore!", priority: "low", lotIndex: 1, bidVersion: 6, eventId: "dup-6" });
    expect(speech.spoken).toEqual(["CSK takes the lead with 9 crore!"]);
  });
});
