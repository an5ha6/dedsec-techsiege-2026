"use client";
import { useMemo, useState } from "react";
import { Download, FileJson, FileSpreadsheet } from "lucide-react";
import {
  CATEGORIES,
  CATEGORY_LABEL,
  type Category,
  type Report,
} from "@/lib/domain";
import {
  anonymizedRiskFeed,
  auditLogCsv,
  CORRIDORS,
  evidenceIntegrity,
  hazardByWard,
  lensComparison,
  slaBreakdown,
} from "@/lib/analytics";
import { inr, type Triaged } from "@/lib/triage";
import { cn } from "@/lib/utils";

const CAT_COLOR: Record<Category, string> = {
  road: "#F59E0B",
  drain: "#38bdf8",
  water: "#818cf8",
  lighting: "#d4d4d8",
  building: "#a3a3a3",
};
const BUDGETS = [1_000_000, 1_500_000, 2_500_000];

function download(name: string, body: string, type: string) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const a = Object.assign(document.createElement("a"), {
    href: url,
    download: name,
  });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const stamp = () =>
  new Date()
    .toLocaleString("sv-SE", { timeZone: "Asia/Kolkata" })
    .replace(/[-: ]/g, "")
    .slice(0, 12);

export function AnalyticsView({
  queue,
  reports,
  now,
  simulated,
}: {
  queue: Triaged[];
  reports: Report[];
  now: number;
  simulated: boolean;
}) {
  const [budget, setBudget] = useState(BUDGETS[1]);
  const hazard = useMemo(() => hazardByWard(queue), [queue]);
  const sla = useMemo(() => slaBreakdown(queue), [queue]);
  const lenses = useMemo(
    () => lensComparison(reports, now, budget),
    [reports, now, budget],
  );
  const integrity = useMemo(() => evidenceIntegrity(reports), [reports]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 p-3 font-mono">
      <div className="flex h-9 shrink-0 items-center gap-4 border border-white/10 px-3">
        <span className="text-[11px] tracking-[0.2em] text-amber-400">
          ANALYTICS &amp; INTEL
        </span>
        <span className="text-[10px] text-zinc-500 tabular-nums">
          {queue.length} items{simulated ? " · incl. 500 simulated alerts" : ""}{" "}
          · live from triage store · illustrative seed &amp; ward metrics
        </span>
        <div className="ml-auto flex items-center gap-2">
          <button
            onClick={() =>
              download(
                `mng-risk-feed-${stamp()}.json`,
                JSON.stringify(anonymizedRiskFeed(queue, Date.now()), null, 2),
                "application/json",
              )
            }
            className="flex h-7 items-center gap-1.5 border border-emerald-500/40 bg-emerald-500/10 px-2.5 text-[10px] tracking-wider text-emerald-300 hover:bg-emerald-500/20"
          >
            <FileJson className="size-3.5" /> EXPORT ANONYMIZED RISK FEED (JSON)
          </button>
          <button
            onClick={() =>
              download(
                `mng-rti-audit-${stamp()}.csv`,
                auditLogCsv(queue),
                "text/csv",
              )
            }
            className="flex h-7 items-center gap-1.5 border border-white/15 px-2.5 text-[10px] tracking-wider text-zinc-300 hover:bg-white/5"
          >
            <FileSpreadsheet className="size-3.5" /> EXPORT RTI / AUDIT LOG
            (CSV)
          </button>
        </div>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-2 grid-rows-2 gap-3">
        <Panel
          title="HAZARD FREQUENCY BY WARD & CATEGORY"
          note="open cases · bar = count · score = mean priority"
        >
          <div className="mb-2 flex flex-wrap gap-3 text-[9px] text-zinc-400">
            {CATEGORIES.map((c) => (
              <span key={c} className="flex items-center gap-1">
                <span className="size-2" style={{ background: CAT_COLOR[c] }} />
                {CATEGORY_LABEL[c].toUpperCase()}
              </span>
            ))}
            <span className="flex items-center gap-1 text-amber-400">
              ▲ FLOOD / ACCIDENT CORRIDOR
            </span>
          </div>
          <HazardBars rows={hazard} />
        </Panel>

        <Panel
          title="72-HOUR SLA & ESCALATION BREAKDOWN"
          note="critical-class items by current owner"
        >
          <SlaChart data={sla} />
        </Panel>

        <Panel
          title="POLICY LENS BUDGET & RISK TRADE-OFF"
          note={`greedy funding in lens rank order · ward budget ${inr(budget)}`}
          right={
            <div className="flex gap-1">
              {BUDGETS.map((b) => (
                <button
                  key={b}
                  onClick={() => setBudget(b)}
                  className={cn(
                    "border px-1.5 text-[9px] tabular-nums",
                    b === budget
                      ? "border-amber-500 text-amber-300"
                      : "border-white/10 text-zinc-500 hover:text-zinc-300",
                  )}
                >
                  ₹{b / 1e5}L
                </button>
              ))}
            </div>
          }
        >
          <LensCompare lenses={lenses} budget={budget} />
        </Panel>

        <Panel
          title="EVIDENCE INTEGRITY & ANTI-GAMING TELEMETRY"
          note="signal vs merged duplicates vs flagged noise"
        >
          <IntegrityChart d={integrity} />
        </Panel>
      </div>
    </div>
  );
}

