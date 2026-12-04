"use client";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

// Team fills these in before each Techsiege checkpoint.
const SECTIONS: { title: string; rows: [string, string][] }[] = [
  {
    title: "AI tools used",
    rows: [
      ["Development tooling", "— team to declare —"],
      ["In-product AI", "AI Commander uses a local deterministic intent parser (no model call, works offline)"],
    ],
  },
  {
    title: "Datasets & APIs",
    rows: [
      ["Map tiles", "OpenStreetMap standard tiles (keyless), darkened in CSS; offline grid fallback"],
      ["Infrastructure data", "Synthetic seed modelled on Mangaluru wards; locality centroids approximate"],
      ["Live feed", "Server-Sent Events from local Next.js server; in-memory store"],
      ["Stress test", "Seeded PRNG (mulberry32), 500 deterministic alerts"],
    ],
  },
  {
    title: "Architecture",
    rows: [
      ["Frontend", "Next.js App Router, TypeScript, Tailwind, shadcn/ui, Lucide, Leaflet (canvas renderer)"],
      ["Priority engine", "src/lib/triage.ts: weighted 0–100 score = condition + usage + cascading risk + citizen evidence"],
      ["Field route", "/field posts evidence → /api/reports → SSE /api/stream → command center"],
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
      ["Costs & ETAs", "Heuristic rates and a 22 km/h city average from one depot, not live routing"],
      ["Auth", "No login; /field is open on the LAN for the demo"],
      ["Reporter identity", "Device ID lives in browser storage, so clearing it resets quota and trust; production needs OTP-verified phone numbers"],
      ["SLA clock", "Server wall clock; seed ages are relative to server start so SLA states repeat on every demo"],
      ["Ward service gap", "Illustrative 0–100 values per locality, not an official index"],
    ],
  },
  {
    title: "Member ownership",
    rows: [
      ["Member 1", "Priority engine & data model"],
      ["Member 2", "Command center HUD & map"],
      ["Member 3", "Field route & SSE"],
      ["Member 4", "Pitch, declarations, demo script"],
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
