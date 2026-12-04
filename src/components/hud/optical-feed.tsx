"use client";
import { useEffect, useMemo, useState } from "react";
import { Camera, Minus } from "lucide-react";
import type { Report } from "@/lib/domain";
import { cn } from "@/lib/utils";

// Locally bundled illustrations, clearly badged as simulated: no external camera APIs.
const SIM_FEEDS = [
  { src: "/cam/drain.svg", label: "KODIALBAIL STORM DRAIN", lat: 12.8805, lng: 74.8395 },
  { src: "/cam/road.svg", label: "KANKANADY MARKET RD", lat: 12.8721, lng: 74.8609 },
];

const ist = (t: number) => new Date(t).toLocaleString("en-GB", { timeZone: "Asia/Kolkata", hour12: false }).replace(",", "");

/** Corner feed: newest field photo with HUD framing, else a simulated inspection feed. */
export function OpticalFeed({ reports }: { reports: Report[] }) {
  const [open, setOpen] = useState(true);
  const [now, setNow] = useState(0);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const t = setInterval(tick, 1000);
    const first = setTimeout(tick, 0);
    return () => {
      clearInterval(t);
      clearTimeout(first);
    };
  }, []);

  const photo = useMemo(
    () =>
      reports
        .filter((r) => r.photo)
        .sort((a, b) => (b.receivedAt ?? b.createdAt) - (a.receivedAt ?? a.createdAt))[0],
    [reports],
  );
  const sim = SIM_FEEDS[Math.floor(now / 8000) % SIM_FEEDS.length];

  if (!open)
    return (
      <button onClick={() => setOpen(true)} className="flex items-center gap-1.5 border border-white/15 bg-[#07080A]/90 px-2 py-1 font-mono text-[10px] tracking-widest text-zinc-300 hover:text-amber-300">
        <Camera className="size-3" /> CAM-04
      </button>
    );

  return (
    <div className="w-[300px] border border-white/15 bg-[#07080A]/92 font-mono">
      <div className="flex h-6 items-center justify-between border-b border-white/10 px-2 text-[9px] tracking-[0.18em] text-zinc-400">
        <span>OPTICAL CORROBORATION {"//"} CAM-04</span>
        <button onClick={() => setOpen(false)} aria-label="Hide camera feed" className="text-zinc-500 hover:text-zinc-200">
          <Minus className="size-3" />
        </button>
      </div>
      <div className="relative aspect-video overflow-hidden bg-black">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img key={photo?.id ?? sim.src} src={photo?.photo ?? sim.src} alt={photo ? `Field photo for ${photo.id}` : "Simulated municipal inspection feed"} className="cam-img size-full object-cover" />
        <div className="cam-scan pointer-events-none absolute inset-0" />
        <Corners />
        <div className="absolute top-1.5 left-2 flex items-center gap-1 text-[9px] tracking-widest text-red-400">
          <span className="cam-rec size-1.5 rounded-full bg-red-500" /> REC
        </div>
        <div
          className={cn(
            "absolute top-1.5 right-2 border px-1 text-[8px] tracking-widest",
            photo ? "border-emerald-400/60 bg-emerald-500/15 text-emerald-300" : "border-amber-500/60 bg-amber-500/15 text-amber-300",
          )}
        >
          {photo ? "FIELD EVIDENCE" : "SIMULATED CAM FEED"}
        </div>
        <div className="absolute right-2 bottom-1.5 left-2 flex justify-between text-[9px] text-zinc-200 tabular-nums [text-shadow:0_0_3px_#000]">
          <span>
            {(photo?.lat ?? sim.lat).toFixed(4)}N {(photo?.lng ?? sim.lng).toFixed(4)}E
          </span>
          <span>{now ? ist(photo ? (photo.receivedAt ?? photo.createdAt) : now) : "--"} IST</span>
        </div>
      </div>
      <div className="truncate px-2 py-1 text-[10px] text-zinc-400">
        {photo ? `${photo.id} · ${photo.locality} · ${photo.evidenceCount} report${photo.evidenceCount === 1 ? "" : "s"}` : `${sim.label} · awaiting field photo`}
      </div>
    </div>
  );
}

function Corners() {
  const c = "absolute size-3 border-amber-400/80";
  return (
    <>
      <span className={cn(c, "top-1 left-1 border-t border-l")} />
      <span className={cn(c, "top-1 right-1 border-t border-r")} />
      <span className={cn(c, "bottom-1 left-1 border-b border-l")} />
      <span className={cn(c, "right-1 bottom-1 border-r border-b")} />
    </>
  );
}
