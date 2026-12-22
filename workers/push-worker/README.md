# MatchUp Push Worker (Cloudflare Workers + D1 + Web Push VAPID)

Lightweight, free-tier serverless backend that delivers background PWA Web Push notifications (iOS 16.4+ Home Screen PWA, Android Chrome, and Desktop) while keeping Firebase on the **Spark (free)** plan.

## What It Does
- Verifies **Firebase Auth ID Tokens** cryptographically against Google's public JWKS (no Firebase Admin SDK or service account secret required).
- Stores browser push subscriptions, per-category notification preferences, and upcoming meet reminder schedules in **Cloudflare D1** (free SQLite).
- Encrypts and delivers standard **RFC 8291 (`aes128gcm`) + RFC 8292 (VAPID)** Web Push messages using native Web Crypto API (compatible with Apple APNs, Google FCM, Mozilla, and Edge).
- Runs a **15-minute Cron Trigger** to dispatch **24-hour** and **1-hour** reminders before upcoming meets.

---

## One-Time Setup (Free Tier — No Credit Card Required)

### 1. Create a Cloudflare Account & Subdomain
1. Sign up at [dash.cloudflare.com](https://dash.cloudflare.com/).
2. Open **Workers & Pages** and pick your free `*.workers.dev` subdomain.

### 2. Install & Log In with Wrangler
```bash
cd workers/push-worker
npm install
npx wrangler login
```

### 3. Create the D1 Database & Apply Schema
```bash
npx wrangler d1 create matchup-push
```
Copy the printed `database_id` into `wrangler.toml`, and also update:
- `FIREBASE_PROJECT_ID` (your public Firebase project ID)
- `ALLOWED_ORIGINS` (e.g. `https://tennis-weekend-id.github.io,http://localhost:5173`)

Then initialize the tables:
```bash
npx wrangler d1 execute matchup-push --remote --file=./schema.sql
```

### 4. Generate VAPID Keys & Upload Secrets
```bash
npm run generate:vapid
```
Upload the 3 secrets to Cloudflare:
```bash
npx wrangler secret put VAPID_PUBLIC_KEY
npx wrangler secret put VAPID_PRIVATE_KEY
npx wrangler secret put VAPID_SUBJECT
```
*(For `VAPID_SUBJECT`, use `mailto:your-email@example.com` or your site `https://...` URL.)*

### 5. Deploy the Worker
```bash
npx wrangler deploy
```
Note the deployed URL, e.g. `https://matchup-push.<your-subdomain>.workers.dev`.

### 6. Connect the MatchUp Frontend
Add these two values to `.env` (for local dev) and **GitHub Repo → Settings → Secrets and variables → Actions** (for GitHub Pages deploys):
```env
VITE_PUSH_WORKER_URL=https://matchup-push.<your-subdomain>.workers.dev
VITE_VAPID_PUBLIC_KEY=<your generated VAPID_PUBLIC_KEY>
```
Push to `main` (or trigger the GitHub Pages workflow) to publish the updated PWA.
