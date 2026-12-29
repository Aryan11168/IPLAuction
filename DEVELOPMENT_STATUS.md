# Auction Arena — Development Status

**Last Updated:** 2026-12-29
**Deployment Verdict:** `READY WITH WARNINGS` (**NOT DEPLOYED** — awaiting explicit approval)
**Local Server:** `http://127.0.0.1:3000`

## Completed & Verified Features
- **Complete Historical IPL Squad Pools (2022–2025):**
  - Normalized architecture (`src/lib/data/historical-schema.ts`, `src/data/historical-seasons-data.json`, `src/data/historical-ipl.ts`, `src/lib/data/players.ts`)
  - **`443` unique canonical players**, `0` duplicate identities, `0` placeholder rows (`N/a` cleaned)
  - Complete 10-franchise squads: **2022** (`248` squad / `249` total), **2023** (`265` squad), **2024** (`263` squad / `264` total), **2025** (`253` squad / `254` total)
  - Strictly separates `basePrice`, `auctionPurchasePrice`, `retainedSalary`, and `replacementPrice`
  - Mode A (`draft`: Complete Squad Pool) vs Mode B (`recreate`: Auction-Eligible Only)
  - `/historical` upgraded with Complete Squads Pool, Trades & Replacements tab, and Verification Reports tab
  - `/configure` Player Pool tab upgraded with Mode A/B toggle, Team/Role/IND-OS/Acquisition filters, Select/Deselect Filtered
- **Final Analysis / Team Rankings Engine Audit (`/room/[code]/rankings`):**
  - Fixed 7 bugs: `dataCutoffYear` enforcement, empty-squad `0/100`, missing-role `0` (no fake floors), 1-player superstar fill penalty, `budgetEfficiency` double-counting removal, `NaN`/negative weight sanitization, deterministic tie-breaking (`1, 1, 3`), and Test-era realism for modern T20 specialists
  - Added Projected Auction Winner hero, 8 Category-Wise Winners, Recommended Batting Order, Bowling Combination, Suggested Impact Player, and Questionable Purchases
  - Verified with `tests/rankings-audit.test.ts` (8 tests) + live HTTP E2E + browser QA (`0` console errors)
- **Previously Completed Core Systems:** Legends (`200`), IPL 2027 (`193`), Flexible 2–10 Human/AI/Open team assignment, Modular AI Auction Director (`src/lib/ai/`), Strict Auctioneer separation & RBAC, Pause/Resume/Reconnection, Chat & WebRTC Voice Moderation, 3D Auction Hall with pure WebGL `BidBadgeSprite` & 4-tier instanced crowd, 22-profile Voice Studio with rapid-bidding Latest-Bid-Wins & dynamic speech pacing, 4 HTTP security headers.

## Test Results
- `npx tsc --noEmit`: **0 errors**
- `npx vitest run`: **13/13 files, 80/80 tests passed**
- `npm run build`: **0 errors, 0 ESLint warnings, 28 routes**
- Live Browser QA (`/historical`, `/configure`, `/room/XWU23V/rankings`): **0 JS console errors, 0 horizontal overflow**

## Known Warnings / Not Tested Locally
- `npm audit --omit=dev`: `0` critical, `1` high / `1` moderate (`postcss <=8.5.22` bundled in `next@15.5.31`; requires breaking `next@16` upgrade).
- `playedMatch` and unverified `battingStyle`/`bowlingStyle` remain honestly marked `null`/`"Unverified"`.
- Cloud Supabase, ElevenLabs/Google/Azure TTS keys, LiveKit SFU, Playwright, hardware mic/speaker loopback, and rigged Mixamo `.glb` models are not configured/available locally.
- Mobile header `390px` on `/room/[code]/rankings`: `Results CSV` collapses to icon only (`hidden sm:inline`), no overflow.
