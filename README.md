# MatchUp by Tennis Weekend

A mobile-first Progressive Web App (PWA) for organizing club meets and live games — supporting **Table Tennis**, **Tennis**, **Padel**, and **Mahjong** (both physical multi-table scoring and live browser-based **Virtual Mahjong** with AI bots) — complete with player directories & guest linking, smart match generation, CourtSight pro match analytics, real-time chat, push notifications, and win-rate/points leaderboards.

## Key Features

### Multi-Sport Meets & Racket Matchmaking
- **Supported Sports & Scoring Presets:**
  - **Table Tennis:** Single Game, Best of 3, and Best of 5 to 11.
  - **Tennis:** Game to 4 (1× deuce), Total 5 Games (1× deuce), and Game to 6 ATP/WTA (tiebreak at 6–6 & unlimited deuce).
  - **Padel:** Americano / Mexicano point totals, 1 Set to 6, and Best of 3 Sets (FIP) with Golden Point / Tiebreak options.
  - **Mahjong:** Singapore (Tai), Hong Kong (Fan — Full-Shooter & Half-Shooter), and China Official (MCR 8-Pt).
- **Curated Venues & Strict Whole-Hour Scheduling:** Medan court dropdowns (plus custom venue entry) for Tennis & Padel, 24-hour whole-hour start times (`00:00`–`23:00`) with `1h`–`4h` durations, multi-court booking windows, search & date filtering, and a dedicated **History** archive.
- **Roster, Waitlist & Player Directory:** One-tap join/leave, host additions of registered users or persistent walk-in guests, guest-to-account linking (merging past and future stats), participant flags (`PAID`, `Confirmed`, `Late`, `Balls`, or custom flags), live capacity controls (2–32 players), and automatic FIFO waitlist promotion.
- **Matchmaking & Court Scheduler:** Singles (`1v1`) and Doubles (`2v2`) supporting Manual assignment, Rotating-Partner Round Robin, and Fixed-Partner Round Robin with fair sit-out balancing, multi-court caps, and busy-player / occupied-court conflict detection.

### Mahjong Scoring (Physical Meets)
- **Multi-Table Meets:** Run multiple independent 4-player Mahjong tables inside a single Meet with per-table and combined Meet standings.
- **Full Rulebook Automation:** Automatic Table Wind & Dealer rotation (including dealer streaks / 连庄), tile-by-tile hand detector & score evaluator, Chicken Hand / Min Tai & Max Cap rules, Bao (pay-all) detection, instant payouts (Kong, Flower/Season sets, Animals), mid-game player substitution/replacement, win editing, and event voiding.
- **AI Winning Tile Scanner (Gemini via Firebase AI Logic — Spark Free Plan):** Capture or upload a photo of the winning tiles directly from the table action bar or Record Win modal. Gemini transcribes tiles, exposed melds, flowers/seasons, and SG animals into structured JSON, and MatchUp's deterministic SG/HK/MCR solver decomposes and scores the optimal hand — photos stay strictly in memory (0 Firestore storage).

### Virtual Mahjong (Live Online + Solo Practice vs Bots)
- **Real-Time 4-Player Online Tables:** Powered by an optional Cloudflare Durable Objects WebSocket server (`workers/mahjong-worker`) sharing the exact same SG / HK / MCR rules engine as the frontend, with 6-letter room codes, host lobby cancellation, unlimited spectators (Public Table or Open Hands mode), turn/claim timers, quick emotes, ephemeral live WebSocket room chat (0 Firestore usage, cleared when the room closes), and automatic Leaderboard / Meet sync for 4-human sessions.
- **Solo Practice vs Bots & Online Bot Seats:**
  - **1-Click Solo Practice (`/mahjong/practice`):** Play 1 vs 3 AI bots directly in the browser with **zero server/worker setup required**, adjustable bot speed (`Slow / 1× / 2×`), and an optional **Peek** toggle to inspect bot hands while testing.
  - **Online Lobby Bots:** Hosts can add individual bots (`+Bot`) or click **Fill with Bots** in any lobby. Any table containing bots runs in **Unranked Practice Mode** and never pollutes the ranked Leaderboard.
- **Responsive Mobile & Desktop Table UI:**
  - **Desktop / Tablet / Laptop:** Classic 4-sided compass layout (`Across / Left / Center Compass + Ponds / Right / Bottom`) fitting cleanly in a single viewport with keyboard shortcuts (`Enter` to discard, `Esc` to clear).
  - **Mobile:** Compact 3-opponent top strip, large latest-discard spotlight, directional 2×2 discard ponds, and thumb-friendly hand rail.
- **High-Visibility Tiles, Strategy Aids & Polish:**
  - Crisp SVG tiles with persisted English index labels (`1W`, `7D`, `8B`, `E`) across hand tiles, discards, and melds.
  - **Matching-Tile Radar:** Hovering or tapping any tile highlights all visible copies across all 4 discard pools and exposed melds with a live remaining unseen count.
  - **Large Latest-Discard Spotlight & Claim Preview:** Prominent preview of the active discard inside both the center hub and the `Hu / Kong / Pong / Chow / Pass` action bar.
  - **Post-Discard Tenpai Preview & Live Tile Counter:** Preview waiting tiles + unseen counts before discarding, plus a 1-tap full 34-tile remaining counter modal.
  - **Animations & Web Audio:** Smooth draw/discard animations, dramatic `碰 / 吃 / 杠 / 胡 / 自摸 / 抢杠 / 花` callout stamps, and synthesized tile/call/win sound effects.

