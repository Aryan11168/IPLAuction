import { NextRequest, NextResponse } from "next/server";
import { rankAllTeams } from "@/lib/auction/evaluation";
import { getPlayerMapForRules } from "@/lib/data/players";
import { csvEscape, formatINR } from "@/lib/format";
import { getRoom } from "@/lib/server/store";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  const type = req.nextUrl.searchParams.get("type") || "squads";
  const room = getRoom(code);
  if (!room) {
    return NextResponse.json({ ok: false, error: "Room not found." }, { status: 404 });
  }
  const playersById = getPlayerMapForRules(room.rules);

  if (type === "results") {
    const header = ["Lot", "Player", "Role", "Country", "Indian", "BasePriceINR", "Status", "WinningTeam", "WinningPriceINR", "FormattedPrice", "Round", "Bids"].join(",");
    const rows = room.results.map((r) =>
      [
        r.lotIndex,
        csvEscape(r.playerName),
        csvEscape(r.primaryRole),
        csvEscape(r.country),
        r.isIndian ? "Yes" : "No",
        r.basePrice,
        r.status,
        csvEscape(r.winningTeamCode || ""),
        r.winningPrice ?? "",
        csvEscape(r.winningPrice ? formatINR(r.winningPrice) : ""),
        r.round,
        r.bidCount,
      ].join(",")
    );
    return new Response([header, ...rows].join("\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="auction-arena-${room.code}-results.csv"`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  if (type === "history") {
    const header = ["Timestamp", "Lot", "Player", "Team", "AmountINR", "FormattedAmount", "IncrementINR", "IsOpening", "IsBot", "Undone"].join(",");
    const rows = room.allBids.map((b) =>
      [
        new Date(b.timestamp).toISOString(),
        b.lotIndex,
        csvEscape(b.playerName),
        csvEscape(b.teamCode),
        b.amount,
        csvEscape(formatINR(b.amount)),
        b.increment,
        b.isOpening ? "Yes" : "No",
        b.isBot ? "Yes" : "No",
        b.undone ? "Yes" : "No",
      ].join(",")
    );
    return new Response([header, ...rows].join("\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="auction-arena-${room.code}-history.csv"`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  if (type === "rankings") {
    const rankings = rankAllTeams(room.teams, playersById, room.rules);
    return new Response(JSON.stringify({ room: room.code, rules: room.rules, rankings }, null, 2), {
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": `attachment; filename="auction-arena-${room.code}-rankings.json"`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  // Default: squads CSV
  const header = ["TeamCode", "TeamName", "Player", "Country", "Indian", "Role", "Rating", "PriceINR", "FormattedPrice"].join(",");
  const rows: string[] = [];
  for (const t of room.teams) {
    for (const pid of t.rosterPlayerIds) {
      const p = playersById.get(pid);
      if (!p) continue;
      const price = t.rosterPurchases[pid] ?? 0;
      rows.push(
        [
          csvEscape(t.code),
          csvEscape(t.name),
          csvEscape(p.fullName),
          csvEscape(p.country),
          p.isIndian ? "Yes" : "No",
          csvEscape(p.primaryRole),
          p.overallRating,
          price,
          csvEscape(formatINR(price)),
        ].join(",")
      );
    }
  }
  return new Response([header, ...rows].join("\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="auction-arena-${room.code}-squads.csv"`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
