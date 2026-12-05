"use client";
import { useMemo, useState } from "react";
import { ArrowRight, CheckCircle2, Download, FileClock, Gavel, HardHat, IndianRupee, Lock, ScrollText, ShieldCheck, Siren, Truck } from "lucide-react";
import { LEDGER_KINDS, type LedgerActor, type LedgerEntry, type LedgerKind } from "@/lib/domain";
import { anonymizedRiskFeed } from "@/lib/analytics";
import { citizenRtiRequests, contractorScorecard, isFulfilled, ledgerCsv, RTI_DAYS, RTI_REQUESTS, rtiDaysLeft, rtiPacket, rtiScope, SUBSCRIBERS, ZERO_PII, type RtiRequest } from "@/lib/compliance";
import { inr, type Triaged } from "@/lib/triage";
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
  const contractors = useMemo(() => contractorScorecard(queue, ledger), [queue, ledger]);
  const recoverable = contractors.reduce((s, c) => s + c.recoverableInr, 0);

  function fulfil(r: RtiRequest) {
    const p = rtiPacket(r, queue, ledger, now);
    const base = `mng-${r.id.replace(/\//g, "-").toLowerCase()}-${stamp()}`;
    download(`${base}.json`, JSON.stringify(p.json, null, 2), "application/json");
    download(`${base}.csv`, p.csv, "text/csv");
    onLog({ actor: "RTI DESK", kind: "POLICY", action: "RTI fulfilled", assetId: r.id, justification: `Audit packet exported: ${p.cases} case${p.cases === 1 ? "" : "s"}, ${p.events} ledger event${p.events === 1 ? "" : "s"} (CSV + JSON)` });
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-4 px-5 py-4 font-sans">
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
        <Kpi icon={IndianRupee} label="Recoverable (DLP)" value={`₹${(recoverable / 1e5).toFixed(1)} L`} iconTone="text-amber-400" sub="contractor pays" />
        <Kpi icon={Gavel} label="RTI Pending" value={`${pending} / ${requests.length}`} iconTone="text-amber-400" sub={`${filed.length} citizen`} />
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] gap-4">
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

        <div className="grid min-h-0 min-w-0 grid-cols-1 grid-rows-[1fr_1fr_auto] gap-4">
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

          <Card title="Contractor Accountability" subtitle="Repairs that failed inside the defect liability period · illustrative contract records" icon={HardHat}>
            <ul className="h-full divide-y divide-white/[0.06] overflow-y-auto">
              {contractors.length === 0 && <li className="py-4 text-center text-sm text-zinc-500">No open failures on contracted repairs.</li>}
              {contractors.map((c) => (
                <li key={c.contractor}>
                  <button
                    onClick={() => (c.underDlp[0] ? onOpen(c.underDlp[0].id) : undefined)}
                    disabled={!c.underDlp.length}
                    title={c.underDlp.length ? `Open ${c.underDlp[0].id} Decision Packet` : undefined}
                    className="flex w-full items-center gap-4 py-2.5 text-left transition-colors duration-200 first:pt-0 enabled:hover:bg-white/[0.03]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[15px] text-zinc-100">{c.contractor}</div>
                      <div className="mt-0.5 truncate text-xs text-zinc-500 tabular-nums">
                        {c.underDlp.length ? `${c.underDlp.length} failed under DLP · ${c.noticed}/${c.underDlp.length} notices issued` : "None failed under DLP"}
                        {c.expired > 0 && ` · ${c.expired} after DLP ended (city pays)`}
                      </div>
                    </div>
                    <span className={cn("shrink-0 font-mono text-sm tabular-nums", c.recoverableInr ? "text-amber-300" : "text-zinc-500")}>{c.recoverableInr ? inr(c.recoverableInr) : "—"}</span>
                  </button>
                </li>
              ))}
            </ul>
          </Card>

          <Subscribers queue={queue} now={now} />
        </div>
      </div>
    </div>
  );
}

