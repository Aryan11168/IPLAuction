import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { resolveToken, sanitizeRoomForParticipant, toggleWatchlist } from "@/lib/server/store";

const WatchlistSchema = z.object({ playerId: z.string().min(1) });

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
    const parsed = WatchlistSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: "Invalid playerId." }, { status: 400 });
    }
    const room = await toggleWatchlist({
      code,
      actorId,
      playerId: parsed.data.playerId,
    });
    return NextResponse.json({
      ok: true,
      room: sanitizeRoomForParticipant(room, actorId),
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Watchlist update failed." },
      { status: 400 }
    );
  }
}
