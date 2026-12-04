"use client";
import { useMemo, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  FileText,
  IndianRupee,
  Layers,
  ShieldCheck,
  Users,
  type LucideIcon,
} from "lucide-react";
import { CATEGORIES, CATEGORY_LABEL, CLOSED, TOTAL_CREWS, type Report } from "@/lib/domain";
import { anonymizedRiskFeed, auditLogCsv, evidenceIntegrity, hazardByWard, lensComparison, resolutionTrend, slaBreakdown } from "@/lib/analytics";
import { inr, type Band, type Triaged } from "@/lib/triage";
import { cn } from "@/lib/utils";

export interface Kpis {
  active: number;
  critical: number;
  breached: number;
  atRisk: number;
  p50: number;
  health: number;
  crews: number;
  backlogInr: number;
}

const BUDGETS = [1_000_000, 1_500_000, 2_500_000];
const EASE = "transition-all duration-300 ease-out";
const BANDS: { id: Band; label: string; color: string }[] = [
  { id: "critical", label: "Critical", color: "#EF4444" },
  { id: "high", label: "High", color: "#F59E0B" },
  { id: "medium", label: "Medium", color: "#38bdf8" },
  { id: "low", label: "Low", color: "#10b981" },
];
const LENS_COLOR: Record<string, string> = { balanced: "#22c55e", safety: "#38bdf8", equity: "#F59E0B" };
const RESPONSE_TARGET_MIN = 30;

function download(name: string, body: string, type: string) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const stamp = () => new Date().toLocaleString("sv-SE", { timeZone: "Asia/Kolkata" }).replace(/[-: ]/g, "").slice(0, 12);
const lakh = (n: number) => `₹${(n / 1e5).toFixed(1)} L`;

export function AnalyticsView({ queue, reports, now, simulated, kpis }: { queue: Triaged[]; reports: Report[]; now: number; simulated: boolean; kpis: Kpis }) {
  const [budget, setBudget] = useState(BUDGETS[1]);
  const open = useMemo(() => queue.filter((t) => !CLOSED.includes(t.status) && t.status !== "rejected"), [queue]);
  const lenses = useMemo(() => lensComparison(reports, now, budget), [reports, now, budget]);
  const trend = useMemo(() => resolutionTrend(queue, now), [queue, now]);
  const integrity = useMemo(() => evidenceIntegrity(reports), [reports]);
  const sla = useMemo(() => slaBreakdown(queue), [queue]);
  const wards = useMemo(() => hazardByWard(queue, 99), [queue]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 px-5 py-4 font-sans">
      {/* Title + exports */}
      <div className="flex shrink-0 items-center gap-4">
        <span className="h-11 w-1 rounded-full bg-amber-500" />
        <div>
          <h1 className="text-[22px] leading-tight font-semibold text-zinc-50">Intelligence &amp; Analytics</h1>
          <p className="text-sm text-zinc-400">
            Explainable prioritization and operational insights · live from the triage store
            {simulated && <span className="ml-2 rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-xs text-amber-300">incl. 500 simulated alerts</span>}
          </p>
        </div>
        <div className="ml-auto flex gap-3">
          <ExportButton icon={Download} label="Export Risk Feed (JSON)" title="Export anonymized risk feed (JSON)" onClick={() => download(`mng-risk-feed-${stamp()}.json`, JSON.stringify(anonymizedRiskFeed(queue, Date.now()), null, 2), "application/json")} />
          <ExportButton icon={FileText} label="Export RTI / Audit Log (CSV)" title="Export RTI / audit log (CSV)" onClick={() => download(`mng-rti-audit-${stamp()}.csv`, auditLogCsv(queue), "text/csv")} />
        </div>
      </div>

      {/* KPI tiles */}
      <div className="grid shrink-0 grid-cols-6 gap-4">
        <Kpi icon={ClipboardList} label="Active Cases" value={kpis.active} sub={`${kpis.critical} critical`} />
        <Kpi
          icon={AlertTriangle}
          iconTone="text-amber-400"
          label="SLA Breached"
          value={kpis.breached}
          tone={kpis.breached ? "text-red-400" : undefined}
          sub={`(${Math.round((kpis.breached / Math.max(1, kpis.active)) * 100)}%) · ${kpis.atRisk} at risk`}
        />
        <Kpi icon={Clock} label="Median Response" value={`${kpis.p50} min`} />
        <Kpi icon={Layers} label="Infra Health Index" value={`${kpis.health} / 100`} tone={kpis.health < 45 ? "text-red-400" : kpis.health < 60 ? "text-amber-400" : "text-emerald-400"} />
        <Kpi icon={Users} label="Crews Deployed" value={`${kpis.crews} / ${TOTAL_CREWS}`} />
        <Kpi icon={IndianRupee} label="Repair Backlog" value={lakh(kpis.backlogInr)} />
      </div>

      {/* Row 1 */}
      <div className="grid min-h-0 flex-1 grid-cols-[2fr_3fr] gap-4">
        <Card title="Priority Distribution" subtitle="Open infrastructure cases by priority band">
          <PriorityDonut open={open} />
        </Card>
        <Card
          title="Policy Lens Comparison"
          subtitle={`Fund allocation, critical focus and risk coverage across lenses · budget ${inr(budget)}`}
          right={
            <div className="flex flex-col items-end gap-2">
              <Legend items={lenses.map((l) => ({ label: l.label, color: LENS_COLOR[l.id] }))} />
              <div className="flex gap-1">
                {BUDGETS.map((b) => (
                  <button
                    key={b}
                    onClick={() => setBudget(b)}
                    className={cn(
                      "rounded-md border px-2 py-0.5 text-xs tabular-nums transition-colors duration-200 ease-out",
                      b === budget ? "border-amber-500/70 bg-amber-500/15 text-amber-300" : "border-white/10 text-zinc-500 hover:text-zinc-200",
                    )}
                  >
                    ₹{b / 1e5}L
                  </button>
                ))}
              </div>
            </div>
          }
        >
          <LensBars lenses={lenses} budget={budget} />
        </Card>
      </div>

      {/* Row 2 */}
      <div className="grid min-h-0 flex-1 grid-cols-[4fr_3fr] gap-4">
        <Card
          title="Resolution Performance"
          subtitle="Issue resolution trend and SLA compliance (last 7 days · illustrative baseline + live today)"
          right={
            <Legend
              items={[
                { label: "Resolved", color: "#22c55e" },
                { label: "Reported", color: "#38bdf8" },
                { label: "SLA Compliance", color: "#F59E0B", dashed: true },
              ]}
            />
          }
        >
          <TrendChart days={trend} />
        </Card>
        <Card title="Key Insights" icon={BarChart3}>
          <Insights kpis={kpis} sla={sla} integrity={integrity} wards={wards} />
        </Card>
      </div>
    </div>
  );
}

