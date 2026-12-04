"use client";
import { useState } from "react";
import { ArrowUpCircle, CheckCircle2, CircleDot, Copy, ShieldAlert, ShieldCheck, ShieldHalf, Truck, Wrench, X, Construction } from "lucide-react";
import { AUTHORITIES, CATEGORY_LABEL, CLOSED } from "@/lib/domain";
import { FACTOR_LABEL, FACTORS, POLICIES, formatSla, inr, type Factor, type Patch, type PolicyId, type Sla, type Triaged, type Weights } from "@/lib/triage";
import { Slider } from "@/components/ui/slider";
import { cn } from "@/lib/utils";
import { BAND_COLOR } from "./tactical-map";

export const FACTOR_COLOR: Record<Factor, string> = {
  condition: "#EF4444",
  usage: "#F59E0B",
  cascade: "#e5e7eb",
  evidence: "#6b7280",
};

const SLA_TONE: Record<Sla["state"], string> = {
  none: "text-zinc-500",
  ok: "text-emerald-400",
  "at-risk": "text-amber-400",
  breached: "text-red-400",
  met: "text-emerald-400",
  missed: "text-red-400",
};

export function BreakdownBar({ t, h = "h-1" }: { t: Triaged; h?: string }) {
  return (
    <div className={cn("flex w-full overflow-hidden bg-white/5", h)}>
      {FACTORS.map((f) => (
        <div key={f} style={{ width: `${t.breakdown[f]}%`, background: FACTOR_COLOR[f] }} />
      ))}
    </div>
  );
}

export function SlaChip({ sla, className }: { sla: Sla; className?: string }) {
  if (sla.state === "none" || sla.state === "ok") return null;
  return (
    <span className={cn("border px-1 font-mono text-[9px] tracking-wider", sla.state === "breached" || sla.state === "missed" ? "border-red-500/60 text-red-400" : sla.state === "at-risk" ? "border-amber-500/60 text-amber-400" : "border-emerald-500/40 text-emerald-400", className)}>
      {sla.state === "breached" ? "SLA BREACHED" : sla.state === "at-risk" ? "AT RISK" : sla.state === "met" ? "SLA MET" : "SLA MISSED"}
    </span>
  );
}

export type LensId = PolicyId | "custom";

interface Props {
  queue: Triaged[];
  selected: Triaged | null;
  onSelect: (id: string) => void;
  weights: Weights;
  setWeights: (w: Weights) => void;
  lens: LensId;
  setLens: (id: PolicyId) => void;
  ranks: Record<PolicyId, number> | null;
  filterLabel: string | null;
  clearFilter: () => void;
  act: (id: string, p: Patch) => void;
  now: number;
}

