import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit } from "@/lib/server/rate-limit";

const TtsSchema = z.object({
  text: z.string().min(1).max(380),
  style: z
    .enum(["professional", "excited", "dramatic", "premium", "aggressive", "conversational", "energetic"])
    .default("excited"),
  lang: z
    .string()
    .regex(/^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/)
    .max(16)
    .default("en-IN"),
  voiceId: z
    .string()
    .regex(/^[a-zA-Z0-9_.-]{1,100}$/)
    .optional(),
  speed: z.number().min(0.6).max(1.5).optional(),
  pitch: z.number().min(0.6).max(1.4).optional(),
  stability: z.number().min(0).max(1).optional(),
  expressiveness: z.number().min(0).max(1).optional(),
});

// Bounded LRU server cache keyed by full voice + delivery config + text
const AUDIO_CACHE = new Map<string, ArrayBuffer>();
const MAX_CACHE_ENTRIES = 80;

function cacheSet(key: string, buf: ArrayBuffer) {
  if (AUDIO_CACHE.has(key)) AUDIO_CACHE.delete(key);
  AUDIO_CACHE.set(key, buf);
  if (AUDIO_CACHE.size > MAX_CACHE_ENTRIES) {
    const oldest = AUDIO_CACHE.keys().next().value;
    if (oldest) AUDIO_CACHE.delete(oldest);
  }
}

function detectProvider(): "elevenlabs" | "google" | "azure" | "browser_fallback" {
  if (process.env.ELEVENLABS_API_KEY) return "elevenlabs";
  if (process.env.GOOGLE_TTS_API_KEY) return "google";
  if (process.env.AZURE_SPEECH_KEY && process.env.AZURE_SPEECH_REGION) return "azure";
  return "browser_fallback";
}

