"use client";
import { useMemo, useState } from "react";
import { ArrowRight, CheckCircle2, Download, FileClock, Gavel, Lock, Radio, ScrollText, ShieldCheck, Siren, Truck } from "lucide-react";
import { LEDGER_KINDS, type LedgerActor, type LedgerEntry, type LedgerKind } from "@/lib/domain";
import { anonymizedRiskFeed } from "@/lib/analytics";
import { citizenRtiRequests, isFulfilled, ledgerCsv, RTI_DAYS, RTI_REQUESTS, rtiDaysLeft, rtiPacket, rtiScope, SUBSCRIBERS, ZERO_PII, type RtiRequest } from "@/lib/compliance";
import type { Triaged } from "@/lib/triage";
import { cn } from "@/lib/utils";
import { Card, download, ExportButton, Kpi, stamp } from "./analytics-view";

const KIND_TONE: Record<LedgerKind, string> = {
  DISPATCH: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
  ESCALATION: "border-red-500/40 bg-red-500/10 text-red-300",
  EVIDENCE: "border-sky-500/40 bg-sky-500/10 text-sky-300",
  POLICY: "border-amber-500/40 bg-amber-500/10 text-amber-300",
};
const ACTOR_TONE: Record<LedgerActor, string> = {
  OPERATOR: "text-zinc-200",
  COMMANDER: "text-amber-300",
  "FIELD CREW": "text-emerald-300",
  CITIZEN: "text-sky-300",
  "SENSOR NET": "text-violet-300",
  "SLA TIMER": "text-red-300",
  "RTI DESK": "text-teal-300",
  SYSTEM: "text-zinc-400",
};
const SHOW = 200;
const DAY = 86_400_000;

const time = (t: number, now: number) => {
  const d = new Date(t);
  const hms = d.toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour12: false });
  return now - t < DAY ? hms : `${d.toLocaleDateString("en-GB", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short" })} ${hms.slice(0, 5)}`;
};