export function TriageDrawer({ queue, selected, onSelect, filterLabel, clearFilter, ...packet }: Props) {
  const open = queue.filter((q) => !CLOSED.includes(q.status));
  return (
    <aside className="flex min-h-0 w-[480px] shrink-0 flex-col overflow-hidden border-l border-white/10 bg-[#090a0d]">
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-white/10 px-4 font-mono text-[11px] tracking-widest text-zinc-400">
        <span>
          MAINTENANCE QUEUE <span className="text-zinc-100 tabular-nums">{open.length}</span>
        </span>
        {filterLabel && (
          <button onClick={clearFilter} className="flex items-center gap-1 border border-amber-500/40 px-1.5 py-0.5 text-amber-400 hover:bg-amber-500/10">
            {filterLabel} <X className="size-3" />
          </button>
        )}
      </div>

      {/* Queue keeps a fixed share so the packet below never gets pushed off screen. */}
      <ol className={cn("min-h-[120px] overflow-y-auto", selected ? "shrink-0 basis-[34%]" : "flex-1")}>
        {queue.slice(0, 200).map((t, i) => (
          <li key={t.id}>
            <button
              onClick={() => onSelect(t.id)}
              className={cn(
                "grid w-full grid-cols-[28px_1fr_44px] items-center gap-2 border-b border-white/5 px-4 py-1.5 text-left transition-colors duration-150 hover:bg-white/[0.03]",
                selected?.id === t.id && "bg-amber-500/[0.07] outline outline-1 -outline-offset-1 outline-amber-500/50",
                CLOSED.includes(t.status) && "opacity-40",
              )}
            >
              <span className="font-mono text-[11px] text-zinc-500 tabular-nums">{String(i + 1).padStart(2, "0")}</span>
              <span className="min-w-0">
                <span className="flex items-center gap-1.5 truncate font-mono text-[10px] text-zinc-500">
                  <span className="size-1.5 shrink-0" style={{ background: BAND_COLOR[t.band] }} />
                  {t.id} · {t.locality.toUpperCase()} · {t.status.toUpperCase()}
                  <SlaChip sla={t.sla} />
                  {(t.escalationLevel ?? 0) > 0 && <span className="text-red-400">↑L{t.escalationLevel}</span>}
                  {t.confidence < 0.6 && <span className="text-zinc-600">· LOW CONF</span>}
                </span>
                <span className={cn("block truncate text-[13px] text-zinc-200", t.status === "rejected" && "line-through")}>{t.title}</span>
                <span className="mt-1 block">
                  <BreakdownBar t={t} />
                </span>
              </span>
              <span className="text-right font-mono text-lg font-semibold tabular-nums" style={{ color: BAND_COLOR[t.band] }}>
                {t.score}
              </span>
            </button>
          </li>
        ))}
      </ol>

      {selected && <DecisionPacket key={selected.id} t={selected} {...packet} />}
    </aside>
  );
}

type PacketProps = Omit<Props, "queue" | "selected" | "onSelect" | "filterLabel" | "clearFilter"> & { t: Triaged };

