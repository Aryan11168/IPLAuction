#!/usr/bin/env node
/**
 * Fetches verified, licensed real portraits from English Wikipedia & Wikimedia Commons
 * for every player missing an image across the 3 active 170-player pools:
 *   - src/data/pool-legends-170.json
 *   - src/data/pool-current-170.json
 *   - src/data/pool-normal-170.json
 *
 * Also checks whether a player already has a verified portrait in another pool / legends.json / ipl-2027.json!
 */

import fs from "fs";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DATA_DIR = path.join(ROOT, "src/data");
const OUT_DIR = path.join(ROOT, "public/player-images/pools");
fs.mkdirSync(OUT_DIR, { recursive: true });

const POOL_FILES = [
  "pool-legends-170.json",
  "pool-current-170.json",
  "pool-normal-170.json",
];

const USER_AGENT = "AuctionArena/1.0 (https://github.com/Aryan11168/IPLAuction; cricket-auction-app)";
const CRICKET_RE = /\b(cricket|cricketer|wicket-?keeper|fast bowler|leg-?spinner|off-?spinner|batsman|batter|all-?rounder|ipl|indian premier league|t20|odi|test)\b/i;
const BAD_IMG_RE = /\b(flag|logo|crest|map|icon|placeholder|no_image|silhouette|coat_of_arms|emblem|stadium|ground|signature|trophy|ball|bat\.png|jersey|kit)\b/i;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function normName(n) {
  return String(n || "")
    .toLowerCase()
    .replace(/\./g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function slug(n) {
  return normName(n).replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

function lastName(name) {
  const parts = String(name || "").trim().split(/\s+/);
  return parts[parts.length - 1].toLowerCase().replace(/[^a-z]/g, "");
}

function firstName(name) {
  return String(name || "").trim().split(/\s+/)[0].toLowerCase().replace(/[^a-z]/g, "");
}

async function fetchJson(url, retries = 2) {
  for (let i = 0; i <= retries; i++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
      if (res.status === 429) {
        await sleep(1000 * (i + 1));
        continue;
      }
      if (!res.ok) return null;
      return await res.json();
    } catch {
      if (i < retries) await sleep(500 * (i + 1));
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
        await sleep(1000 * (i + 1));
        continue;
      }
      if (!res.ok) return null;
      const ct = (res.headers.get("content-type") || "").toLowerCase();
      if (!ct.startsWith("image/") || ct.includes("svg") || ct.includes("gif")) return null;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 1500) return null;
      const ext = ct.includes("png") ? ".png" : ct.includes("webp") ? ".webp" : ".jpg";
      const filePath = `${outFileBase}${ext}`;
      fs.writeFileSync(filePath, buf);
      return {
        filePath,
        ext,
        bytes: buf.length,
        hash: crypto.createHash("sha256").update(buf).digest("hex"),
      };
    } catch {
      if (i < 2) await sleep(600 * (i + 1));
    }
  }
  return null;
}

function validDiskImage(relPath) {
  if (!relPath || !relPath.startsWith("/player-images/")) return false;
  const full = path.join(ROOT, "public", relPath);
  return fs.existsSync(full) && fs.statSync(full).size > 1500;
}

function verifyWikiSummary(summary, player) {
  if (!summary || summary.type === "disambiguation") return false;
  const text = `${summary.title || ""} ${summary.description || ""} ${summary.extract || ""}`;
  if (!CRICKET_RE.test(text)) return false;
  const titleLower = (summary.title || "").toLowerCase();
  const ln = lastName(player.fullName);
  const fn = firstName(player.fullName);
  if (ln.length >= 3 && !titleLower.includes(ln) && !text.toLowerCase().includes(player.fullName.toLowerCase())) {
    return false;
  }
  if (fn.length >= 3 && !titleLower.includes(fn) && !text.toLowerCase().includes(player.fullName.toLowerCase())) {
    return false;
  }
  const thumb = summary.thumbnail?.source;
  if (!thumb || BAD_IMG_RE.test(thumb)) return false;
  return true;
}