export function AuditView({
  ledger,
  queue,
  now,
  onOpen,
  onLog,
}: {
  ledger: LedgerEntry[];
  queue: Triaged[];
  now: number;
  onOpen: (id: string) => void;
  onLog: (e: Omit<LedgerEntry, "id" | "at">) => void;
}) {
  const [filter, setFilter] = useState<LedgerKind | "ALL">("ALL");
  const counts = useMemo(() => Object.fromEntries(LEDGER_KINDS.map((k) => [k, ledger.filter((e) => e.kind === k).length])) as Record<LedgerKind, number>, [ledger]);
  const rows = useMemo(() => (filter === "ALL" ? ledger : ledger.filter((e) => e.kind === filter)).slice(-SHOW).reverse(), [ledger, filter]);
  const ids = useMemo(() => new Set(queue.map((t) => t.id)), [queue]);
  const last24 = ledger.filter((e) => now - e.at < DAY);
  const filed = useMemo(() => citizenRtiRequests(ledger), [ledger]);
  const requests = [...filed, ...RTI_REQUESTS];
  const pending = requests.filter((r) => !isFulfilled(r.id, ledger)).length;

  function fulfil(r: RtiRequest) {
    const p = rtiPacket(r, queue, ledger, now);
    const base = `mng-${r.id.replace(/\//g, "-").toLowerCase()}-${stamp()}`;
    download(`${base}.json`, JSON.stringify(p.json, null, 2), "application/json");
    download(`${base}.csv`, p.csv, "text/csv");
    onLog({ actor: "RTI DESK", kind: "POLICY", action: "RTI fulfilled", assetId: r.id, justification: `Audit packet exported: ${p.cases} case${p.cases === 1 ? "" : "s"}, ${p.events} ledger event${p.events === 1 ? "" : "s"} (CSV + JSON)` });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 px-5 py-4 font-sans">
      <div className="flex shrink-0 items-center gap-4">
        <span className="h-11 w-1 rounded-full bg-amber-500" />
        <div>
          <h1 className="text-[22px] leading-tight font-semibold text-zinc-50">Audit &amp; Compliance</h1>
          <p className="text-sm text-zinc-400">Every operator, field crew, SLA timer and commander action, recorded live and exportable for RTI</p>
        </div>
        <div className="ml-auto flex gap-3">
          <ExportButton icon={Download} label="Export Action Ledger (CSV)" title="Export action ledger (CSV)" onClick={() => download(`mng-action-ledger-${stamp()}.csv`, ledgerCsv(ledger), "text/csv")} />
        </div>
      </div>

      <div className="grid shrink-0 grid-cols-5 gap-4">
        <Kpi icon={ScrollText} label="Ledger Events (24 h)" value={last24.length} sub={`${ledger.length} retained`} />
        <Kpi icon={Truck} label="Dispatch Actions" value={counts.DISPATCH} iconTone="text-emerald-400" />
        <Kpi icon={Siren} label="Escalations" value={counts.ESCALATION} iconTone="text-red-400" sub={`${last24.filter((e) => e.actor === "SLA TIMER").length} by SLA timer`} />
        <Kpi icon={Radio} label="Evidence Events" value={counts.EVIDENCE} iconTone="text-sky-400" />
        <Kpi icon={Gavel} label="RTI Pending" value={`${pending} / ${requests.length}`} iconTone="text-amber-400" sub={`${filed.length} citizen-filed · rest illustrative`} />
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-[1.6fr_1fr] gap-4">
        <Card
          title="Live Command Action Ledger"
          subtitle="Newest first · timestamp, actor, action, asset, score and rank change, justification"
          right={
            <div role="tablist" aria-label="Ledger filter" className="flex gap-1.5">
              {(["ALL", ...LEDGER_KINDS] as const).map((k) => (
                <button
                  key={k}
                  role="tab"
                  aria-selected={filter === k}
                  onClick={() => setFilter(k)}
                  className={cn(
                    "rounded-full border px-3 py-1 font-mono text-[11px] tracking-wider transition-colors duration-200 ease-out",
                    filter === k ? "border-amber-500/70 bg-amber-500/15 text-amber-200" : "border-white/10 text-zinc-400 hover:text-zinc-100",
                  )}
                >
                  {k} <span className="text-zinc-500 tabular-nums">{k === "ALL" ? ledger.length : counts[k]}</span>
                </button>
              ))}
            </div>
          }
        >
          <LedgerTable rows={rows} now={now} ids={ids} onOpen={onOpen} />
        </Card>

        <div className="grid min-h-0 grid-rows-[1.15fr_1fr] gap-4">
          <Card title="Civic RTI Request Queue" subtitle={`Citizen-filed requests arrive live from /citizen · samples illustrative · ${RTI_DAYS}-day reply window`} icon={FileClock}>
            <ul className="h-full divide-y divide-white/[0.06] overflow-y-auto">
              {requests.map((r) => {
                const done = isFulfilled(r.id, ledger);
                const n = rtiScope(r, queue).length;
                const left = rtiDaysLeft(r, now);
                return (
                  <li key={r.id} className="flex items-center gap-4 py-3 first:pt-0">
                    <span className={cn("size-2 shrink-0 rounded-full", done ? "bg-emerald-400" : left <= 7 ? "bg-red-500" : "bg-amber-500")} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[15px] text-zinc-100" title={r.subject}>
                        {r.subject}
                      </div>
                      <div className="mt-0.5 flex items-center gap-2 text-xs text-zinc-500 tabular-nums">
                        {r.receivedAt && <span className="rounded-sm border border-sky-400/40 px-1 font-mono text-[10px] tracking-wider text-sky-300">CITIZEN</span>}
                        <span className="font-mono">{r.id}</span>
                        <span>·</span>
                        <span>
                          {n} case{n === 1 ? "" : "s"}
                        </span>
                        <span>·</span>
                        <span className={done ? "text-emerald-400" : left <= 7 ? "text-red-400" : undefined}>{done ? "fulfilled" : `${left} days left`}</span>
                      </div>
                    </div>
                    <button
                      onClick={() => fulfil(r)}
                      title={done ? "Export the audit packet again (CSV + JSON)" : "Fulfil and export the audit packet (CSV + JSON)"}
                      className={cn(
                        "flex w-[104px] shrink-0 items-center justify-center gap-1.5 rounded-md border py-1.5 text-xs transition-colors duration-200",
                        done ? "border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/10" : "border-amber-500/50 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20",
                      )}
                    >
                      {done ? <CheckCircle2 className="size-3.5" /> : <Download className="size-3.5" />}
                      {done ? "Fulfilled" : "Fulfil"}
                    </button>
                  </li>
                );
              })}
            </ul>
          </Card>

          <Card title="Anonymized Enterprise Risk API" subtitle="Illustrative B2B subscribers · ward-level feed only" icon={ShieldCheck}>
            <Subscribers queue={queue} now={now} />
          </Card>
        </div>
      </div>
    </div>
  );
}

