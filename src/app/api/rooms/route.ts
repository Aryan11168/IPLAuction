import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createRoom, getBackendMode, listSavedRooms, sanitizeRoomForParticipant } from "@/lib/server/store";

const CreateRoomSchema = z.object({
  name: z.string().min(1).max(60).optional(),
  hostName: z.string().min(1).max(40).optional(),
  quickSolo: z.boolean().optional(),
  hostTeamId: z.string().optional(),
  rules: z.record(z.string(), z.unknown()).optional(),
});

export async function GET() {
  return NextResponse.json({
    ok: true,
    backendMode: getBackendMode(),
    rooms: listSavedRooms(),
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = CreateRoomSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.issues.map((i) => i.message).join(", ") },
        { status: 400 }
      );
    }
    const { room, participantId, token } = await createRoom({
      name: parsed.data.name,
      hostName: parsed.data.hostName,
      quickSolo: parsed.data.quickSolo,
      hostTeamId: parsed.data.hostTeamId,
      rules: parsed.data.rules as never,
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
    res.cookies.set(`aa_token_${room.code}`, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: isHttps,
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Failed to create room." },
      { status: 400 }
    );
  }
}
