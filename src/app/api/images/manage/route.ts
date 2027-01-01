import fs from "fs";
import path from "path";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit } from "@/lib/server/rate-limit";

const ROOT = process.cwd();
const LEGENDS_PATH = path.join(ROOT, "src/data/legends.json");
const IPL_PATH = path.join(ROOT, "src/data/ipl-2027.json");
const REPORT_PATH = path.join(ROOT, "src/data/image-fetch-report.json");
const CUSTOM_DIR = path.join(ROOT, "public/player-images/custom-players");

interface StoredPlayer {
  id: string;
  fullName: string;
  playerImage: string | null;
  imageAttribution?: string;
  imageLicence?: string;
  imageSource?: string;
  imageStatus?: string;
  lastVerified?: string;
}

function readJson<T>(p: string): T {
  return JSON.parse(fs.readFileSync(p, "utf-8")) as T;
}

function computeStats() {
  const legends = readJson<StoredPlayer[]>(LEGENDS_PATH);
  const ipl = readJson<StoredPlayer[]>(IPL_PATH);
  const all = [
    ...legends.map((p) => ({ ...p, dataset: "legends" })),
    ...ipl.map((p) => ({ ...p, dataset: "current-ipl" })),
  ];
  let verified = 0;
  let missing = 0;
  let failed = 0;
  let needsReview = 0;
  const unverifiedList: Array<{ id: string; name: string; dataset: string; status: string }> = [];

  for (const p of all) {
    const fileOk =
      Boolean(p.playerImage) &&
      (p.playerImage!.startsWith("http") ||
        fs.existsSync(path.join(ROOT, "public", p.playerImage!)));
    if (p.imageStatus === "verified" && fileOk) {
      verified++;
    } else if (p.imageStatus === "needs_review") {
      needsReview++;
      unverifiedList.push({ id: p.id, name: p.fullName, dataset: p.dataset, status: "needs_review" });
    } else if (p.imageStatus === "failed") {
      failed++;
      unverifiedList.push({ id: p.id, name: p.fullName, dataset: p.dataset, status: "failed" });
    } else {
      missing++;
      unverifiedList.push({ id: p.id, name: p.fullName, dataset: p.dataset, status: "missing" });
    }
  }

  let reportMeta = null;
  if (fs.existsSync(REPORT_PATH)) {
    try {
      const r = readJson<{ generatedAt: string; totals: unknown }>(REPORT_PATH);
      reportMeta = { generatedAt: r.generatedAt, totals: r.totals };
    } catch {
      // ignore
    }
  }

  return {
    total: all.length,
    legendsTotal: legends.length,
    iplTotal: ipl.length,
    verified,
    missing,
    failed,
    needsReview,
    unverifiedList: unverifiedList.slice(0, 120),
    reportMeta,
  };
}

export async function GET() {
  try {
    return NextResponse.json({ ok: true, ...computeStats() });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Failed to inspect images." },
      { status: 500 }
    );
  }
}

const ReplaceSchema = z.object({
  action: z.enum(["replace_url", "verify_all"]),
  playerId: z.string().optional(),
  imageUrl: z.string().optional(),
  attribution: z.string().optional(),
  licence: z.string().optional(),
});

function detectImageExtension(buf: Buffer): ".jpg" | ".png" | ".webp" | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return ".jpg";
  }
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return ".png";
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return ".webp";
  }
  return null;
}

