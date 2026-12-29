import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit } from "@/lib/server/rate-limit";
import {
  postChatMessage,
  resolveToken,
  sanitizeRoomForParticipant,
} from "@/lib/server/store";

const ChatSchema = z.object({
  text: z.string().min(1).max(600),
});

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
        { ok: false, error: "Only authenticated room members can send chat messages." },
        { status: 401 }
      );
    }
    if (!checkRateLimit(`chat:${code}:${actorId}`, 10, 5000)) {
      return NextResponse.json(
        { ok: false, error: "Slow down — too many chat messages sent." },
        { status: 429 }
      );
    }
    const parsed = ChatSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: "Message cannot be empty." }, { status: 400 });
    }
    const room = await postChatMessage({ code, actorId, text: parsed.data.text });
    return NextResponse.json({
      ok: true,
      room: sanitizeRoomForParticipant(room, actorId),
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Failed to send message." },
      { status: 400 }
    );
  }
}