function LedgerTable({ rows, now, ids, onOpen }: { rows: LedgerEntry[]; now: number; ids: Set<string>; onOpen: (id: string) => void }) {
  const cols = "grid grid-cols-[104px_96px_100px_minmax(0,1.1fr)_96px_92px_72px_minmax(0,1.6fr)] items-center gap-3";
  return (
    <div className="flex h-full flex-col">
      <div className={cn(cols, "shrink-0 border-b border-white/10 pb-2 font-mono text-[10px] tracking-[0.15em] text-zinc-500")}>
        <span>TIME IST</span>
        <span>ACTOR</span>
        <span>TYPE</span>
        <span>ACTION</span>
        <span>ASSET</span>
        <span>SCORE</span>
        <span>RANK</span>
        <span>JUSTIFICATION</span>
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto">
        {rows.length === 0 && <li className="p-6 text-center text-sm text-zinc-500">No actions of this type yet.</li>}
        {rows.map((e) => (
          <li key={e.id} className={cn(cols, "animate-in border-b border-white/[0.05] py-2 text-[13px] duration-300 fade-in hover:bg-white/[0.03]")}>
            <span className="font-mono text-xs text-zinc-400 tabular-nums">{time(e.at, now)}</span>
            <span className={cn("truncate font-mono text-[11px] tracking-wide", ACTOR_TONE[e.actor])}>{e.actor}</span>
            <span className={cn("w-fit rounded border px-1.5 py-px font-mono text-[10px] tracking-wider", KIND_TONE[e.kind])}>{e.kind}</span>
            <span className="truncate text-zinc-100" title={e.action}>
              {e.action}
            </span>
            {e.assetId && ids.has(e.assetId) ? (
              <button onClick={() => onOpen(e.assetId!)} className="flex items-center gap-1 truncate text-left font-mono text-xs text-amber-300 hover:text-amber-100" title="Open Decision Packet">
                {e.assetId} <ArrowRight className="size-3 shrink-0" />
              </button>
            ) : (
              <span className="truncate font-mono text-xs text-zinc-400" title={e.assetId}>
                {e.assetId ?? "—"}
              </span>
            )}
            <Change from={e.scoreFrom} to={e.scoreTo} />
            <Change from={e.rankFrom} to={e.rankTo} rank />
            <span className="truncate text-zinc-400" title={e.justification}>
              {e.justification}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Score (higher = more urgent) or rank (lower = earlier in queue) change. */
function Change({ from, to, rank }: { from?: number; to?: number; rank?: boolean }) {
  if (to === undefined) return <span className="text-zinc-600">—</span>;
  const p = rank ? "#" : "";
  if (from === undefined || from === to) return <span className="font-mono text-xs text-zinc-300 tabular-nums">{`${p}${to}`}</span>;
  const up = rank ? to < from : to > from;
  return (
    <span className="font-mono text-xs tabular-nums">
      <span className="text-zinc-500">{`${p}${from}→`}</span>
      <span className={up ? "text-amber-300" : "text-emerald-300"}>{`${p}${to}`}</span>
    </span>
  );
}

function Subscribers({ queue, now }: { queue: Triaged[]; now: number }) {
  const feed = useMemo(() => anonymizedRiskFeed(queue, now), [queue, now]);
  return (
    <div className="flex h-full flex-col gap-3">
      <div className="grid grid-cols-3 gap-2">
        {SUBSCRIBERS.map((s) => (
          <div key={s.segment} className="rounded-lg border border-white/10 bg-white/[0.02] px-3 py-2">
            <div className="text-sm leading-tight font-medium text-zinc-100">{s.segment}</div>
            <div className="mt-1 text-xs leading-snug text-zinc-400">{s.use}</div>
            <div className="mt-1.5 font-mono text-[11px] text-zinc-500 tabular-nums">
              {s.orgs} orgs · every {s.cadence} · {s.callsPerDay.toLocaleString("en-IN")}/day
            </div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1.5">
        {ZERO_PII.map((z) => (
          <span key={z} className="flex items-center gap-1.5 text-xs text-emerald-300">
            <Lock className="size-3" /> {z}
          </span>
        ))}
      </div>
      <div className="mt-auto flex items-center gap-3 border-t border-white/10 pt-2.5 text-xs text-zinc-400">
        <span>
          Live feed now: <span className="text-zinc-100 tabular-nums">{feed.wards.length}</span> wards · <span className="text-zinc-100 tabular-nums">{feed.incidents.length}</span> incidents · {feed.schema}
        </span>
        <button
          onClick={() => download(`mng-risk-feed-${stamp()}.json`, JSON.stringify(anonymizedRiskFeed(queue, Date.now()), null, 2), "application/json")}
          className="ml-auto flex items-center gap-1.5 rounded-md border border-white/15 px-2.5 py-1 text-zinc-200 transition-colors duration-200 hover:bg-white/[0.06]"
        >
          <Download className="size-3.5" /> Sample payload
        </button>
      </div>
    </div>
  );
}
