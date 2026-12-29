import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit } from "@/lib/server/rate-limit";
import { placeBid, resolveToken, sanitizeRoomForParticipant } from "@/lib/server/store";

const BidSchema = z.object({
  teamId: z.string().min(1),
  amount: z.number().int().positive(),
  expectedBidVersion: z.number().int().min(0).optional(),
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

    if (!checkRateLimit(`${code}:${actorId}`, 14, 3000)) {
      return NextResponse.json(
        { ok: false, error: "Too many bids too fast. Please wait a moment." },
        { status: 429 }
      );
    }

    const parsed = BidSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: "Invalid bid payload." }, { status: 400 });
    }

    const room = await placeBid({
      code,
      actorId,
      teamId: parsed.data.teamId,
      amount: parsed.data.amount,
      expectedBidVersion: parsed.data.expectedBidVersion,
    });
    return NextResponse.json({
      ok: true,
      room: sanitizeRoomForParticipant(room, actorId),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Bid rejected.";
    const status = msg.startsWith("CONFLICT:") ? 409 : 400;
    return NextResponse.json({ ok: false, error: msg }, { status });
  }
}
