"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Building2,
  Camera,
  Construction,
  Droplets,
  Lightbulb,
  Loader2,
  RefreshCw,
  Send,
  Waves,
  X,
} from "lucide-react";
import { CATEGORIES, CLOSED, LOCALITIES, seedReports, T0, type Category, type Report } from "@/lib/domain";
import {
  DEFAULT_WARD_BUDGET_INR,
  computeMunicipalBudget,
  computeResourcePool,
  estimateDraftRepair,
} from "@/lib/feasibility";
import type { IntakeResult, ReporterView } from "@/lib/store";
import { applyPatch, buildQueue, inr, reportFromEvidence, type EvidenceInput, type Patch } from "@/lib/triage";
import { patchReport, useReports } from "@/lib/use-reports";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { CrewDispatchView } from "./crew-dispatch-view";

const ICON: Record<Category, typeof Waves> = {
  road: Construction,
  drain: Waves,
  water: Droplets,
  lighting: Lightbulb,
  building: Building2,
};

const SHORT: Record<Category, string> = {
  road: "Road",
  drain: "Drain",
  water: "Water",
  lighting: "Light",
  building: "Building",
};

const SEVERITY_LABEL = ["", "Minor", "Low", "Moderate", "Severe", "Critical"] as const;

interface Preset {
  label: string;
  category: Category;
  locality: string;
  severity: number;
  note: string;
  lat?: number;
  lng?: number;
}

// Seed positions do not depend on time, so this pins the demo corroboration onto MNG-1001 inside the 300 m merge radius.
const MNG_1001 = seedReports(T0).find((r) => r.id === "MNG-1001")!;

// First preset lands on open drain MNG-1001 in Kodialbail and merges as corroboration; others create new reports.
const PRESETS: Preset[] = [
  {
    label: "Flooded drain",
    category: "drain",
    locality: "Kodialbail",
    severity: 5,
    note: "Drain overflowing onto road after rain, knee-deep water near bus stop.",
    lat: MNG_1001.lat,
    lng: MNG_1001.lng,
  },
  {
    label: "Pothole cluster",
    category: "road",
    locality: "Hampankatta",
    severity: 4,
    note: "Deep pothole cluster on bus corridor, two-wheelers swerving into lane.",
  },
  {
    label: "Main pipe leak",
    category: "water",
    locality: "Kankanady",
    severity: 4,
    note: "Pressurized water gushing from road shoulder near market junction.",
  },
  {
    label: "Lights out",
    category: "lighting",
    locality: "Pandeshwar",
    severity: 3,
    note: "Consecutive streetlamps dark since last night near railway underpass.",
  },
  {
    label: "Clinic roof leak",
    category: "building",
    locality: "Lalbagh",
    severity: 4,
    note: "Active rainwater seepage above ward health centre storage room.",
  },
  {
    label: "Edge washout",
    category: "road",
    locality: "Bejai",
    severity: 4,
    note: "Road shoulder eroded next to open stormwater channel.",
  },
];

const DEVICE_KEY = "mng-field-device";
const OUTBOX_KEY = "mng-field-outbox";

interface QueuedEvidence extends EvidenceInput {
  localId: string;
}

function getDeviceId(): string {
  if (typeof window === "undefined") return "dev-ssr";
  let id = localStorage.getItem(DEVICE_KEY);
  if (!id) {
    id = `dev-${crypto.randomUUID()}`;
    localStorage.setItem(DEVICE_KEY, id);
  }
  return id;
}

function readOutbox(): QueuedEvidence[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(OUTBOX_KEY);
    return raw ? (JSON.parse(raw) as QueuedEvidence[]) : [];
  } catch {
    return [];
  }
}

function writeOutbox(items: QueuedEvidence[]) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(OUTBOX_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors in constrained mobile private tabs.
  }
}

const hhmm = (t: number) =>
  new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });

/** Downscale to a compact JPEG so photo evidence streams cleanly over LAN/SSE. */
async function thumbnail(file: File, max = 320): Promise<string> {
  const img = await createImageBitmap(file);
  const s = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * s);
  c.height = Math.round(img.height * s);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.7);
}

