# Techsiege 2026 — Project Declarations

**Problem statement:** PS3 — Evidence-based public-infrastructure maintenance
**Project:** MNG//INFRA, Mangaluru / Dakshina Kannada
**Last reviewed:** 4 December 2026
**Evaluation checkpoints:** 5 PM, 11 PM, 5 AM, and 11 AM. Update this record at each checkpoint.

## Models and tools

- **Models/services called by the running app:** None. The command bar's “AI Commander” label refers to a local deterministic intent parser; it makes no model or network call.
- **Development assistance/tools:** Team confirmation required. Before evaluation, list any AI models, assistants, or other material development tools used, or state “None.” Do not infer this from the app implementation.
- **Runtime requirement:** The app's core flows run locally without an external service. OpenStreetMap standard tiles are an optional network-backed map layer with an offline grid fallback.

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

- **App APIs:** local Next.js route handlers for `/api/reports`, `/api/stream` (SSE), `/api/lan`, `/api/reporter`, `/api/ledger`, `/api/commander` and `/api/simulate`.
- **External API/data:** No external infrastructure API or official dataset is currently wired in. The infrastructure records, condition/usage/cascade values, ward service-gap values, and locality coordinates are synthetic or illustrative. Locality coordinates are approximate centroids, not surveyed asset locations.
- **Map tiles:** OpenStreetMap standard tiles, optional and keyless; network access is needed to display tiles. Offline grid fallback is available.
- **Crew routes:** public OSRM demo router (`router.project-osrm.org`), optional; only depot and incident coordinates are sent. Offline, a deterministic local street-grid path is drawn instead.
- **Depots:** 4 municipal yards (Lalbagh, Kavoor, Kankanady, Baikampady) at approximate area coordinates chosen for the demo, not surveyed addresses.
- **Case snapshots:** nine seed cases carry illustrative images in `public/evidence/`, badged `SIMULATED FIELD SNAPSHOT`. They are display only and add no evidence points to the score.
- **CAM-04 feed:** shows the newest `/field` photo; otherwise three bundled sample street clips in `public/cam/` (illustrative, not real CCTV footage), badged `SIMULATED CAM FEED`. No real camera or webcam API is used.
- **Analytics & exports:** the Analytics & Intel charts and both exports are computed in the browser from the live triage store. The anonymized risk feed (JSON) and RTI/audit log (CSV) carry no reporter or device identifiers, photos or free-text notes; incident locations are rounded to about 100 m. Seed records, ward service gaps and costs are illustrative demo values. The 7-day resolution trend starts from a deterministic illustrative baseline per day; live reports are added on top and today's SLA compliance is the live figure.
- **Action ledger:** recorded in the server's memory and streamed over SSE (`/api/ledger` accepts operator-side entries from an allow-list of actors). Seed history is backfilled from seed records; the ledger resets on restart.
- **Citizen RTI requests:** filed live from `/citizen` through `POST /api/rti`. Only the question and the chosen ward/asset type are stored, in the action ledger; the device ID is used only for the 3-per-day quota and is never written to the ledger or exported. No name, address or RTI fee is collected (demo).
- **Illustrative placeholders:** the 4 sample RTI requests and the enterprise risk-API subscribers (segments, org counts, call volumes) are business-model placeholders, not real applications or contracts. RTI audit packets themselves are built from live, anonymized triage records. Insight thumbnails without a `/field` photo are locally drawn and badged `SIMULATED FIELD SNAPSHOT`.
- **Public link:** optional Cloudflare quick tunnel (`npm run share`); the header reads the current link from cloudflared's local metrics endpoint.
- **Runtime libraries:** Next.js App Router, React, TypeScript, Tailwind CSS, Leaflet, Lucide, Base UI, and project UI primitives. Package versions are recorded in `package.json` / `package-lock.json`.
- **Deterministic simulation:** seeded `mulberry32` generator; stress action creates 500 reproducible alerts.

## Reusable and pre-existing components

- Project scaffolding and generic reusable controls live in `src/components/ui/` (dialog, button, badge, input, slider, textarea).
- Project-specific map, command-center, triage drawer, declarations modal, field flow, and scoring logic live in `src/components/hud/`, `src/app/`, and `src/lib/`.
- The project uses shadcn-style UI primitives and installed open-source libraries; confirm any copied or adapted third-party component/source and its license before submission.

## Team contributions

Replace role labels with teammate names and confirm each person's actual work before evaluation.

| Teammate | Current ownership record | Confirmed contribution / additions |
| --- | --- | --- |
| Member 1 — name needed | Priority engine and data model | Pending team confirmation |
| Member 2 — name needed | Command-center HUD and map | Pending team confirmation |
| Member 3 — name needed | Field route and SSE | Pending team confirmation |
| Member 4 — name needed | Pitch, declarations, and demo script | Pending team confirmation |

## Known limitations and risks

- Reports and reporter state are held in memory; restarting the server resets demo data.
- Field-submitted condition/usage estimates are not equivalent to an inspector's measured assessment.
- The synthetic scores and localities are demonstrative, not official municipal records or an operational maintenance recommendation.
- Cost estimates use category heuristics; crew ETA assumes one depot and a fixed 22 km/h city speed, not live routing.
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
