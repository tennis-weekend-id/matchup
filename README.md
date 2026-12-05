# MatchUp

A mobile-first Progressive Web App (PWA) inspired by Reclub for organizing racket sports meets — supporting **Table Tennis**, **Tennis**, and **Padel** — with player roster management, automated/manual match generation, real-time score tracking, and a win-rate leaderboard.

## Key Features

- **Multi-Sport Meets:** Table Tennis, Tennis, and Padel with sport badges, filter tabs, and sport-specific scoring presets (Best of 3/5 to 11, Standard ATP 1 Set to 6, Amateur Club 1 Set to 4 with 1x deuce then Golden Point, Best of 3 Sets ATP/WTA, Padel Golden Point / Americano point totals).
- **Strict Whole-Hour Scheduling:** Create meets with 24-hour whole-hour start times (`00:00`–`23:00`, no minutes) and `1h`–`4h` durations.
- **Roster & Waitlist:** One-tap join/leave, host walk-in Guest additions, live capacity indicators, and automatic FIFO waitlist promotion.
- **Match Generator Engine:** Singles (`1v1`) and Doubles (`2v2`) supporting Manual assignment, Rotating-Partner Round Robin with fair sit-out balancing, and Fixed-Partner Round Robin.
- **Live Score Tracking & Leaderboards:** Real-time Firestore sync, host score unlock/edit, and Meet + Overall Leaderboards ranked by Win Rate %, Total Wins, and Point/Game Differential (`+/-`).
- **PWA + GitHub Pages Ready:** Installable on iOS Safari and Android Chrome with offline asset caching via `vite-plugin-pwa` and automated deployment via GitHub Actions.

## Tech Stack

- **Frontend:** React, TypeScript, Vite, Tailwind CSS, Lucide Icons, React Router (`HashRouter`)
- **Backend:** Firebase Authentication (Email/Password + Anonymous/Guest) & Cloud Firestore
- **PWA:** `vite-plugin-pwa` (Workbox service worker + relative-path `manifest.webmanifest`)
- **Deployment:** GitHub Pages (`.github/workflows/deploy.yml`)

## Local Setup

1. **Clone the repository**
   > **Note:** This repository uses Git **SHA-256** object format (`extensions.objectformat = sha256`). Ensure you use Git `2.42+` (or a SHA-256 compatible Git client).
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
   ```
   In Firebase Console, enable:
   - **Authentication:** Email/Password and Anonymous sign-in providers.
   - **Cloud Firestore:** Deploy the rules in `firestore.rules`.

4. **Run locally**
   ```bash
   npm run dev
   ```

5. **Run tests & production build**
   ```bash
   npm test
   npm run build
   ```

## GitHub Pages Deployment

1. In your GitHub repository **Settings → Pages**, set **Source** to **GitHub Actions**.
2. Add the six `VITE_FIREBASE_*` keys under **Settings → Secrets and variables → Actions**.
3. Push to `main` to trigger `.github/workflows/deploy.yml`.
