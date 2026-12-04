"use client";
import { useEffect } from "react";
import { ArrowRight, Building2, Droplets, Lightbulb, X } from "lucide-react";
import { CATEGORY_LABEL, locality, type Category } from "@/lib/domain";
import { FACTORS, type Factor, type Triaged } from "@/lib/triage";
import { cn } from "@/lib/utils";

export const BAND_COLOR = { critical: "#EF4444", high: "#F59E0B", medium: "#38bdf8", low: "#10b981" } as const;

/** First real evidence image on a case: its photo, else a corroborating report's photo. */
export const photoOf = (t?: Triaged) => t?.photo ?? t?.corroborations?.find((c) => c.evidenceUrl)?.evidenceUrl;

const SNAP_SRC: Partial<Record<Category, string>> = { drain: "/cam/drain.svg", road: "/cam/road.svg" };
const SNAP_ICON = { water: Droplets, lighting: Lightbulb, building: Building2 } as const;

/** Evidence image for a case: the uploaded field photo when there is one, else a locally drawn snapshot badged as simulated. */
export function EvidenceThumb({ item, className, large }: { item?: Triaged; className?: string; large?: boolean }) {
  const photo = photoOf(item);
  const cat = item?.category ?? "drain";
  const src = photo ?? item?.snapshot ?? SNAP_SRC[cat];
  const Icon = SNAP_ICON[cat as keyof typeof SNAP_ICON];
  return (
    <div className={cn("relative overflow-hidden rounded-md border border-white/10 bg-[#0b0d10]", className)}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={photo ? `Field photo for ${item?.id}` : `Simulated ${CATEGORY_LABEL[cat]} inspection snapshot`} className="size-full object-cover" />
      ) : (
        <svg viewBox="0 0 160 100" className="size-full" aria-label={`Simulated ${CATEGORY_LABEL[cat]} inspection snapshot`}>
          <defs>
            <pattern id="snap-grid" width="10" height="10" patternUnits="userSpaceOnUse">
              <path d="M10 0H0V10" fill="none" stroke="rgb(255 255 255 / 6%)" strokeWidth="0.5" />
            </pattern>
            <radialGradient id="snap-glow">
              <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.25" />
              <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect width="160" height="100" fill="#0b0f14" />
          <rect width="160" height="100" fill="url(#snap-grid)" />
          <circle cx="80" cy="50" r="38" fill="url(#snap-glow)" />
          <circle cx="80" cy="50" r="22" fill="none" stroke="#F59E0B" strokeOpacity="0.6" strokeDasharray="3 3" />
          <path d="M80 22v8M80 70v8M52 50h8M100 50h8" stroke="#F59E0B" strokeOpacity="0.8" />
        </svg>
      )}
      {!src && Icon && <Icon className="absolute top-1/2 left-1/2 size-[26%] -translate-x-1/2 -translate-y-1/2 text-sky-300/80" strokeWidth={1.25} />}
      <span
        className={cn(
          "absolute bottom-1 left-1 rounded-sm px-1 font-mono leading-tight tracking-wide",
          large ? "text-[10px]" : "text-[7px]",
          photo ? "bg-emerald-500/85 text-black" : "bg-amber-500/90 text-black",
        )}
      >
        {photo ? "FIELD PHOTO" : "SIMULATED FIELD SNAPSHOT"}
      </span>
      {item && large && <span className="absolute top-1 right-1.5 font-mono text-[10px] text-zinc-200 [text-shadow:0_0_3px_#000]">{item.id}</span>}
    </div>
  );
}

export interface Inspection {
  title: string;
  subtitle: string;
  items: Triaged[];
  /** Extra context lines (insights): corridors, impact, recommended action. */
  context?: string[];
  /** Show an evidence strip above the case list. */
  evidence?: boolean;
  note?: string;
}

const H = 3_600_000;
const SHORT: Record<Factor, string> = { condition: "Condition", usage: "Usage", cascade: "Cascade", evidence: "Evidence" };
function slaText(t: Triaged) {
  const h = Math.round(Math.abs(t.sla.remainingMs) / H);
  switch (t.sla.state) {
    case "breached":
      return { text: `SLA breached ${h} h ago`, tone: "text-red-400 border-red-500/40" };
    case "at-risk":
      return { text: `SLA ${h} h left`, tone: "text-amber-300 border-amber-500/40" };
    case "ok":
      return { text: `SLA ${h} h left`, tone: "text-emerald-300 border-emerald-500/40" };
    case "met":
      return { text: "SLA met", tone: "text-emerald-300 border-emerald-500/40" };
    case "missed":
      return { text: "SLA missed", tone: "text-red-400 border-red-500/40" };
    default:
      return { text: "No SLA class", tone: "text-zinc-400 border-white/15" };
  }
}

const SHOW = 60;

