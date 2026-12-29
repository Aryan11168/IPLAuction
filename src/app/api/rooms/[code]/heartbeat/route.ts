import { NextRequest, NextResponse } from "next/server";
import {
  markParticipantDisconnected,
  recordHeartbeat,
  resolveToken,
  sanitizeRoomForParticipant,
} from "@/lib/server/store";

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
      return NextResponse.json({ ok: false, error: "Unauthorized." }, { status: 401 });
    }
    const body = await req.json().catch(() => ({}));
    const room =
      body?.status === "disconnecting"
        ? await markParticipantDisconnected({ code, actorId })
        : await recordHeartbeat({ code, actorId });
    return NextResponse.json({
      ok: true,
      room: sanitizeRoomForParticipant(room, actorId),
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Heartbeat failed." },
      { status: 400 }
    );
  }
}
