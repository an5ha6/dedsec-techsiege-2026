"use client";
import { useEffect, useMemo, useState } from "react";
import { Activity, BarChart3, Check, Copy, ExternalLink, FileText, Map as MapIcon, Radio, RotateCcw, ScrollText, Siren, Smartphone, Terminal } from "lucide-react";
import { CATEGORY_LABEL, CLOSED, TOTAL_CREWS, locality, type Category, type LedgerEntry, type Report } from "@/lib/domain";
import { applyPatch, buildQueue, cluster, DEFAULT_WEIGHTS, FACTOR_LABEL, generateAlerts, median, parseCommand, POLICIES, type Patch, type PolicyId, type Weights } from "@/lib/triage";
import { clientEntry, mergeLedger, patchReport, useReports } from "@/lib/use-reports";
import { cn } from "@/lib/utils";
import { TacticalMap, type CrewRoute, type Tiles } from "./tactical-map";
import { OpticalFeed } from "./optical-feed";
import { MonsoonWatch } from "./monsoon-watch";
import { drillForecast, offlineForecast, RAIN_THRESHOLD_MM, type Forecast } from "@/lib/forecast";
import { formatIn, nextForwards } from "@/lib/analytics";
import { DLP_NOTICE, noticeIssued } from "@/lib/compliance";
import { AnalyticsView } from "./analytics-view";
import { AuditView } from "./audit-view";
import { TriageDrawer } from "./triage-drawer";
import { Declarations } from "./declarations";

interface Sim {
  reports: Report[];
  ms: number;
  clusters: number;
}

