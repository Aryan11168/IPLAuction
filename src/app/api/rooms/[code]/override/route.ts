import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  executeAuctioneerOverride,
  resolveToken,
  sanitizeRoomForParticipant,
} from "@/lib/server/store";

const OverrideSchema = z.object({
  action: z.enum([
    "force_sell",
    "mark_unsold",
    "reverse_sale",
    "adjust_bid",
    "adjust_timer",
    "kick",
    "ban",
  ]),
  teamId: z.string().optional(),
  price: z.number().int().min(0).optional(),
  allowRuleOverride: z.boolean().optional(),
  playerId: z.string().optional(),
  secondsDelta: z.number().int().min(-60).max(120).optional(),
  targetParticipantId: z.string().optional(),
  teamHandling: z.enum(["vacant", "ai", "host"]).optional(),
  reason: z.string().max(200).optional(),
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
    const parsed = OverrideSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.issues.map((i) => i.message).join(", ") },
        { status: 400 }
      );
    }
    const room = await executeAuctioneerOverride({
      code,
      actorId,
      ...parsed.data,
    });
    return NextResponse.json({
      ok: true,
      room: sanitizeRoomForParticipant(room, actorId),
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Override failed." },
      { status: 400 }
    );
  }
}
