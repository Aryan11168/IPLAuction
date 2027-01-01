import { NextRequest, NextResponse } from "next/server";
import { deleteRoom, getRoom, resolveToken, sanitizeRoomForParticipant } from "@/lib/server/store";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  const room = getRoom(code);
  if (!room) {
    return NextResponse.json({ ok: false, error: "Room not found." }, { status: 404 });
  }
  const token =
    req.headers.get("x-participant-token") ||
    req.cookies.get(`aa_token_${code.toUpperCase()}`)?.value ||
    null;
  const participantId = resolveToken(token, code);
  return NextResponse.json({
    ok: true,
    room: sanitizeRoomForParticipant(room, participantId),
    participantId,
  });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  const ok = deleteRoom(code);
  if (!ok) {
    return NextResponse.json({ ok: false, error: "Room not found." }, { status: 404 });
  }
  return NextResponse.json({ ok: true, closedCode: code.toUpperCase() });
}