export function CommandCenter() {
  const { reports, setReports, link, last, now, ledger, setLedger } = useReports();
  const [weights, setWeightsRaw] = useState<Weights>(DEFAULT_WEIGHTS);
  const [equity, setEquity] = useState(0);
  const [category, setCategory] = useState<Category | null>(null);
  const [loc, setLoc] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focus, setFocus] = useState<{ lat: number; lng: number; zoom: number; nonce: number } | null>(null);
  const [sim, setSim] = useState<Sim | null>(null);
  const [cmd, setCmd] = useState("");
  const [reply, setReply] = useState("");
  const [replyOpen, setReplyOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [tiles, setTiles] = useState<Tiles>("loading");
  const [lan, setLan] = useState<string>("");
  const [pub, setPub] = useState<string | null>(null);
  const [hosted, setHosted] = useState(false);
  const [copied, setCopied] = useState(false);
  const [view, setView] = useState<"map" | "intel" | "audit">("map");
  const [decl, setDecl] = useState(false);
  const [clock, setClock] = useState("");
  const [forecast, setForecast] = useState<Forecast | null>(null);
  const [drill, setDrill] = useState(false);

  useEffect(() => {
    const tick = () => setClock(new Date().toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata" }));
    tick();
    const t = setInterval(tick, 1000);
    // Re-read every 20 s: a restarted tunnel gets a new public link and the header follows it.
    const share = () =>
      fetch("/api/lan")
        .then((r) => r.json())
        .then((d: { url: string; public: string | null; hosted?: boolean }) => {
          setLan(d.url);
          setPub(d.public);
          setHosted(!!d.hosted);
        })
        .catch(() => setLan(`${location.origin}/field`));
    share();
    const s = setInterval(share, 20_000);
    const rain = () =>
      fetch("/api/forecast")
        .then((r) => r.json())
        .then((f: Forecast) => setForecast(f))
        .catch(() => setForecast(offlineForecast(Date.now())));
    rain();
    const w = setInterval(rain, 30 * 60_000);
    return () => {
      clearInterval(t);
      clearInterval(s);
      clearInterval(w);
    };
  }, []);

  // Commander replies show as a short-lived toast under the command bar instead of a permanent header line.
  useEffect(() => {
    if (!replyOpen) return;
    const t = setTimeout(() => setReplyOpen(false), 7000);
    return () => clearTimeout(t);
  }, [replyOpen, reply]);
  function say(msg: string) {
    setReply(msg);
    setReplyOpen(true);
  }

  // New field evidence: select it (adjust-state-during-render, no effect needed).
  const [seenLast, setSeenLast] = useState(last);
  if (last !== seenLast) {
    setSeenLast(last);
    if (last) setSelectedId(last.report.id);
  }

  function setLens(id: PolicyId) {
    const p = POLICIES.find((x) => x.id === id)!;
    setWeightsRaw(p.weights);
    setEquity(p.equity);
  }
  /** Record a browser-side action in the shared ledger (shown at once, confirmed over SSE). */
  function log(e: Omit<LedgerEntry, "id" | "at">) {
    setLedger((l) => mergeLedger(l, [clientEntry(e)]));
  }
  function setWeights(w: Weights) {
    setWeightsRaw(w);
  }

  const weather = useMemo(() => (drill ? drillForecast(0) : forecast), [drill, forecast]);
  const rain48 = weather?.rain48 ?? 0;
  const allReports = useMemo(() => (sim ? [...reports, ...sim.reports] : reports), [reports, sim]);
  const fullQueue = useMemo(() => buildQueue(allReports, { weights, equity, now, rain48 }), [allReports, weights, equity, now, rain48]);
  // Same queue without the forecast, to show which drains the rain moved up.
  const dryRank = useMemo(() => {
    if (rain48 < RAIN_THRESHOLD_MM || view !== "map") return null;
    return new Map(buildQueue(allReports, { weights, equity, now }).map((t, i) => [t.id, i]));
  }, [allReports, weights, equity, now, rain48, view]);
  const boosted = fullQueue.filter((t) => !CLOSED.includes(t.status) && t.adjustments.some((a) => a.label.startsWith("Monsoon")));
  const moved = dryRank ? fullQueue.filter((t, i) => boosted.includes(t) && i < (dryRank.get(t.id) ?? i)).length : 0;
  const forwards = nextForwards(fullQueue, 1);
  const queue = useMemo(
    () => fullQueue.filter((t) => (!category || t.category === category) && (!loc || t.locality === loc)),
    [fullQueue, category, loc],
  );
  const clusters = useMemo(() => (sim ? cluster(fullQueue) : []), [sim, fullQueue]);
  const selected = queue.find((t) => t.id === selectedId) ?? queue[0] ?? null;

  const active = fullQueue.filter((t) => !CLOSED.includes(t.status));
  const breached = active.filter((t) => t.sla.state === "breached").length;
  const atRisk = active.filter((t) => t.sla.state === "at-risk").length;
  const p50 = median(active.map((t) => t.etaMin));
  const real = allReports.filter((r) => r.status !== "rejected");
  const health = Math.round(100 - real.reduce((s, r) => s + (r.status === "resolved" ? 10 : r.condition), 0) / Math.max(real.length, 1));
  const crews = Math.min(TOTAL_CREWS, fullQueue.filter((t) => t.status === "dispatched").length);
  const critical = active.filter((t) => t.band === "critical").length;
  const routes = useMemo<CrewRoute[]>(
    () =>
      fullQueue
        .filter((t) => t.status === "dispatched" && !t.id.startsWith("SIM-"))
        .slice(0, 8)
        .map((t) => ({ id: t.id, depot: t.depot, to: [t.lat, t.lng], etaMin: t.etaMin })),
    [fullQueue],
  );

  function act(id: string, p: Patch, by: { actor: "OPERATOR" | "COMMANDER"; reason?: string } = { actor: "OPERATOR" }) {
    // optimistic local update keeps the demo working if the server link drops
    const at = Date.now();
    const patch = (r: Report) => (r.id === id ? applyPatch(r, p, at) : r);
    if (id.startsWith("SIM-") || link !== "live") {
      // simulated items live only in this browser; offline the server cannot record either
      const kind = p.escalate ? "ESCALATION" : p.flag || p.status === "verified" ? "EVIDENCE" : "DISPATCH";
      log({ ...by, kind, action: p.flag ? `flagged ${p.flag}` : p.escalate ? "escalated" : `status → ${p.status}`, assetId: id, justification: by.reason ?? p.escalate ?? "Operator action" });
    }
    if (id.startsWith("SIM-")) return setSim((s) => s && { ...s, reports: s.reports.map(patch) });
    setReports((rs) => rs.map(patch));
    patchReport({ id, ...p, actor: by.actor, reason: by.reason });
  }

  /** Jump from analytics or the ledger to a case's Decision Packet on the map. */
  function openPacket(id: string) {
    setCategory(null);
    setLoc(null);
    setView("map");
    select(id);
  }

  function toggleDrill() {
    const on = !drill;
    setDrill(on);
    const f = on ? drillForecast(0) : forecast;
    say(on ? `Monsoon drill: ${Math.round(f?.rain48 ?? 0)} mm in 48 h. Drains at flood risk move up the queue.` : "Monsoon drill ended. Back to the live forecast.");
    log({ actor: "OPERATOR", kind: "POLICY", action: on ? "monsoon drill on" : "monsoon drill off", justification: on ? `Illustrative ${Math.round(f?.rain48 ?? 0)} mm / 48 h scenario applied to drain priority` : "Live forecast restored" });
  }

  function select(id: string) {
    setSelectedId(id);
    const t = fullQueue.find((q) => q.id === id);
    if (t) setFocus({ lat: t.lat, lng: t.lng, zoom: 15, nonce: Date.now() });
  }

  function stress() {
    if (sim) {
      setSim(null);
      say("Simulation cleared.");
      log({ actor: "OPERATOR", kind: "POLICY", action: "simulation cleared", justification: "500 synthetic alerts removed" });
      return;
    }
    const t0 = performance.now();
    const alerts = generateAlerts(500, 2026, now);
    const q = buildQueue([...reports, ...alerts], { weights, equity, now, rain48 });
    const cl = cluster(q);
    const ms = performance.now() - t0;
    setSim({ reports: alerts, ms, clusters: cl.length });
    log({ actor: "OPERATOR", kind: "EVIDENCE", action: "stress test: 500 alerts", justification: `Triaged + clustered in ${ms.toFixed(1)} ms` });
    say(`500 alerts triaged + clustered in ${ms.toFixed(2)} ms → ${cl.filter((c) => c.count >= 3).length} hotspots, ${q.filter((x) => x.band === "critical").length} critical.`);
    setFocus({ lat: 12.9, lng: 74.85, zoom: 12, nonce: Date.now() });
  }

  async function resetDemo() {
    if (!confirm("Reset the demo? All new reports, status changes and ledger entries are cleared and the seed reports come back. Phones see it too.")) return;
    try {
      const res = await fetch("/api/simulate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "SEED" }) });
      if (!res.ok) throw new Error(String(res.status));
      const d = (await res.json()) as { reports: Report[]; ledger: LedgerEntry[] };
      setReports(d.reports);
      setLedger(d.ledger);
      setSim(null);
      setSelectedId(null);
      say(`Demo reset: ${d.reports.length} seed reports restored.`);
    } catch {
      say("Reset failed: server not reachable.");
    }
  }

  function run(e: React.FormEvent) {
    e.preventDefault();
    const c = parseCommand(cmd);
    const by = { actor: "COMMANDER" as const, reason: `Commander: "${cmd.trim().slice(0, 60)}"` };
    let msg: string;
    let policy: string | null = null;
    if (c.kind === "category") {
      setCategory(c.category);
      setLoc(null);
      const top = fullQueue.find((t) => t.category === c.category && !CLOSED.includes(t.status));
      msg = `Queue filtered to ${CATEGORY_LABEL[c.category]}. Top: ${top ? `${top.id} (${top.score}) ${top.locality}` : "none"}.`;
      policy = `filter → ${CATEGORY_LABEL[c.category]}`;
      if (top) select(top.id);
    } else if (c.kind === "focus") {
      const l = locality(c.locality);
      setLoc(l.name);
      setCategory(null);
      setFocus({ lat: l.lat, lng: l.lng, zoom: 15, nonce: Date.now() });
      const n = fullQueue.filter((t) => t.locality === l.name && !CLOSED.includes(t.status)).length;
      msg = `Focused ${l.name} (ward ${l.ward}): ${n} open case${n === 1 ? "" : "s"}.`;
      policy = `focus → ${l.name}`;
    } else if (c.kind === "dispatch") {
      const pool = queue.filter((t) => t.dispatchReady && (t.status === "open" || t.status === "verified"));
      const crit = pool.filter((t) => t.band === "critical");
      const picks = (crit.length ? crit : pool).slice(0, Math.min(c.count, TOTAL_CREWS - crews));
      picks.forEach((t) => act(t.id, { status: "dispatched" }, { ...by, reason: `${by.reason} · ${t.depot.name}, ETA ${t.etaMin} min` }));
      msg = picks.length ? `Dispatched ${picks.length} crew${picks.length > 1 ? "s" : ""}: ${picks.map((t) => `${t.id} from ${t.depot.name} (ETA ${t.etaMin} min)`).join(", ")}.` : "No dispatch-ready items (or all crews busy).";
    } else if (c.kind === "weight") {
      setWeights({ ...weights, [c.factor]: 60 });
      msg = `Re-ranked with ${FACTOR_LABEL[c.factor]} weighted up.`;
      policy = `weight ↑ ${FACTOR_LABEL[c.factor]}`;
    } else if (c.kind === "lens") {
      setLens(c.policy);
      const p = POLICIES.find((x) => x.id === c.policy)!;
      msg = `Policy lens: ${p.label}. ${p.blurb}.`;
      policy = `lens → ${p.label}`;
    } else if (c.kind === "escalate") {
      const due = active.filter((t) => (t.sla.state === "at-risk" || t.sla.state === "breached") && (t.escalationLevel ?? 0) < 2 && !t.id.startsWith("SIM-"));
      due.forEach((t) => act(t.id, { escalate: t.sla.state === "breached" ? "Commander: 72 h SLA breached" : "Commander: SLA at risk, escalate before breach" }, by));
      msg = due.length ? `Escalated ${due.length}: ${due.map((t) => t.id).join(", ")}.` : "Nothing at risk or breached.";
    } else if (c.kind === "reset") {
      setCategory(null);
      setLoc(null);
      setLens("balanced");
      setFocus({ lat: 12.9141, lng: 74.856, zoom: 13, nonce: Date.now() });
      msg = "Filters and weights reset.";
      policy = "filters + weights reset";
    } else msg = "Unknown command. Try: prioritize drains · focus Kodialbail · dispatch top critical · safety first · escalate overdue · reset";
    say(msg);
    if (policy) log({ actor: "COMMANDER", kind: "POLICY", action: policy, justification: `${by.reason} → ${msg}`.slice(0, 240) });
    setCmd("");
  }

  const filterLabel = category ? CATEGORY_LABEL[category].toUpperCase() : loc ? loc.toUpperCase() : null;

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#07080A] text-zinc-200">
      {/* Top bar */}
      <header className="flex h-12 shrink-0 items-center gap-4 border-b border-white/10 px-4">
        <div className="flex items-center gap-2 font-mono text-[13px] font-semibold tracking-[0.2em]">
          <span className="grid size-6 place-items-center border border-amber-500/60 text-amber-400">
            <Activity className="size-3.5" />
          </span>
          MNG<span className="text-amber-500">{"//"}</span>INFRA
        </div>

        <div role="tablist" aria-label="Command center view" className="flex h-8 shrink-0 border border-white/10 font-mono text-[10px] tracking-wider">
          {(
            [
              ["map", "TACTICAL MAP", MapIcon],
              ["intel", "ANALYTICS & INTEL", BarChart3],
              ["audit", "AUDIT & COMPLIANCE", ScrollText],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              role="tab"
              aria-selected={view === id}
              onClick={() => setView(id)}
              className={cn("flex items-center gap-1.5 px-2.5 transition-colors duration-200", view === id ? "bg-amber-500/15 text-amber-300" : "text-zinc-500 hover:text-zinc-200")}
            >
              <Icon className="size-3.5" /> {label}
            </button>
          ))}
        </div>

        <div className="relative max-w-xl min-w-0 flex-1">
          <form onSubmit={run} className="flex h-8 items-center gap-2 border border-white/10 bg-white/[0.02] px-2 focus-within:border-amber-500/50">
            <Terminal className="size-3.5 shrink-0 text-amber-500" />
            <input
              value={cmd}
              onChange={(e) => setCmd(e.target.value)}
              placeholder="AI Commander › prioritize drains · focus Kodialbail"
              aria-label="AI Commander command"
              className="h-full min-w-0 flex-1 bg-transparent font-mono text-xs outline-none placeholder:text-zinc-600"
            />
            <kbd className="font-mono text-[10px] text-zinc-600">↵</kbd>
          </form>
          {replyOpen && reply && (
            <div role="status" className="absolute top-10 left-0 z-[700] w-max max-w-full animate-in border border-amber-500/40 bg-[#0b0c0f]/95 px-3 py-2 font-mono text-[11px] text-zinc-200 shadow-xl duration-200 fade-in slide-in-from-top-1">
              {reply}
            </div>
          )}
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-4 font-mono text-[10px] tracking-wider whitespace-nowrap">
          <span
            className="flex items-center gap-1.5 text-zinc-400"
            title={`Live sync: ${link === "live" ? "connected" : link === "offline" ? "reconnecting" : "connecting"} · Map tiles: ${tiles === "online" ? "online" : tiles === "offline" ? "offline grid" : "loading"}`}
          >
            <span className={cn("size-1.5 rounded-full", link === "live" ? "bg-emerald-400" : link === "offline" ? "bg-amber-500" : "bg-zinc-600")} />
            {link === "live" ? "LIVE" : link === "offline" ? "RETRY" : "SYNC"}
            {tiles === "offline" && <span className="ml-1 text-amber-400">· OFFLINE MAP</span>}
          </span>
          <span className="text-zinc-400 tabular-nums">{clock} IST</span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <div className="relative">
            <button
              onClick={() => setShareOpen((o) => !o)}
              aria-label="Citizen reporting link"
              title={pub ? "Citizen reporting link (any network)" : "Field reporting link (same Wi-Fi)"}
              className={cn("grid size-8 place-items-center border transition-colors duration-200", pub ? "border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/10" : "border-white/10 text-zinc-400 hover:text-zinc-100")}
            >
              <Smartphone className="size-4" />
            </button>
            {shareOpen && (
              <>
                <button aria-label="Close link panel" className="fixed inset-0 z-[690] cursor-default" onClick={() => setShareOpen(false)} />
                <div className="absolute top-10 right-0 z-[700] w-80 animate-in border border-white/15 bg-[#0b0c0f] p-3 font-sans shadow-2xl duration-200 fade-in slide-in-from-top-1">
                  <div className="font-mono text-[10px] tracking-[0.18em] text-zinc-500">{pub ? "CITIZEN LINK · ANY NETWORK" : "FIELD LINK · SAME WI-FI"}</div>
                  <div className="mt-1.5 truncate font-mono text-xs text-zinc-100" title={pub ? `${pub}/citizen` : lan || "/field"}>
                    {(pub ? `${pub}/citizen` : lan || "/field").replace(/^https?:\/\//, "")}
                  </div>
                  <div className="mt-3 flex gap-2">
                    <button
                      onClick={() => {
                        void navigator.clipboard?.writeText(pub ? `${pub}/citizen` : lan || "/field").then(() => {
                          setCopied(true);
                          setTimeout(() => setCopied(false), 1500);
                        });
                      }}
                      className="flex flex-1 items-center justify-center gap-1.5 border border-white/15 py-1.5 text-xs text-zinc-200 transition-colors duration-200 hover:bg-white/[0.06]"
                    >
                      {copied ? <Check className="size-3.5 text-emerald-400" /> : <Copy className="size-3.5" />} {copied ? "Copied" : "Copy link"}
                    </button>
                    <a
                      href={pub ? `${pub}/citizen` : lan || "/field"}
                      target="_blank"
                      rel="noreferrer"
                      className="flex flex-1 items-center justify-center gap-1.5 border border-white/15 py-1.5 text-xs text-zinc-200 transition-colors duration-200 hover:bg-white/[0.06]"
                    >
                      <ExternalLink className="size-3.5" /> Open
                    </a>
                  </div>
                  {pub && !hosted && <p className="mt-2 text-[11px] text-zinc-500">Opens the citizen portal only; the command center stays on this laptop.</p>}
                </div>
              </>
            )}
          </div>
          <button
            onClick={stress}
            aria-label={sim ? "Clear emergency simulation" : "Emergency beacon: simulate 500 city alerts"}
            title={sim ? `Clear simulation · 500 alerts triaged in ${sim.ms.toFixed(1)} ms` : "Emergency beacon: simulate 500 city alerts"}
            className={cn(
              "relative grid size-8 place-items-center border transition-colors duration-200",
              sim ? "border-red-500 bg-red-500/20 text-red-200" : "border-red-500/50 bg-red-500/10 text-red-400 hover:bg-red-500/20",
            )}
          >
            {sim && <span className="absolute inset-0 animate-ping border border-red-500/60" />}
            <Siren className="size-4" />
          </button>
          <button
            onClick={() => void resetDemo()}
            aria-label="Reset demo data"
            title="Reset demo: back to the seed reports"
            className="grid size-8 place-items-center border border-white/10 text-zinc-400 transition-colors duration-200 hover:border-amber-500/50 hover:text-amber-300"
          >
            <RotateCcw className="size-4" />
          </button>
          <button
            onClick={() => setDecl(true)}
            aria-label="Declarations"
            title="Declarations"
            className="grid size-8 place-items-center border border-white/10 text-zinc-400 transition-colors duration-200 hover:text-zinc-100"
          >
            <FileText className="size-4" />
          </button>
        </div>
      </header>

      {/* Map + drawer, or the analytics view */}
      {view === "audit" ? (
        <main className="flex min-h-0 flex-1 animate-in duration-300 fade-in">
          <AuditView ledger={ledger} queue={fullQueue} now={now} onOpen={openPacket} onLog={log} />
        </main>
      ) : view === "intel" ? (
        <main className="flex min-h-0 flex-1 animate-in duration-300 fade-in">
          <AnalyticsView
            queue={fullQueue}
            reports={allReports}
            now={now}
            simulated={!!sim}
            rain48={rain48}
            onOpen={openPacket}
            kpis={{ active: active.length, critical, breached, atRisk, p50, health, crews, backlogInr: active.reduce((s, t) => s + t.costInr, 0) }}
          />
        </main>
      ) : (
      <main className="flex min-h-0 flex-1">
        <div className="relative min-w-0 flex-1">
          <TacticalMap items={fullQueue} clusters={clusters} selectedId={selected?.id ?? null} onSelect={select} focus={focus} pingId={last?.report.id ?? null} onTiles={setTiles} routes={routes} />
          <div className="absolute top-3 right-3 z-[500]">
            <OpticalFeed reports={allReports} />
          </div>
          <div className="absolute top-3 left-3 z-[500]">
            <MonsoonWatch forecast={weather} drill={drill} onDrill={toggleDrill} boosted={boosted} moved={moved} onOpen={select} />
          </div>
          {last && (
            <div key={last.report.id} className="pointer-events-none absolute top-3 left-1/2 z-[500] -translate-x-1/2 animate-in border duration-300 fade-in slide-in-from-top-1 border-amber-500/50 bg-[#07080A]/90 px-3 py-2 font-mono text-[11px]">
              <div className="flex items-center gap-1.5 tracking-widest text-amber-400">
                <Radio className="size-3" /> {last.corroborated ? "CORROBORATION MERGED" : "FIELD EVIDENCE RECEIVED"}
                {last.latencyMs !== null && <span className="text-zinc-100 tabular-nums">· {last.latencyMs} ms</span>}
              </div>
              <div className="text-zinc-300">
                {last.report.id} · {last.report.locality} · {CATEGORY_LABEL[last.report.category]} · {last.corroborated ? `${last.report.evidenceCount} reports now` : `sev ${last.report.severity}`}
              </div>
            </div>
          )}
          <div className="pointer-events-none absolute right-3 bottom-3 z-[500] border border-white/10 bg-[#07080A]/85 px-2.5 py-1.5 font-mono text-[10px] text-zinc-400">
            {(["critical", "high", "medium", "low"] as const).map((b) => (
              <span key={b} className="mr-3 inline-flex items-center gap-1 last:mr-0">
                <span className={cn("size-2", { critical: "bg-[#EF4444]", high: "bg-[#F59E0B]", medium: "bg-[#a16207]", low: "bg-[#52525b]" }[b])} />
                {b.toUpperCase()}
              </span>
            ))}
          </div>
        </div>
        <TriageDrawer
          queue={queue}
          selected={selected}
          onSelect={select}
          now={now}
          filterLabel={filterLabel}
          clearFilter={() => {
            setCategory(null);
            setLoc(null);
          }}
          act={act}
          noticed={(id) => noticeIssued(id, ledger)}
          onNotice={(t) => {
            if (!t.liability) return;
            log({ actor: "OPERATOR", kind: "POLICY", action: DLP_NOTICE, assetId: t.id, justification: `${t.liability.contractor} · WO ${t.liability.workOrder}: rectify at own cost (≈ ₹${(t.costInr / 1e5).toFixed(2)} L)` });
            say(`Defect liability notice sent to ${t.liability.contractor} for ${t.id}.`);
          }}
        />
      </main>
      )}

      {/* Telemetry strip (the analytics view shows the same figures as KPI tiles) */}
      {view === "map" && (
      <footer className="grid h-[68px] shrink-0 grid-cols-7 border-t border-white/10 font-mono">
        <Metric label="ACTIVE CASES" value={active.length} sub={`${critical} critical`} accent={critical ? "crimson" : undefined} />
        <Metric
          label="72 H AUTO-FORWARD"
          value={`${breached} breached`}
          sub={forwards[0] ? `next ${forwards[0].item.id} → ${forwards[0].to.replace("Executive Engineer", "Exec. Eng.").split(",")[0]} · ${formatIn(forwards[0].inMs)}` : `${atRisk} at risk`}
          accent={breached ? "crimson" : atRisk ? "amber" : undefined}
        />
        <Metric label="P50 CREW RESPONSE" value={`${p50} min`} sub={last?.latencyMs != null ? `evidence ingest ${last.latencyMs} ms` : "median ETA, open queue"} />
        <Metric label="INFRA HEALTH INDEX" value={`${health}/100`} sub="100 − mean condition deficit" accent={health < 45 ? "crimson" : health < 60 ? "amber" : undefined} />
        <Metric label="CREWS DEPLOYED" value={`${crews}/${TOTAL_CREWS}`} sub={`${TOTAL_CREWS - crews} available`} accent={crews ? "amber" : undefined} />
        <Metric label="REPAIR BACKLOG" value={`₹${(active.reduce((s, t) => s + t.costInr, 0) / 1e5).toFixed(1)} L`} sub="estimated, open items" />
        <Metric
          label="STRESS TEST"
          value={sim ? `${sim.ms.toFixed(2)} ms` : "—"}
          sub={sim ? `500 alerts · ${sim.clusters} cells` : "triage + cluster 500 alerts"}
          accent={sim ? "amber" : undefined}
        />
      </footer>
      )}

      <Declarations open={decl} onOpenChange={setDecl} />
    </div>
  );
}

function Metric({ label, value, sub, accent }: { label: string; value: React.ReactNode; sub: string; accent?: "amber" | "crimson" }) {
  return (
    <div className="flex flex-col justify-center border-r border-white/10 px-4 last:border-r-0">
      <div className="text-[9px] tracking-[0.2em] text-zinc-500">{label}</div>
      <div className={cn("text-xl font-semibold tabular-nums", accent === "crimson" ? "text-red-400" : accent === "amber" ? "text-amber-400" : "text-zinc-100")}>{value}</div>
      <div className="truncate text-[10px] text-zinc-600">{sub}</div>
    </div>
  );
}
