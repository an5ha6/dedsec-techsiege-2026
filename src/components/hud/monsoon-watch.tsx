"use client";
import { useState } from "react";
import { CloudRain, Minus } from "lucide-react";
import { rainLabel, RAIN_THRESHOLD_MM, type Forecast } from "@/lib/forecast";
import type { Triaged } from "@/lib/triage";
import { cn } from "@/lib/utils";

const SOURCE = {
  live: { text: "LIVE · OPEN-METEO", tone: "border-emerald-400/50 text-emerald-300" },
  drill: { text: "MONSOON DRILL", tone: "border-amber-500/60 text-amber-300" },
  offline: { text: "OFFLINE", tone: "border-white/20 text-zinc-400" },
} as const;

/** Map overlay: 48 h rainfall outlook and the drains it pushes up the queue. */
export function MonsoonWatch({
  forecast,
  drill,
  onDrill,
  boosted,
  moved,
  onOpen,
}: {
  forecast: Forecast | null;
  drill: boolean;
  onDrill: () => void;
  boosted: Triaged[];
  moved: number;
  onOpen: (id: string) => void;
}) {
  const [open, setOpen] = useState(true);
  const rain = forecast?.rain48 ?? 0;
  const wet = rain >= RAIN_THRESHOLD_MM;
  if (!open)
    return (
      <button onClick={() => setOpen(true)} className={cn("flex items-center gap-1.5 border bg-[#07080A]/90 px-2 py-1 font-mono text-[10px] tracking-widest transition-colors duration-200", wet ? "border-sky-400/50 text-sky-300" : "border-white/15 text-zinc-300 hover:text-sky-300")}>
        <CloudRain className="size-3" /> {Math.round(rain)} MM / 48 H
      </button>
    );

  const src = SOURCE[forecast?.source ?? "offline"];
  const max = Math.max(4, forecast?.peak ?? 0);
  return (
    <div className={cn("w-[264px] border bg-[#07080A]/92 font-mono transition-colors duration-300", wet ? "border-sky-400/40" : "border-white/15")}>
      <div className="flex h-6 items-center justify-between border-b border-white/10 px-2 text-[9px] tracking-[0.18em] text-zinc-400">
        <span className="flex items-center gap-1.5">
          <CloudRain className={cn("size-3", wet ? "text-sky-300" : "text-zinc-500")} /> MONSOON WATCH
        </span>
        <button onClick={() => setOpen(false)} aria-label="Hide monsoon watch" className="text-zinc-500 hover:text-zinc-200">
          <Minus className="size-3" />
        </button>
      </div>
      <div className="px-2.5 pt-2 pb-2.5">
        <div className="flex items-baseline justify-between">
          <span className={cn("text-xl font-semibold tabular-nums", wet ? "text-sky-300" : "text-zinc-100")}>
            {rain.toFixed(rain < 10 ? 1 : 0)} <span className="text-[11px] font-normal text-zinc-500">mm · 48 h</span>
          </span>
          <span className={cn("border px-1 text-[8px] tracking-widest", src.tone)}>{src.text}</span>
        </div>
        <div className="text-[10px] text-zinc-500">
          {rainLabel(rain)} · peak {(forecast?.peak ?? 0).toFixed(1)} mm/h
        </div>
        {/* 48 hourly bars: now → +48 h (skipped when the forecast is completely dry) */}
        {rain > 0 && (
          <>
            <div className="mt-1.5 flex h-7 items-end gap-px" aria-label="Hourly rainfall, next 48 hours">
              {forecast!.hourly.map((v, i) => (
                <span key={i} className={cn("flex-1 rounded-t-[1px] transition-[height] duration-500 ease-out", v > 0 ? "bg-sky-400/80" : "bg-white/10")} style={{ height: `${Math.max(6, (v / max) * 100)}%` }} />
              ))}
            </div>
            <div className="mt-0.5 flex justify-between text-[8px] text-zinc-600">
              <span>NOW</span>
              <span>+24 H</span>
              <span>+48 H</span>
            </div>
          </>
        )}

        <div className="mt-2 border-t border-white/10 pt-1.5 text-[10px]">
          {wet ? (
            <>
              <div className="text-sky-200">
                {boosted.length} drain{boosted.length === 1 ? "" : "s"} boosted · {moved} moved up the queue
              </div>
              <div className="mt-1 flex flex-wrap gap-1">
                {boosted.slice(0, 4).map((t) => (
                  <button key={t.id} onClick={() => onOpen(t.id)} title={`${t.title} · open Decision Packet`} className="border border-sky-400/30 px-1 text-sky-200 transition-colors duration-150 hover:bg-sky-400/10">
                    {t.id.replace("MNG-", "")} {t.locality}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="text-zinc-500">{rain > 0 ? `Below ${RAIN_THRESHOLD_MM} mm` : "No rain forecast"}: no flood boost on drains</div>
          )}
        </div>
        <button
          onClick={onDrill}
          aria-pressed={drill}
          className={cn(
            "mt-2 w-full border py-1 text-[10px] tracking-widest transition-colors duration-200",
            drill ? "border-amber-500/60 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20" : "border-white/15 text-zinc-300 hover:border-sky-400/50 hover:text-sky-300",
          )}
        >
          {drill ? "END DRILL · BACK TO LIVE FORECAST" : "RUN MONSOON DRILL"}
        </button>
      </div>
    </div>
  );
}
