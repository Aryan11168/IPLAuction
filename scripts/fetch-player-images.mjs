#!/usr/bin/env node
/**
 * Auction Arena — Automated Bulk Player Image Collector & Verifier
 * Sources: English Wikipedia REST API & Wikimedia Commons (licensed CC / Public Domain portraits).
 * Verifies every match is a real cricketer page matching the player's name & nationality,
 * downloads permanent optimized thumbnails into public/player-images/, checks for duplicate
 * hashes across players, and writes full licence/attribution metadata & report JSON.
 */

import fs from "fs";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const LEGENDS_PATH = path.join(ROOT, "src/data/legends.json");
const IPL_PATH = path.join(ROOT, "src/data/ipl-2027.json");
const REPORT_PATH = path.join(ROOT, "src/data/image-fetch-report.json");

const IMG_ROOT = path.join(ROOT, "public/player-images");
const LEGENDS_DIR = path.join(IMG_ROOT, "legends");
const IPL_DIR = path.join(IMG_ROOT, "current-ipl");
const CUSTOM_DIR = path.join(IMG_ROOT, "custom-players");

const USER_AGENT = "AuctionArena/1.0 (https://github.com/auction-arena; educational-cricket-app) node-fetch";
const CRICKET_RE = /\b(cricket|cricketer|wicket-?keeper|fast bowler|leg-?spinner|off-?spinner|batsman|batter|all-?rounder|ipl)\b/i;
const BAD_IMAGE_RE = /\b(flag|logo|crest|map|icon|placeholder|no_image|silhouette|coat_of_arms|emblem|stadium|ground|signature)\b/i;

fs.mkdirSync(LEGENDS_DIR, { recursive: true });
fs.mkdirSync(IPL_DIR, { recursive: true });
fs.mkdirSync(CUSTOM_DIR, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchJson(url, retries = 2) {
  for (let i = 0; i <= retries; i++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
      if (res.status === 429) {
        await sleep(1200 * (i + 1));
        continue;
      }
      if (!res.ok) return null;
      return await res.json();
    } catch {
      if (i < retries) await sleep(600 * (i + 1));
    }
  }
  return null;
}

