import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  manageParticipantOrLot,
  resolveToken,
  sanitizeRoomForParticipant,
} from "@/lib/server/store";

const ManageSchema = z.object({
  action: z.enum([
    "wait",
    "continue",
    "temp_ai",
    "restore_human",
    "host_take_control",
    "release_device",
    "forfeit",
    "transfer_host",
    "mark_sold",
    "mark_unsold",
    "clear_missed",
  ]),
  teamId: z.string().optional(),
  targetParticipantId: z.string().optional(),
  difficulty: z.enum(["easy", "medium", "hard", "expert"]).optional(),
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
    const parsed = ManageSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: "Invalid management action." }, { status: 400 });
    }
    const room = await manageParticipantOrLot({
      code,
      actorId,
      action: parsed.data.action,
      teamId: parsed.data.teamId,
      targetParticipantId: parsed.data.targetParticipantId,
      difficulty: parsed.data.difficulty,
    });
    return NextResponse.json({
      ok: true,
      room: sanitizeRoomForParticipant(room, actorId),
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Management action failed." },
      { status: 400 }
    );
  }
}