### Pro Analytics, Leaderboards & Exports
- **CourtSight Pro Match Analytics:** Import CourtSight JSON match telemetry into Tennis/Padel matches for serve speed/placement, stroke breakdowns, rally distributions, tactical bounce zones, movement stats, court coverage heatmaps, and aggregated player Pro Stats.
- **Leaderboards & Player Profiles:** Sport-filtered Leaderboards (including a dedicated Mahjong Leaderboard) with podium view, sortable Win Rate %, Wins, Differential (`+/-`), recent form badges, win streaks, and detailed Player Stats modals.
- **Meet Chat, Calendar & Sharing:** Real-time per-meet chat with unread counters and compressed photo sharing, WhatsApp & PDF summaries, and one-tap **Add to Calendar** export (`.ics` with 1-hour `VALARM` reminders, Google Calendar, and Outlook).
- **Theme & PWA Push Notifications:** Light/Dark mode support, installable PWA with custom Workbox Service Worker (`src/sw.ts`), and optional background Web Push alerts via Cloudflare Workers (`workers/push-worker`) for iOS 16.4+ and Android Chrome while keeping Firebase on the Spark free plan.

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 6, Tailwind CSS v4, Lucide Icons, React Router v7 (`HashRouter`)
- **Backend:** Firebase Authentication (Email/Password with verification, Google, Apple, Anonymous/Guest) & Cloud Firestore (persistent multi-tab local cache)
- **Optional Cloudflare Workers (Free Plan):**
  - `workers/push-worker` — Web Push notifications + scheduled meet reminders
  - `workers/mahjong-worker` — SQLite Durable Objects + WebSocket Hibernation API for live Virtual Mahjong multiplayer
- **PWA:** `vite-plugin-pwa` v2 (`injectManifest` custom service worker + `manifest.webmanifest`)
- **Testing:** Vitest 5
- **Deployment:** GitHub Pages (`.github/workflows/deploy.yml`)

## Local Setup

### Prerequisites
- **Node.js `24+`** and npm
- **Git `2.42+`** (this repository uses Git **SHA-256** object format: `extensions.objectformat = sha256`)

### Steps

1. **Clone the repository**
   ```bash
   git clone https://github.com/tennis-weekend-id/matchup.git
   cd matchup
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Configure environment variables**
   Copy `.env.example` to `.env` and fill in your Firebase web app credentials:
   ```env
   VITE_FIREBASE_API_KEY=...
   VITE_FIREBASE_AUTH_DOMAIN=...
   VITE_FIREBASE_PROJECT_ID=...
   VITE_FIREBASE_STORAGE_BUCKET=...
   VITE_FIREBASE_MESSAGING_SENDER_ID=...
   VITE_FIREBASE_APP_ID=...
   # Optional:
   VITE_FIREBASE_MEASUREMENT_ID=G-XXXXXXXXXX
   # Optional: Cloudflare Push Worker (see workers/push-worker/README.md)
   VITE_PUSH_WORKER_URL=https://matchup-push.your-subdomain.workers.dev
   VITE_VAPID_PUBLIC_KEY=...
   # Optional: Cloudflare Virtual Mahjong Worker (see workers/mahjong-worker/README.md)
   # Note: Solo vs Bots Practice Mode works without this!
   VITE_MAHJONG_WS_URL=https://matchup-mahjong.your-subdomain.workers.dev
   ```
   In Firebase Console, configure:
   - **Authentication:** Enable Email/Password, Google, Apple (if used), and Anonymous sign-in providers.
   - **Cloud Firestore:** Deploy the security rules in `firestore.rules` and composite indexes in `firestore.indexes.json`.
   - **AI Logic (Optional, for Mahjong Tile Camera Scanner on Spark Free Plan):** Go to **AI Services → AI Logic → Get started**, select **Gemini Developer API** (keep the project on the no-cost **Spark** plan — no billing account required), and complete the guided setup. Optionally set `VITE_GEMINI_MODEL` (defaults to `gemini-2.5-flash`) or `VITE_FIREBASE_RECAPTCHA_SITE_KEY` (Firebase App Check) in `.env`.

4. **Run locally**
   ```bash
   npm run dev
   ```

5. **Run verification & production build**
   ```bash
   npm run typecheck
   npm test
   npm run build
   ```

6. **Bump app version before a release build**
   `package.json` is the single source of truth for the app version (kept in sync with `package-lock.json` and injected at build time via `vite.config.ts`). Increment the patch version by 1 (`1.0.23` → `1.0.24`) before running `npm run build`:
   ```bash
   npm run version:bump
   ```

## GitHub Pages Deployment

1. In your GitHub repository **Settings → Pages**, set **Source** to **GitHub Actions**.
2. Add the required `VITE_FIREBASE_*` keys (and optional `VITE_FIREBASE_MEASUREMENT_ID`, `VITE_PUSH_WORKER_URL`, `VITE_VAPID_PUBLIC_KEY`, `VITE_MAHJONG_WS_URL`) under **Settings → Secrets and variables → Actions**.
3. Push to `main` (or trigger manually via `workflow_dispatch`) to run `.github/workflows/deploy.yml`.