function DecisionPacket({ t, weights, setWeights, lens, setLens, ranks, act, now }: PacketProps) {
  const [reason, setReason] = useState("");
  const wSum = FACTORS.reduce((s, f) => s + weights[f], 0) || 1;
  const closed = CLOSED.includes(t.status);
  const level = t.escalationLevel ?? 0;
  const breaches = (t.escalations ?? []).filter((e) => e.auto).length;
  const defaultReason = t.sla.state === "breached" ? "72 h SLA breached, no closure" : t.sla.state === "at-risk" ? "SLA at risk, crew not on site" : "Public-safety concern raised by control room";
  const ConfIcon = t.confidence >= 0.85 ? ShieldCheck : t.confidence >= 0.6 ? ShieldHalf : ShieldAlert;
  const factorReason: Record<Factor, string> = {
    condition: `Asset deterioration: ${t.factors.condition}/100.`,
    usage: `Estimated traffic or usage load: ${t.factors.usage}/100.`,
    cascade: `Potential impact on connected services: ${t.factors.cascade}/100.`,
    evidence: `${t.evidenceCount} report${t.evidenceCount === 1 ? "" : "s"}${t.photo ? ", photo" : ""}${t.verified ? ", field-verified" : ""}; trust-adjusted evidence: ${t.factors.evidence}/100.`,
  };

  const slaPct = Math.min(100, Math.max(2, ((now - t.createdAt) / (t.sla.deadline - t.createdAt)) * 100));
  const slaBar = t.sla.state === "breached" || t.sla.state === "missed" ? "bg-red-500" : t.sla.state === "at-risk" ? "bg-amber-500" : "bg-emerald-500";

  // Layout: fixed header (what + how urgent) → scrolling body ordered by decision need
  // (facts, deadline, why this score, evidence) → pinned action bar that is always visible.
  return (
    <section className="flex min-h-0 flex-1 flex-col border-t border-amber-500/40 bg-[#0b0c10]">
      <header className="flex shrink-0 items-start gap-4 border-b border-white/10 px-4 py-3">
        <div className="min-w-0 flex-1">
          <div className="font-mono text-[10px] tracking-[0.18em] text-amber-500/90">
            {t.id} · {CATEGORY_LABEL[t.category].toUpperCase()} · {t.locality.toUpperCase()}
          </div>
          <div className="mt-0.5 truncate text-[15px] font-medium text-zinc-50">{t.title}</div>
          {t.note && <div className="truncate text-xs text-zinc-500">{t.note}</div>}
        </div>
        <div className="shrink-0 text-right">
          <div className="font-mono text-3xl leading-none font-bold tabular-nums" style={{ color: BAND_COLOR[t.band] }}>
            {t.score}
          </div>
          <div className="mt-1 font-mono text-[10px] tracking-widest" style={{ color: BAND_COLOR[t.band] }}>
            {t.band.toUpperCase()}
          </div>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {/* Facts */}
        <div className="grid grid-cols-4 border-b border-white/5">
          {[
            ["EST. COST", inr(t.costInr)],
            ["EFFORT", `${t.effortHours} h`],
            ["CREW ETA", `${t.etaMin} min`],
            ["EVIDENCE", `${t.evidenceCount} rpt${t.photo ? " +photo" : ""}`],
          ].map(([k, v]) => (
            <div key={k} className="border-r border-white/5 px-4 py-2 last:border-r-0">
              <div className="font-mono text-[9px] tracking-widest text-zinc-500">{k}</div>
              <div className="mt-0.5 font-mono text-[13px] text-zinc-100 tabular-nums">{v}</div>
            </div>
          ))}
        </div>

        {/* Deadline & ownership */}
        <Section title="72 H SLA" right={<span className="text-zinc-500">OWNER <span className={cn(level ? "text-red-300" : "text-zinc-200")}>{t.authority}</span></span>}>
          <div className={cn("font-mono text-xs font-semibold", SLA_TONE[t.sla.state])}>{t.sla.applies ? formatSla(t.sla) : "Not applicable (non-critical class)"}</div>
          {t.sla.applies && (
            <div className="mt-1.5 h-1 bg-white/5">
              <div className={cn("h-full transition-all duration-300", slaBar)} style={{ width: `${slaPct}%` }} />
            </div>
          )}
          {(t.escalations?.length ?? 0) > 0 && (
            <ol className="mt-2 space-y-0.5 font-mono text-[10px] text-zinc-400">
              {t.escalations!.slice(-3).map((e) => (
                <li key={e.at + e.reason} className="truncate">
                  <span className="text-red-400">↑ {AUTHORITIES[e.level]}</span> · {e.reason} · {Math.max(0, Math.round((now - e.at) / 60_000))} min ago
                </li>
              ))}
              {breaches > 0 && <li className="text-red-400/80">Breach flag: {breaches} automatic escalation{breaches > 1 ? "s" : ""}</li>}
            </ol>
          )}
          {!closed && level < AUTHORITIES.length - 1 && (
            <form
              className="mt-2 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                act(t.id, { escalate: reason.trim() || defaultReason });
                setReason("");
              }}
            >
              <input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={defaultReason}
                aria-label="Escalation reason"
                className="h-7 min-w-0 flex-1 border border-white/10 bg-transparent px-2 text-[11px] outline-none placeholder:text-zinc-600 focus:border-red-500/50"
              />
              <button
                title={`Escalate to ${AUTHORITIES[level + 1]}`}
                className="flex h-7 shrink-0 items-center gap-1.5 border border-red-500/50 bg-red-500/10 px-2.5 font-mono text-[10px] tracking-wider text-red-300 transition-colors duration-150 hover:bg-red-500/20"
              >
                <ArrowUpCircle className="size-3" /> ESCALATE → {AUTHORITIES[level + 1].split(",")[0].toUpperCase()}
              </button>
            </form>
          )}
        </Section>

        {/* Why this score */}
        <Section title="WHY THIS SCORE" right={lens === "custom" ? <span className="text-amber-500">CUSTOM WEIGHTS</span> : <span>RANK UNDER LENS</span>}>
          <div className="grid grid-cols-3 gap-1.5">
            {POLICIES.map((p) => (
              <button
                key={p.id}
                onClick={() => setLens(p.id)}
                title={p.blurb}
                aria-pressed={lens === p.id}
                className={cn(
                  "flex items-center justify-between border px-2 py-1 font-mono text-[10px] transition-colors duration-150",
                  lens === p.id ? "border-amber-500 bg-amber-500/10 text-amber-300" : "border-white/10 text-zinc-400 hover:border-white/25",
                )}
              >
                {p.label.toUpperCase()}
                <span className="text-zinc-100 tabular-nums">{ranks && !closed ? `#${ranks[p.id]}` : "—"}</span>
              </button>
            ))}
          </div>
          <div className="mt-3">
            <BreakdownBar t={t} h="h-1.5" />
          </div>
          <table className="mt-2 w-full font-mono text-[11px] tabular-nums">
            <thead className="text-[9px] tracking-widest text-zinc-600">
              <tr>
                <th className="pb-1 text-left font-normal">FACTOR</th>
                <th className="w-10 pb-1 text-right font-normal">RAW</th>
                <th className="w-28 pb-1 pl-4 text-left font-normal">WEIGHT</th>
                <th className="w-12 pb-1 text-right font-normal">PTS</th>
              </tr>
            </thead>
            <tbody>
              {FACTORS.map((f) => (
                <tr key={f} className="h-6">
                  <td className="text-zinc-300">
                    <span className="mr-2 inline-block size-2 align-middle" style={{ background: FACTOR_COLOR[f] }} />
                    <span title={factorReason[f]} className="cursor-help underline decoration-white/20 decoration-dotted underline-offset-2">
                      {FACTOR_LABEL[f]}
                    </span>
                  </td>
                  <td className="text-right text-zinc-400">{t.factors[f]}</td>
                  <td className="pl-4">
                    <div className="flex items-center gap-2">
                      <Slider
                        aria-label={`${FACTOR_LABEL[f]} weight`}
                        value={[weights[f]]}
                        max={60}
                        step={1}
                        onValueChange={(v) => setWeights({ ...weights, [f]: Array.isArray(v) ? v[0] : v })}
                        className="w-16"
                      />
                      <span className="w-7 text-right text-zinc-500">{Math.round((weights[f] / wSum) * 100)}%</span>
                    </div>
                  </td>
                  <td className="text-right text-zinc-100">{t.breakdown[f].toFixed(1)}</td>
                </tr>
              ))}
              {t.adjustments.map((a) => (
                <tr key={a.label} className="h-5 text-[10px]">
                  <td colSpan={3} className="text-zinc-500">
                    {a.pts >= 0 ? "＋" : "－"} {a.label}
                  </td>
                  <td className={cn("text-right", a.pts >= 0 ? "text-amber-400" : "text-red-400")}>
                    {a.pts >= 0 ? "+" : ""}
                    {a.pts.toFixed(1)}
                  </td>
                </tr>
              ))}
              <tr className="h-7 border-t border-white/10">
                <td colSpan={3} title="Points = factor value × weight ÷ total weight. Base score is then adjusted for confidence, escalation, SLA timing and (Equity-First) ward service gap, rounded and capped at 0–100." className="text-zinc-400">
                  Base {t.raw.toFixed(1)} → priority score
                </td>
                <td className="text-right font-semibold" style={{ color: BAND_COLOR[t.band] }}>
                  {t.score}
                </td>
              </tr>
            </tbody>
          </table>
        </Section>

        {/* Evidence & trust */}
        <Section
          title="EVIDENCE & TRUST"
          right={
            <span className="flex items-center gap-1">
              <ConfIcon className={cn("size-3.5", t.confidence >= 0.85 ? "text-emerald-400" : t.confidence >= 0.6 ? "text-amber-400" : "text-red-400")} />
              CONFIDENCE <span className="text-zinc-100 tabular-nums">{Math.round(t.confidence * 100)}%</span>
            </span>
          }
        >
          <div className="flex gap-4 font-mono text-[10px] tracking-widest text-zinc-500">
            <span>
              SOURCE <span className="text-zinc-300">{t.source.toUpperCase()}</span>
            </span>
            {t.source === "citizen" && (
              <span>
                REPORTER <span className={cn(t.trust < 0.8 ? "text-red-400" : t.trust >= 1.2 ? "text-emerald-400" : "text-zinc-300")}>{t.trustLabel.toUpperCase()} {t.trust.toFixed(2)}×</span>
              </span>
            )}
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {t.flags.map((f) => (
              <span key={f.text} className={cn("border px-1.5 py-0.5 text-[10px]", { good: "border-emerald-500/30 text-emerald-300/90", warn: "border-amber-500/40 text-amber-300", bad: "border-red-500/50 text-red-300" }[f.tone])}>
                {f.text}
              </span>
            ))}
            {t.reasons.map((r) => (
              <span key={r} className="border border-white/10 px-1.5 py-0.5 text-[10px] text-zinc-400">
                {r}
              </span>
            ))}
          </div>
        </Section>
      </div>

      {/* Actions: pinned, primary row first, review/correction actions below */}
      <footer className="shrink-0 border-t border-white/10 bg-[#0b0c10] px-4 py-2.5">
        <div className="grid grid-cols-4 gap-1.5">
          <ActBtn icon={CheckCircle2} label="Verify" on={() => act(t.id, { status: "verified" })} disabled={t.verified || closed} />
          <ActBtn icon={Truck} label="Dispatch" on={() => act(t.id, { status: "dispatched" })} disabled={t.status === "dispatched" || closed} hot={t.dispatchReady && t.status !== "dispatched" && t.status !== "stabilized"} />
          <ActBtn icon={Construction} label="Stabilize" on={() => act(t.id, { status: "stabilized" })} disabled={t.status === "stabilized" || closed} />
          <ActBtn icon={Wrench} label="Resolve" on={() => act(t.id, { status: "resolved" })} disabled={closed} />
        </div>
        <div className="mt-2 flex items-center gap-4 font-mono text-[10px] tracking-wider">
          <TextBtn icon={Copy} label="Flag duplicate" on={() => act(t.id, { flag: "duplicate" })} disabled={closed} />
          <TextBtn icon={ShieldAlert} label="Flag false" on={() => act(t.id, { flag: "false" })} disabled={closed} />
          <TextBtn icon={CircleDot} label="Reopen" on={() => act(t.id, { status: "open" })} disabled={t.status === "open"} />
          <span className={cn("ml-auto", t.dispatchReady ? "text-emerald-400/80" : "text-zinc-600")}>{t.dispatchReady ? "● DISPATCH-READY" : "○ DISPATCH GATED"}</span>
        </div>
      </footer>
    </section>
  );
}

