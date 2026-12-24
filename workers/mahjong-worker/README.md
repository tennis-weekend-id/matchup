# MatchUp Virtual Mahjong Worker (Cloudflare Durable Objects)

Authoritative WebSocket game server for MatchUp Virtual Mahjong rooms, designed to run on the **Cloudflare Workers Free Plan** using **SQLite-backed Durable Objects** and the **WebSocket Hibernation API** (0 idle duration billing).

## Architecture

- Imports the shared pure TypeScript Mahjong rules & game engine directly from `../../src/lib/mahjong/virtual` so SG (Tai), HK (Fan), and Chinese Official MCR (Pts) rules stay 100% identical between server and frontend.
- Authenticates every room creation and WebSocket connection with Firebase ID tokens (`RS256` JWKS verification).
- Keeps the shuffled wall and concealed hands strictly server-side, sending per-client sanitized state projections over WebSockets.

## Local Development

```bash
cd workers/mahjong-worker
npm install
npm run dev
```

Then set in MatchUp's root `.env.local`:

```env
VITE_MAHJONG_WS_URL=http://localhost:8787
```

## Deploy (Cloudflare Workers Free Plan)

```bash
cd workers/mahjong-worker
npx wrangler login
npm run deploy
```

After deploying, copy the deployed Worker URL (e.g. `https://matchup-mahjong.<your-subdomain>.workers.dev`) into:
1. `.env.local` as `VITE_MAHJONG_WS_URL`
2. GitHub Repository Secrets as `VITE_MAHJONG_WS_URL` (used by `.github/workflows/deploy.yml`).
