# Techsiege 2026 — PS3: Evidence-based public-infrastructure maintenance

Mangalore / Dakshina Kannada maintenance command center. Next.js App Router + TypeScript + Tailwind + shadcn/ui + Lucide + Leaflet.
Team workflow and setup for people: `CONTRIBUTING.md`.

## Rules

1. Build vertical slices cleanly. Verify every slice with `npm run build` and Playwright screenshots of `/` (1920x1080) and `/field` (390px wide).
2. Never add AI co-author lines, assistant/model mentions, or watermarks in git commits, code comments, or UI.
3. Keep all external APIs and map tiles resilient, with instant local deterministic fallbacks, so everything works offline on stage.
4. Remote is the private repo `an5ha6/dedsec-techsiege-2026` (`origin`). Run `git push` only when explicitly asked; never force-push or rewrite pushed history.
5. Team workflow: never commit straight to `main`. Work on a branch (`feature/<short-name>` or `fix/<short-name>`), push that branch, open a pull request into `main`. Never merge your own PR without a teammate's review.
6. Before every commit run `npm run check`, `npm run lint` and `npm run build`; all three must pass. Commits use the author's own git identity.
7. UI changes: check `/` at 1920x1080 (no page scroll, and the Decision Packet action buttons visible without scrolling the drawer) and `/field` at 390px wide. Put screenshots in the PR description; `screenshots/` is git-ignored.

## Layout

- `src/lib/domain.ts` — asset/report types, Mangalore localities, deterministic seed data.
- `src/lib/triage.ts` — explainable priority engine (condition, usage, cascade risk, citizen evidence), cost/ETA/effort, queue sort, clustering, 500-alert generator.
- `src/lib/triage.ts` also owns intake hygiene (quota, trust, confidence, proximity duplicates), the 72 h SLA + auto-escalation, policy lenses and `applyPatch` (shared by server and optimistic client updates).
- `src/lib/store.ts` — in-memory server store + SSE pub/sub, reporter registry, SLA sweep every 30 s (single process; resets on restart).
- `src/app/api/stream` — SSE feed. `src/app/api/reports` — POST evidence (429 quota, 409 self-repeat, 200 corroboration merge) / PATCH status, flag, escalate. `src/app/api/reporter` — trust + quota.
- `src/app/page.tsx` — command center HUD. `src/app/field/page.tsx` — mobile citizen/crew route.
- `src/app/citizen` — public citizen portal (`src/components/citizen/`). `src/lib/citizen-sync.ts` maps its reports to `POST /api/reports` and back; `src/lib/device.ts` holds the shared device ID and photo downscale.
- `src/app/api/commander` — POST `{ command }` → filtered queue. `src/app/api/simulate` — POST `{ action: "SEED" | "STRESS_500" | "RESET" }`.
- `src/app/api/forecast` — GET 48 h Mangaluru rainfall (Open-Meteo, cached 30 min, offline fallback). `src/lib/forecast.ts` — parsing, monsoon drill and the drain boost.
- `src/app/api/rti` — POST a citizen RTI request (recorded in the ledger as `RTI received`, 3 per device per day).
- `src/app/api/ledger` — GET/POST the command action ledger (store-recorded, streamed over SSE). `src/lib/analytics.ts` and `src/lib/compliance.ts` — analytics aggregates, exports, RTI packets (sample RTI requests and subscribers are illustrative).

## Design

Obsidian `#07080A` base, 1px subtle borders, monospace telemetry with `tabular-nums`, amber `#F59E0B` and crimson `#EF4444` severity accents. No generic SaaS cards, no 3D perspective. `/` must fit 1920x1080 with zero page scroll.

## Commands

- `npm run dev` — dev server (binds 0.0.0.0 so phones on LAN can open `/field`).
- `npm run build` — must pass before commit.
- `npm run check` — triage engine and dispatch feasibility self-checks.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
