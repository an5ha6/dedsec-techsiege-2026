# MNG//INFRA — Evidence-based infrastructure maintenance (Techsiege 2026, PS3)

Command center for Mangaluru / Dakshina Kannada roads, storm drains, water network, street lighting and public buildings.
Every queue item carries an explainable 0–100 priority score: asset condition + usage/traffic load + cascading risk + citizen evidence, with adjustable weights.

Team setup, workflow and PR checklist: [CONTRIBUTING.md](CONTRIBUTING.md). Code rules: [AGENTS.md](AGENTS.md).

## Run

```bash
npm install
npm run build && npx next start -H 0.0.0.0   # or: npm run dev
npm run check                                 # priority engine self-check
```

- `/` — tactical HUD (1920x1080): map, maintenance queue, explainability drawer, telemetry, AI Commander, 500-alert stress test.
- `/field` — mobile citizen evidence + crew verification. Open the LAN URL shown in the header on a phone on the same Wi-Fi.

AI Commander commands: `prioritize drains`, `focus Kodialbail`, `dispatch top critical`, `safety first`, `equity first`, `escalate overdue`, `weight evidence`, `reset`.

## Accountability

- **Intake hygiene:** 3 reports per device per rolling 24 h (`REPORT_DAILY_CAP`), reporter trust weighting, 300 m duplicate merge into corroboration, and a confidence penalty so a single unverified report cannot top the queue.
- **72 h critical SLA:** at-risk under 24 h; breach auto-escalates Ward Engineer → Executive Engineer → Commissioner with a logged reason and a priority boost.
- **Decision Packet:** every selected item shows cost/ETA, SLA and escalation history, its evidence snapshot, confidence and reporter trust. Factor points per case are in the drill-down inspector; weights and lenses change through AI Commander (e.g. `safety first`, `prioritize drains`).

## Live operations

- **Crew dispatch routing:** dispatching an item (Decision Packet or `dispatch top critical`) assigns the nearest of 4 depots (Lalbagh MCC Central Depot, Kavoor Utility Yard, Kankanady Field Station, Baikampady Sub-Depot). The map draws an animated route and moves a crew unit along it with depot and ETA. Routes come from the public OSRM demo router when online, else an instant local street-grid path. Depot coordinates are approximate area locations chosen for the demo.
- **CAM-04 optical corroboration:** a corner panel shows the newest photo sent from `/field` with GPS and IST time framing. With no photo it loops bundled sample street clips (illustrative, not real CCTV) badged `SIMULATED CAM FEED`; there is no real camera or webcam feed.
- **Monsoon watch:** a map overlay shows the next 48 h of rainfall from Open-Meteo (live, cached 30 min, offline fallback). At 10 mm or more, drains gain priority scaled by their cascade risk and move up the queue; `RUN MONSOON DRILL` replays an illustrative heavy-rain spell so the effect shows on a dry day.
- **Contractor accountability:** assets with an illustrative recent repair show a `DEFECT LIABILITY` section in the Decision Packet. A failure inside the defect liability period is the contractor's to fix (`UNDER DLP · CONTRACTOR PAYS`), with an `ISSUE DLP NOTICE` action logged to the ledger; the Audit tab adds a contractor scorecard and the ₹ recoverable.
- **72-hour rule:** a critical case not fixed in 72 h is forwarded automatically from the Ward Engineer to the Executive Engineer, and after 96 h to the Commissioner, MCC. The Analytics tab shows who holds each critical case and the next cases due to be forwarded with a countdown; the map footer shows the next one.
- **Analytics & Intel tab:** the header switch flips between `TACTICAL MAP` and `ANALYTICS & INTEL`. KPI tiles, a priority-band donut, a policy-lens comparison (funded repairs, committed budget, critical funded, cascade risk covered), a 7-day resolution and SLA trend, the 72-hour escalation ladder, and key insights (SLA breaches and escalation, evidence integrity, highest-risk ward, median response) recompute on every field report and on the 500-alert stress test. The trend uses a deterministic illustrative baseline for past days. Seed data, ward service gaps and costs are illustrative.
- **Drill-down inspector:** click a priority segment, a policy-lens bar or a trend day to open a slide-over listing the exact cases (ID, ward, score breakdown, SLA) with a jump to each Decision Packet. Key Insights cards add corridor, cost/SLA impact and a recommended action, with a `/field` photo, an illustrative case image or a locally drawn snapshot badged `SIMULATED FIELD SNAPSHOT`.
- **Audit & Compliance tab:** a live action ledger (server-recorded, streamed over SSE) logs intake, corroboration, operator and field-crew status changes, SLA-timer escalations, commander and policy changes with score/rank change and justification; filter by `DISPATCH`, `ESCALATION`, `EVIDENCE`, `POLICY` and export as CSV. Citizens file RTI requests from `/citizen` (question plus optional ward and asset type, no name or fee, 3 per device per day); they land live at the top of the RTI queue, and the citizen sees `Reply ready` once the desk fulfils them. The four other RTI requests and the risk-API subscriber card are **illustrative business-model placeholders**; fulfilling any RTI request exports real anonymized live records and logs it in the ledger.
- **Exports:** `EXPORT ANONYMIZED RISK FEED (JSON)` writes ward-level hazard scores, SLA metrics and cascading-risk indices plus incidents with locations rounded to about 100 m, from an allow-list that excludes reporter/device IDs, photos and notes. `EXPORT RTI / AUDIT LOG (CSV)` writes intake, escalation and flag events with authority and reason, also without reporter identifiers.
- **Public link:** `npm run share` opens a Cloudflare quick tunnel to port 3000. The command-center header picks up the tunnel's current `https://….trycloudflare.com` link (it changes on every tunnel start) and links to `/citizen`, with a copy button. Tunnel visitors land on `/citizen`: the command center, the crew view and operator APIs are blocked on the public link (`src/proxy.ts`) and stay on this laptop and the LAN. Anyone with the link can still submit citizen reports.
- **Hosted (Railway):** `railway.json` builds with `npm run build` and starts with `npm start`. In Railway: New project → Deploy from GitHub → this repo → Settings → Networking → Generate Domain. Keep one replica: reports live in server memory and reset on every redeploy. The hosted URL serves the full app (command center, `/field`, `/citizen`), so anyone with it can use operator controls.

Works offline: map falls back to a grid with locality labels, routes fall back to local paths, the commander parser is local, and data is seeded deterministically.
