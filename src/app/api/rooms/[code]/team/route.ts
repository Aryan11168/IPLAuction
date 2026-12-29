import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  assignTeam,
  kickOrReplaceWithBot,
  manageTeamController,
  resolveToken,
  sanitizeRoomForParticipant,
  setParticipantReady,
} from "@/lib/server/store";

const TeamActionSchema = z.object({
  action: z
    .enum(["assign", "ready", "replace_with_bot", "kick", "configure_controller"])
    .default("assign"),
  teamId: z.string().nullable().optional(),
  targetParticipantId: z.string().optional(),
  ready: z.boolean().optional(),
  controller: z.enum(["human", "ai", "open"]).optional(),
  allowAiTakeover: z.boolean().optional(),
  allowHumanTakeover: z.boolean().optional(),
  allowMultipleHumans: z.boolean().optional(),
  maxHumans: z.number().int().min(1).max(10).optional(),
  aiPersonality: z
    .enum([
      "balanced",
      "aggressive",
      "economical",
      "star_collector",
      "youth_builder",
      "tactical_specialist",
      "analytics",
    ])
    .optional(),
  aiDifficulty: z.enum(["easy", "medium", "hard", "expert"]).optional(),
  aiStrategy: z.record(z.string(), z.unknown()).optional(),
  reason: z.string().max(180).optional(),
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
      return NextResponse.json({ ok: false, error: "Join the room first." }, { status: 401 });
    }

    const parsed = TeamActionSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: "Invalid team action." }, { status: 400 });
    }

    let room;
    if (parsed.data.action === "ready") {
      room = await setParticipantReady(code, actorId, Boolean(parsed.data.ready));
    } else if (parsed.data.action === "replace_with_bot") {
      room = await kickOrReplaceWithBot({
        code,
        actorId,
        teamId: parsed.data.teamId || undefined,
      });
    } else if (parsed.data.action === "kick") {
      room = await kickOrReplaceWithBot({
        code,
        actorId,
        participantId: parsed.data.targetParticipantId,
      });
    } else if (parsed.data.action === "configure_controller") {
      if (!parsed.data.teamId) {
        return NextResponse.json({ ok: false, error: "teamId required." }, { status: 400 });
      }
      room = await manageTeamController({
        code,
        actorId,
        teamId: parsed.data.teamId,
        controller: parsed.data.controller,
        allowAiTakeover: parsed.data.allowAiTakeover,
        allowHumanTakeover: parsed.data.allowHumanTakeover,
        allowMultipleHumans: parsed.data.allowMultipleHumans,
        maxHumans: parsed.data.maxHumans,
        aiPersonality: parsed.data.aiPersonality,
        aiDifficulty: parsed.data.aiDifficulty,
        aiStrategy: parsed.data.aiStrategy as Record<string, never> | undefined,
        reason: parsed.data.reason,
      });
    } else {
      room = await assignTeam({
        code,
        actorId,
        teamId: parsed.data.teamId ?? null,
        targetParticipantId: parsed.data.targetParticipantId,
      });
    }

    return NextResponse.json({
      ok: true,
      room: sanitizeRoomForParticipant(room, actorId),
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Action failed." },
      { status: 400 }
    );
  }
}
