import { NextRequest, NextResponse } from "next/server";
import { resolveToken, sanitizeRoomForParticipant, updateRules } from "@/lib/server/store";
import type { AuctionRules } from "@/lib/types";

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
    const body = await req.json();
    const validModes = new Set([
      "legends",
      "current",
      "normal",
      "era-2019",
      "era-2022",
      "ipl-2027",
      "ipl-2022",
      "ipl-2023",
      "ipl-2024",
      "ipl-2025",
    ]);
    if (!body?.rules || typeof body.rules !== "object" || !validModes.has(body.rules.mode)) {
      return NextResponse.json({ ok: false, error: "Invalid rules payload." }, { status: 400 });
    }
    const room = await updateRules({
      code,
      actorId,
      rules: body.rules as AuctionRules,
    });
    return NextResponse.json({
      ok: true,
      room: sanitizeRoomForParticipant(room, actorId),
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Failed to update rules." },
      { status: 400 }
    );
  }
}
