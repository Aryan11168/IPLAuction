# Auction Arena — Real-Time Multiplayer Cricket Auction Simulator

A production-quality, real-time 10-franchise IPL & Legends cricket auction game built with **Next.js 15 (App Router)**, **TypeScript**, **Tailwind CSS**, **Framer Motion**, **Zustand**, **Recharts**, **QR Code joining**, **Vitest**, and **Supabase PostgreSQL** (with an out-of-the-box **Local Realtime Engine** fallback using persisted JSON + Server-Sent Events).

---

## ✨ Key Features

- **2 Complete Game Modes**
  - **Mode A: Legends Auction** — `src/data/legends.json` with **200 unique legendary cricketers** across 14 countries and all roles (Batters, Wicketkeepers, All-Rounders, Fast Bowlers, Spinners). Pre-T20 players carry clearly labelled `estimated_rating` values.
  - **Mode B: Current IPL 2027 Auction** — `src/data/ipl-2027.json` grounded in the November 18, 2026 retention/trade window and December 16, 2026 Goa mini-auction (193 players across all 10 franchises + notable unsold players). Historical `officialAuctionPrice` values are strictly separated from fantasy game `basePrice`.
- **100% Customizable Auction Rules Engine (`/configure`)**
  - Starting presets: *Legends Auction*, *Official IPL 2027 Rules*, *Mini Auction*, *Budget Challenge*, *Unlimited Overseas*, and *Custom Friends Auction* — plus save your own named presets.
  - Configure Budget (incl. custom per-team purses & mandatory reserves), Squad Size (11 / 15 / 18–25 / custom), Overseas Limits (incl. disable entirely + IPL 2027 overseas fee-cap rule), Base Prices, Bidding Increments (Official IPL tiered or custom buttons), Player Pool exclusions & custom player entries, Presentation Order, AI Difficulty, Audio & Host Controls.
  - Full real-time validation with actionable fix suggestions. Rules lock on start and sync across every connected device.
- **Real-Time Multiplayer & QR Joining**
  - Unique 6-character room code + prominent QR code pointing directly to `/room/[CODE]/play`.
  - Server-authoritative bidding with atomic serialization (eliminates race conditions, duplicate sales, double deductions, and late post-deadline bids).
  - Spectator mode, shared team control, host kick/reassign/replace-with-AI, pause/resume, undo with audit log, save & resume, and reconnection recovery.
- **Broadcast Main Screen (`/room/[CODE]/auction`)**
  - Dark obsidian navy & championship gold stadium aesthetic optimized for laptops, TVs, and projectors.
  - 10-franchise live sidebar, player reveal animations, live countdown, gavel & confetti SOLD/UNSOLD overlays, procedural Web Audio SFX + optional voice announcements, live bid feed, stats strip, search modal, and squad inspector.
- **Smartphone Controller (`/room/[CODE]/play`)**
  - Large touch-friendly `OPEN BIDDING` / `PASS` and increment buttons with exact next-bid preview, haptic feedback, private team watchlist, live squad dashboard, rules tab, and reconnect button.
- **Strategic AI Managers**
  - 4 personalities (*Balanced*, *Aggressive*, *Economical*, *Analytics*) × 3 difficulties (*Easy*, *Medium*, *Hard*) that evaluate configured rules, remaining purse, squad role deficits, overseas quotas, and pool scarcity.
- **Post-Auction 100-Point Team Rankings (`/room/[CODE]/rankings`)**
  - Transparent 14-department evaluation engine that automatically adapts to configured rules (no overseas penalty when disabled, purse-scaled value awards, custom squad depth).
  - Recharts bar & radar comparisons, optimal Playing XI (respecting configured XI overseas cap), backups, awards, CSV/JSON exports, and shareable summary.
- **Player Database & Admin Import (`/data`)**
  - Search/filter both datasets, inspect sources & image attributions, export JSON, and import future seasons (e.g. **IPL 2028**).

---

## 🚀 Local Quick Start (Zero External Keys Required)

```bash
cd auction-arena
npm install
npm run dev
```

Open **http://localhost:3000** — **Local Realtime Engine** mode works immediately out of the box (persisted under `.data/auction-arena-store.json` + live Server-Sent Events across tabs and phones on your local Wi-Fi network!).

To test multiplayer from phones on the same Wi-Fi, run Next.js bound to `0.0.0.0` and open `http://<YOUR_LAN_IP>:3000` on the host laptop so the generated QR code points to your LAN address:

```bash
npx next dev -H 0.0.0.0 -p 3000
```

---

## ☁️ Production Setup: Supabase + Vercel

1. **Create a Supabase Project** and run both migrations in the SQL Editor (in order):
   - `supabase/migrations/001_init.sql` (full PostgreSQL schema, integer-rupee columns, unique `(room_id, player_id)` purchase constraint, RLS policies, private watchlists, Realtime publications)
   - `supabase/migrations/002_auction_rpcs.sql` (`place_bid_atomic` and `finalize_lot_atomic` with `SELECT ... FOR UPDATE` row locking)
2. Copy `.env.example` to `.env.local` and configure:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
   SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
   ```
   *(Never expose `SUPABASE_SERVICE_ROLE_KEY` to client-side code.)*
3. **Deploy Frontend to Vercel**: Import this repository in Vercel, add the environment variables above, and deploy.

---

## 🧪 Testing & Verification

```bash
# Run Vitest unit & server-engine tests
npm test

# Type-check & production build
npx tsc --noEmit && npm run build
```

---

## 📋 Updating for IPL 2028 & Future Seasons

1. Replace or import a new player dataset JSON via `/data` (or update `src/data/ipl-2027.json` and add a new mode entry in `src/lib/data/players.ts`).
2. Keep `officialAuctionPrice` separate from fantasy `basePrice` and store all monetary values as **integer Indian Rupees** (`1 Cr = 10000000`, `1 L = 100000`).
3. Preserve `dataSource`, `imageAttribution`, `imageLicence`, and `lastUpdated` for transparency.

---

## ⚠️ Data & Brand Disclaimer

- Auction Arena uses an **original visual identity** and original franchise monogram crests — it does not reproduce official IPL broadcast graphics or copyrighted logos.
- Default player portraits are original stylized SVG silhouettes to avoid unauthorized image usage. Verified licensed/Wikimedia Commons image URLs may be supplied via JSON import with attribution fields preserved.
- Pre-T20 legend ratings and IPL 2027 game ratings are clearly labelled analytical estimates and are never presented as official career statistics.