function Panel({
  title,
  note,
  right,
  children,
}: {
  title: string;
  note: string;
  right?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="flex min-h-0 flex-col border border-white/10 bg-white/[0.015]">
      <header className="flex h-8 shrink-0 items-center gap-3 border-b border-white/10 px-3">
        <span className="text-[10px] tracking-[0.18em] text-zinc-300">
          {title}
        </span>
        <span className="truncate text-[9px] text-zinc-600">{note}</span>
        <span className="ml-auto">{right}</span>
      </header>
      <div className="min-h-0 flex-1 overflow-hidden p-3">{children}</div>
    </section>
  );
}

function HazardBars({ rows }: { rows: ReturnType<typeof hazardByWard> }) {
  const max = Math.max(1, ...rows.map((r) => r.total));
  if (!rows.length) return <Empty />;
  return (
    <div className="flex flex-col gap-[5px]">
      {rows.map((r) => (
        <div
          key={r.locality}
          className="grid grid-cols-[150px_1fr_36px_44px] items-center gap-2 text-[10px]"
        >
          <span
            className={cn(
              "truncate",
              r.corridor ? "text-amber-300" : "text-zinc-300",
            )}
          >
            {r.corridor ? "▲ " : ""}
            {r.locality.toUpperCase()}{" "}
            <span className="text-zinc-600">W{r.ward}</span>
          </span>
          <div className="flex h-3.5 bg-white/[0.03]">
            {CATEGORIES.map((c) =>
              r.byCategory[c] ? (
                <span
                  key={c}
                  title={`${CATEGORY_LABEL[c]}: ${r.byCategory[c]}`}
                  style={{
                    width: `${(r.byCategory[c] / max) * 100}%`,
                    background: CAT_COLOR[c],
                  }}
                  className="h-full border-r border-[#07080A]"
                />
              ) : null,
            )}
          </div>
          <span className="text-right text-zinc-200 tabular-nums">
            {r.total}
          </span>
          <span
            className={cn(
              "text-right tabular-nums",
              r.meanScore >= 75
                ? "text-red-400"
                : r.meanScore >= 58
                  ? "text-amber-400"
                  : "text-zinc-400",
            )}
          >
            {r.meanScore}
          </span>
        </div>
      ))}
      <div className="mt-1 text-[9px] text-zinc-600">
        Corridors: {CORRIDORS.join(", ")}. Score colour: red ≥ 75 critical,
        amber ≥ 58 high.
      </div>
    </div>
  );
}

