# Techsiege 2026 — Project Declarations

**Problem statement:** PS3 — Evidence-based public-infrastructure maintenance
**Project:** MNG//INFRA, Mangaluru / Dakshina Kannada
**Last reviewed:** 5 December 2026
**Evaluation checkpoints:** 5 PM, 11 PM, 5 AM, and 11 AM. Update this record at each checkpoint.

## Models and tools

- **Models/services called by the running app:** None. The command bar's “AI Commander” label refers to a local deterministic intent parser; it makes no model or network call.
- **AI coding assistants:** Claude Code (Anthropic) and OpenAI Codex were used during development for code generation, refactoring, debugging, documentation drafts and UI checks. Every change was reviewed by a team member, verified with `npm run check`, `npm run lint` and `npm run build`, and committed under that member's own identity.
- **AI-generated media:** the three CAM-04 sample street clips (`public/cam/*.mp4`, posters `*.jpg`) were generated with Google Gemini (Veo). The nine case snapshots (`public/evidence/mng-*.jpg`) were generated with Google Gemini. None of it is real footage of Mangaluru; in the app it is badged `SIMULATED CAM FEED` or `SIMULATED FIELD SNAPSHOT` and adds no evidence points to any score.
- **Other development tools:** Git and GitHub (private repository), Node.js/npm, `tsx` self-checks, ESLint, Playwright (screenshot checks at 1920×1080, 1366×768 and 390 px), ffmpeg (clip compression) and cloudflared (public demo link).
- **Runtime requirement:** The app's core flows run locally without an external service. OpenStreetMap standard tiles are an optional network-backed map layer with an offline grid fallback; the Open-Meteo rainfall forecast is optional too.

## Human review

The team must record reviewer names, checkpoint time, and any changes made after reviewing the score policy, synthetic seed data, declaration accuracy, and demo outputs.

| Checkpoint | Human reviewer(s) | Review / changes |
| --- | --- | --- |
| 5 PM | To be completed by team | Pending |
| 11 PM | To be completed by team | Pending |
| 5 AM | To be completed by team | Pending |
| 11 AM | To be completed by team | Pending |

## Priority scoring

Each raw factor is intended to be on a 0–100 urgency scale. The selected policy weights are normalized by their sum. A factor's visible points are `factor value × weight ÷ total weight`; the four points make the base score. The default Balanced weights are condition 35%, usage 25%, cascading risk 25%, and citizen evidence 15%.

The final score applies visible adjustments for source confidence, escalation level, critical SLA timing, and (under Equity-First) illustrative ward service gap. It is rounded and clamped to 0–100. Non-finite numeric factor or weight inputs are treated as zero by the scoring engine. Queue order is active items first, then descending score, dispatch readiness, and ETA. Closed items are moved after active items.

Citizen evidence combines severity, corroborating report count, photo presence, field verification, and source. Citizen evidence is scaled by reporter trust. Unconfirmed reports receive a confidence penalty to reduce the effect of self-reported severity. Inspect the selected issue's Decision Packet to see factor values, weight shares, points, adjustments, confidence, and source.

Policy lenses are:

- **Balanced:** condition 35, usage 25, cascade 25, evidence 15; no service-gap bonus.
- **Safety-First:** condition 30, usage 15, cascade 45, evidence 10.
- **Equity-First:** condition 35, usage 10, cascade 25, evidence 15, plus up to 15 points based on the illustrative locality service-gap value.

## APIs, datasets, and libraries