function LedgerTable({ rows, now, ids, onOpen }: { rows: LedgerEntry[]; now: number; ids: Set<string>; onOpen: (id: string) => void }) {
  // Narrow screens drop the justification column; it stays in the action tooltip.
  const cols = "grid grid-cols-[100px_88px_92px_minmax(0,1.25fr)_92px_80px_minmax(0,1.25fr)] max-[1600px]:grid-cols-[100px_88px_92px_minmax(0,1fr)_92px_80px] items-center gap-2.5";
  return (
    <div className="flex h-full flex-col">
      <div className={cn(cols, "shrink-0 border-b border-white/10 pb-2 font-mono text-[10px] tracking-[0.15em] text-zinc-500")}>
        <span>TIME IST</span>
        <span>ACTOR</span>
        <span>TYPE</span>
        <span>ACTION</span>
        <span>ASSET</span>
        <span>SCORE · RANK</span>
        <span className="max-[1600px]:hidden">JUSTIFICATION</span>
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto">
        {rows.length === 0 && <li className="p-6 text-center text-sm text-zinc-500">No actions of this type yet.</li>}
        {rows.map((e) => (
          <li key={e.id} className={cn(cols, "animate-in border-b border-white/[0.05] py-2 text-[13px] duration-300 fade-in hover:bg-white/[0.03]")}>
            <span className="font-mono text-xs whitespace-nowrap text-zinc-400 tabular-nums">{time(e.at, now)}</span>
            <span className={cn("truncate font-mono text-[11px] tracking-wide", ACTOR_TONE[e.actor])}>{e.actor}</span>
            <span className={cn("w-fit rounded border px-1.5 py-px font-mono text-[10px] tracking-wider", KIND_TONE[e.kind])}>{e.kind}</span>
            <span className="truncate text-zinc-100" title={e.justification ? `${e.action} · ${e.justification}` : e.action}>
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
            <span className="flex flex-col leading-tight">
              <Change from={e.scoreFrom} to={e.scoreTo} />
              {e.rankTo !== undefined && <Change from={e.rankFrom} to={e.rankTo} rank />}
            </span>
            <span className="truncate text-zinc-400 max-[1600px]:hidden" title={e.justification}>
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

/** Compact strip: illustrative B2B subscribers of the anonymized ward feed. */
function Subscribers({ queue, now }: { queue: Triaged[]; now: number }) {
  const feed = useMemo(() => anonymizedRiskFeed(queue, now), [queue, now]);
  return (
    <section className="min-w-0 rounded-xl border border-white/10 bg-white/[0.025] px-6 py-4 [@media(max-height:820px)]:py-3">
      <div className="flex items-center gap-2.5">
        <ShieldCheck className="size-5 text-zinc-300" />
        <h2 className="text-lg font-semibold whitespace-nowrap text-zinc-50">Anonymized Risk API</h2>
        <span className="min-w-0 truncate text-xs text-zinc-500">illustrative subscribers</span>
        <button
          onClick={() => download(`mng-risk-feed-${stamp()}.json`, JSON.stringify(anonymizedRiskFeed(queue, Date.now()), null, 2), "application/json")}
          className="ml-auto flex shrink-0 items-center gap-1.5 rounded-md border border-white/15 px-2.5 py-1 text-xs whitespace-nowrap text-zinc-200 transition-colors duration-200 hover:bg-white/[0.06]"
        >
          <Download className="size-3.5" /> Sample payload
        </button>
      </div>
      <div className="mt-2.5 grid grid-cols-3 gap-2 [@media(max-height:820px)]:hidden">
        {SUBSCRIBERS.map((s) => (
          <div key={s.segment} title={s.use} className="rounded-lg border border-white/10 bg-white/[0.02] px-3 py-1.5">
            <div className="truncate text-[13px] text-zinc-100">{s.segment}</div>
            <div className="font-mono text-[10px] text-zinc-500 tabular-nums">
              {s.orgs} orgs · {s.cadence} · {s.callsPerDay.toLocaleString("en-IN")}/day
            </div>
          </div>
        ))}
      </div>
      <div className="mt-2 flex items-center gap-x-3 overflow-hidden text-[11px] whitespace-nowrap text-emerald-300" title={ZERO_PII.join(" · ")}>
        <Lock className="size-3 shrink-0" />
        <span className="truncate">{ZERO_PII.join(" · ")}</span>
        <span className="ml-auto shrink-0 text-zinc-500 tabular-nums">
          {feed.wards.length} wards · {feed.incidents.length} incidents
        </span>
      </div>
    </section>
  );
}
