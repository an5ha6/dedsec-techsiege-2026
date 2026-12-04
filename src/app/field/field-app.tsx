"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Building2, Camera, CheckCircle2, Copy, Droplets, Lightbulb, Loader2, Send, ShieldAlert, Truck, Waves, Construction } from "lucide-react";
import { CATEGORIES, CLOSED, LOCALITIES, type Category, type Report } from "@/lib/domain";
import { applyPatch, buildQueue, formatSla, type Patch } from "@/lib/triage";
import type { IntakeResult, ReporterView } from "@/lib/store";
import { SlaChip } from "@/components/hud/triage-drawer";
import { patchReport, useReports } from "@/lib/use-reports";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

const ICON: Record<Category, typeof Waves> = { road: Construction, drain: Waves, water: Droplets, lighting: Lightbulb, building: Building2 };

const SHORT: Record<Category, string> = { road: "Road", drain: "Drain", water: "Water", lighting: "Light", building: "Building" };

// First preset lands on an existing open drain (MNG-1001) and merges as corroboration; the rest create new items.
const PRESETS: { label: string; category: Category; locality: string; severity: number; note: string }[] = [
  { label: "Flooded drain", category: "drain", locality: "Kodialbail", severity: 5, note: "Drain overflowing onto road after rain, knee-deep water near bus stop." },
  { label: "Pothole", category: "road", locality: "Kankanady", severity: 4, note: "Deep pothole in left lane near market, scooters swerving into traffic." },
  { label: "Lights out", category: "lighting", locality: "Kadri", severity: 3, note: "Whole stretch dark since yesterday, women avoiding the road." },
  { label: "Pipe burst", category: "water", locality: "Bejai", severity: 4, note: "Water gushing from road edge, supply cut to the lane." },
];

const DEVICE_KEY = "mng-field-device";

/** Stable per-browser reporter ID. shortcut: clearing storage resets it; production needs OTP-verified phone numbers. */
function deviceId(): string {
  let id = localStorage.getItem(DEVICE_KEY);
  if (!id) localStorage.setItem(DEVICE_KEY, (id = `dev-${crypto.randomUUID()}`));
  return id;
}

const hhmm = (t: number) => new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });

/** Downscale to a small JPEG so it streams over SSE instantly. */
async function thumbnail(file: File, max = 320): Promise<string> {
  const img = await createImageBitmap(file);
  const s = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * s);
  c.height = Math.round(img.height * s);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.7);
}

async function sendEvidence(body: object): Promise<{ status: number; data: IntakeResult & { error?: string }; ms: number }> {
  const t0 = performance.now();
  const res = await fetch("/api/reports", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...body, sentAt: Date.now() }),
  });
  const data = await res.json();
  if (res.status >= 500 || (res.status === 400 && !data.reporter)) throw new Error(data.error ?? `HTTP ${res.status}`);
  return { status: res.status, data, ms: Math.round(performance.now() - t0) };
}

/** Optimistic local update, same transition as the server. */
function patchLocal(rs: Report[], id: string, p: Patch): Report[] {
  const at = Date.now();
  return rs.map((r) => (r.id === id ? applyPatch(r, p, at) : r));
}