- **App APIs:** local Next.js route handlers for `/api/reports`, `/api/stream` (SSE), `/api/lan`, `/api/reporter`, `/api/ledger`, `/api/commander`, `/api/simulate`, `/api/rti` and `/api/forecast`.
- **External API/data:** No external infrastructure API or official dataset is currently wired in. The infrastructure records, condition/usage/cascade values, ward service-gap values, and locality coordinates are synthetic or illustrative. Locality coordinates are approximate centroids, not surveyed asset locations.
- **Map tiles:** OpenStreetMap standard tiles, optional and keyless; network access is needed to display tiles. Offline grid fallback is available.
- **Crew routes:** public OSRM demo router (`router.project-osrm.org`), optional; only depot and incident coordinates are sent. Offline, a deterministic local street-grid path is drawn instead.
- **Rainfall forecast:** Open-Meteo hourly forecast (`api.open-meteo.com`, no key), fetched by `GET /api/forecast` at most every 30 min; only Mangaluru's city-centre coordinates are sent. Drains gain up to 12 priority points, scaled by cascade risk, when 10 mm or more is forecast in 48 h. Offline, the last good forecast or a labelled empty one is used. `Monsoon drill` replaces it with a deterministic illustrative heavy-rain spell (about 170 mm in 48 h) badged `MONSOON DRILL`.
- **Depots:** 4 municipal yards (Lalbagh, Kavoor, Kankanady, Baikampady) at approximate area coordinates chosen for the demo, not surveyed addresses.
- **Defect liability (DLP):** seven seed assets carry illustrative repair records (contractor, work order, completion date, DLP months, amount paid). Contractor names and work orders are fictional. A case reported inside the DLP is shown as the contractor's to fix at their own cost; `Issue DLP notice` records the notice in the action ledger only and sends nothing.
- **72-hour rule:** critical-class cases (severity 4+, cascade 75+ or condition 80+) are forwarded from the Ward Engineer to the Executive Engineer after 72 h and to the Commissioner, MCC after 96 h by the server SLA sweep. The ladder reflects the demo policy, not an MCC order.
- **Case snapshots:** nine seed cases carry AI-generated illustrative images (Google Gemini) in `public/evidence/`, badged `SIMULATED FIELD SNAPSHOT`. They are display only and add no evidence points to the score.
- **CAM-04 feed:** shows the newest `/field` photo; otherwise three bundled sample street clips in `public/cam/` (AI-generated with Google Gemini Veo, compressed with ffmpeg; not real CCTV footage), badged `SIMULATED CAM FEED`. No real camera or webcam API is used.
- **Analytics & exports:** the Analytics & Intel charts and both exports are computed in the browser from the live triage store. The anonymized risk feed (JSON) and RTI/audit log (CSV) carry no reporter or device identifiers, photos or free-text notes; incident locations are rounded to about 100 m. Seed records, ward service gaps and costs are illustrative demo values. The 7-day resolution trend starts from a deterministic illustrative baseline per day; live reports are added on top and today's SLA compliance is the live figure.
- **Action ledger:** recorded in the server's memory and streamed over SSE (`/api/ledger` accepts operator-side entries from an allow-list of actors). Seed history is backfilled from seed records; the ledger resets on restart.
- **Citizen RTI requests:** filed live from `/citizen` through `POST /api/rti`. Only the question and the chosen ward/asset type are stored, in the action ledger; the device ID is used only for the 3-per-day quota and is never written to the ledger or exported. No name, address or RTI fee is collected (demo).
- **Illustrative placeholders:** the 4 sample RTI requests and the enterprise risk-API subscribers (segments, org counts, call volumes) are business-model placeholders, not real applications or contracts. RTI audit packets themselves are built from live, anonymized triage records. Insight thumbnails without a `/field` photo are locally drawn and badged `SIMULATED FIELD SNAPSHOT`.
- **Public link:** optional Cloudflare quick tunnel (`npm run share`); the header reads the current link from cloudflared's local metrics endpoint. Tunnel visitors are sent to `/citizen`; the command center, the crew view `/field` and operator APIs (simulate, commander, ledger writes, status changes) are blocked on the public link by `src/proxy.ts` and stay on this laptop and the LAN.
- **Hosting:** optional Railway deployment (`railway.json`, one replica). The hosted URL serves the full app for reviewers, operator controls included; data is in memory and resets on redeploy.
- **Runtime libraries:** Next.js 16 (App Router), React 19, TypeScript 5, Tailwind CSS 4 with `tw-animate-css`, Leaflet 1.9 (canvas renderer), Lucide icons, Base UI, `class-variance-authority` and shadcn/ui-style primitives. Fonts: Geist and Geist Mono via `next/font` (self-hosted at build). Exact versions are in `package.json` / `package-lock.json`.
- **Browser APIs:** EventSource (SSE live feed), Geolocation (only when a citizen taps to use their location), camera/file input with canvas downscaling for photos, `localStorage` for the device ID, language choice and the citizen's own report/RTI history, and Clipboard for copying links.
- **Languages:** `/citizen` has English and Kannada; the Kannada strings were written by the team.
- **Deterministic simulation:** seeded `mulberry32` generator; stress action creates 500 reproducible alerts.

## Reusable and pre-existing components

- Project scaffolding and generic reusable controls live in `src/components/ui/` (dialog, button, badge, input, slider, textarea).
- Project-specific map, command-center, triage drawer, declarations modal, field flow, and scoring logic live in `src/components/hud/`, `src/app/`, and `src/lib/`.
- The project uses shadcn-style UI primitives and installed open-source libraries; confirm any copied or adapted third-party component/source and its license before submission.

## Team contributions

Each person confirms their own row before evaluation.

| Teammate | Current ownership record | Confirmed contribution / additions |
| --- | --- | --- |
| Ahmad Anshab | Lead: command-center HUD and map, priority engine, analytics, audit and compliance, monsoon forecast, contractor accountability, declarations | Pending team confirmation |
| Ningaraj | Backend: report intake, store and SSE, API routes | Pending team confirmation |
| Ashitha | Citizen portal (`/citizen`) frontend and Kannada language support | Pending team confirmation |

## Known limitations and risks

- Reports and reporter state are held in memory; restarting the server resets demo data.
- Field-submitted condition/usage estimates are not equivalent to an inspector's measured assessment.
- The synthetic scores and localities are demonstrative, not official municipal records or an operational maintenance recommendation.
- Cost estimates use category heuristics; crew ETA uses the nearest of 4 depots at a fixed 22 km/h city average. OSRM supplies the drawn route only, and the on-map crew drive is time-compressed for the demo.
- The monsoon boost is a priority heuristic on forecast rainfall, not a hydrological or drainage-capacity model.
- No authentication is implemented; the field route is open to devices on the demo LAN.
- Reporter identity is browser/device storage and can be reset by clearing it; it is not verified identity.
- Ward service-gap values are illustrative and must not be presented as an official equity index.
- SLA timing uses the server clock. Seed ages are relative to server start, so initial SLA states repeat on every demo.
- Standard map tiles require network connectivity; tile availability and terms are governed by the tile provider.

## Verification before each checkpoint

Run `npm run check`, `npm run lint`, and `npm run build`. Manually confirm the command center `/`, field flow `/field`, report submission and validation, SSE update, declarations drawer, and offline map fallback. Record failures and fixes here.

| Checkpoint | Checks / manual flows completed | Result / follow-up |
| --- | --- | --- |
| 5 PM | Pending | Pending |
| 11 PM | Pending | Pending |
| 5 AM | Pending | Pending |
| 11 AM | Pending | Pending |
