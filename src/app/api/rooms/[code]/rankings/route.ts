import { NextRequest, NextResponse } from "next/server";
import { rankAllTeams } from "@/lib/auction/evaluation";
import { getPlayerMapForRules } from "@/lib/data/players";
import { checkRateLimit } from "@/lib/server/rate-limit";
import { getRoom } from "@/lib/server/store";
import {
  PREDEFINED_PROFILES,
  buildHeadToHead,
  computeCategoryWinners,
  evaluateAndRankTeamsAdvanced,
  normalizeWeightsTo100,
} from "@/lib/stats/engine";
import { defaultStatsProvider } from "@/lib/stats/provider";
import type { ComparisonProfile } from "@/lib/stats/types";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  const room = getRoom(code);
  if (!room) {
    return NextResponse.json({ ok: false, error: "Room not found." }, { status: 404 });
  }
  const profileId = req.nextUrl.searchParams.get("profile");
  const profile =
    PREDEFINED_PROFILES.find((p) => p.id === profileId) || PREDEFINED_PROFILES[0];
  const playersById = getPlayerMapForRules(room.rules);

  const rankings = rankAllTeams(room.teams, playersById, room.rules);
  const advancedRankings = evaluateAndRankTeamsAdvanced({
    teams: room.teams,
    playersById,
    rules: room.rules,
    profile,
    provider: defaultStatsProvider,
  });

  return NextResponse.json({
    ok: true,
    rankings,
    advancedRankings,
    categoryWinners: computeCategoryWinners(advancedRankings),
    profile,
    profiles: PREDEFINED_PROFILES,
    sources: defaultStatsProvider.getAllSourceMetadata(),
    headToHead: buildHeadToHead(advancedRankings.slice(0, 2)),
    rules: room.rules,
    players: Array.from(playersById.values()),
  });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  const ip = req.headers.get("x-forwarded-for") || "local";
  if (!checkRateLimit(`rankings:${code.toUpperCase()}:${ip}`, 30, 10000)) {
    return NextResponse.json(
      { ok: false, error: "Too many ranking recalculations. Please slow down." },
      { status: 429 }
    );
  }
  const room = getRoom(code);
  if (!room) {
    return NextResponse.json({ ok: false, error: "Room not found." }, { status: 404 });
  }
  const body = await req.json().catch(() => ({}));
  const rawProfile = (body.profile as ComparisonProfile) || PREDEFINED_PROFILES[0];
  const profile: ComparisonProfile = {
    ...PREDEFINED_PROFILES[0],
    ...rawProfile,
    weights: normalizeWeightsTo100(rawProfile.weights || PREDEFINED_PROFILES[0].weights),
  };
  const h2hTeamIds = Array.isArray(body.headToHeadTeamIds)
    ? (body.headToHeadTeamIds as string[])
    : [];
  const playersById = getPlayerMapForRules(room.rules);

  const advancedRankings = evaluateAndRankTeamsAdvanced({
    teams: room.teams,
    playersById,
    rules: room.rules,
    profile,
    provider: defaultStatsProvider,
  });

  const selectedH2H =
    h2hTeamIds.length >= 2
      ? advancedRankings.filter((t) => h2hTeamIds.includes(t.teamId))
      : advancedRankings.slice(0, 2);

  return NextResponse.json({
    ok: true,
    advancedRankings,
    categoryWinners: computeCategoryWinners(advancedRankings),
    headToHead: buildHeadToHead(selectedH2H),
  });
}