export function FieldApp() {
  const { reports, setReports, link, now } = useReports();
  const device = useRef("");
  const [me, setMe] = useState<ReporterView | null>(null);
  const [tab, setTab] = useState<"report" | "crew">("report");
  const [category, setCategory] = useState<Category>("drain");
  const [loc, setLoc] = useState("Kodialbail");
  const [severity, setSeverity] = useState(3);
  const [note, setNote] = useState("");
  const [photo, setPhoto] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const queue = useMemo(() => buildQueue(reports, { now }).filter((t) => !CLOSED.includes(t.status)).slice(0, 20), [reports, now]);
  const quota = me?.quota;
  const blocked = quota ? quota.remaining <= 0 : false;

  useEffect(() => {
    device.current = deviceId();
    fetch(`/api/reporter?id=${device.current}`)
      .then((r) => r.json())
      .then((v: ReporterView) => v.quota && setMe(v))
      .catch(() => {});
  }, []);

  async function submit(p?: (typeof PRESETS)[number]) {
    setBusy(true);
    setResult(null);
    const body = { ...(p ? { ...p, photo: undefined } : { category, locality: loc, severity, note, photo }), reporterId: device.current };
    try {
      const { status, data, ms } = await sendEvidence(body);
      setMe(data.reporter);
      if (data.kind === "quota")
        setResult({ ok: false, text: `Daily limit reached (${data.reporter.quota.cap}/${data.reporter.quota.cap}). Next slot at ${data.reporter.quota.resetAt ? hhmm(data.reporter.quota.resetAt) : "—"} IST. Ask a neighbour to corroborate instead.` });
      else if (data.kind === "self-repeat")
        setResult({ ok: false, text: `You already reported this as ${data.report.id}. Not counted against your quota.` });
      else if (status < 300) {
        setResult({
          ok: true,
          text: data.kind === "corroborated"
            ? `Matched open issue ${data.report.id}: your report adds corroboration (${data.report.evidenceCount} reports) · ${ms} ms`
            : `${data.report.id} delivered to command center in ${ms} ms`,
        });
        setNote("");
        setPhoto(undefined);
      }
    } catch (e) {
      setResult({ ok: false, text: `Not sent: ${e instanceof Error ? e.message : "no connection"}. Your report is kept here, tap send again.` });
    } finally {
      setBusy(false);
    }
  }

  function act(id: string, p: Patch) {
    setReports((rs) => patchLocal(rs, id, p));
    patchReport({ id, ...p });
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-[480px] flex-col bg-[#07080A] text-zinc-200">
      <header className="sticky top-0 z-10 flex h-12 items-center justify-between border-b border-white/10 bg-[#07080A] px-4">
        <div className="font-mono text-[13px] font-semibold tracking-[0.2em]">
          MNG<span className="text-amber-500">{"//"}</span>FIELD
        </div>
        <span className="flex items-center gap-1.5 font-mono text-[10px] text-zinc-400">
          <span className={cn("size-1.5 rounded-full", link === "live" ? "bg-emerald-400" : "bg-amber-500")} />
          {link === "live" ? "LINKED TO COMMAND" : "RECONNECTING"}
        </span>
      </header>

      <nav className="grid grid-cols-2 border-b border-white/10 font-mono text-xs tracking-widest">
        {(["report", "crew"] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={cn("h-11", tab === t ? "border-b-2 border-amber-500 text-amber-400" : "text-zinc-500")}>
            {t === "report" ? "REPORT ISSUE" : "CREW / VERIFY"}
          </button>
        ))}
      </nav>

      {tab === "report" ? (
        <main className="flex flex-col gap-5 p-4">
          <section className={cn("flex items-center justify-between border px-3 py-2 font-mono text-[11px]", blocked ? "border-red-500/50 bg-red-500/5" : "border-white/10")}>
            <div>
              <div className="text-[9px] tracking-[0.2em] text-zinc-500">DAILY QUOTA</div>
              <div className={cn("text-base font-semibold tabular-nums", blocked ? "text-red-400" : "text-zinc-100")} data-testid="quota">
                {quota ? `${quota.remaining}/${quota.cap} left today` : "—"}
              </div>
              {blocked && quota?.resetAt && <div className="text-[10px] text-red-300/80">Next slot {hhmm(quota.resetAt)} IST · corroborate via a neighbour</div>}
            </div>
            <div className="text-right">
              <div className="text-[9px] tracking-[0.2em] text-zinc-500">REPORTER TRUST</div>
              <div className={cn("tabular-nums", (me?.trust ?? 1) < 0.8 ? "text-red-400" : (me?.trust ?? 1) >= 1.2 ? "text-emerald-400" : "text-zinc-200")}>
                {me ? `${me.trustLabel} · ${me.trust.toFixed(2)}×` : "—"}
              </div>
            </div>
          </section>

          <section>
            <Label>Instant demo evidence</Label>
            <div className="grid grid-cols-2 gap-2">
              {PRESETS.map((p) => {
                const I = ICON[p.category];
                return (
                  <button key={p.label} disabled={busy || blocked} onClick={() => submit(p)} className="flex flex-col items-center gap-1 border border-amber-500/40 bg-amber-500/5 py-3 text-[11px] text-amber-200 active:bg-amber-500/20 disabled:opacity-50">
                    <I className="size-5" />
                    {p.label}
                    <span className="font-mono text-[9px] text-zinc-500">{p.locality}</span>
                  </button>
                );
              })}
            </div>
          </section>

          <section>
            <Label>Category</Label>
            <div className="grid grid-cols-5 gap-1.5">
              {CATEGORIES.map((c) => {
                const I = ICON[c];
                return (
                  <button key={c} onClick={() => setCategory(c)} aria-pressed={category === c} className={cn("flex flex-col items-center gap-1 border py-2.5 text-[10px]", category === c ? "border-amber-500 bg-amber-500/10 text-amber-300" : "border-white/10 text-zinc-400")}>
                    <I className="size-5" />
                    {SHORT[c]}
                  </button>
                );
              })}
            </div>
          </section>

          <section>
            <Label>Ward / locality</Label>
            <select value={loc} onChange={(e) => setLoc(e.target.value)} className="h-11 w-full border border-white/10 bg-[#0d0f12] px-3 text-sm">
              {LOCALITIES.map((l) => (
                <option key={l.name} value={l.name}>
                  {l.name} — ward {l.ward}
                </option>
              ))}
            </select>
          </section>

          <section>
            <Label>Severity</Label>
            <div className="grid grid-cols-5 gap-1.5">
              {[1, 2, 3, 4, 5].map((s) => (
                <button key={s} onClick={() => setSeverity(s)} aria-pressed={severity === s} className={cn("h-11 border font-mono text-base tabular-nums", severity === s ? (s >= 4 ? "border-red-500 bg-red-500/15 text-red-300" : "border-amber-500 bg-amber-500/10 text-amber-300") : "border-white/10 text-zinc-500")}>
                  {s}
                </button>
              ))}
            </div>
          </section>

          <section>
            <Label>Notes</Label>
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={280} placeholder="What do you see? Since when? Anyone at risk?" className="min-h-20 rounded-none border-white/10 bg-[#0d0f12]" />
          </section>

          <section>
            <Label>Photo evidence</Label>
            <label className="flex h-11 cursor-pointer items-center justify-center gap-2 border border-dashed border-white/15 text-sm text-zinc-400">
              <Camera className="size-4" /> {photo ? "Photo attached — tap to replace" : "Take / upload photo"}
              <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={async (e) => e.target.files?.[0] && setPhoto(await thumbnail(e.target.files[0]))} />
            </label>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {photo && <img src={photo} alt="Attached evidence" className="mt-2 h-28 border border-white/10 object-cover" />}
          </section>

          <button onClick={() => submit()} disabled={busy || blocked} className="flex h-12 items-center justify-center gap-2 bg-amber-500 font-mono text-sm font-semibold tracking-widest text-black active:bg-amber-400 disabled:opacity-60">
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} {blocked ? "DAILY LIMIT REACHED" : "SEND EVIDENCE"}
          </button>
          {result && (
            <p role="status" className={cn("border px-3 py-2 font-mono text-xs", result.ok ? "border-emerald-500/40 text-emerald-300" : "border-red-500/40 text-red-300")}>
              {result.text}
            </p>
          )}
        </main>
      ) : (
        <main className="divide-y divide-white/5">
          {queue.map((t) => (
            <div key={t.id} className="space-y-2 px-4 py-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-zinc-500">
                    {t.id} · {t.locality.toUpperCase()} · {t.status.toUpperCase()} <SlaChip sla={t.sla} />
                  </div>
                  <div className="text-sm">{t.title}</div>
                  <div className="font-mono text-[10px] text-zinc-500">
                    {t.sla.applies ? formatSla(t.sla) : "No SLA"} · conf {Math.round(t.confidence * 100)}% · {t.evidenceCount} rpt · {t.authority}
                  </div>
                </div>
                <span className={cn("font-mono text-xl font-semibold tabular-nums", t.band === "critical" ? "text-red-400" : t.band === "high" ? "text-amber-400" : "text-zinc-400")}>{t.score}</span>
              </div>
              <div className="grid grid-cols-5 gap-1.5 font-mono text-[10px]">
                <CrewBtn icon={CheckCircle2} label="Verified" on={() => act(t.id, { status: "verified" })} disabled={t.verified} />
                <CrewBtn icon={Truck} label="Dispatched" on={() => act(t.id, { status: "dispatched" })} disabled={t.status === "dispatched"} />
                <CrewBtn icon={Construction} label="Stabilized" on={() => act(t.id, { status: "stabilized" })} disabled={t.status === "stabilized"} />
                <CrewBtn icon={Copy} label="Duplicate" on={() => act(t.id, { flag: "duplicate" })} danger />
                <CrewBtn icon={ShieldAlert} label="False" on={() => act(t.id, { flag: "false" })} danger />
              </div>
            </div>
          ))}
        </main>
      )}
    </div>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return <div className="mb-1.5 font-mono text-[10px] tracking-[0.2em] text-zinc-500 uppercase">{children}</div>;
}

function CrewBtn({ icon: I, label, on, disabled, danger }: { icon: typeof Truck; label: string; on: () => void; disabled?: boolean; danger?: boolean }) {
  return (
    <button onClick={on} disabled={disabled} className={cn("flex h-11 flex-col items-center justify-center gap-0.5 border border-white/10 text-zinc-300 active:bg-white/10 disabled:opacity-30", danger && "border-red-500/30 text-red-300")}>
      <I className="size-3.5" />
      {label}
    </button>
  );
}
