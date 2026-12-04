"use client";
import { CheckCircle2, CircleDot, Truck, Users, Wrench, X } from "lucide-react";
import { CATEGORY_LABEL } from "@/lib/domain";
import { FACTOR_LABEL, FACTORS, inr, type Factor, type Triaged, type Weights } from "@/lib/triage";
import { Slider } from "@/components/ui/slider";
import { cn } from "@/lib/utils";
import { BAND_COLOR } from "./tactical-map";

export const FACTOR_COLOR: Record<Factor, string> = {
  condition: "#EF4444",
  usage: "#F59E0B",
  cascade: "#e5e7eb",
  evidence: "#6b7280",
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

interface Props {
  queue: Triaged[];
  selected: Triaged | null;
  onSelect: (id: string) => void;
  weights: Weights;
  setWeights: (w: Weights) => void;
  filterLabel: string | null;
  clearFilter: () => void;
  act: (id: string, status: Triaged["status"]) => void;
}

export function TriageDrawer({ queue, selected, onSelect, weights, setWeights, filterLabel, clearFilter, act }: Props) {
  const open = queue.filter((q) => q.status !== "resolved");
  return (
    <aside className="flex min-h-0 w-[460px] shrink-0 flex-col border-l border-white/10 bg-[#090a0d]">
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-white/10 px-3 font-mono text-[11px] tracking-widest text-zinc-400">
        <span>
          MAINTENANCE QUEUE <span className="text-zinc-100 tabular-nums">{open.length}</span>
        </span>
        {filterLabel && (
          <button onClick={clearFilter} className="flex items-center gap-1 border border-amber-500/40 px-1.5 py-0.5 text-amber-400 hover:bg-amber-500/10">
            {filterLabel} <X className="size-3" />
          </button>
        )}
      </div>

      <ol className="min-h-0 flex-1 overflow-y-auto">
        {queue.slice(0, 200).map((t, i) => (
          <li key={t.id}>
            <button
              onClick={() => onSelect(t.id)}
              className={cn(
                "grid w-full grid-cols-[28px_1fr_44px] items-center gap-2 border-b border-white/5 px-3 py-2 text-left hover:bg-white/[0.03]",
                selected?.id === t.id && "bg-amber-500/[0.07] outline outline-1 -outline-offset-1 outline-amber-500/50",
                t.status === "resolved" && "opacity-40",
              )}
            >
              <span className="font-mono text-[11px] text-zinc-500 tabular-nums">{String(i + 1).padStart(2, "0")}</span>
              <span className="min-w-0">
                <span className="flex items-center gap-1.5 font-mono text-[10px] text-zinc-500">
                  <span className="size-1.5 shrink-0" style={{ background: BAND_COLOR[t.band] }} />
                  {t.id} · {t.locality.toUpperCase()} · {t.status.toUpperCase()}
                  {!t.dispatchReady && <span className="text-zinc-600">· UNCONFIRMED</span>}
                </span>
                <span className="block truncate text-[13px] text-zinc-200">{t.title}</span>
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

      {selected && <Explain t={selected} weights={weights} setWeights={setWeights} act={act} />}
    </aside>
  );
}

function Explain({ t, weights, setWeights, act }: { t: Triaged; weights: Weights; setWeights: (w: Weights) => void; act: Props["act"] }) {
  const wSum = FACTORS.reduce((s, f) => s + weights[f], 0) || 1;
  return (
    <section className="shrink-0 border-t border-white/10 bg-[#0b0c10]">
      <div className="flex items-start justify-between gap-3 border-b border-white/5 px-3 py-2.5">
        <div className="min-w-0">
          <div className="font-mono text-[10px] tracking-widest text-zinc-500">
            WHY #{t.id} · {CATEGORY_LABEL[t.category].toUpperCase()} · {t.source.toUpperCase()}
          </div>
          <div className="truncate text-sm text-zinc-100">{t.title}</div>
          <div className="truncate text-[11px] text-zinc-500">{t.note}</div>
        </div>
        <div className="text-right">
          <div className="font-mono text-3xl leading-none font-bold tabular-nums" style={{ color: BAND_COLOR[t.band] }}>
            {t.score}
          </div>
          <div className="font-mono text-[10px] tracking-widest" style={{ color: BAND_COLOR[t.band] }}>
            {t.band.toUpperCase()}
          </div>
        </div>
      </div>

      <div className="px-3 pt-2.5">
        <BreakdownBar t={t} h="h-2.5" />
        <table className="mt-2 w-full font-mono text-[11px] tabular-nums">
          <thead className="text-[9px] tracking-widest text-zinc-600">
            <tr>
              <th className="text-left font-normal">FACTOR</th>
              <th className="w-10 text-right font-normal">RAW</th>
              <th className="w-28 pl-3 text-left font-normal">WEIGHT</th>
              <th className="w-12 text-right font-normal">PTS</th>
            </tr>
          </thead>
          <tbody>
            {FACTORS.map((f) => (
              <tr key={f} className="h-6">
                <td className="text-zinc-300">
                  <span className="mr-1.5 inline-block size-2 align-middle" style={{ background: FACTOR_COLOR[f] }} />
                  {FACTOR_LABEL[f]}
                </td>
                <td className="text-right text-zinc-400">{t.factors[f]}</td>
                <td className="pl-3">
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
          </tbody>
        </table>
        <ul className="mt-2 space-y-0.5 text-[11px] text-amber-200/80">
          {t.reasons.map((r) => (
            <li key={r}>▸ {r}</li>
          ))}
        </ul>
      </div>

      <div className="mt-2.5 grid grid-cols-4 border-y border-white/5 font-mono text-[10px] text-zinc-500">
        {[
          ["EST. COST", inr(t.costInr)],
          ["EFFORT", `${t.effortHours} h`],
          ["CREW ETA", `${t.etaMin} min`],
          ["EVIDENCE", `${t.evidenceCount} rpt${t.photo ? " +📷" : ""}`],
        ].map(([k, v]) => (
          <div key={k} className="border-r border-white/5 px-3 py-1.5 last:border-r-0">
            <div className="tracking-widest">{k}</div>
            <div className="text-[13px] text-zinc-100 tabular-nums">{v}</div>
          </div>
        ))}
      </div>

      <div className="flex gap-1.5 px-3 py-2.5">
        <ActBtn icon={CheckCircle2} label="Verify" on={() => act(t.id, "verified")} disabled={t.verified} />
        <ActBtn icon={Truck} label="Dispatch crew" on={() => act(t.id, "dispatched")} disabled={t.status === "dispatched" || t.status === "resolved"} hot={t.dispatchReady} />
        <ActBtn icon={Wrench} label="Resolve" on={() => act(t.id, "resolved")} disabled={t.status === "resolved"} />
        <ActBtn icon={CircleDot} label="Reopen" on={() => act(t.id, "open")} disabled={t.status === "open"} />
      </div>
      {!t.dispatchReady && (
        <div className="flex items-center gap-1.5 px-3 pb-2.5 text-[11px] text-zinc-500">
          <Users className="size-3" /> Dispatch gated: single unverified citizen report.
        </div>
      )}
    </section>
  );
}

function ActBtn({ icon: Icon, label, on, disabled, hot }: { icon: typeof Truck; label: string; on: () => void; disabled?: boolean; hot?: boolean }) {
  return (
    <button
      onClick={on}
      disabled={disabled}
      className={cn(
        "flex h-7 flex-1 items-center justify-center gap-1.5 border border-white/10 font-mono text-[10px] tracking-wider text-zinc-300 uppercase hover:border-white/25 hover:bg-white/5 disabled:opacity-30",
        hot && !disabled && "border-amber-500/60 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20",
      )}
    >
      <Icon className="size-3" />
      {label}
    </button>
  );
}
