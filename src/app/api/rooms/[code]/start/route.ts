import { NextRequest, NextResponse } from "next/server";
import { resolveToken, sanitizeRoomForParticipant, startAuction } from "@/lib/server/store";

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
    let skipIntro = false;
    try {
      const body = await req.json();
      if (body && typeof body.skipIntro === "boolean") {
        skipIntro = body.skipIntro;
      }
    } catch {
      // No JSON body provided — default to 30s Opening Ceremony intro
    }
    const room = await startAuction(code, actorId, { skipIntro });
    return NextResponse.json({
      ok: true,
      room: sanitizeRoomForParticipant(room, actorId),
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Failed to start auction." },
      { status: 400 }
    );
  }
}