export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get("x-forwarded-for") || "local";
    if (!checkRateLimit(`img-manage:${ip}`, 15, 60000)) {
      return NextResponse.json({ ok: false, error: "Too many image management requests." }, { status: 429 });
    }
    const adminKey = process.env.ADMIN_IMAGE_KEY;
    const providedKey = req.headers.get("x-admin-key");
    if (adminKey) {
      if (providedKey !== adminKey) {
        return NextResponse.json({ ok: false, error: "Forbidden: valid x-admin-key required." }, { status: 403 });
      }
    } else if (process.env.NODE_ENV === "production") {
      return NextResponse.json(
        { ok: false, error: "Image mutations are disabled in production unless ADMIN_IMAGE_KEY is configured." },
        { status: 403 }
      );
    }

    const contentType = req.headers.get("content-type") || "";

    // Real file upload saved permanently under public/player-images/custom-players/
    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      const playerId = String(form.get("playerId") || "").trim();
      const file = form.get("file");
      if (!playerId || !(file instanceof File)) {
        return NextResponse.json({ ok: false, error: "playerId and image file are required." }, { status: 400 });
      }
      if (!file.type.startsWith("image/") || file.type.includes("svg")) {
        return NextResponse.json({ ok: false, error: "Only JPG, PNG, or WebP images are permitted." }, { status: 400 });
      }
      if (file.size > 5 * 1024 * 1024) {
        return NextResponse.json({ ok: false, error: "Image must be under 5 MB." }, { status: 400 });
      }

      const rawBuf = Buffer.from(await file.arrayBuffer());
      const ext = detectImageExtension(rawBuf);
      if (!ext) {
        return NextResponse.json(
          { ok: false, error: "Invalid image file contents. Only real JPG, PNG, or WebP files are allowed." },
          { status: 400 }
        );
      }
      fs.mkdirSync(CUSTOM_DIR, { recursive: true });
      const safeId = playerId.replace(/[^a-zA-Z0-9_-]/g, "");
      const fileName = `${safeId}-${Date.now()}${ext}`;
      const outPath = path.join(CUSTOM_DIR, fileName);
      fs.writeFileSync(outPath, rawBuf);
      const publicUrl = `/player-images/custom-players/${fileName}`;

      let updated = false;
      for (const filePath of [LEGENDS_PATH, IPL_PATH]) {
        const list = readJson<StoredPlayer[]>(filePath);
        const match = list.find((p) => p.id === playerId);
        if (match) {
          match.playerImage = publicUrl;
          match.imageStatus = "verified";
          match.imageAttribution = "Custom uploaded image";
          match.imageLicence = "User-provided";
          match.imageSource = "Admin Upload";
          match.lastVerified = new Date().toISOString().slice(0, 10);
          fs.writeFileSync(filePath, JSON.stringify(list, null, 2));
          updated = true;
        }
      }
      if (!updated) {
        return NextResponse.json({ ok: false, error: "Player ID not found." }, { status: 404 });
      }
      return NextResponse.json({ ok: true, imageUrl: publicUrl, ...computeStats() });
    }

    const parsed = ReplaceSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: "Invalid image management request." }, { status: 400 });
    }

    if (parsed.data.action === "verify_all") {
      return NextResponse.json({ ok: true, ...computeStats() });
    }

    const { playerId, imageUrl, attribution, licence } = parsed.data;
    if (!playerId) {
      return NextResponse.json({ ok: false, error: "playerId is required." }, { status: 400 });
    }
    const cleanUrl = imageUrl?.trim() || "";
    if (
      cleanUrl &&
      !cleanUrl.startsWith("https://") &&
      !cleanUrl.startsWith("http://") &&
      !cleanUrl.startsWith("/player-images/")
    ) {
      return NextResponse.json(
        { ok: false, error: "Only http(s) URLs or /player-images/ paths are allowed." },
        { status: 400 }
      );
    }
    let updated = false;
    for (const filePath of [LEGENDS_PATH, IPL_PATH]) {
      const list = readJson<StoredPlayer[]>(filePath);
      const match = list.find((p) => p.id === playerId);
      if (match) {
        match.playerImage = imageUrl?.trim() || null;
        match.imageStatus = imageUrl?.trim() ? "verified" : "missing";
        match.imageAttribution = attribution || (imageUrl?.trim() ? "Manual verified URL" : "Stylized original silhouette avatar (Auction Arena)");
        match.imageLicence = licence || (imageUrl?.trim() ? "User-supplied" : "Original / Royalty-Free");
        match.lastVerified = new Date().toISOString().slice(0, 10);
        fs.writeFileSync(filePath, JSON.stringify(list, null, 2));
        updated = true;
      }
    }
    if (!updated) {
      return NextResponse.json({ ok: false, error: "Player ID not found." }, { status: 404 });
    }
    return NextResponse.json({ ok: true, ...computeStats() });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Image update failed." },
      { status: 500 }
    );
  }
}