function ExportButton({ icon: Icon, label, title, onClick }: { icon: LucideIcon; label: string; title: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      aria-label={title}
      className="flex h-10 items-center gap-2.5 rounded-lg border border-white/15 bg-white/[0.03] px-4 text-sm text-zinc-100 transition-colors duration-200 ease-out hover:border-white/30 hover:bg-white/[0.07]"
    >
      <Icon className="size-4 text-zinc-300" /> {label}
    </button>
  );
}

function Kpi({ icon: Icon, iconTone, label, value, sub, tone }: { icon: LucideIcon; iconTone?: string; label: string; value: React.ReactNode; sub?: string; tone?: string }) {
  return (
    <div className="flex items-center gap-4 rounded-xl border border-white/10 bg-white/[0.03] px-5 py-3.5">
      <Icon className={cn("size-7 shrink-0 stroke-[1.5]", iconTone ?? "text-zinc-300")} />
      <div className="min-w-0">
        <div className="text-sm text-zinc-400">{label}</div>
        <div className="flex items-baseline gap-2">
          <span className={cn("text-2xl font-semibold text-zinc-50 tabular-nums", EASE, tone)}>{value}</span>
          {sub && <span className="truncate text-xs text-zinc-500 tabular-nums">{sub}</span>}
        </div>
      </div>
    </div>
  );
}

function Card({ title, subtitle, icon: Icon, right, children }: { title: string; subtitle?: string; icon?: LucideIcon; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="flex min-h-0 flex-col rounded-xl border border-white/10 bg-white/[0.025] px-6 py-5">
      <header className="flex shrink-0 items-start gap-4">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2.5 text-lg font-semibold text-zinc-50">
            {Icon && <Icon className="size-5 text-zinc-300" />}
            {title}
          </h2>
          {subtitle && <p className="mt-0.5 text-sm text-zinc-400">{subtitle}</p>}
        </div>
        {right && <div className="ml-auto shrink-0">{right}</div>}
      </header>
      <div className="mt-4 min-h-0 flex-1">{children}</div>
    </section>
  );
}