function Section({ title, right, children }: { title: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="border-b border-white/5 px-4 py-3">
      <div className="mb-2 flex items-center justify-between font-mono text-[9px] tracking-[0.18em] text-zinc-500">
        <span>{title}</span>
        {right}
      </div>
      {children}
    </div>
  );
}

function TextBtn({ icon: Icon, label, on, disabled }: { icon: typeof Truck; label: string; on: () => void; disabled?: boolean }) {
  return (
    <button onClick={on} disabled={disabled} className="flex items-center gap-1 text-zinc-500 uppercase transition-colors duration-150 hover:text-red-300 disabled:opacity-30 disabled:hover:text-zinc-500">
      <Icon className="size-3" />
      {label}
    </button>
  );
}

function ActBtn({ icon: Icon, label, on, disabled, hot, danger }: { icon: typeof Truck; label: string; on: () => void; disabled?: boolean; hot?: boolean; danger?: boolean }) {
  return (
    <button
      onClick={on}
      disabled={disabled}
      className={cn(
        "flex h-8 items-center justify-center gap-1.5 border border-white/10 font-mono text-[10px] tracking-wider text-zinc-300 uppercase transition-colors duration-150 hover:border-white/25 hover:bg-white/5 disabled:opacity-30",
        hot && !disabled && "border-amber-500/60 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20",
        danger && !disabled && "text-red-300/90 hover:border-red-500/50",
      )}
    >
      <Icon className="size-3" />
      {label}
    </button>
  );
}
