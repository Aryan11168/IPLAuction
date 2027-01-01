import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { hostControl, resolveToken, sanitizeRoomForParticipant } from "@/lib/server/store";

const ControlSchema = z.object({
  action: z.enum([
    "pause",
    "resume",
    "skip",
    "next",
    "undo",
    "restart_lot",
    "skip_intro",
    "unsold_round",
    "complete",
  ]),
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
      return NextResponse.json({ ok: false, error: "Unauthorized." }, { status: 401 });
    }
    const parsed = ControlSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: "Invalid control action." }, { status: 400 });
    }
    const room = await hostControl({
      code,
      actorId,
      action: parsed.data.action,
    });
    return NextResponse.json({
      ok: true,
      room: sanitizeRoomForParticipant(room, actorId),
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Host control failed." },
      { status: 400 }
    );
  }
}
