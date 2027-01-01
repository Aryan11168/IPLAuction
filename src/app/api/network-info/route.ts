import os from "os";
import { NextResponse } from "next/server";

function detectLanIp(): string | null {
  const ifaces = os.networkInterfaces();
  const preferred = ["en0", "en1", "eth0", "wlan0"];
  const candidates: Array<{ name: string; address: string }> = [];

  for (const [name, list] of Object.entries(ifaces)) {
    if (!list) continue;
    for (const info of list) {
      if (info.family !== "IPv4" || info.internal) continue;
      if (info.address.startsWith("169.254.")) continue; // link-local
      candidates.push({ name, address: info.address });
    }
  }

  for (const pref of preferred) {
    const match = candidates.find((c) => c.name === pref);
    if (match) return match.address;
  }
  return candidates[0]?.address || null;
}

export async function GET() {
  return NextResponse.json({
    ok: true,
    lanIp: detectLanIp(),
  });
}