async function tryWikipedia(player) {
  // 1. Direct summary
  const direct = await fetchJson(
    `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(player.fullName.replace(/\s+/g, "_"))}`
  );
  if (direct && verifyWikiSummary(direct, player)) {
    return {
      url: direct.thumbnail.source,
      source: direct.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(direct.title)}`,
      attribution: `Wikipedia (${direct.title})`,
      licence: "CC BY-SA (Wikimedia Commons)",
    };
  }

  // 2. Search Wikipedia for cricketer page
  const queries = [
    `${player.fullName} cricketer`,
    `${player.fullName} ${player.country} cricketer`,
    `${player.fullName} IPL`,
  ];
  const seen = new Set();
  for (const q of queries) {
    const data = await fetchJson(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&srlimit=5&format=json&origin=*`
    );
    for (const item of data?.query?.search || []) {
      const t = item.title;
      if (seen.has(t)) continue;
      seen.add(t);
      // Strictly require Wikipedia page title to match the player's actual name (no team/season/list pages!)
      if (/(\bseason\b|\blist of\b|\bteam\b|\bsquad\b|\bauction\b)/i.test(t)) continue;
      if (normName(t).replace(/\s*\(.*?\)\s*/g, "") !== normName(player.fullName)) continue;
      const sum = await fetchJson(
        `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(t.replace(/\s+/g, "_"))}`
      );
      if (sum && verifyWikiSummary(sum, player)) {
        return {
          url: sum.thumbnail.source,
          source: sum.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(sum.title)}`,
          attribution: `Wikipedia (${sum.title})`,
          licence: "CC BY-SA (Wikimedia Commons)",
        };
      }
      // Check pageimages even if REST summary didn't expose thumbnail
      const pi = await fetchJson(
        `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(t)}&prop=pageimages|extracts&exintro=1&explaintext=1&pithumbsize=480&format=json&origin=*`
      );
      const page = Object.values(pi?.query?.pages || {})[0];
      if (page?.thumbnail?.source && !BAD_IMG_RE.test(page.thumbnail.source)) {
        const text = `${page.title || ""} ${page.extract || ""}`;
        if (CRICKET_RE.test(text) && text.toLowerCase().includes(lastName(player.fullName))) {
          return {
            url: page.thumbnail.source,
            source: `https://en.wikipedia.org/wiki/${encodeURIComponent(page.title)}`,
            attribution: `Wikipedia (${page.title})`,
            licence: "CC BY-SA (Wikimedia Commons)",
          };
        }
      }
    }
  }
  return null;
}

async function tryWikimediaCommons(player) {
  const fn = firstName(player.fullName);
  const ln = lastName(player.fullName);
  const queries = [
    `${player.fullName} cricketer`,
    `${player.fullName}`,
  ];
  for (const q of queries) {
    const data = await fetchJson(
      `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(q)}&gsrlimit=6&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=480&format=json&origin=*`
    );
    const pages = Object.values(data?.query?.pages || {});
    for (const pg of pages) {
      const title = String(pg.title || "");
      const tl = title.toLowerCase();
      if (BAD_IMG_RE.test(tl)) continue;
      // Strictly require BOTH first and last name in filename or description to avoid wrong person!
      const info = pg.imageinfo?.[0];
      if (!info) continue;
      const desc = String(info.extmetadata?.ImageDescription?.value || "").replace(/<[^>]+>/g, " ").toLowerCase();
      const combined = `${tl} ${desc}`;
      if (fn.length >= 3 && !combined.includes(fn)) continue;
      if (ln.length >= 3 && !combined.includes(ln)) continue;
      if (!/(jpg|jpeg|png|webp)$/i.test(title)) continue;
      if (info.mime && !/^image\/(jpeg|png|webp)$/i.test(info.mime)) continue;
      const w = Number(info.width || 0);
      const h = Number(info.height || 0);
      if (w < 180 || h < 180) continue;
      // Avoid ultra-wide banners or stadium shots
      if (w / Math.max(1, h) > 2.1 || h / Math.max(1, w) > 2.5) continue;
      // Check cricket relevance if query didn't already include cricketer
      if (!q.includes("cricketer") && !CRICKET_RE.test(combined)) continue;

      const thumbUrl = info.thumburl || info.url;
      if (!thumbUrl) continue;
      return {
        url: thumbUrl,
        source: `https://commons.wikimedia.org/wiki/${encodeURIComponent(title.replace(/\s+/g, "_"))}`,
        attribution:
          String(info.extmetadata?.Artist?.value || "").replace(/<[^>]+>/g, "").trim().slice(0, 120) ||
          "Wikimedia Commons contributor",
        licence:
          String(info.extmetadata?.LicenseShortName?.value || "").replace(/<[^>]+>/g, "").trim().slice(0, 80) ||
          "CC BY-SA (Wikimedia Commons)",
      };
    }
  }
  return null;
}

