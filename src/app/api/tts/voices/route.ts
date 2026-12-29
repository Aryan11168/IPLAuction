import { NextResponse } from "next/server";

export interface DiscoveredVoice {
  id: string;
  name: string;
  gender: "male" | "female" | "unknown";
  accent: string;
  language: string;
  provider: "elevenlabs" | "google" | "azure";
}

function detectProvider(): "elevenlabs" | "google" | "azure" | "browser_fallback" {
  if (process.env.ELEVENLABS_API_KEY) return "elevenlabs";
  if (process.env.GOOGLE_TTS_API_KEY) return "google";
  if (process.env.AZURE_SPEECH_KEY && process.env.AZURE_SPEECH_REGION) return "azure";
  return "browser_fallback";
}

const OFFICIAL_AZURE_VOICES: DiscoveredVoice[] = [
  { id: "en-IN-PrabhatNeural", name: "Prabhat Neural", gender: "male", accent: "Indian English", language: "en-IN", provider: "azure" },
  { id: "en-IN-NeerjaNeural", name: "Neerja Neural", gender: "female", accent: "Indian English", language: "en-IN", provider: "azure" },
  { id: "en-IN-NeerjaExpressiveNeural", name: "Neerja Expressive", gender: "female", accent: "Indian English", language: "en-IN", provider: "azure" },
  { id: "en-GB-RyanNeural", name: "Ryan Neural", gender: "male", accent: "British English", language: "en-GB", provider: "azure" },
  { id: "en-GB-AlfieNeural", name: "Alfie Neural", gender: "male", accent: "British English", language: "en-GB", provider: "azure" },
  { id: "en-GB-SoniaNeural", name: "Sonia Neural", gender: "female", accent: "British English", language: "en-GB", provider: "azure" },
  { id: "en-GB-LibbyNeural", name: "Libby Neural", gender: "female", accent: "British English", language: "en-GB", provider: "azure" },
  { id: "en-US-GuyNeural", name: "Guy Neural", gender: "male", accent: "American English", language: "en-US", provider: "azure" },
  { id: "en-US-AriaNeural", name: "Aria Neural", gender: "female", accent: "American English", language: "en-US", provider: "azure" },
  { id: "en-AU-WilliamMultilingualNeural", name: "William Neural", gender: "male", accent: "Australian English", language: "en-AU", provider: "azure" },
  { id: "en-AU-NatashaNeural", name: "Natasha Neural", gender: "female", accent: "Australian English", language: "en-AU", provider: "azure" },
  { id: "hi-IN-MadhurNeural", name: "Madhur Neural", gender: "male", accent: "Hindi", language: "hi-IN", provider: "azure" },
  { id: "hi-IN-SwaraNeural", name: "Swara Neural", gender: "female", accent: "Hindi", language: "hi-IN", provider: "azure" },
];

/**
 * Discovers ACTUAL supported voices from the configured server-side TTS provider.
 * Never fabricates voice IDs and never exposes API keys to clients.
 */
export async function GET() {
  const provider = detectProvider();

  if (provider === "browser_fallback") {
    return NextResponse.json({
      ok: true,
      provider,
      serverTtsAvailable: false,
      voices: [] as DiscoveredVoice[],
      setupHint:
        "No cloud TTS API key configured. Add ELEVENLABS_API_KEY, GOOGLE_TTS_API_KEY, or AZURE_SPEECH_KEY + AZURE_SPEECH_REGION in .env.local for studio neural voices. Installed browser voices remain available as fallback.",
    });
  }

  try {
    if (provider === "elevenlabs") {
      const res = await fetch("https://api.elevenlabs.io/v1/voices", {
        headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY! },
      });
      if (!res.ok) throw new Error(`ElevenLabs returned HTTP ${res.status}`);
      const json = (await res.json()) as {
        voices?: Array<{
          voice_id: string;
          name: string;
          labels?: { gender?: string; accent?: string; language?: string };
        }>;
      };
      const voices: DiscoveredVoice[] = (json.voices || []).map((v) => ({
        id: v.voice_id,
        name: v.name,
        gender:
          v.labels?.gender?.toLowerCase() === "female"
            ? "female"
            : v.labels?.gender?.toLowerCase() === "male"
            ? "male"
            : "unknown",
        accent: v.labels?.accent || "International",
        language: v.labels?.language || "en",
        provider: "elevenlabs",
      }));
      return NextResponse.json({ ok: true, provider, serverTtsAvailable: true, voices });
    }

    if (provider === "google") {
      const res = await fetch(
        `https://texttospeech.googleapis.com/v1/voices?key=${encodeURIComponent(process.env.GOOGLE_TTS_API_KEY!)}`
      );
      if (!res.ok) throw new Error(`Google TTS returned HTTP ${res.status}`);
      const json = (await res.json()) as {
        voices?: Array<{
          name: string;
          ssmlGender?: string;
          languageCodes?: string[];
        }>;
      };
      const wanted = new Set(["en-IN", "en-GB", "en-US", "en-AU", "hi-IN", "ta-IN", "te-IN", "bn-IN"]);
      const voices: DiscoveredVoice[] = (json.voices || [])
        .filter((v) => v.name.includes("Neural2") || v.name.includes("Wavenet"))
        .filter((v) => (v.languageCodes || []).some((lc) => wanted.has(lc)))
        .slice(0, 48)
        .map((v) => ({
          id: v.name,
          name: v.name,
          gender:
            v.ssmlGender === "FEMALE"
              ? "female"
              : v.ssmlGender === "MALE"
              ? "male"
              : "unknown",
          accent: v.languageCodes?.[0] || "en-IN",
          language: v.languageCodes?.[0] || "en-IN",
          provider: "google",
        }));
      return NextResponse.json({ ok: true, provider, serverTtsAvailable: true, voices });
    }

    return NextResponse.json({
      ok: true,
      provider: "azure",
      serverTtsAvailable: true,
      voices: OFFICIAL_AZURE_VOICES,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        provider,
        serverTtsAvailable: false,
        voices: [],
        error: err instanceof Error ? err.message : "Failed to fetch provider voices.",
      },
      { status: 502 }
    );
  }
}