function Legend({ items }: { items: { label: string; color: string; dashed?: boolean }[] }) {
  return (
    <div className="flex gap-5 text-sm text-zinc-300">
      {items.map((i) => (
        <span key={i.label} className="flex items-center gap-2">
          {i.dashed ? <span className="w-5 border-t-2 border-dashed" style={{ borderColor: i.color }} /> : <span className="size-3 rounded-sm" style={{ background: i.color }} />}
          {i.label}
        </span>
      ))}
    </div>
  );
}

// ---- Priority distribution: donut + legend ----
function PriorityDonut({ open }: { open: Triaged[] }) {
  const parts = BANDS.map((b) => ({ ...b, n: open.filter((t) => t.band === b.id).length }));
  const total = Math.max(1, open.length);
  const R = 62;
  const C = 2 * Math.PI * R;
  const offsets = parts.map((_, i) => parts.slice(0, i).reduce((s, p) => s + (p.n / total) * C, 0));
  return (
    <div className="grid h-full grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] items-center gap-8">
      <svg viewBox="0 0 160 160" className="mx-auto max-h-full w-full max-w-[250px]" role="img" aria-label={`${open.length} open cases by priority`}>
        <circle cx="80" cy="80" r={R} fill="none" stroke="rgb(255 255 255 / 6%)" strokeWidth="20" />
        {parts.map((p, i) => {
          const len = (p.n / total) * C;
          return (
            <circle
              key={p.id}
              cx="80"
              cy="80"
              r={R}
              fill="none"
              stroke={p.color}
              strokeWidth="20"
              strokeDasharray={`${len} ${C - len}`}
              strokeDashoffset={-offsets[i]}
              transform="rotate(-90 80 80)"
              className="transition-[stroke-dasharray,stroke-dashoffset] duration-300 ease-out"
            />
          );
        })}
        <text x="80" y="84" textAnchor="middle" className="fill-zinc-50 text-[34px] font-semibold tabular-nums">
          {open.length}
        </text>
        <text x="80" y="102" textAnchor="middle" className="fill-zinc-400 text-[10px] tracking-[0.15em]">
          CASES
        </text>
      </svg>
      <div className="divide-y divide-white/10">
        {parts.map((p) => (
          <div key={p.id} className="flex items-center gap-3 py-3 text-[15px]">
            <span className="size-3.5 rounded-sm" style={{ background: p.color }} />
            <span className="flex-1 text-zinc-200">{p.label}</span>
            <span className="w-12 text-right font-semibold text-zinc-50 tabular-nums">{p.n}</span>
            <span className="w-12 text-right text-zinc-400 tabular-nums">{Math.round((p.n / total) * 100)}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---- Policy lens comparison: grouped horizontal bars on one % axis ----
type Lens = ReturnType<typeof lensComparison>[number];

function LensBars({ lenses, budget }: { lenses: Lens[]; budget: number }) {
  const metrics: { label: string; pct: (l: Lens) => number; value: (l: Lens) => string }[] = [
    { label: "Funded Repairs", pct: (l) => (l.funded / Math.max(1, l.open)) * 100, value: (l) => `${l.funded} / ${l.open}` },
    { label: "Committed (₹L)", pct: (l) => (l.fundedCostInr / budget) * 100, value: (l) => `${(l.fundedCostInr / 1e5).toFixed(2)} L` },
    { label: "Critical Funded", pct: (l) => (l.criticalFunded / Math.max(1, l.criticalOpen)) * 100, value: (l) => `${l.criticalFunded} / ${l.criticalOpen}` },
    { label: "Cascade Risk Covered", pct: (l) => l.riskCoveredPct, value: (l) => `${l.riskCoveredPct}%` },
  ];
  return (
    <div className="flex h-full flex-col">
      <div className="relative min-h-0 flex-1">
        {/* gridlines over the bar column only */}
        <div className="pointer-events-none absolute inset-y-0 right-[100px] left-[186px] border-l border-white/20">
          {[20, 40, 60, 80, 100].map((t) => (
            <span key={t} className="absolute inset-y-0 border-l border-white/[0.06]" style={{ left: `${t}%` }} />
          ))}
        </div>
        <div className="flex h-full flex-col justify-around">
          {metrics.map((m) => (
            <div key={m.label} className="grid grid-cols-[170px_1fr_84px] items-center gap-x-4">
              <span className="text-right text-[15px] text-zinc-200">{m.label}</span>
              <div className="flex flex-col gap-1">
                {lenses.map((l) => (
                  <div key={l.id} className="h-2.5">
                    <div className={cn("h-full rounded-r-sm", EASE)} style={{ width: `${Math.min(100, Math.max(0.5, m.pct(l)))}%`, background: LENS_COLOR[l.id] }} />
                  </div>
                ))}
              </div>
              <div className="flex flex-col text-right text-xs leading-[14px] text-zinc-300 tabular-nums">
                {lenses.map((l) => (
                  <span key={l.id}>{m.value(l)}</span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-[170px_1fr_84px] gap-x-4 pt-2 text-sm text-zinc-400 tabular-nums">
        <span />
        <div className="relative h-4">
          {[0, 20, 40, 60, 80, 100].map((t) => (
            <span key={t} className="absolute -translate-x-1/2" style={{ left: `${t}%` }}>
              {t}%
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

// ---- Resolution trend: lines in a stretched SVG, dots and labels in HTML so they stay round ----
type Day = ReturnType<typeof resolutionTrend>[number];

function TrendChart({ days }: { days: Day[] }) {
  const maxY = Math.max(10, Math.ceil(Math.max(...days.map((d) => d.reported)) / 10) * 10);
  const x = (i: number) => 4 + (i * 92) / (days.length - 1);
  const y = (v: number) => 100 - (v / maxY) * 100;
  const ys = (p: number) => 100 - ((Math.min(100, Math.max(70, p)) - 70) / 30) * 100;
  const path = (f: (d: Day) => number) => days.map((d, i) => `${i ? "L" : "M"}${x(i)},${f(d)}`).join(" ");
  const leftTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(maxY * f));
  return (
    <div className="flex h-full flex-col">
      <div className="grid min-h-0 flex-1 grid-cols-[36px_1fr_48px] gap-3">
        <div className="relative text-right text-sm text-zinc-400 tabular-nums">
          {leftTicks.map((t) => (
            <span key={t} className="absolute right-0 translate-y-1/2" style={{ bottom: `${(t / maxY) * 100}%` }}>
              {t}
            </span>
          ))}
        </div>
        <div className="relative border-b border-l border-white/20">
          {leftTicks.slice(1).map((t) => (
            <span key={t} className="absolute inset-x-0 border-t border-white/[0.06]" style={{ bottom: `${(t / maxY) * 100}%` }} />
          ))}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
            <defs>
              <linearGradient id="reported-fill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d={`${path((d) => y(d.reported))} L${x(days.length - 1)},100 L${x(0)},100 Z`} fill="url(#reported-fill)" />
            <path d={path((d) => y(d.reported))} fill="none" stroke="#38bdf8" strokeWidth="2" vectorEffect="non-scaling-stroke" />
            <path d={path((d) => y(d.resolved))} fill="none" stroke="#22c55e" strokeWidth="2" vectorEffect="non-scaling-stroke" />
            <path d={path((d) => ys(d.slaPct))} fill="none" stroke="#F59E0B" strokeWidth="2" strokeDasharray="6 5" vectorEffect="non-scaling-stroke" />
          </svg>
          {days.map((d, i) => (
            <div key={d.label}>
              <Dot left={x(i)} top={y(d.reported)} color="#38bdf8" title={`${d.label}: ${d.reported} reported`} />
              <Dot left={x(i)} top={y(d.resolved)} color="#22c55e" title={`${d.label}: ${d.resolved} resolved`} />
              <Dot left={x(i)} top={ys(d.slaPct)} color="#F59E0B" title={`${d.label}: ${d.slaPct}% SLA compliance`} />
            </div>
          ))}
        </div>
        <div className="relative text-sm text-zinc-400 tabular-nums">
          {[70, 75, 80, 85, 90, 95, 100].map((p) => (
            <span key={p} className="absolute left-0 translate-y-1/2" style={{ bottom: `${((p - 70) / 30) * 100}%` }}>
              {p}%
            </span>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-[36px_1fr_48px] gap-3 pt-2 text-sm text-zinc-300">
        <span />
        <div className="relative h-5">
          {days.map((d, i) => (
            <span key={d.label} className={cn("absolute -translate-x-1/2 whitespace-nowrap", i === days.length - 1 && "font-semibold text-zinc-50")} style={{ left: `${x(i)}%` }}>
              {i === days.length - 1 ? "Today" : d.label}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function Dot({ left, top, color, title }: { left: number; top: number; color: string; title: string }) {
  return <span title={title} className={cn("absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-[#0c0d10]", EASE)} style={{ left: `${left}%`, top: `${top}%`, background: color }} />;
}

// ---- Key insights ----
function Insights({
  kpis,
  sla,
  integrity,
  wards,
}: {
  kpis: Kpis;
  sla: ReturnType<typeof slaBreakdown>;
  integrity: ReturnType<typeof evidenceIntegrity>;
  wards: ReturnType<typeof hazardByWard>;
}) {
  const escalated = sla.rows.slice(1).reduce((s, r) => s + r.ok + r.atRisk + r.breached, 0);
  const judged = integrity.verified + integrity.corroborated + integrity.single + integrity.flaggedDuplicate + integrity.flaggedFalse;
  const signal = Math.round(((integrity.verified + integrity.corroborated) / Math.max(1, judged)) * 100);
  const top = [...wards].sort((a, b) => b.meanScore - a.meanScore || b.total - a.total)[0];
  const topCats = top
    ? CATEGORIES.filter((c) => top.byCategory[c])
        .sort((a, b) => top.byCategory[b] - top.byCategory[a])
        .slice(0, 2)
        .map((c) => CATEGORY_LABEL[c].toLowerCase())
        .join(" + ")
    : "";
  const items: { icon: LucideIcon; tone: string; title: string; sub: string }[] = [
    kpis.breached
      ? {
          icon: AlertTriangle,
          tone: "text-red-400 bg-red-500/10",
          title: `${kpis.breached} critical case${kpis.breached === 1 ? "" : "s"} breached the 72 h SLA`,
          sub: `${kpis.atRisk} more at risk < 24 h · ${escalated} escalated past Ward Engineer`,
        }
      : { icon: CheckCircle2, tone: "text-emerald-400 bg-emerald-500/10", title: "No critical SLA breaches", sub: `${kpis.atRisk} at risk < 24 h · auto-escalation armed` },
    {
      icon: ShieldCheck,
      tone: "text-emerald-400 bg-emerald-500/10",
      title: `${signal}% evidence integrity`,
      sub: `${integrity.verified} verified, ${integrity.corroborated} corroborated (≥ 2 reports) · ${integrity.mergedSubmissions} duplicates merged`,
    },
    top
      ? {
          icon: Layers,
          tone: "text-sky-400 bg-sky-500/10",
          title: `${top.locality} (W${top.ward}) highest risk${top.corridor ? " · flood / accident corridor" : ""}`,
          sub: `Mean priority score ${top.meanScore} · ${top.total} open (${topCats})`,
        }
      : { icon: Layers, tone: "text-sky-400 bg-sky-500/10", title: "No open hazards", sub: "All wards clear" },
    {
      icon: Clock,
      tone: "text-amber-400 bg-amber-500/10",
      title: `Median response: ${kpis.p50} min`,
      sub: `${kpis.p50 <= RESPONSE_TARGET_MIN ? `Within target (≤ ${RESPONSE_TARGET_MIN} min)` : `Above the ${RESPONSE_TARGET_MIN} min target`} · ${TOTAL_CREWS - kpis.crews} crews available`,
    },
  ];
  return (
    <div className="flex h-full flex-col gap-2.5">
      {items.map((it) => (
        <div key={it.title} className="flex flex-1 items-center gap-4 rounded-lg border border-white/10 bg-white/[0.02] px-4 transition-colors duration-200 hover:bg-white/[0.05]">
          <span className={cn("grid size-10 shrink-0 place-items-center rounded-lg", it.tone)}>
            <it.icon className="size-5" />
          </span>
          <div className="min-w-0">
            <div className="truncate text-[15px] font-semibold text-zinc-50">{it.title}</div>
            <div className="truncate text-sm text-zinc-400">{it.sub}</div>
          </div>
        </div>
      ))}
    </div>
  );
}
