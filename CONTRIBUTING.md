# Team guide

Rules for code and commits are in [`AGENTS.md`](AGENTS.md). This file is the how-to.

## Setup (once)

Needs Node.js 20+ and Git.

```bash
git clone https://github.com/an5ha6/dedsec-techsiege-2026.git
cd dedsec-techsiege-2026
npm ci
npm run check
npm run dev
```

- Command center: http://localhost:3000
- Field app: http://localhost:3000/field (or the LAN URL in the header, from a phone on the same Wi-Fi; on Windows allow Node through the firewall)

## Things that surprise people

- Data lives in server memory and resets on restart. Each laptop has its own copy; to test together, one laptop runs `npm run dev` and everyone opens its LAN URL.
- `/field` allows 3 reports per browser per 24 h. For rehearsals: `REPORT_DAILY_CAP=50 npm run dev` (PowerShell: `$env:REPORT_DAILY_CAP = "50"; npm run dev`).
- After switching branches, run `npm run build` again before `npm start`.

## Making a change

```bash
git switch main
git pull
git switch -c feature/<short-name>      # or fix/<short-name>
# ...edit...
npm run check && npm run lint && npm run build
git add <files>
git commit -m "feat: <what changed>"
git push -u origin feature/<short-name>
```

Then open a pull request into `main` on GitHub. Another teammate reviews before merge. To update an open PR, commit and push to the same branch again.

## Pull request checklist

- [ ] `npm run check`, `npm run lint`, `npm run build` pass
- [ ] UI change: `/` checked at 1920x1080 (no page scroll, Decision Packet buttons visible without scrolling the drawer) and `/field` at 390px; screenshots in the PR
- [ ] Still works offline (no new network dependency without a local fallback)
- [ ] No co-author trailers, tool watermarks or assistant mentions in commits, code or UI
- [ ] `DECLARATIONS.md` updated if you added a tool, dataset, API or library

## Ownership

| Area | Files | Owner |
| --- | --- | --- |
| Priority engine & data | `src/lib/triage.ts`, `src/lib/domain.ts` | |
| Command center & map | `src/components/hud/`, `src/app/page.tsx` | |
| Field route & live feed | `src/app/field/`, `src/app/api/`, `src/lib/store.ts` | |
| Pitch, declarations, demo | `DECLARATIONS.md`, demo script | |

Fill in names; ping the owner when your PR touches their area.