export async function GET() {
  const activeProvider = detectProvider();
  return NextResponse.json({
    ok: true,
    activeProvider,
    serverTtsAvailable: activeProvider !== "browser_fallback",
    cacheSize: AUDIO_CACHE.size,
  });
}

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for") || "local";
  if (!checkRateLimit(`tts:${ip}`, 35, 10000)) {
    return NextResponse.json({ ok: false, error: "TTS rate limit exceeded." }, { status: 429 });
  }

  const parsed = TtsSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Invalid TTS request." }, { status: 400 });
  }

  const provider = detectProvider();
  const {
    text,
    style,
    lang,
    voiceId,
    speed = 1.0,
    pitch = 1.0,
    stability = style === "dramatic" ? 0.36 : style === "professional" ? 0.72 : 0.45,
    expressiveness = style === "aggressive" ? 0.9 : style === "professional" ? 0.35 : 0.72,
  } = parsed.data;

  if (provider === "browser_fallback") {
    return NextResponse.json({
      ok: false,
      provider: "browser_fallback",
      reason: "No cloud TTS API key configured; client may use browser SpeechSynthesis fallback.",
    });
  }

  const cacheKey = `${provider}|${voiceId || "default"}|${lang}|${style}|${speed.toFixed(2)}|${pitch.toFixed(2)}|${stability.toFixed(2)}|${expressiveness.toFixed(2)}|${text}`;
  const cached = AUDIO_CACHE.get(cacheKey);
  if (cached) {
    return new Response(cached.slice(0), {
      headers: {
        "Content-Type": "audio/mpeg",
        "X-TTS-Cache": "HIT",
        "Cache-Control": "private, max-age=300",
      },
    });
  }

  try {
    if (provider === "elevenlabs") {
      const targetVoice = voiceId || process.env.ELEVENLABS_VOICE_ID;
      if (!targetVoice) {
        return NextResponse.json(
          {
            ok: false,
            provider,
            error: "No ElevenLabs voice selected. Open Settings → Voice Studio and pick a live voice from your account.",
          },
          { status: 400 }
        );
      }
      const res = await fetch(
        `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(targetVoice)}`,
        {
          method: "POST",
          headers: {
            "xi-api-key": process.env.ELEVENLABS_API_KEY!,
            "Content-Type": "application/json",
            Accept: "audio/mpeg",
          },
          body: JSON.stringify({
            text,
            model_id: "eleven_turbo_v2_5",
            voice_settings: {
              stability,
              similarity_boost: 0.78,
              style: expressiveness,
              speed,
              use_speaker_boost: true,
            },
          }),
        }
      );
      if (!res.ok) throw new Error(`ElevenLabs HTTP ${res.status}`);
      const buf = await res.arrayBuffer();
      cacheSet(cacheKey, buf);
      return new Response(buf.slice(0), {
        headers: { "Content-Type": "audio/mpeg", "X-TTS-Cache": "MISS", "Cache-Control": "private, max-age=300" },
      });
    }

    if (provider === "google") {
      const voiceName =
        voiceId || (lang.startsWith("en-IN") ? "en-IN-Wavenet-B" : "en-GB-Neural2-B");
      const pitchSemitones = Math.round((pitch - 1) * 16 * 10) / 10;
      const res = await fetch(
        `https://texttospeech.googleapis.com/v1/text:synthesize?key=${encodeURIComponent(process.env.GOOGLE_TTS_API_KEY!)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            input: { text },
            voice: { languageCode: voiceName.slice(0, 5), name: voiceName },
            audioConfig: {
              audioEncoding: "MP3",
              speakingRate: Math.max(0.5, Math.min(2, speed)),
              pitch: Math.max(-10, Math.min(10, pitchSemitones)),
            },
          }),
        }
      );
      if (!res.ok) throw new Error(`Google TTS HTTP ${res.status}`);
      const json = (await res.json()) as { audioContent?: string };
      if (!json.audioContent) throw new Error("Empty Google TTS response");
      const nodeBuf = Buffer.from(json.audioContent, "base64");
      const arr = nodeBuf.buffer.slice(nodeBuf.byteOffset, nodeBuf.byteOffset + nodeBuf.byteLength);
      cacheSet(cacheKey, arr);
      return new Response(arr.slice(0), {
        headers: { "Content-Type": "audio/mpeg", "X-TTS-Cache": "MISS", "Cache-Control": "private, max-age=300" },
      });
    }

    // Azure AI Speech
    const region = process.env.AZURE_SPEECH_REGION!;
    const azureVoice = voiceId || process.env.AZURE_SPEECH_VOICE || "en-IN-PrabhatNeural";
    const ratePct = `${speed >= 1 ? "+" : ""}${Math.round((speed - 1) * 100)}%`;
    const pitchPct = `${pitch >= 1 ? "+" : ""}${Math.round((pitch - 1) * 100)}%`;
    const esc = text
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
    const ssml = `<speak version='1.0' xml:lang='${lang}'><voice name='${azureVoice}'><prosody rate='${ratePct}' pitch='${pitchPct}'>${esc}</prosody></voice></speak>`;
    const res = await fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
      method: "POST",
      headers: {
        "Ocp-Apim-Subscription-Key": process.env.AZURE_SPEECH_KEY!,
        "Content-Type": "application/ssml+xml",
        "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3",
      },
      body: ssml,
    });
    if (!res.ok) throw new Error(`Azure Speech HTTP ${res.status}`);
    const buf = await res.arrayBuffer();
    cacheSet(cacheKey, buf);
    return new Response(buf.slice(0), {
      headers: { "Content-Type": "audio/mpeg", "X-TTS-Cache": "MISS", "Cache-Control": "private, max-age=300" },
    });
  } catch (err) {
    // Do NOT silently swallow provider failures — return clear error to client!
    return NextResponse.json(
      {
        ok: false,
        provider,
        error: err instanceof Error ? err.message : "Cloud TTS provider failed.",
      },
      { status: 502 }
    );
  }
}