/** Slide-over drill-down: the exact cases behind a chart mark or insight, each with a jump to its Decision Packet. */
export function InspectorDrawer({ inspection, onClose, onOpen }: { inspection: Inspection | null; onClose: () => void; onOpen: (id: string) => void }) {
  useEffect(() => {
    if (!inspection) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [inspection, onClose]);
  if (!inspection) return null;
  const { title, subtitle, items, context, evidence, note } = inspection;
  const shown = (t: Triaged) => Boolean(photoOf(t) || t.snapshot);
  const shots = evidence ? [...items.filter(shown), ...items.filter((t) => !shown(t))].slice(0, 3) : [];
  return (
    <div className="absolute inset-0 z-[600] flex justify-end">
      <button aria-label="Close inspector" onClick={onClose} className="absolute inset-0 animate-in bg-black/50 duration-200 fade-in" />
      <aside role="dialog" aria-label={title} className="relative flex h-full w-[600px] animate-in flex-col border-l border-white/15 bg-[#0b0c0f] font-sans shadow-2xl duration-300 ease-out slide-in-from-right">
        <header className="flex shrink-0 items-start gap-3 border-b border-white/10 px-6 py-4">
          <div className="min-w-0">
            <div className="font-mono text-[10px] tracking-[0.2em] text-amber-400">DRILL-DOWN INSPECTOR</div>
            <h3 className="mt-1 text-lg font-semibold text-zinc-50">{title}</h3>
            <p className="text-sm text-zinc-400">{subtitle}</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="ml-auto rounded-md border border-white/10 p-1.5 text-zinc-400 transition-colors duration-200 hover:text-zinc-100">
            <X className="size-4" />
          </button>
        </header>

        {(context?.length || shots.length > 0) && (
          <div className="shrink-0 space-y-3 border-b border-white/10 px-6 py-4">
            {shots.length > 0 && (
              <div className="grid grid-cols-3 gap-2">
                {shots.map((t) => (
                  <button key={t.id} onClick={() => onOpen(t.id)} className="text-left" title={`Open ${t.id} Decision Packet`}>
                    <EvidenceThumb item={t} large className="aspect-[16/10] transition-colors duration-200 hover:border-amber-500/60" />
                  </button>
                ))}
              </div>
            )}
            {context?.map((c) => (
              <p key={c} className="text-sm text-zinc-300">
                {c}
              </p>
            ))}
          </div>
        )}

        <div className="flex shrink-0 items-center justify-between px-6 pt-3 pb-1 text-xs text-zinc-500">
          <span>
            {items.length} matching case{items.length === 1 ? "" : "s"}
          </span>
          {note && <span className="truncate pl-4">{note}</span>}
        </div>
        <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto px-6 pt-1 pb-5">
          {items.length === 0 && <li className="rounded-lg border border-dashed border-white/10 p-6 text-center text-sm text-zinc-500">No live cases match.</li>}
          {items.slice(0, SHOW).map((t) => {
            const sla = slaText(t);
            const l = locality(t.locality);
            return (
              <li key={t.id} className="rounded-lg border border-white/10 bg-white/[0.02] p-3 transition-colors duration-200 hover:bg-white/[0.04]">
                <div className="flex items-center gap-3">
                  <span className="font-mono text-[13px] font-semibold text-zinc-100">{t.id}</span>
                  <span className="min-w-0 flex-1 truncate text-sm text-zinc-300">{t.title}</span>
                  <span className="rounded px-1.5 py-0.5 font-mono text-[13px] font-semibold text-black tabular-nums" style={{ background: BAND_COLOR[t.band] }}>
                    {t.score}
                  </span>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
                  <span>
                    {t.locality} · W{l.ward}
                  </span>
                  <span>{CATEGORY_LABEL[t.category]}</span>
                  <span className={cn("rounded border px-1.5 py-px", sla.tone)}>{sla.text}</span>
                  <span className="text-zinc-500">{t.authority}</span>
                </div>
                <div className="mt-2 flex items-center gap-3">
                  <div className="flex min-w-0 flex-1 flex-wrap gap-x-3 gap-y-0.5 font-mono text-[11px] text-zinc-500 tabular-nums">
                    {FACTORS.map((f) => (
                      <span key={f}>
                        {SHORT[f]} <span className="text-zinc-200">{Math.round(t.breakdown[f])}</span>
                      </span>
                    ))}
                    {t.adjustments.map((a) => (
                      <span key={a.label} className={a.pts < 0 ? "text-red-400/80" : "text-emerald-400/80"}>
                        {a.label} {a.pts > 0 ? "+" : ""}
                        {Math.round(a.pts)}
                      </span>
                    ))}
                  </div>
                  <button
                    onClick={() => onOpen(t.id)}
                    className="flex shrink-0 items-center gap-1.5 rounded-md border border-amber-500/50 bg-amber-500/10 px-2.5 py-1 text-xs text-amber-200 transition-colors duration-200 hover:bg-amber-500/20"
                  >
                    Decision Packet <ArrowRight className="size-3.5" />
                  </button>
                </div>
              </li>
            );
          })}
          {items.length > SHOW && <li className="text-center text-xs text-zinc-500">+ {items.length - SHOW} more</li>}
        </ul>
      </aside>
    </div>
  );
}
