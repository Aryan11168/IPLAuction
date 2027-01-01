import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit } from "@/lib/server/rate-limit";
import {
  getRoom,
  moderateVoice,
  relayVoiceSignal,
  resolveToken,
  sanitizeRoomForParticipant,
  setMicStatus,
} from "@/lib/server/store";

const VoiceActionSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("mic_status"),
    enabled: z.boolean(),
  }),
  z.object({
    kind: z.literal("moderate"),
    action: z.enum([
      "mute_participant",
      "unmute_participant",
      "mute_all",
      "unmute_all",
      "disable_room_voice",
      "enable_room_voice",
    ]),
    targetParticipantId: z.string().optional(),
  }),
  z.object({
    kind: z.literal("signal"),
    toParticipantId: z.string(),
    signalType: z.enum(["offer", "answer", "ice", "join_voice", "leave_voice"]),
    data: z.unknown().optional(),
  }),
]);

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    const token =
      req.headers.get("x-participant-token") ||
      req.cookies.get(`aa_token_${code.toUpperCase()}`)?.value ||
      null;
    const actorId = resolveToken(token, code);
    if (!actorId) {
      return NextResponse.json(
        { ok: false, error: "Room membership verified before granting voice access." },
        { status: 401 }
      );
    }

    const parsed = VoiceActionSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: "Invalid voice request." }, { status: 400 });
    }

    if (parsed.data.kind === "mic_status") {
      const room = await setMicStatus({
        code,
        actorId,
        enabled: parsed.data.enabled,
      });
      return NextResponse.json({ ok: true, room: sanitizeRoomForParticipant(room, actorId) });
    }

    if (parsed.data.kind === "moderate") {
      const room = await moderateVoice({
        code,
        actorId,
        action: parsed.data.action,
        targetParticipantId: parsed.data.targetParticipantId,
      });
      return NextResponse.json({ ok: true, room: sanitizeRoomForParticipant(room, actorId) });
    }

    if (!checkRateLimit(`voice:${code}:${actorId}`, 120, 4000)) {
      return NextResponse.json({ ok: false, error: "Voice signaling rate limit exceeded." }, { status: 429 });
    }

    const sig = parsed.data;
    if (sig.kind !== "signal") {
      return NextResponse.json({ ok: false, error: "Invalid voice request." }, { status: 400 });
    }

    // Relay WebRTC signaling message strictly within authenticated members of the same room
    const room = getRoom(code);
    if (!room) {
      return NextResponse.json({ ok: false, error: "Room not found." }, { status: 404 });
    }
    if (
      sig.toParticipantId !== "*" &&
      !room.participants.some((p) => p.id === sig.toParticipantId)
    ) {
      return NextResponse.json(
        { ok: false, error: "Target participant is not a member of this room." },
        { status: 403 }
      );
    }
    const serializedLen = sig.data ? JSON.stringify(sig.data).length : 0;
    if (serializedLen > 16384) {
      return NextResponse.json({ ok: false, error: "Signaling payload too large." }, { status: 413 });
    }

    relayVoiceSignal(code, {
      id: crypto.randomUUID(),
      fromParticipantId: actorId,
      toParticipantId: sig.toParticipantId,
      type: sig.signalType,
      data: sig.data,
      timestamp: Date.now(),
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Voice operation failed." },
      { status: 400 }
    );
  }
}
