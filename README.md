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
- **Decision Packet:** every selected item shows factor points, adjustments, confidence, reporter trust, SLA and escalation history, cost/ETA, and its rank under Balanced / Safety-First / Equity-First lenses.

Works offline: map falls back to a grid with locality labels, the commander parser is local, and data is seeded deterministically.
