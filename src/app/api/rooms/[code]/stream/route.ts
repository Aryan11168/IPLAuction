import { NextRequest } from "next/server";
import {
  getRoom,
  markParticipantDisconnected,
  resolveToken,
  sanitizeRoomForParticipant,
  subscribeToRoom,
  subscribeToVoiceSignals,
} from "@/lib/server/store";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  const upper = code.toUpperCase();
  const room = getRoom(upper);
  if (!room) {
    return new Response("Room not found", { status: 404 });
  }

  const token =
    req.nextUrl.searchParams.get("token") ||
    req.headers.get("x-participant-token") ||
    req.cookies.get(`aa_token_${upper}`)?.value ||
    null;
  const participantId = resolveToken(token, upper);

  const encoder = new TextEncoder();
  let cleanup = () => {};

  const stream = new ReadableStream({
    start(controller) {
      const send = (state: typeof room) => {
        try {
          const sanitized = sanitizeRoomForParticipant(state, participantId);
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(sanitized)}\n\n`));
        } catch {
          // stream closed
        }
      };

      send(room);

      const unsub = subscribeToRoom(upper, send);
      const unsubVoice = subscribeToVoiceSignals(upper, (signal) => {
        // Strict room & target isolation: never expose signaling data to unintended users
        if (
          participantId &&
          (signal.toParticipantId === participantId || signal.toParticipantId === "*") &&
          signal.fromParticipantId !== participantId
        ) {
          try {
            controller.enqueue(
              encoder.encode(`event: voice\ndata: ${JSON.stringify(signal)}\n\n`)
            );
          } catch {
            // stream closed
          }
        }
      });
      const heartbeat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(`: ping ${Date.now()}\n\n`));
        } catch {
          clearInterval(heartbeat);
        }
      }, 15000);

      let cleaned = false;
      cleanup = () => {
        if (cleaned) return;
        cleaned = true;
        clearInterval(heartbeat);
        unsub();
        unsubVoice();
        // If a human team participant's stream drops and doesn't reconnect within 1.5s, pause immediately!
        if (participantId) {
          const closedAt = Date.now();
          const t = setTimeout(() => {
            const current = getRoom(upper);
            if (!current || current.soloMode || current.status !== "running") return;
            const p = current.participants.find((x) => x.id === participantId);
            if (!p || p.isBot || p.role === "spectator" || !p.teamId) return;
            if (p.lastSeenAt <= closedAt && p.connectionStatus !== "disconnected") {
              markParticipantDisconnected({ code: upper, actorId: participantId }).catch(() => {});
            }
          }, 1500);
          if (typeof (t as unknown as { unref?: () => void }).unref === "function") {
            (t as unknown as { unref: () => void }).unref();
          }
        }
      };
    },
    cancel() {
      cleanup();
    },
  });

  req.signal.addEventListener("abort", () => cleanup(), { once: true });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
