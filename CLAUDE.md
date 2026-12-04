# Techsiege 2026 — PS3: Evidence-based public-infrastructure maintenance

Mangalore / Dakshina Kannada maintenance command center. Next.js App Router + TypeScript + Tailwind + shadcn/ui + Lucide + Leaflet.

## Rules

1. Build vertical slices cleanly. Verify every slice with `npm run build` and Playwright screenshots of `/` (1920x1080) and `/field` (390px wide).
2. Never add AI co-author lines, assistant/model mentions, or watermarks in git commits, code comments, or UI.
3. Keep all external APIs and map tiles resilient, with instant local deterministic fallbacks, so everything works offline on stage.
4. Remote is the private repo `an5ha6/dedsec-techsiege-2026` (`origin`). Run `git push` only when explicitly asked; never force-push or rewrite pushed history.

## Layout

- `src/lib/domain.ts` — asset/report types, Mangalore localities, deterministic seed data.
- `src/lib/triage.ts` — explainable priority engine (condition, usage, cascade risk, citizen evidence), cost/ETA/effort, queue sort, clustering, 500-alert generator.
- `src/lib/triage.ts` also owns intake hygiene (quota, trust, confidence, proximity duplicates), the 72 h SLA + auto-escalation, policy lenses and `applyPatch` (shared by server and optimistic client updates).
- `src/lib/store.ts` — in-memory server store + SSE pub/sub, reporter registry, SLA sweep every 30 s (single process; resets on restart).
- `src/app/api/stream` — SSE feed. `src/app/api/reports` — POST evidence (429 quota, 409 self-repeat, 200 corroboration merge) / PATCH status, flag, escalate. `src/app/api/reporter` — trust + quota.
- `src/app/page.tsx` — command center HUD. `src/app/field/page.tsx` — mobile citizen/crew route.

## Design

Obsidian `#07080A` base, 1px subtle borders, monospace telemetry with `tabular-nums`, amber `#F59E0B` and crimson `#EF4444` severity accents. No generic SaaS cards, no 3D perspective. `/` must fit 1920x1080 with zero page scroll.

## Commands

- `npm run dev` — dev server (binds 0.0.0.0 so phones on LAN can open `/field`).
- `npm run build` — must pass before commit.
- `npm run check` — triage engine self-check.

@AGENTS.md
