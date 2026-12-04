# MNG//INFRA — Evidence-based infrastructure maintenance (Techsiege 2026, PS3)

Command center for Mangaluru / Dakshina Kannada roads, storm drains, water network, street lighting and public buildings.
Every queue item carries an explainable 0–100 priority score: asset condition + usage/traffic load + cascading risk + citizen evidence, with adjustable weights.

## Run

```bash
npm install
npm run build && npx next start -H 0.0.0.0   # or: npm run dev
npm run check                                 # priority engine self-check
```

- `/` — tactical HUD (1920x1080): map, maintenance queue, explainability drawer, telemetry, AI Commander, 500-alert stress test.
- `/field` — mobile citizen evidence + crew verification. Open the LAN URL shown in the header on a phone on the same Wi-Fi.

AI Commander commands: `prioritize drains`, `focus Kodialbail`, `dispatch top critical`, `weight evidence`, `reset`.

Works offline: map falls back to a grid with locality labels, the commander parser is local, and data is seeded deterministically.