function SlaChart({ data }: { data: ReturnType<typeof slaBreakdown> }) {
  const totals = data.rows.reduce(
    (s, r) => ({
      ok: s.ok + r.ok,
      atRisk: s.atRisk + r.atRisk,
      breached: s.breached + r.breached,
    }),
    { ok: 0, atRisk: 0, breached: 0 },
  );
  const max = Math.max(
    1,
    ...data.rows.map((r) => r.ok + r.atRisk + r.breached),
  );
  const seg = [
    { k: "ok" as const, label: "ON TRACK", color: "#10b981" },
    { k: "atRisk" as const, label: "AT RISK < 24 H", color: "#F59E0B" },
    { k: "breached" as const, label: "BREACHED", color: "#EF4444" },
  ];
  return (
    <div className="flex h-full flex-col gap-4">
      <div className="grid grid-cols-5 gap-2">
        <Big label="ON TRACK" value={totals.ok} tone="text-emerald-400" />
        <Big label="AT RISK" value={totals.atRisk} tone="text-amber-400" />
        <Big label="BREACHED" value={totals.breached} tone="text-red-400" />
        <Big
          label="CLOSED MET / MISSED"
          value={`${data.met}/${data.missed}`}
          tone="text-zinc-200"
        />
        <Big
          label="OPEN, NO SLA CLASS"
          value={data.noSla}
          tone="text-zinc-400"
        />
      </div>
      <div className="flex gap-3 text-[9px] text-zinc-400">
        {seg.map((s) => (
          <span key={s.k} className="flex items-center gap-1">
            <span className="size-2" style={{ background: s.color }} />
            {s.label}
          </span>
        ))}
      </div>
      <div className="flex flex-col gap-4">
        {data.rows.map((r, i) => {
          const n = r.ok + r.atRisk + r.breached;
          return (
            <div key={r.authority}>
              <div className="mb-1 flex justify-between text-[10px]">
                <span className="text-zinc-300">
                  L{i} · {r.authority.toUpperCase()}
                </span>
                <span className="text-zinc-500 tabular-nums">{n} items</span>
              </div>
              <div className="flex h-6 bg-white/[0.03]">
                {seg.map((s) =>
                  r[s.k] ? (
                    <span
                      key={s.k}
                      style={{
                        width: `${(r[s.k] / max) * 100}%`,
                        background: s.color,
                      }}
                      className="grid h-full place-items-center border-r border-[#07080A] text-[10px] font-semibold text-black tabular-nums"
                    >
                      {r[s.k]}
                    </span>
                  ) : null,
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-auto text-[9px] text-zinc-600">
        Breach auto-escalates Ward Engineer → Executive Engineer; +24 h →
        Commissioner, MCC.
      </div>
    </div>
  );
}

function LensCompare({
  lenses,
  budget,
}: {
  lenses: ReturnType<typeof lensComparison>;
  budget: number;
}) {
  const bestRisk = Math.max(...lenses.map((l) => l.riskCoveredPct));
  const bestCrit = Math.max(...lenses.map((l) => l.criticalFunded));
  return (
    <div className="grid h-full grid-cols-3 gap-3">
      {lenses.map((l) => (
        <div
          key={l.id}
          className="flex flex-col gap-3 border border-white/10 p-3"
        >
          <div className="text-[11px] tracking-[0.15em] text-zinc-100">
            {l.label.toUpperCase()}
          </div>
          <Meter
            label="FUNDED REPAIRS"
            value={`${l.funded}/${l.open}`}
            pct={(l.funded / Math.max(1, l.open)) * 100}
            color="#d4d4d8"
          />
          <Meter
            label="₹ COMMITTED"
            value={inr(l.fundedCostInr)}
            pct={Math.min(100, (l.fundedCostInr / budget) * 100)}
            color="#F59E0B"
          />
          <Meter
            label="CRITICAL FUNDED"
            value={`${l.criticalFunded}/${l.criticalOpen}`}
            pct={(l.criticalFunded / Math.max(1, l.criticalOpen)) * 100}
            color="#EF4444"
            best={l.criticalFunded === bestCrit}
          />
          <Meter
            label="CASCADE RISK COVERED"
            value={`${l.riskCoveredPct}%`}
            pct={l.riskCoveredPct}
            color="#38bdf8"
            best={l.riskCoveredPct === bestRisk}
          />
          <div className="mt-auto">
            <div className="text-[9px] tracking-[0.15em] text-zinc-500">
              TOP FUNDED
            </div>
            <div className="mt-1 text-[10px] text-zinc-300 tabular-nums">
              {l.top.join(" · ") || "—"}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function Meter({
  label,
  value,
  pct,
  color,
  best,
}: {
  label: string;
  value: string;
  pct: number;
  color: string;
  best?: boolean;
}) {
  return (
    <div>
      <div className="flex justify-between text-[9px]">
        <span className="tracking-[0.12em] text-zinc-500">
          {label}
          {best && <span className="ml-1 text-amber-400">★</span>}
        </span>
        <span className="text-zinc-200 tabular-nums">{value}</span>
      </div>
      <div className="mt-1 h-2 bg-white/[0.05]">
        <div
          className="h-full"
          style={{
            width: `${Math.max(0, Math.min(100, pct))}%`,
            background: color,
          }}
        />
      </div>
    </div>
  );
}

function IntegrityChart({ d }: { d: ReturnType<typeof evidenceIntegrity> }) {
  const parts = [
    { label: "FIELD-VERIFIED", n: d.verified, color: "#10b981" },
    { label: "CORROBORATED ≥ 2 REPORTS", n: d.corroborated, color: "#38bdf8" },
    { label: "SINGLE, UNCORROBORATED", n: d.single, color: "#71717a" },
    { label: "FLAGGED DUPLICATE", n: d.flaggedDuplicate, color: "#a16207" },
    { label: "FLAGGED FALSE / MALICIOUS", n: d.flaggedFalse, color: "#EF4444" },
  ];
  const total = Math.max(
    1,
    parts.reduce((s, p) => s + p.n, 0),
  );
  const signal = Math.round(((d.verified + d.corroborated) / total) * 100);
  const R = 62;
  const C = 2 * Math.PI * R;
  const offsets = parts.map((_, i) =>
    parts.slice(0, i).reduce((s, p) => s + (p.n / total) * C, 0),
  );
  return (
    <div className="grid h-full grid-cols-[180px_1fr] items-center gap-6">
      <svg
        viewBox="0 0 160 160"
        className="w-full"
        role="img"
        aria-label={`Signal ${signal} percent`}
      >
        <circle
          cx="80"
          cy="80"
          r={R}
          fill="none"
          stroke="rgb(255 255 255 / 5%)"
          strokeWidth="16"
        />
        {parts.map((p, i) => {
          const len = (p.n / total) * C;
          return (
            <circle
              key={p.label}
              cx="80"
              cy="80"
              r={R}
              fill="none"
              stroke={p.color}
              strokeWidth="16"
              strokeDasharray={`${len} ${C - len}`}
              strokeDashoffset={-offsets[i]}
              transform="rotate(-90 80 80)"
            />
          );
        })}
        <text
          x="80"
          y="78"
          textAnchor="middle"
          className="fill-zinc-100 font-mono text-[24px] font-semibold"
        >
          {signal}%
        </text>
        <text
          x="80"
          y="96"
          textAnchor="middle"
          className="fill-zinc-500 font-mono text-[8px] tracking-[0.2em]"
        >
          SIGNAL
        </text>
      </svg>
      <div className="flex flex-col gap-2.5">
        {parts.map((p) => (
          <Row
            key={p.label}
            label={p.label}
            n={p.n}
            color={p.color}
            pct={(p.n / total) * 100}
          />
        ))}
        <div className="my-1 border-t border-white/10" />
        <Row
          label="DUPLICATE SUBMISSIONS MERGED"
          n={d.mergedSubmissions}
          color="#F59E0B"
          note="absorbed as corroboration, not new items"
        />
        <Row
          label="LOW-TRUST REPORTER ITEMS"
          n={d.lowTrust}
          color="#EF4444"
          note="weight < 0.80×, down-ranked"
        />
      </div>
    </div>
  );
}

function Row({
  label,
  n,
  color,
  pct,
  note,
}: {
  label: string;
  n: number;
  color: string;
  pct?: number;
  note?: string;
}) {
  return (
    <div className="grid grid-cols-[10px_1fr_auto] items-center gap-2 text-[10px]">
      <span className="size-2.5" style={{ background: color }} />
      <span className="truncate text-zinc-300">
        {label}
        {note && <span className="ml-2 text-[9px] text-zinc-600">{note}</span>}
      </span>
      <span className="text-zinc-100 tabular-nums">
        {n}
        {pct !== undefined && (
          <span className="ml-1.5 text-zinc-500">{Math.round(pct)}%</span>
        )}
      </span>
    </div>
  );
}

function Big({
  label,
  value,
  tone,
}: {
  label: string;
  value: React.ReactNode;
  tone: string;
}) {
  return (
    <div className="border border-white/10 px-2 py-1.5">
      <div className="truncate text-[8px] tracking-[0.15em] text-zinc-500">
        {label}
      </div>
      <div className={cn("text-xl font-semibold tabular-nums", tone)}>
        {value}
      </div>
    </div>
  );
}

function Empty() {
  return (
    <div className="grid h-full place-items-center text-[10px] text-zinc-600">
      <Download className="mb-1 size-4" />
      No open cases
    </div>
  );
}