async function sendEvidence(body: EvidenceInput): Promise<{ status: number; data: IntakeResult & { error?: string }; ms: number }> {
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

function patchLocal(rs: Report[], id: string, p: Patch): Report[] {
  const at = Date.now();
  return rs.map((r) => (r.id === id ? applyPatch(r, p, at) : r));
}

function createOfflineFallback(payload: EvidenceInput, trust: number) {
  const at = Date.now();
  const localId = `LOC-${at.toString().slice(-4)}`;
  const localReport = reportFromEvidence(payload, localId, at, trust);
  const nextOutbox = [...readOutbox(), { ...payload, localId }];
  writeOutbox(nextOutbox);
  return { localId, localReport, nextOutbox };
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
  const [syncing, setSyncing] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [syncNote, setSyncNote] = useState<string | null>(null);
  const [outbox, setOutbox] = useState<QueuedEvidence[]>([]);
  const [budgetCapInr, setBudgetCapInr] = useState<number>(DEFAULT_WARD_BUDGET_INR);

  const queue = useMemo(() => buildQueue(reports, { now }), [reports, now]);
  const activeCount = useMemo(() => queue.filter((t) => !CLOSED.includes(t.status)).length, [queue]);
  const pool = useMemo(() => computeResourcePool(reports), [reports]);
  const budget = useMemo(() => computeMunicipalBudget(reports, budgetCapInr), [reports, budgetCapInr]);
  const draftEstimate = useMemo(() => estimateDraftRepair({ category, locality: loc, severity }), [category, loc, severity]);

  const quota = me?.quota;
  const blocked = quota ? quota.remaining <= 0 : false;
  const currentLocality = useMemo(() => LOCALITIES.find((l) => l.name === loc) ?? LOCALITIES[0], [loc]);

  const flushOutbox = useCallback(async () => {
    const pending = readOutbox();
    if (!pending.length) return;
    setSyncing(true);
    const remaining: QueuedEvidence[] = [];
    let sent = 0;

    for (const item of pending) {
      try {
        const { localId, ...payload } = item;
        const { status, data } = await sendEvidence(payload);
        if (data.reporter) setMe(data.reporter);
        if (status < 300 && (data.kind === "created" || data.kind === "corroborated")) {
          sent++;
          setReports((rs) => rs.filter((r) => r.id !== localId));
        } else if (data.kind === "self-repeat" || data.kind === "quota") {
          setReports((rs) => rs.filter((r) => r.id !== localId));
        }
      } catch {
        remaining.push(item);
      }
    }

    writeOutbox(remaining);
    setOutbox(remaining);
    setSyncing(false);
    if (sent > 0) {
      setResult({ ok: true, text: `Synced ${sent} queued offline report${sent > 1 ? "s" : ""} to command center.` });
    }
  }, [setReports]);

  useEffect(() => {
    device.current = getDeviceId();
    const timer = setTimeout(() => {
      setOutbox(readOutbox());
    }, 0);
    fetch(`/api/reporter?id=${device.current}`)
      .then((r) => r.json())
      .then((v: ReporterView) => v.quota && setMe(v))
      .catch(() => {});
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (link === "live") {
      const timer = setTimeout(() => {
        void flushOutbox();
      }, 200);
      return () => clearTimeout(timer);
    }
  }, [link, flushOutbox]);

  async function submit(p?: Preset) {
    setBusy(true);
    setResult(null);
    const reporterId = device.current || (device.current = getDeviceId());
    const payload: EvidenceInput = p
      ? { category: p.category, locality: p.locality, severity: p.severity, note: p.note, lat: p.lat, lng: p.lng, reporterId }
      : { category, locality: loc, severity, note, photo, reporterId };

    try {
      const { status, data, ms } = await sendEvidence(payload);
      setMe(data.reporter);
      if (data.kind === "quota") {
        setResult({
          ok: false,
          text: `Daily limit reached (${data.reporter.quota.cap}/${data.reporter.quota.cap}). Next slot at ${
            data.reporter.quota.resetAt ? hhmm(data.reporter.quota.resetAt) : "—"
          } IST. Ask a neighbour to corroborate instead.`,
        });
      } else if (data.kind === "self-repeat") {
        setResult({
          ok: false,
          text: `You already reported this as ${data.report.id}. Not counted against your quota.`,
        });
      } else if (status < 300) {
        setResult({
          ok: true,
          text:
            data.kind === "corroborated"
              ? `Matched open issue ${data.report.id}: corroboration added (${data.report.evidenceCount} reports) · ${ms} ms`
              : `${data.report.id} delivered to command center in ${ms} ms`,
        });
        if (!p) {
          setNote("");
          setPhoto(undefined);
        }
      }
    } catch {
      // Local offline fallback: keep workflow functional even if the LAN server is unreachable.
      const { localId, localReport, nextOutbox } = createOfflineFallback(payload, me?.trust ?? 1);
      setReports((rs) => [localReport, ...rs]);
      setOutbox(nextOutbox);
      setOutbox(nextOutbox);
      if (!p) {
        setNote("");
        setPhoto(undefined);
      }
      setResult({
        ok: true,
        text: `Saved locally as ${localId} (offline fallback). Queued for auto-sync when linked.`,
      });
    } finally {
      setBusy(false);
    }
  }

  async function act(id: string, p: Patch) {
    setReports((rs) => patchLocal(rs, id, p));
    if (id.startsWith("LOC-")) {
      setSyncNote(`${id} updated locally (pending server sync).`);
      return;
    }
    const ok = await patchReport({ id, ...p }).catch(() => false);
    setSyncNote(
      ok
        ? `${id} updated → ${p.status ?? p.flag ?? "updated"} (live on command HUD).`
        : `${id} updated locally (server offline fallback).`,
    );
  }

  const draftBudgetOk = draftEstimate.costInr <= budget.remainingInr;
  const draftFitText = !draftBudgetOk
    ? "OVER REM. CAP"
    : pool.availableCrews <= 0
      ? "CREWS BUSY"
      : draftEstimate.slaEligible
        ? "72H SLA · FEASIBLE"
        : "FEASIBLE";

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col overflow-x-hidden bg-[#07080A] text-zinc-200">
      {/* Top Bar */}
      <header className="sticky top-0 z-20 flex h-12 items-center justify-between border-b border-white/10 bg-[#07080A]/95 px-3.5 backdrop-blur">
        <div className="font-mono text-[13px] font-semibold tracking-[0.2em]">
          MNG<span className="text-amber-500">{"//"}</span>FIELD
        </div>
        <div className="flex items-center gap-2 font-mono text-[10px]">
          {outbox.length > 0 && (
            <button
              type="button"
              onClick={() => void flushOutbox()}
              disabled={syncing}
              className="flex items-center gap-1 border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 text-amber-300 tabular-nums"
            >
              <RefreshCw className={cn("size-2.5", syncing && "animate-spin")} />
              {outbox.length} QUEUED
            </button>
          )}
          <span className="flex items-center gap-1.5 text-zinc-400">
            <span
              className={cn(
                "size-1.5 rounded-full",
                link === "live" ? "bg-emerald-400" : link === "connecting" ? "bg-amber-500" : "bg-red-400",
              )}
            />
            {link === "live" ? "SSE LIVE" : link === "connecting" ? "LINKING" : "LOCAL MODE"}
          </span>
        </div>
      </header>

      {/* Primary Workflow Tabs */}
      <nav className="grid grid-cols-2 border-b border-white/10 bg-[#0d0f12] font-mono text-[11px] tracking-widest">
        <button
          type="button"
          onClick={() => setTab("report")}
          className={cn("h-11", tab === "report" ? "border-b-2 border-amber-500 text-amber-400" : "text-zinc-500")}
        >
          REPORT ISSUE
        </button>
        <button
          type="button"
          onClick={() => setTab("crew")}
          className={cn("h-11 tabular-nums", tab === "crew" ? "border-b-2 border-amber-500 text-amber-400" : "text-zinc-500")}
        >
          CREW &amp; DISPATCH ({activeCount})
        </button>
      </nav>

      {tab === "report" ? (
        <main className="flex flex-col gap-4 p-3.5 pb-8">
          {/* Quota & Reporter Trust */}
          <section
            className={cn(
              "flex items-center justify-between border px-3 py-2.5 font-mono text-[11px]",
              blocked ? "border-red-500/50 bg-red-500/10" : "border-white/10 bg-[#111827]/60",
            )}
          >
            <div>
              <div className="text-[9px] tracking-[0.2em] text-zinc-500">DAILY QUOTA</div>
              <div className={cn("text-sm font-semibold tabular-nums", blocked ? "text-red-400" : "text-zinc-100")} data-testid="quota">
                {quota ? `${quota.remaining}/${quota.cap} left today` : "3/3 local mode"}
              </div>
              {blocked && quota?.resetAt && (
                <div className="text-[10px] text-red-300/80">Next slot {hhmm(quota.resetAt)} IST · corroborate via neighbour</div>
              )}
            </div>
            <div className="text-right">
              <div className="text-[9px] tracking-[0.2em] text-zinc-500">REPORTER TRUST</div>
              <div
                className={cn(
                  "text-sm font-medium tabular-nums",
                  (me?.trust ?? 1) < 0.8 ? "text-red-400" : (me?.trust ?? 1) >= 1.2 ? "text-emerald-400" : "text-zinc-200",
                )}
              >
                {me ? `${me.trustLabel} · ${me.trust.toFixed(2)}×` : "Standard · 1.00×"}
              </div>
            </div>
          </section>

          {/* 1-Tap Demo Presets */}
          <section>
            <div className="mb-1.5 flex items-center justify-between">
              <Label noMargin>1-Tap demo evidence</Label>
              <span className="font-mono text-[9px] text-zinc-500">Sends live to /</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {PRESETS.map((p) => {
                const I = ICON[p.category];
                return (
                  <button
                    key={p.label}
                    type="button"
                    disabled={busy || blocked}
                    onClick={() => void submit(p)}
                    className="flex items-center gap-2.5 border border-amber-500/35 bg-[#111827]/70 px-2.5 py-2.5 text-left text-xs text-amber-100 active:bg-amber-500/20 disabled:opacity-45"
                  >
                    <I className="size-4 shrink-0 text-amber-400" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{p.label}</div>
                      <div className="truncate font-mono text-[9px] text-zinc-400 tabular-nums">
                        {p.locality} · S{p.severity}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Category */}
          <section>
            <Label>Category</Label>
            <div className="grid grid-cols-5 gap-1.5">
              {CATEGORIES.map((c) => {
                const I = ICON[c];
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCategory(c)}
                    aria-pressed={category === c}
                    className={cn(
                      "flex h-14 flex-col items-center justify-center gap-1 border text-[10px]",
                      category === c
                        ? "border-amber-500 bg-amber-500/15 text-amber-300"
                        : "border-white/10 bg-[#111827]/40 text-zinc-400",
                    )}
                  >
                    <I className="size-4" />
                    {SHORT[c]}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Mangalore Ward / Locality */}
          <section>
            <div className="mb-1.5 flex items-center justify-between">
              <Label noMargin>Mangalore ward / locality</Label>
              <span className="font-mono text-[9px] text-zinc-500 tabular-nums">Gap {currentLocality.gap}/100</span>
            </div>
            <select
              value={loc}
              onChange={(e) => setLoc(e.target.value)}
              aria-label="Mangalore ward or locality"
              className="h-11 w-full border border-white/15 bg-[#111827] px-3 text-sm text-zinc-100 outline-none focus:border-amber-500"
            >
              {LOCALITIES.map((l) => (
                <option key={l.name} value={l.name}>
                  {l.name} — Ward {l.ward}
                </option>
              ))}
            </select>
          </section>

          {/* Severity */}
          <section>
            <div className="mb-1.5 flex items-center justify-between">
              <Label noMargin>Severity</Label>
              <span className="font-mono text-[10px] text-zinc-400 tabular-nums">
                {severity}/5 · {SEVERITY_LABEL[severity]}
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {[1, 2, 3, 4, 5].map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSeverity(s)}
                  aria-pressed={severity === s}
                  className={cn(
                    "h-11 border font-mono text-base tabular-nums",
                    severity === s
                      ? s >= 4
                        ? "border-red-500 bg-red-500/15 text-red-300"
                        : "border-amber-500 bg-amber-500/15 text-amber-300"
                      : "border-white/10 bg-[#111827]/40 text-zinc-400",
                  )}
                >
                  {s}
                </button>
              ))}
            </div>
          </section>

          {/* Notes */}
          <section>
            <div className="mb-1.5 flex items-center justify-between">
              <Label noMargin>Field notes</Label>
              <span className="font-mono text-[9px] text-zinc-500 tabular-nums">{note.length}/280</span>
            </div>
            <Textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={280}
              placeholder="What is damaged? Since when? Traffic or hospital access affected?"
              className="min-h-20 rounded-none border-white/15 bg-[#111827] text-sm text-zinc-100 placeholder:text-zinc-500"
            />
          </section>

          {/* Photo Upload */}
          <section>
            <Label>Photo evidence</Label>
            <label className="flex h-11 cursor-pointer items-center justify-center gap-2 border border-dashed border-white/20 bg-[#111827]/40 text-xs text-zinc-300 active:bg-white/5">
              <Camera className="size-4 text-amber-400" />
              {photo ? "Photo attached — tap to replace" : "Take / upload photo"}
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) setPhoto(await thumbnail(file));
                }}
              />
            </label>
            {photo && (
              <div className="relative mt-2 inline-block border border-white/15">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photo} alt="Attached evidence" className="h-28 w-44 object-cover" />
                <button
                  type="button"
                  onClick={() => setPhoto(undefined)}
                  aria-label="Remove photo"
                  className="absolute top-1 right-1 grid size-6 place-items-center border border-white/20 bg-[#07080A]/85 text-zinc-200"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            )}
          </section>

          {/* Pre-submit Feasibility & Cost Realism Preview */}
          <section className="border border-white/10 bg-[#111827]/75 p-2.5 font-mono">
            <div className="mb-1.5 flex items-center justify-between text-[9px] tracking-[0.18em] text-zinc-400">
              <span>EST. MUNICIPAL IMPACT</span>
              <span
                className={cn(
                  "border px-1 py-0.5 text-[9px]",
                  !draftBudgetOk || pool.availableCrews <= 0
                    ? "border-red-500/40 text-red-300"
                    : draftEstimate.slaEligible
                      ? "border-amber-500/40 text-amber-300"
                      : "border-emerald-500/40 text-emerald-300",
                )}
              >
                {draftFitText}
              </span>
            </div>
            <div className="grid grid-cols-3 border border-white/10 bg-[#07080A]/70 text-[10px] tabular-nums">
              <div className="border-r border-white/10 px-2 py-1.5">
                <div className="text-[8px] text-zinc-500">EST. COST</div>
                <div className="text-xs font-semibold text-zinc-100">{inr(draftEstimate.costInr)}</div>
              </div>
              <div className="border-r border-white/10 px-2 py-1.5">
                <div className="text-[8px] text-zinc-500">CREW ETA</div>
                <div className="text-xs font-semibold text-zinc-100">
                  {draftEstimate.etaMin} min <span className="text-[9px] font-normal text-zinc-500">({draftEstimate.distanceKm}km)</span>
                </div>
              </div>
              <div className="px-2 py-1.5">
                <div className="text-[8px] text-zinc-500">REPAIR HRS</div>
                <div className="text-xs font-semibold text-zinc-100">
                  {draftEstimate.effortHours} h <span className="text-[9px] font-normal text-zinc-500">· {draftEstimate.crewSize}p</span>
                </div>
              </div>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[9px] text-zinc-400 tabular-nums">
              <span>
                Mat {inr(draftEstimate.materialInr)} · Lab {inr(draftEstimate.laborInr)}
              </span>
              <span>
                {pool.availableCrews}/{pool.totalCrews} crews free
              </span>
            </div>
          </section>

          {/* Submit CTA */}
          <button
            type="button"
            onClick={() => void submit()}
            disabled={busy || blocked}
            className="flex h-12 items-center justify-center gap-2 bg-amber-500 font-mono text-sm font-semibold tracking-widest text-black active:bg-amber-400 disabled:opacity-55"
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
            {blocked ? "DAILY LIMIT REACHED" : "SEND EVIDENCE"}
          </button>

          {result && (
            <p
              role="status"
              className={cn(
                "border px-3 py-2 font-mono text-xs",
                result.ok ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300" : "border-red-500/40 bg-red-500/10 text-red-300",
              )}
            >
              {result.text}
            </p>
          )}
        </main>
      ) : (
        <CrewDispatchView
          queue={queue}
          pool={pool}
          budget={budget}
          budgetCapInr={budgetCapInr}
          setBudgetCapInr={setBudgetCapInr}
          onAct={(id, patch) => void act(id, patch)}
          syncNote={syncNote}
        />
      )}
    </div>
  );
}

function Label({ children, noMargin }: { children: React.ReactNode; noMargin?: boolean }) {
  return <div className={cn(!noMargin && "mb-1.5", "font-mono text-[10px] tracking-[0.2em] text-zinc-400 uppercase")}>{children}</div>;
}