async function main() {
  const pools = POOL_FILES.map((fn) => ({
    fn,
    path: path.join(DATA_DIR, fn),
    data: JSON.parse(fs.readFileSync(path.join(DATA_DIR, fn), "utf8")),
  }));

  // Harvest already-verified local images across pools + legends.json + ipl-2027.json
  const known = new Map();
  for (const extra of ["legends.json", "ipl-2027.json", ...POOL_FILES]) {
    const p = path.join(DATA_DIR, extra);
    if (!fs.existsSync(p)) continue;
    for (const row of JSON.parse(fs.readFileSync(p, "utf8"))) {
      if (validDiskImage(row.playerImage)) {
        const k = normName(row.fullName);
        if (!known.has(k)) {
          known.set(k, {
            playerImage: row.playerImage,
            imageSource: row.imageSource || "Wikimedia Commons / Wikipedia",
            imageAttribution: row.imageAttribution || "Wikimedia Commons contributor",
            imageLicence: row.imageLicence || "CC BY-SA (Wikimedia Commons)",
            imageStatus: "verified",
          });
        }
      }
    }
  }

  // First pass: reuse any already-verified local image
  let reused = 0;
  const missingMap = new Map();
  for (const pool of pools) {
    for (const p of pool.data) {
      if (!validDiskImage(p.playerImage)) {
        const k = normName(p.fullName);
        if (known.has(k)) {
          Object.assign(p, known.get(k));
          reused++;
        } else {
          missingMap.set(k, p);
        }
      }
    }
  }

  const missingList = Array.from(missingMap.values()).sort((a, b) => a.fullName.localeCompare(b.fullName));
  console.log(`Reused ${reused} existing verified portraits. Querying Wikipedia + Wikimedia Commons for ${missingList.length} unique missing players...`);

  const today = new Date().toISOString().slice(0, 10);
  let found = 0;
  const stillMissing = [];

  const CONCURRENCY = 5;
  for (let i = 0; i < missingList.length; i += CONCURRENCY) {
    const batch = missingList.slice(i, i + CONCURRENCY);
    await Promise.all(
      batch.map(async (player) => {
        const k = normName(player.fullName);
        try {
          let match = await tryWikipedia(player);
          if (!match) match = await tryWikimediaCommons(player);
          if (!match) {
            stillMissing.push(`${player.fullName} (${player.country})`);
            return;
          }
          const dl = await downloadImage(match.url, path.join(OUT_DIR, slug(player.fullName)));
          if (!dl) {
            stillMissing.push(`${player.fullName} (${player.country}) [download failed]`);
            return;
          }
          const rel = `/player-images/pools/${slug(player.fullName)}${dl.ext}`;
          known.set(k, {
            playerImage: rel,
            imageSource: match.source,
            imageAttribution: match.attribution,
            imageLicence: match.licence,
            imageStatus: "verified",
            lastVerified: today,
          });
          found++;
          console.log(`  [FOUND] ${player.fullName} -> ${rel} (${dl.bytes}B)`);
        } catch (err) {
          stillMissing.push(`${player.fullName} (${player.country}) [err: ${err.message}]`);
        }
      })
    );
    await sleep(150);
  }

  // Write newly found verified portraits back to all 3 pool JSONs
  for (const pool of pools) {
    let okCount = 0;
    for (const p of pool.data) {
      const k = normName(p.fullName);
      if (!validDiskImage(p.playerImage) && known.has(k)) {
        Object.assign(p, known.get(k));
      }
      if (validDiskImage(p.playerImage)) okCount++;
    }
    fs.writeFileSync(pool.path, JSON.stringify(pool.data, null, 2) + "\n", "utf8");
    console.log(`${pool.fn}: ${okCount}/${pool.data.length} verified real photos`);
  }

  console.log(`\nSummary: fetched ${found} new verified photos. Still without Wikimedia Commons photo: ${stillMissing.length}`);
  if (stillMissing.length > 0) {
    console.log(stillMissing.map((s) => `  - ${s}`).join("\n"));
  }
}

main();
