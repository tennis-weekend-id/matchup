# MatchUp by Tennis Weekend

A mobile-first Progressive Web App (PWA) for organizing racket sports meets — supporting **Table Tennis**, **Tennis**, and **Padel** — with player directory & guest linking, smart match generation, real-time score tracking, meet chat, and win-rate leaderboards.

## Key Features

- **Multi-Sport Meets & Venues:** Table Tennis, Tennis, and Padel with sport badges, filter tabs, curated Medan court dropdowns (plus custom venue entry) for Tennis & Padel, and sport-specific scoring presets (Table Tennis Single Game / Best of 3 / Best of 5 to 11; Tennis Game to 4 with 1x deuce, Total 5 Games with 1x deuce, and Game to 6 ATP/WTA with tiebreak at 6-6 & unlimited deuce; Padel Americano/Mexicano point totals, 1 Set to 6, and Best of 3 Sets FIP with Golden Point / Tiebreak).
- **Strict Whole-Hour Scheduling:** Create and edit meets with 24-hour whole-hour start times (`00:00`–`23:00`) and `1h`–`4h` durations, plus a dedicated **History** view for past meets.
- **Roster, Waitlist & Player Directory:** One-tap join/leave, host additions of registered users or persistent walk-in guests, guest-to-account linking (combining past and future stats), participant flags (`PAID`, `Confirmed`, `Late`, `Balls`, or custom flags), live capacity indicators (2–32 players), and automatic FIFO waitlist promotion.
- **Matchmaking & Court Scheduler:** Singles (`1v1`) and Doubles (`2v2`) supporting Manual assignment, Rotating-Partner Round Robin, and Fixed-Partner Round Robin with fair sit-out balancing, multi-court caps (up to 6 courts for Tennis/Padel), and busy-player / occupied-court conflict awareness.
- **Live Score Tracking & Leaderboards:** Real-time Firestore sync, host score unlock/edit, and Meet + Overall Leaderboards ranked by Win Rate %, Total Wins, and Point/Game Differential (`+/-`).
- **Meet Chat & Photo Sharing:** Real-time per-meet chat with unread counters and client-side compressed photo uploads (Standard / Full HD WebP or JPEG).
- **Add to Calendar:** One-tap export from Meet Detail, Home, and post-join toasts to Apple / Device Calendar (`.ics` with built-in 1-hour `VALARM` reminders & iOS PWA share sheet support), Google Calendar, and Outlook Calendar.
- **PWA Push Notifications (Optional Free Cloudflare Worker):** True background Web Push alerts for iOS 16.4+ Home Screen PWAs and Android Chrome (24h/1h meet reminders, chat messages, waitlist promotions & schedule edits, match updates, and new club meets) with per-category toggles in Profile while keeping Firebase on the Spark free plan.
- **PWA + GitHub Pages Ready:** Installable on iOS Safari and Android Chrome with custom Workbox + Push Service Worker (`src/sw.ts`) and automated deployment via GitHub Actions.

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 6, Tailwind CSS v4, Lucide Icons, React Router v7 (`HashRouter`)
- **Backend:** Firebase Authentication (Email/Password with verification, Google, Apple, and Anonymous/Guest), Cloud Firestore (with persistent multi-tab local cache), and optional Firebase Analytics
- **PWA:** `vite-plugin-pwa` v2 (Workbox service worker + relative-path `manifest.webmanifest`)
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

3. **Configure Firebase environment variables**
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
   # Optional (for background PWA push notifications — see workers/push-worker/README.md):
   VITE_PUSH_WORKER_URL=https://matchup-push.your-subdomain.workers.dev
   VITE_VAPID_PUBLIC_KEY=...
   ```
   In Firebase Console, configure:
   - **Authentication:** Enable Email/Password, Google, Apple (if used), and Anonymous sign-in providers.
   - **Cloud Firestore:** Deploy the security rules in `firestore.rules` and composite indexes in `firestore.indexes.json`.

4. **Run locally**
   ```bash
   npm run dev
   ```

5. **Run tests & production build**
   ```bash
   npm test
   npm run build
   ```

6. **Bump app version before a release build**
   `package.json` is the single source of truth for the app version (injected at build time via `vite.config.ts` and displayed in the app UI). To increment the patch version by 1 (e.g. `1.0.0` → `1.0.1`):
   ```bash
   npm run version:bump
   ```

## GitHub Pages Deployment

1. In your GitHub repository **Settings → Pages**, set **Source** to **GitHub Actions**.
2. Add the required `VITE_FIREBASE_*` keys (and optional `VITE_FIREBASE_MEASUREMENT_ID`) under **Settings → Secrets and variables → Actions**.
3. Push to `main` (or run manually via `workflow_dispatch`) to trigger `.github/workflows/deploy.yml`.