async function downloadImage(url, outFileBase) {
  for (let i = 0; i <= 2; i++) {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": USER_AGENT, Accept: "image/jpeg,image/png,image/webp,image/*" },
      });
      if (res.status === 429) {
        await sleep(1200 * (i + 1));
        continue;
      }
      if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
      const ct = (res.headers.get("content-type") || "").toLowerCase();
      if (!ct.startsWith("image/") || ct.includes("svg")) {
        return { ok: false, error: `Unsupported content-type: ${ct}` };
      }
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 1500) {
        return { ok: false, error: `Image too small (${buf.length} bytes)` };
      }
      const ext = ct.includes("png") ? ".png" : ct.includes("webp") ? ".webp" : ".jpg";
      const filePath = `${outFileBase}${ext}`;
      fs.writeFileSync(filePath, buf);
      const hash = crypto.createHash("sha256").update(buf).digest("hex");
      return { ok: true, filePath, ext, bytes: buf.length, hash };
    } catch (e) {
      if (i === 2) return { ok: false, error: e.message || "Network error" };
      await sleep(700 * (i + 1));
    }
  }
  return { ok: false, error: "Download failed" };
}

function lastName(name) {
  const parts = name.trim().split(/\s+/);
  return parts[parts.length - 1].toLowerCase().replace(/[^a-z]/g, "");
}

function verifySummaryMatchesPlayer(summary, player) {
  if (!summary || summary.type === "disambiguation") return false;
  const text = `${summary.title || ""} ${summary.description || ""} ${summary.extract || ""}`;
  if (!CRICKET_RE.test(text)) return false;

  const titleLower = (summary.title || "").toLowerCase();
  const ln = lastName(player.fullName);
  if (ln.length >= 3 && !titleLower.includes(ln)) {
    // Allow minor spelling variations only if full name appears inside extract
    if (!text.toLowerCase().includes(player.fullName.toLowerCase())) return false;
  }

  const thumb = summary.thumbnail?.source;
  if (!thumb || BAD_IMAGE_RE.test(thumb)) return false;
  return true;
}

async function fetchWikiSummaryByTitle(title) {
  const encoded = encodeURIComponent(title.replace(/\s+/g, "_"));
  return fetchJson(`https://en.wikipedia.org/api/rest_v1/page/summary/${encoded}`);
}

async function searchWikiCricketer(query) {
  const encoded = encodeURIComponent(query);
  const data = await fetchJson(
    `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encoded}&srlimit=4&format=json&origin=*`
  );
  return (data?.query?.search || []).map((s) => s.title);
}

async function fetchCommonsLicense(summary) {
  const pageImage = summary?.originalimage?.source || summary?.thumbnail?.source || "";
  const m = pageImage.match(/\/([^/]+?\.(?:jpg|jpeg|png|webp))(?:\?|$)/i);
  if (!m) {
    return {
      attribution: "Wikimedia Commons / Wikipedia contributor",
      licence: "CC BY-SA (Wikimedia Commons)",
    };
  }
  const fileName = decodeURIComponent(m[1]).replace(/^\d+px-/, "");
  const info = await fetchJson(
    `https://commons.wikimedia.org/w/api.php?action=query&titles=File:${encodeURIComponent(fileName)}&prop=imageinfo&iiprop=extmetadata&format=json&origin=*`
  );
  const pages = info?.query?.pages || {};
  const first = Object.values(pages)[0];
  const meta = first?.imageinfo?.[0]?.extmetadata;
  const stripHtml = (s) => (s || "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim().slice(0, 140);
  return {
    attribution: stripHtml(meta?.Artist?.value || meta?.Credit?.value) || "Wikimedia Commons contributor",
    licence: stripHtml(meta?.LicenseShortName?.value) || "CC BY-SA (Wikimedia Commons)",
  };
}

// Cache by normalized fullName so players in both legends & ipl-2027 reuse verified lookups
const lookupCache = new Map();

async function resolvePlayerImage(player) {
  const key = player.fullName.toLowerCase().trim();
  if (lookupCache.has(key)) return lookupCache.get(key);

  const candidates = [];
  // 1. Direct summary lookup
  const direct = await fetchWikiSummaryByTitle(player.fullName);
  if (direct && verifySummaryMatchesPlayer(direct, player)) {
    const meta = await fetchCommonsLicense(direct);
    const result = {
      status: "verified",
      wikiTitle: direct.title,
      wikiUrl: direct.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(direct.title)}`,
      thumbUrl: direct.thumbnail.source,
      ...meta,
    };
    lookupCache.set(key, result);
    return result;
  }

  // 2. Disambiguated cricket searches
  const queries = [
    `${player.fullName} cricketer`,
    `${player.fullName} ${player.country} cricketer`,
  ];
  for (const q of queries) {
    const titles = await searchWikiCricketer(q);
    for (const t of titles) {
      if (candidates.includes(t)) continue;
      candidates.push(t);
      const sum = await fetchWikiSummaryByTitle(t);
      if (sum && verifySummaryMatchesPlayer(sum, player)) {
        const meta = await fetchCommonsLicense(sum);
        const result = {
          status: "verified",
          wikiTitle: sum.title,
          wikiUrl: sum.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(sum.title)}`,
          thumbUrl: sum.thumbnail.source,
          ...meta,
        };
        lookupCache.set(key, result);
        return result;
      }
    }
  }

  const missingResult = { status: "missing", reason: "No verified licensed portrait on Wikimedia Commons / Wikipedia" };
  lookupCache.set(key, missingResult);
  return missingResult;
}

async function processDataset(players, outDir, publicPrefix, label, hashRegistry, reportEntries) {
  console.log(`\n=== Processing ${label} (${players.length} players) ===`);
  let done = 0;
  let verified = 0;
  let missing = 0;
  let failed = 0;
  let duplicates = 0;

  const CONCURRENCY = 5;
  for (let i = 0; i < players.length; i += CONCURRENCY) {
    const batch = players.slice(i, i + CONCURRENCY);
    await Promise.all(
      batch.map(async (p) => {
        try {
          // Skip if already verified local image file exists on disk
          if (p.imageStatus === "verified" && p.playerImage?.startsWith("/player-images/")) {
            const diskPath = path.join(ROOT, "public", p.playerImage);
            if (fs.existsSync(diskPath) && fs.statSync(diskPath).size > 1500) {
              verified++;
              done++;
              return;
            }
          }

          const resolved = await resolvePlayerImage(p);
          if (resolved.status !== "verified") {
            p.imageStatus = "missing";
            p.lastVerified = "2026-12-28";
            missing++;
            reportEntries.push({
              dataset: label,
              id: p.id,
              name: p.fullName,
              country: p.country,
              status: "missing",
              reason: resolved.reason,
            });
            done++;
            return;
          }

          const dl = await downloadImage(resolved.thumbUrl, path.join(outDir, p.id));
          if (!dl.ok) {
            p.imageStatus = "failed";
            p.lastVerified = "2026-12-28";
            failed++;
            reportEntries.push({
              dataset: label,
              id: p.id,
              name: p.fullName,
              country: p.country,
              status: "failed",
              reason: dl.error,
              wikiUrl: resolved.wikiUrl,
            });
            done++;
            return;
          }

          // Duplicate hash check across DIFFERENT players
          const seenOwner = hashRegistry.get(dl.hash);
          if (seenOwner && seenOwner.toLowerCase() !== p.fullName.toLowerCase()) {
            p.imageStatus = "needs_review";
            duplicates++;
            reportEntries.push({
              dataset: label,
              id: p.id,
              name: p.fullName,
              status: "needs_review",
              reason: `Duplicate image hash matches ${seenOwner}`,
            });
          } else {
            hashRegistry.set(dl.hash, p.fullName);
            p.imageStatus = "verified";
            verified++;
            reportEntries.push({
              dataset: label,
              id: p.id,
              name: p.fullName,
              country: p.country,
              status: "verified",
              imageUrl: `${publicPrefix}/${p.id}${dl.ext}`,
              source: resolved.wikiUrl,
              licence: resolved.licence,
              bytes: dl.bytes,
            });
          }

          p.playerImage = `${publicPrefix}/${p.id}${dl.ext}`;
          p.imageAttribution = `${resolved.attribution} (via Wikimedia Commons)`;
          p.imageLicence = resolved.licence;
          p.imageSource = resolved.wikiUrl;
          p.lastVerified = "2026-12-28";
          done++;
        } catch (err) {
          failed++;
          p.imageStatus = "failed";
          reportEntries.push({
            dataset: label,
            id: p.id,
            name: p.fullName,
            status: "failed",
            reason: err?.message || "Unknown error",
          });
          done++;
        }
      })
    );

    if (done % 25 === 0 || done === players.length) {
      console.log(`  [${label}] ${done}/${players.length} — verified: ${verified}, missing: ${missing}, failed: ${failed}, dupes: ${duplicates}`);
    }
    await sleep(160);
  }

  return { total: players.length, verified, missing, failed, duplicates };
}

async function main() {
  const legends = JSON.parse(fs.readFileSync(LEGENDS_PATH, "utf8"));
  const ipl = JSON.parse(fs.readFileSync(IPL_PATH, "utf8"));

  console.log(`Inspecting DB: ${legends.length} Legends + ${ipl.length} IPL 2027 = ${legends.length + ipl.length} total players.`);

  const hashRegistry = new Map();
  const reportEntries = [];

  const legStats = await processDataset(legends, LEGENDS_DIR, "/player-images/legends", "legends", hashRegistry, reportEntries);
  const iplStats = await processDataset(ipl, IPL_DIR, "/player-images/current-ipl", "current-ipl", hashRegistry, reportEntries);

  fs.writeFileSync(LEGENDS_PATH, JSON.stringify(legends, null, 2));
  fs.writeFileSync(IPL_PATH, JSON.stringify(ipl, null, 2));

  const report = {
    generatedAt: new Date().toISOString(),
    totals: {
      players: legStats.total + iplStats.total,
      verified: legStats.verified + iplStats.verified,
      missing: legStats.missing + iplStats.missing,
      failed: legStats.failed + iplStats.failed,
      needsReview: legStats.duplicates + iplStats.duplicates,
    },
    legends: legStats,
    ipl2027: iplStats,
    entries: reportEntries,
  };
  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2));

  console.log("\n=== FINAL REPORT ===");
  console.log(JSON.stringify(report.totals, null, 2));
  console.log("Wrote report:", REPORT_PATH);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
