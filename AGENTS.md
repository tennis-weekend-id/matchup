# AI Agent Instructions — MatchUp

## Versioning & Build Rule (Required)

**On every build, always increment the patch (last) version number by 1** (e.g. `1.0.0` → `1.0.1` → `1.0.2` — increment the third segment, not the middle segment).

- **Single source of truth:** `package.json` (`"version"`), kept in sync with `package-lock.json` and injected into the app at build time via `vite.config.ts` (`__APP_VERSION__`) and `src/lib/version.ts` (`APP_VERSION`, `formatAppVersion`).
- **Before running a production build (`npm run build`):**
  1. Increment the version by `0.0.1` (`1.0.0` → `1.0.1`):
     ```bash
     npm run version:bump
     ```
     (Runs `npm version patch --no-git-tag-version`, updating both `package.json` and `package-lock.json` without creating a git tag or commit.)
  2. Run verification and build:
     ```bash
     npm run typecheck
     npm test
     npm run build
     ```
  3. Include the updated `package.json` and `package-lock.json` in your changes/commit.
- **Keep `npm run build` pure:** Do not add auto-bumping into `prebuild` or `build` scripts, because `.github/workflows/deploy.yml` runs `npm run build` in CI against the committed version.

## Common Commands

- `npm run dev` — Start local Vite dev server
- `npm run typecheck` — Run TypeScript type checking (`tsc --noEmit -p tsconfig.app.json`)
- `npm test` — Run Vitest unit tests (`vitest run`)
- `npm run version:bump` — Increment patch version by 1 (`1.0.0` → `1.0.1`) in `package.json` and `package-lock.json`
- `npm run build` — Typecheck (`tsc -b`) and build production bundle (`vite build`)
