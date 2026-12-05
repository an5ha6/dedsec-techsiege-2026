"use client";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

// Team fills these in before each Techsiege checkpoint.
const SECTIONS: { title: string; rows: [string, string][] }[] = [
  {
    title: "AI tools used",
    rows: [
      ["Models / services", "No model or AI service is called by the running app. The AI Commander label uses a local deterministic command parser."],
      ["Coding assistants", "Claude Code (Anthropic) and OpenAI Codex for code generation, refactoring, debugging and UI checks. Every change reviewed by the team, verified with npm run check, lint and build, and committed under the member's own identity"],
      ["Generated media", "CAM-04 sample clips generated with Google Gemini (Veo); the nine case snapshots generated with Google Gemini. Not real footage; badged SIMULATED and never scored"],
      ["Other tools", "Git/GitHub, Node.js, tsx self-checks, ESLint, Playwright screenshot checks, ffmpeg (clip compression), cloudflared (public link)"],
      ["Human review", "Team review is required for the scoring policy, seeded data, declarations, and demo outputs; record reviewer names and changes in DECLARATIONS.md."],
    ],
  },
  {
    title: "Datasets & APIs",
    rows: [
      ["Map tiles", "OpenStreetMap standard tiles (keyless), darkened in CSS; offline grid fallback"],
      ["Infrastructure data", "Synthetic seed modelled on Mangaluru wards; locality centroids approximate"],
      ["Live feed", "Server-Sent Events from local Next.js server; in-memory store"],
      ["Stress test", "Seeded PRNG (mulberry32), 500 deterministic alerts"],
      ["Depots", "4 municipal yards (Lalbagh, Kavoor, Kankanady, Baikampady) at approximate area coordinates chosen for the demo, not surveyed addresses"],
      ["Crew routes", "Public OSRM demo router (router.project-osrm.org) when online; otherwise an instant deterministic street-grid path. Only depot and incident coordinates are sent"],
      ["Case snapshots", "AI-generated images (Google Gemini) on nine seed cases (public/evidence/), badged SIMULATED FIELD SNAPSHOT, and never add evidence points to a score"],
      ["Rainfall forecast", "Open-Meteo hourly forecast (api.open-meteo.com, no key) via /api/forecast, cached 30 min; only city-centre coordinates are sent. Drains gain up to 12 points at 10 mm+ in 48 h. Offline: last good or empty forecast. Monsoon drill is an illustrative deterministic spell"],
      ["Defect liability", "Seven seed assets carry illustrative repair records; contractor names and work orders are fictional. A DLP notice is recorded in the ledger only and sends nothing"],
      ["72-hour rule", "Critical-class cases move Ward Engineer → Executive Engineer after 72 h → Commissioner, MCC after 96 h via the server SLA sweep (demo policy, not an MCC order)"],
      ["CAM-04 feed", "Shows the newest photo uploaded from /field. With none, it loops three bundled sample street clips (generated with Google Gemini Veo, not real CCTV footage) badged SIMULATED CAM FEED; no real camera or webcam API is used"],
      ["Analytics & Intel", "KPI tiles, priority distribution, policy-lens comparison and key insights computed live from the triage store. The 7-day resolution trend uses a deterministic illustrative baseline for past days plus live data for today. Seed records, ward service gaps and costs are illustrative demo values, not official MCC statistics"],
      ["Risk feed export", "Anonymized JSON built from an allow-list: ward-level hazard scores, SLA counts and cascading-risk indices plus incident category, score and location rounded to about 100 m. No reporter or device IDs, photos or free-text notes"],
      ["RTI / audit export", "CSV of report intake, escalation and flag events with authority and reason; carries no reporter or device identifiers"],
      ["Drill-down & insights", "Chart marks and Key Insights open the exact live cases behind them. Insight thumbnails use uploaded /field photos; with none, locally drawn snapshots badged SIMULATED FIELD SNAPSHOT"],
      ["Action ledger (live)", "Server-recorded in memory and streamed over SSE: intake, corroboration, operator and field-crew status changes, SLA-timer escalations, commander and lens changes, RTI fulfilment. Score/rank change uses the Balanced queue. Seed history is backfilled from seed records; resets on server restart"],
      ["Citizen RTI requests", "Filed live from /citizen: question plus optional ward and asset type, no name or fee. Device ID is used only for the 3-per-day quota and never stored in the ledger"],
      ["RTI queue (illustrative)", "The four sample RTI requests are placeholders, not real applications. Fulfilment exports real, anonymized live records (CSV + JSON) and records the action in the ledger"],
      ["Risk API subscribers (illustrative)", "Subscriber segments, org counts and call volumes are business-model placeholders, not contracts. The live feed counts and zero-PII schema are real"],
      ["Public link", "Optional Cloudflare quick tunnel (npm run share) for citizens only: it opens /citizen, and the command center, crew view and operator APIs are blocked on it (src/proxy.ts)"],
    ],
  },
  {
    title: "Architecture",
    rows: [
      ["Frontend", "Next.js 16 App Router, React 19, TypeScript, Tailwind CSS 4 + tw-animate-css, shadcn/ui on Base UI, Lucide, Leaflet (canvas renderer), Geist fonts"],
      ["Browser APIs", "EventSource (SSE), Geolocation (only on tap), camera/file input with canvas downscale, localStorage (device ID, language, own reports), Clipboard"],
      ["Languages", "/citizen in English and Kannada (Kannada strings written by the team)"],
      ["Priority engine", "Weighted condition, usage, cascading risk, and citizen-evidence points; source confidence and operational adjustments are shown in the decision packet."],
      ["Field route", "/field posts evidence → /api/reports → SSE /api/stream → command center"],
      ["Pre-existing / generic", "Project scaffolding and the reusable shadcn/ui-style primitives in src/components/ui; project-specific screens and triage logic are maintained in this repository."],
    ],
  },
  {
    title: "Intake hygiene & accountability",
    rows: [
      ["Daily cap", "3 reports per reporter/device per rolling 24 h (REPORT_DAILY_CAP); 429 with reset time on /field"],
      ["Duplicates", "Same-category report within 300 m of an open item merges as corroboration; same device re-reporting is refused"],
      ["Reporter trust", "Starts 1.00×; +0.10 verified, +0.05 corroborated, −0.20 duplicate, −0.35 false; bounded 0.20–1.50"],
      ["Confidence", "Unverified single citizen reports lose up to 40% of base score; self-reported severity caps condition at 70"],
      ["72 h SLA", "Critical class (severity ≥ 4, cascade ≥ 75 or condition ≥ 80); at risk < 24 h left; stabilized/resolved stops the clock"],
      ["Escalation", "Breach auto-escalates Ward Engineer → Executive Engineer; +24 h → Commissioner; +6 pts per level, +8 while breached; reasons logged"],
      ["Policy lenses", "Balanced, Safety-First (cascade 45%), Equity-First (traffic 12%, ward service-gap bonus up to +15)"],
    ],
  },
  {
    title: "Known limitations",
    rows: [
      ["Persistence", "In-memory only; restarting the server resets to seed data"],
      ["Factor inputs", "Field reports use estimated condition/usage until an inspector verifies"],
      ["Costs & ETAs", "Heuristic rates and a 22 km/h city average from the nearest depot; the on-map crew drive is time-compressed for the demo"],
      ["Auth", "No login; /field and /citizen are open to anyone with the LAN or public tunnel link"],
      ["Reporter identity", "Device ID lives in browser storage, so clearing it resets quota and trust; production needs OTP-verified phone numbers"],
      ["SLA clock", "Server wall clock; seed ages are relative to server start so SLA states repeat on every demo"],
      ["Ward service gap", "Illustrative 0–100 values per locality, not an official index"],
    ],
  },
  {
    title: "Evaluation readiness",
    rows: [
      ["Checkpoints", "Before 5 PM, 11 PM, 5 AM, and 11 AM: update DECLARATIONS.md, run npm run check and npm run build, and manually walk through /, /field, report intake, and live updates."],
      ["API / data review", "No external data API is required. OpenStreetMap tiles, OSRM routes and the Open-Meteo forecast need network access; the map falls back to an offline grid and local route paths. Verify any dataset or service added by teammates."],
    ],
  },
  {
    title: "Member ownership",
    rows: [
      ["Ahmad Anshab", "Lead: command-center HUD and map, priority engine, analytics, audit and compliance, monsoon forecast, contractor accountability, declarations"],
      ["Ningaraj", "Backend: report intake, store and SSE, API routes"],
      ["Ashitha", "Citizen portal (/citizen) frontend and Kannada language support"],
    ],
  },
];

export function Declarations({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto rounded-none border-white/10 bg-[#0b0c10] sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-mono tracking-widest">BUILD & DECLARATIONS</DialogTitle>
          <DialogDescription>Techsiege 2026 · PS3 Evidence-based public-infrastructure maintenance</DialogDescription>
        </DialogHeader>
        {SECTIONS.map((s) => (
          <div key={s.title}>
            <h3 className="mb-1 font-mono text-[10px] tracking-widest text-amber-400">{s.title.toUpperCase()}</h3>
            <dl className="border border-white/10 text-xs">
              {s.rows.map(([k, v]) => (
                <div key={k} className="grid grid-cols-[150px_1fr] border-b border-white/5 last:border-b-0">
                  <dt className="border-r border-white/5 px-2 py-1.5 text-zinc-500">{k}</dt>
                  <dd className="px-2 py-1.5 text-zinc-200">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </DialogContent>
    </Dialog>
  );
}
