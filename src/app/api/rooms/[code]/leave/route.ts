import { NextRequest, NextResponse } from "next/server";
import {
  markParticipantDisconnected,
  resolveToken,
} from "@/lib/server/store";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    const upper = code.toUpperCase();
    let bodyToken: string | null = null;
    try {
      const json = await req.json();
      if (json && typeof json.token === "string") bodyToken = json.token;
    } catch {
      // beacon may be empty or plain text
    }

    const token =
      bodyToken ||
      req.nextUrl.searchParams.get("token") ||
      req.headers.get("x-participant-token") ||
      req.cookies.get(`aa_token_${upper}`)?.value ||
      null;
    const actorId = resolveToken(token, upper);
    if (!actorId) {
      return NextResponse.json({ ok: false }, { status: 401 });
    }

    await markParticipantDisconnected({ code: upper, actorId });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
}
