import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit } from "@/lib/server/rate-limit";
import { joinRoom, sanitizeRoomForParticipant } from "@/lib/server/store";

const JoinSchema = z.object({
  name: z.string().min(1).max(40),
  spectator: z.boolean().optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    const ip = req.headers.get("x-forwarded-for") || "local";
    if (!checkRateLimit(`join:${code.toUpperCase()}:${ip}`, 15, 10000)) {
      return NextResponse.json(
        { ok: false, error: "Too many join requests. Please wait a moment." },
        { status: 429 }
      );
    }
    const body = await req.json();
    const parsed = JoinSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: "Please enter a valid name." }, { status: 400 });
    }
    const existingToken =
      req.headers.get("x-participant-token") ||
      req.cookies.get(`aa_token_${code.toUpperCase()}`)?.value ||
      null;

    const { room, participantId, token } = await joinRoom({
      code,
      name: parsed.data.name,
      spectator: parsed.data.spectator,
      existingToken,
    });

    const res = NextResponse.json({
      ok: true,
      room: sanitizeRoomForParticipant(room, participantId),
      participantId,
      token,
    });
    const isHttps =
      req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() === "https" ||
      req.nextUrl.protocol === "https:";
    res.cookies.set(`aa_token_${code.toUpperCase()}`, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: isHttps,
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Failed to join room." },
      { status: 400 }
    );
  }
}
