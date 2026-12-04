"use client";

import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import Image from "next/image";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  ChevronRight,
  Circle,
  ClipboardCheck,
  Construction,
  Copy,
  Droplets,
  Lightbulb,
  MapPin,
  MapPinned,
  Navigation,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  Waves,
} from "lucide-react";
import { MOCK_CITIZEN_REPORTS } from "@/data/mockCitizenReports";
import { ISSUE_TYPES, type CitizenReport, type CitizenStatus, type IssueType } from "@/types/citizen-report";
import { CityMap, type MapPoint } from "./city-map";
import { citizenStatus, fromServer, STATUS_RANK, toEvidence } from "@/lib/citizen-sync";
import { getDeviceId, thumbnail } from "@/lib/device";
import type { IntakeResult, ReporterView } from "@/lib/store";
import { useReports } from "@/lib/use-reports";

const STORAGE_KEY = "mng-citizen-reports-v1";
const PHOTO_MAX_BYTES = 120_000; // reports API limit for a photo data URL
const DAILY_QUOTA = 50;
const SEVERITY_NAMES = ["", "Minor", "Low", "Moderate", "Severe", "Critical"] as const;
const DEFAULT_POINT: MapPoint = {
  x: 30,
  y: 42,
  name: "Hampankatta Bus Stand, Mangaluru",
  latitude: 12.8698,
  longitude: 74.843,
};

const PLACES: MapPoint[] = [
  DEFAULT_POINT,
  { x: 28, y: 45, name: "Kodialbail, Mangaluru", latitude: 12.8797, longitude: 74.8389 },
  { x: 59, y: 50, name: "Kankanady Market, Mangaluru", latitude: 12.8724, longitude: 74.8615 },
  { x: 36, y: 35, name: "Pandeshwar, Mangaluru", latitude: 12.8606, longitude: 74.8379 },
  { x: 19, y: 58, name: "Lalbagh, Mangaluru", latitude: 12.8862, longitude: 74.8406 },
  { x: 33, y: 67, name: "Bejai, Mangaluru", latitude: 12.8857, longitude: 74.8517 },
  { x: 24, y: 69, name: "Kadri Park Road, Mangaluru", latitude: 12.8851, longitude: 74.8563 },
  { x: 46, y: 33, name: "Alva's College Main Road, Moodbidri", latitude: 13.0662, longitude: 74.9957 },
  { x: 78, y: 27, name: "Surathkal Junction, Mangaluru", latitude: 13.0068, longitude: 74.7943 },
  { x: 72, y: 67, name: "Pumpwell Circle, Mangaluru", latitude: 12.865, longitude: 74.858 },
];

const ISSUE_META: Record<IssueType, { label: string; plural: string; description: string; Icon: typeof Construction; tone: string; soft: string }> = {
  Pothole: { label: "Road", plural: "Potholes", description: "Potholes and damaged road surfaces", Icon: Construction, tone: "text-orange-600", soft: "bg-orange-50" },
  Garbage: { label: "Garbage", plural: "Garbage", description: "Overflowing bins and litter", Icon: Trash2, tone: "text-emerald-700", soft: "bg-emerald-50" },
  Streetlight: { label: "Light", plural: "Streetlights", description: "Broken or unlit streetlights", Icon: Lightbulb, tone: "text-amber-600", soft: "bg-amber-50" },
  Drain: { label: "Drain", plural: "Drains", description: "Blocked drains and local flooding", Icon: Waves, tone: "text-cyan-700", soft: "bg-cyan-50" },
  Water: { label: "Water", plural: "Water network", description: "Leaks and water supply issues", Icon: Droplets, tone: "text-sky-700", soft: "bg-sky-50" },
  Building: { label: "Building", plural: "Public buildings", description: "Issues at public facilities", Icon: Building2, tone: "text-violet-700", soft: "bg-violet-50" },
};

const DEMO_EVIDENCE: { name: string; type: IssueType; title: string; description: string; severity: number; place: MapPoint }[] = [
  { name: "Flooded drain", type: "Drain", title: "Drain overflowing after rain", description: "Water is backing up onto the road and footpath after rainfall.", severity: 5, place: PLACES[1] },
  { name: "Pothole cluster", type: "Pothole", title: "Pothole cluster on bus route", description: "Several deep potholes are causing two-wheelers to swerve into traffic.", severity: 4, place: DEFAULT_POINT },
  { name: "Main pipe leak", type: "Water", title: "Water main leaking by the market", description: "Water is flowing from a pipe beside the market road.", severity: 4, place: PLACES[2] },
  { name: "Lights out", type: "Streetlight", title: "Streetlights out near the underpass", description: "Several lights have been dark since last night near the railway underpass.", severity: 3, place: PLACES[3] },
  { name: "Clinic roof leak", type: "Building", title: "Roof leak at ward health centre", description: "Rainwater is coming through the roof of a public health facility.", severity: 4, place: PLACES[4] },
  { name: "Edge washout", type: "Pothole", title: "Road edge washed out", description: "The road shoulder has eroded beside the open drain.", severity: 4, place: PLACES[5] },
];

type View = "home" | "report" | "location" | "review" | "confirmation" | "track" | "resolved";
type StoredCitizenReport = Omit<CitizenReport, "severity"> & { severity?: number };

function isCitizenReport(value: unknown): value is StoredCitizenReport {
  if (!value || typeof value !== "object") return false;
  const report = value as Record<string, unknown>;
  return typeof report.id === "string" &&
    (ISSUE_TYPES as readonly unknown[]).includes(report.type) &&
    typeof report.title === "string" && typeof report.description === "string" &&
    (typeof report.severity === "undefined" || (typeof report.severity === "number" && report.severity >= 1 && report.severity <= 5)) &&
    typeof report.locationName === "string" && typeof report.latitude === "number" &&
    typeof report.longitude === "number" &&
    ["reported", "verified", "in-progress", "resolved"].includes(String(report.status)) &&
    typeof report.reportedAt === "string";
}

function readPhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("Could not read this photo."));
    reader.onerror = () => reject(new Error("Could not read this photo."));
    reader.readAsDataURL(file);
  });
}

function formatDate(date?: string) {
  if (!date) return "Pending";
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return "Pending";
  return parsed.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
}

function istDayKey(value: string) {
  return new Date(value).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

function statusLabel(status: CitizenStatus) {
  return { reported: "Reported", verified: "Verified", "in-progress": "In Progress", resolved: "Resolved" }[status];
}

function nextReportId(reports: CitizenReport[]) {
  const year = new Date().getFullYear();
  const prefix = `MNG-${year}-`;
  const max = reports.reduce((highest, report) => {
    if (!report.id.startsWith(prefix)) return highest;
    const sequence = Number(report.id.slice(prefix.length));
    return Number.isFinite(sequence) ? Math.max(highest, sequence) : highest;
  }, 0);
  return `${prefix}${String(max + 1).padStart(5, "0")}`;
}

export function CitizenApp() {
  const [view, setView] = useState<View>("home");
  const [reports, setReports] = useState<CitizenReport[]>(MOCK_CITIZEN_REPORTS);
  const [ready, setReady] = useState(false);
  const [todayKey, setTodayKey] = useState("");
  const [storageWarning, setStorageWarning] = useState("");
  const [issueType, setIssueType] = useState<IssueType>("Pothole");
  const [severity, setSeverity] = useState(3);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [photoDataUrl, setPhotoDataUrl] = useState<string>();
  const [formError, setFormError] = useState("");
  const [photoMessage, setPhotoMessage] = useState("");
  const [point, setPoint] = useState<MapPoint>(DEFAULT_POINT);
  const [mapSearch, setMapSearch] = useState("");
  const [mapZoom, setMapZoom] = useState(1);
  const [locationMessage, setLocationMessage] = useState("");
  const [submittedReport, setSubmittedReport] = useState<CitizenReport | null>(null);
  const [trackingPick, setTrackingReport] = useState<CitizenReport | null>(null);
  const [trackId, setTrackId] = useState("MNG-2024-00123");
  const [trackError, setTrackError] = useState("");
  const [copied, setCopied] = useState(false);
  const [me, setMe] = useState<ReporterView | null>(null);
  const [sending, setSending] = useState(false);
  const [deliveryNote, setDeliveryNote] = useState("");
  const { reports: live, link } = useReports();

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const saved = window.localStorage.getItem(STORAGE_KEY);
        if (saved) {
          const parsed: unknown = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            const valid = parsed.filter(isCitizenReport);
            setReports(valid.length ? valid.map((report) => ({ ...report, severity: report.severity ?? 3 })) : MOCK_CITIZEN_REPORTS);
          }
        }
      } catch {
        setStorageWarning("Browser storage is unavailable. Your current report will remain on this device until you close the tab.");
      } finally {
        setTodayKey(istDayKey(new Date().toISOString()));
        setReady(true);
      }
    }, 0);
    fetch(`/api/reporter?id=${getDeviceId()}`)
      .then((r) => r.json())
      .then((v: ReporterView) => v.quota && setMe(v))
      .catch(() => {});
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(reports));
    } catch {
      window.setTimeout(() => setStorageWarning("Storage is full or unavailable. This report is visible now but may not persist after closing the tab."), 0);
    }
  }, [ready, reports]);

  // Reports sent from this browser follow the command centre's live status; any server ID can be tracked.
  const liveById = useMemo(() => new Map(live.map((r) => [r.id.toLowerCase(), r])), [live]);
  const shown = useMemo(() => reports.map((r) => {
    const s = liveById.get(r.id.toLowerCase());
    return s ? { ...r, status: citizenStatus(s.status) } : r;
  }), [reports, liveById]);
  const lookup = (id: string): CitizenReport | null => {
    const key = id.trim().toLowerCase();
    const s = liveById.get(key);
    return shown.find((r) => r.id.toLowerCase() === key) ?? (s ? fromServer(s) : null);
  };
  const trackingReport = trackingPick ? lookup(trackingPick.id) ?? trackingPick : null;
  const trackingLive = trackingReport ? liveById.has(trackingReport.id.toLowerCase()) : false;
  const recentReports = useMemo(() => [...shown].sort((a, b) => b.reportedAt.localeCompare(a.reportedAt)), [shown]);
  const reportsToday = todayKey ? reports.filter((report) => istDayKey(report.reportedAt) === todayKey).length : 0;
  const quotaCap = me?.quota.cap ?? DAILY_QUOTA;
  const quotaRemaining = me ? me.quota.remaining : Math.max(0, DAILY_QUOTA - reportsToday);
  const filteredPlaces = useMemo(() => {
    const query = mapSearch.trim().toLowerCase();
    return query ? PLACES.filter((place) => place.name.toLowerCase().includes(query)) : [];
  }, [mapSearch]);

  function beginReport(type: IssueType = "Pothole") {
    setIssueType(type);
    setSeverity(3);
    setTitle("");
    setDescription("");
    setPhotoDataUrl(undefined);
    setFormError("");
    setPhotoMessage("");
    setPoint(DEFAULT_POINT);
    setMapSearch("");
    setLocationMessage("");
    setView("report");
  }

  function openTracking(id?: string) {
    const value = id ?? submittedReport?.id ?? "MNG-2024-00123";
    setTrackId(value);
    setTrackError("");
    setTrackingReport(lookup(value));
    setView("track");
  }

  function handleReportContinue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim() || !description.trim()) {
      setFormError("Add a short title and description so the local team knows what to look for.");
      return;
    }
    setFormError("");
    setView("location");
  }

  async function handlePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setPhotoMessage("");
    if (!file.type.startsWith("image/")) {
      setPhotoMessage("Choose an image file, such as JPG or PNG.");
      event.target.value = "";
      return;
    }
    try {
      // Downscale so the photo fits the reports API and browser storage.
      let url = await thumbnail(file, 640);
      if (url.length > PHOTO_MAX_BYTES) url = await thumbnail(file, 320);
      setPhotoDataUrl(url.length <= PHOTO_MAX_BYTES ? url : await readPhoto(file));
    } catch (error) {
      setPhotoMessage(error instanceof Error ? error.message : "Could not read this photo.");
    }
  }

  function selectPlace(place: MapPoint) {
    setPoint(place);
    setMapSearch(place.name);
    setLocationMessage("");
  }

  function submitMapSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = mapSearch.trim();
    if (!query) return;
    const match = PLACES.find((place) => place.name.toLowerCase() === query.toLowerCase()) ??
      PLACES.find((place) => place.name.toLowerCase().includes(query.toLowerCase()));
    if (match) selectPlace(match);
    else {
      setPoint({ ...point, name: query });
      setLocationMessage("Using your searched place name with the map pin. Drag the pin to refine the spot.");
    }
  }

  function useMyLocation() {
    if (!navigator.geolocation) {
      setPoint(DEFAULT_POINT);
      setMapSearch(DEFAULT_POINT.name);
      setLocationMessage("Location access is unavailable here. Showing a Mangaluru demo location instead.");
      return;
    }
    setLocationMessage("Finding your location…");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const lat = coords.latitude;
        const lng = coords.longitude;
        const isNearMangaluru = lat >= 12.5 && lat <= 13.3 && lng >= 74.4 && lng <= 75.3;
        const x = Math.max(8, Math.min(92, 50 + (lng - 74.85) * 130));
        const y = Math.max(12, Math.min(88, 46 - (lat - 12.9) * 150));
        const next = isNearMangaluru
          ? { x, y, name: `Current location (${lat.toFixed(4)}, ${lng.toFixed(4)})`, latitude: lat, longitude: lng }
          : { ...DEFAULT_POINT, name: DEFAULT_POINT.name };
        setPoint(next);
        setMapSearch(next.name);
        setLocationMessage(isNearMangaluru ? "Location added to this demo report." : "You are outside the demo area; showing a Mangaluru location instead.");
      },
      () => {
        setPoint(DEFAULT_POINT);
        setMapSearch(DEFAULT_POINT.name);
        setLocationMessage("We couldn't access your location. Showing a Mangaluru demo location instead.");
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60_000 },
    );
  }

  /** Send to the command centre; keep a local copy either way so the citizen can track it. */
  async function deliver(draft: CitizenReport, fail: (message: string) => void) {
    setSending(true);
    let report = draft;
    let note: string;
    const evidence = toEvidence(draft, getDeviceId(), Date.now());
    if (!evidence) note = "Saved on this device. Garbage collection is handled by the waste desk, not the infrastructure command centre.";
    else {
      try {
        const res = await fetch("/api/reports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(evidence) });
        const data = (await res.json()) as Partial<IntakeResult> & { error?: string; resetAt?: number };
        if (data.reporter) setMe(data.reporter);
        if (data.kind === "quota") {
          const at = data.resetAt ? new Date(data.resetAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "tomorrow";
          fail(`Daily limit reached (${data.reporter?.quota.cap ?? quotaCap}/${data.reporter?.quota.cap ?? quotaCap}). Next slot at ${at} IST. Ask a neighbour to report it instead.`);
          setSending(false);
          return;
        }
        if (data.kind && "report" in data && data.report) {
          report = { ...draft, id: data.report.id, status: citizenStatus(data.report.status) };
          note = data.kind === "corroborated"
            ? `This matches an open issue, so your report was added to ${data.report.id} as corroboration.`
            : data.kind === "self-repeat"
              ? `You already reported this as ${data.report.id}. It was not counted again.`
              : "Sent live to the Mangaluru command centre.";
        } else note = `Saved on this device only: ${data.error ?? "the server rejected the report"}.`;
      } catch {
        note = "No connection, so this report is saved on this device only. Try again when you are online.";
      }
    }
    setReports((items) => [report, ...items.filter((item) => item.id !== report.id)]);
    setSubmittedReport(report);
    setDeliveryNote(note);
    setCopied(false);
    setView("confirmation");
    setSending(false);
  }

  function submitReport() {
    if (quotaRemaining <= 0) {
      setFormError("You have used today's report quota. You can track your existing reports below.");
      setView("report");
      return;
    }
    const createdAt = new Date().toISOString();
    const report: CitizenReport = {
      id: nextReportId(reports),
      type: issueType,
      title: title.trim(),
      description: description.trim(),
      severity,
      locationName: point.name,
      latitude: point.latitude,
      longitude: point.longitude,
      ...(photoDataUrl ? { photoDataUrl } : {}),
      status: "reported",
      reportedAt: createdAt,
    };
    void deliver(report, (message) => {
      setFormError(message);
      setView("report");
    });
  }

  function submitDemoEvidence(preset: (typeof DEMO_EVIDENCE)[number]) {
    if (quotaRemaining <= 0) {
      setStorageWarning("Today's demo report quota is used. Track an existing report or try again tomorrow.");
      return;
    }
    const report: CitizenReport = {
      id: nextReportId(reports),
      type: preset.type,
      title: preset.title,
      description: preset.description,
      severity: preset.severity,
      locationName: preset.place.name,
      latitude: preset.place.latitude,
      longitude: preset.place.longitude,
      status: "reported",
      reportedAt: new Date().toISOString(),
    };
    void deliver(report, setStorageWarning);
  }

  function trackReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found = lookup(trackId);
    setTrackingReport(found ?? null);
    setTrackError(found ? "" : "We couldn't find that report ID. Check the number or choose a recent report below.");
  }

  async function copyReportId(id: string) {
    try {
      await navigator.clipboard.writeText(id);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  const visibleStep = view === "report" ? 1 : view === "location" ? 2 : view === "review" ? 3 : 0;

  return (
    <div className="min-h-dvh overflow-x-hidden bg-[#f5f7fb] text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-[72px] max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <button type="button" onClick={() => setView("home")} className="flex items-center gap-3 text-left" aria-label="MNG Infra home">
            <span className="grid size-10 place-items-center rounded-xl bg-blue-700 text-white shadow-sm shadow-blue-900/20"><Building2 className="size-5" /></span>
            <span className="leading-tight">
              <span className="block text-[15px] font-extrabold tracking-tight sm:text-[17px]">MNG<span className="text-blue-700">{"//"}</span>INFRA</span>
              <span className="hidden text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400 sm:block">Mangaluru Civic Connect</span>
            </span>
          </button>
          <nav className="flex items-center gap-2 sm:gap-3" aria-label="Main navigation">
            <button type="button" onClick={() => openTracking()} className="rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-blue-700 sm:px-4 sm:text-sm"><span className="sm:hidden">Track</span><span className="hidden sm:inline">Track Issue</span></button>
            <button type="button" onClick={() => beginReport()} className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-3 py-2.5 text-xs font-semibold text-white shadow-sm shadow-blue-800/20 transition hover:bg-blue-800 sm:gap-2 sm:px-4 sm:text-sm"><span className="sm:hidden">Report</span><span className="hidden sm:inline">Report an Issue</span><ArrowRight className="size-4" /></button>
          </nav>
        </div>
      </header>

      {storageWarning && <div role="status" className="mx-auto mt-3 max-w-7xl px-4 text-xs text-amber-800 sm:px-6 lg:px-8"><span className="rounded-lg bg-amber-50 px-3 py-2">{storageWarning}</span></div>}

      <main className="mx-auto max-w-7xl px-3 pb-12 pt-5 sm:px-6 sm:pb-16 sm:pt-10 lg:px-8">
        {view === "home" && (
          <HomeView reports={shown} quotaRemaining={quotaRemaining} quotaCap={quotaCap} me={me} onReport={beginReport} onTrack={openTracking} onDemoEvidence={submitDemoEvidence} />
        )}

        {(view === "report" || view === "location" || view === "review") && (
          <section className="mx-auto max-w-3xl">
            <BackButton onClick={() => setView(view === "report" ? "home" : view === "location" ? "report" : "location")} />
            <StepProgress step={visibleStep} />
            {view === "report" && (
              <div className="mt-7 rounded-3xl border border-slate-200 bg-white p-5 shadow-[0_14px_50px_-34px_rgba(15,23,42,0.28)] sm:p-8">
                <div className="mb-7">
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">Step 1 of 3 · Tell us what happened</p>
                  <h1 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-[34px]">Report a New Issue</h1>
                  <p className="mt-2 text-sm leading-6 text-slate-500">A few details help the right civic team understand and verify the problem.</p>
                </div>
                <QuotaTrustBar remaining={quotaRemaining} cap={quotaCap} me={me} />
                <div className="mt-5"><DemoEvidenceGrid remaining={quotaRemaining} onSelect={submitDemoEvidence} compact /></div>
                <form onSubmit={handleReportContinue} className="space-y-6">
                  <fieldset>
                    <legend className="mb-3 text-sm font-bold">Issue type</legend>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
                      {ISSUE_TYPES.map((type) => {
                        const meta = ISSUE_META[type];
                        const active = issueType === type;
                        return <button type="button" key={type} onClick={() => setIssueType(type)} aria-pressed={active} className={`rounded-2xl border p-3 text-left transition sm:p-4 ${active ? "border-blue-500 bg-blue-50 ring-2 ring-blue-100" : "border-slate-200 bg-white hover:border-blue-200 hover:bg-slate-50"}`}>
                          <span className={`grid size-9 place-items-center rounded-xl ${active ? "bg-blue-700 text-white" : `${meta.soft} ${meta.tone}`}`}><meta.Icon className="size-[18px]" /></span>
                          <span className="mt-3 block text-xs font-bold sm:text-sm">{meta.label}</span>
                        </button>;
                      })}
                    </div>
                  </fieldset>
                  <label className="block">
                    <span className="mb-2 block text-sm font-bold">Mangaluru ward / locality</span>
                    <select value={point.name} onChange={(event) => { const place = PLACES.find((candidate) => candidate.name === event.target.value); if (place) setPoint(place); }} className="h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-sm outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100">
                      {PLACES.map((place) => <option key={place.name} value={place.name}>{place.name}</option>)}
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-2 block text-sm font-bold">Title</span>
                    <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={90} placeholder="e.g. Big pothole near bus stop" className="h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-sm outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100" />
                  </label>
                  <fieldset>
                    <legend className="mb-2 text-sm font-bold">Severity <span className="ml-1 font-normal text-slate-400">{severity}/5 · {SEVERITY_NAMES[severity]}</span></legend>
                    <div className="grid grid-cols-5 gap-2">{[1, 2, 3, 4, 5].map((level) => <button key={level} type="button" onClick={() => setSeverity(level)} aria-pressed={severity === level} className={`h-11 rounded-lg border text-sm font-semibold transition ${severity === level ? "border-blue-600 bg-blue-50 text-blue-800 ring-2 ring-blue-100" : "border-slate-200 bg-white text-slate-600 hover:border-blue-200"}`}>{level}<span className="sr-only"> — {SEVERITY_NAMES[level]}</span></button>)}</div>
                  </fieldset>
                  <label className="block">
                    <span className="mb-2 block text-sm font-bold">Field notes</span>
                    <textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={280} rows={4} placeholder="What is damaged? Since when? Is traffic or hospital access affected?" className="w-full resize-y rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm leading-6 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100" />
                    <span className="mt-1 block text-right text-xs text-slate-400">{description.length}/280</span>
                  </label>
                  <div>
                    <span className="mb-2 block text-sm font-bold">Photo evidence <span className="font-normal text-slate-400">(optional)</span></span>
                    <label className="flex min-h-28 cursor-pointer items-center gap-4 rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-4 transition hover:border-blue-400 hover:bg-blue-50/50">
                      {photoDataUrl ? <Image src={photoDataUrl} alt="Selected issue preview" width={80} height={80} unoptimized className="size-20 rounded-xl object-cover" /> : <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-white text-blue-700 shadow-sm"><Camera className="size-5" /></span>}
                      <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{photoDataUrl ? "Photo added" : "Take / upload photo"}</span><span className="mt-1 block text-xs text-slate-500">JPG or PNG · up to 1.3 MB</span>{photoMessage && <span role="alert" className="mt-1 block text-xs font-medium text-rose-600">{photoMessage}</span>}</span>
                      <Upload className="size-4 text-slate-400" />
                      <input type="file" accept="image/*" capture="environment" onChange={(event) => void handlePhoto(event)} className="sr-only" />
                    </label>
                    {photoDataUrl && <button type="button" onClick={() => setPhotoDataUrl(undefined)} className="mt-2 text-xs font-semibold text-blue-700 hover:underline">Remove photo</button>}
                  </div>
                  {formError && <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{formError}</p>}
                  <div className="flex justify-end border-t border-slate-100 pt-5">
                    <PrimaryButton type="submit">Continue <ArrowRight className="size-4" /></PrimaryButton>
                  </div>
                </form>
              </div>
            )}

            {view === "location" && (
              <div className="mt-7 rounded-3xl border border-slate-200 bg-white p-5 shadow-[0_14px_50px_-34px_rgba(15,23,42,0.28)] sm:p-8">
                <div className="mb-6">
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">Step 2 of 3 · Pin the place</p>
                  <h1 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-[34px]">Select Location</h1>
                  <p className="mt-2 text-sm leading-6 text-slate-500">Search for a landmark, choose a suggested place, or drag the pin to the issue.</p>
                </div>
                <form onSubmit={submitMapSearch} className="relative mb-3 flex gap-2">
                  <div className="relative min-w-0 flex-1">
                    <Search className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                    <input value={mapSearch} onChange={(event) => setMapSearch(event.target.value)} placeholder="Search Mangaluru or Moodbidri" className="h-12 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3 text-sm outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100" />
                    {filteredPlaces.length > 0 && <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-30 overflow-hidden rounded-xl border border-slate-200 bg-white p-1 shadow-xl">{filteredPlaces.map((place) => <button key={place.name} type="button" onClick={() => selectPlace(place)} className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm hover:bg-blue-50"><MapPin className="size-4 shrink-0 text-blue-700" /><span>{place.name}</span></button>)}</div>}
                  </div>
                  <button type="submit" className="rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:border-blue-300 hover:text-blue-700">Search</button>
                </form>
                <div className="mb-3 flex items-center justify-between gap-2">
                  <button type="button" onClick={useMyLocation} className="inline-flex items-center gap-2 rounded-lg py-1 text-sm font-semibold text-blue-700 hover:text-blue-900"><Navigation className="size-4" /> Use my location</button>
                  <span className="text-xs text-slate-400">Zoom and recenter with map controls</span>
                </div>
                {locationMessage && <p role="status" className="mb-3 text-xs text-slate-500">{locationMessage}</p>}
                <CityMap point={point} onPointChange={setPoint} onLocate={useMyLocation} zoom={mapZoom} onZoomChange={setMapZoom} onReset={() => { setPoint(DEFAULT_POINT); setMapSearch(DEFAULT_POINT.name); setMapZoom(1); }} />
                <div className="mt-4 flex flex-wrap gap-2">
                  {PLACES.filter((place) => place.name.includes("Moodbidri") || place.name.includes("Alva's") || place.name.includes("Hampankatta") || place.name.includes("Surathkal")).map((place) => <button type="button" key={place.name} onClick={() => selectPlace(place)} className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:border-blue-300 hover:text-blue-700">{place.name.split(",")[0]}</button>)}
                </div>
                <div className="mt-5 flex flex-col gap-4 rounded-2xl border border-blue-100 bg-blue-50/60 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-start gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white text-blue-700"><MapPinned className="size-5" /></span><span className="min-w-0"><span className="block text-[11px] font-bold uppercase tracking-wider text-blue-700">Selected location</span><span className="mt-1 block text-sm font-semibold text-slate-800">{point.name}</span><span className="mt-0.5 block text-xs text-slate-500">{point.latitude.toFixed(4)}, {point.longitude.toFixed(4)}</span></span></div>
                  <PrimaryButton type="button" onClick={() => setView("review")}>Confirm Location <ArrowRight className="size-4" /></PrimaryButton>
                </div>
              </div>
            )}

            {view === "review" && (
              <div className="mt-7 rounded-3xl border border-slate-200 bg-white p-5 shadow-[0_14px_50px_-34px_rgba(15,23,42,0.28)] sm:p-8">
                <div className="mb-7"><p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">Step 3 of 3 · Check before sending</p><h1 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-[34px]">Review &amp; Submit</h1><p className="mt-2 text-sm text-slate-500">Make sure the details and pinned location look right.</p></div>
                <div className="overflow-hidden rounded-2xl border border-slate-200">
                  <div className="grid min-h-44 place-items-center bg-slate-100 sm:min-h-56">
                    {photoDataUrl ? <Image src={photoDataUrl} alt="Issue evidence" width={900} height={500} unoptimized className="h-56 w-full object-cover" /> : <div className="flex flex-col items-center text-slate-400"><span className="grid size-12 place-items-center rounded-2xl bg-white"><Camera className="size-5" /></span><span className="mt-2 text-xs font-medium">No photo attached</span></div>}
                  </div>
                  <div className="space-y-4 p-4 sm:p-6">
                    <div className="flex items-start justify-between gap-4"><div><span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-1 text-xs font-bold text-blue-700"><IssueIcon type={issueType} />{ISSUE_META[issueType].label} · S{severity}</span><h2 className="mt-3 text-xl font-bold">{title}</h2></div><button type="button" onClick={() => setView("report")} className="text-sm font-semibold text-blue-700 hover:underline">Edit</button></div>
                    <p className="whitespace-pre-wrap text-sm leading-6 text-slate-600">{description}</p>
                    <div className="flex items-start gap-2 border-t border-slate-100 pt-4 text-sm"><MapPin className="mt-0.5 size-4 shrink-0 text-blue-700" /><span><span className="block font-semibold">{point.name}</span><span className="mt-0.5 block text-xs text-slate-500">{point.latitude.toFixed(4)}, {point.longitude.toFixed(4)}</span></span><button type="button" onClick={() => setView("location")} className="ml-auto text-sm font-semibold text-blue-700 hover:underline">Edit</button></div>
                  </div>
                </div>
                <div className="mt-5 flex flex-col-reverse justify-between gap-3 sm:flex-row"><button type="button" onClick={() => setView("location")} className="rounded-xl px-4 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-100">Back to location</button><PrimaryButton type="button" onClick={submitReport} disabled={sending}>{sending ? "Sending…" : "Submit Report"} <ArrowRight className="size-4" /></PrimaryButton></div>
              </div>
            )}
          </section>
        )}

        {view === "confirmation" && submittedReport && <ConfirmationView report={submittedReport} note={deliveryNote} copied={copied} onCopy={() => void copyReportId(submittedReport.id)} onTrack={() => openTracking(submittedReport.id)} onHome={() => setView("home")} />}

        {view === "track" && (
          <section className="mx-auto max-w-3xl">
            <BackButton onClick={() => setView("home")} />
            <div className="mt-6 rounded-3xl border border-slate-200 bg-white p-5 shadow-[0_14px_50px_-34px_rgba(15,23,42,0.28)] sm:p-8">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">MNG//INFRA · Report lookup</p>
              <h1 className="mt-2 text-3xl font-extrabold tracking-tight">Track Issue</h1>
              <p className="mt-2 text-sm text-slate-500">Enter your report ID to see the latest demo status and activity timeline.</p>
              <form onSubmit={trackReport} className="mt-6 flex flex-col gap-2 sm:flex-row">
                <label className="relative min-w-0 flex-1"><span className="sr-only">Enter Report ID</span><Search className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" /><input value={trackId} onChange={(event) => setTrackId(event.target.value)} placeholder="MNG-2024-00123" className="h-12 w-full rounded-xl border border-slate-200 pl-10 pr-4 text-sm font-medium outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100" /></label>
                <PrimaryButton type="submit">Track <ArrowRight className="size-4" /></PrimaryButton>
              </form>
              <div className="mt-4"><p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">Recent reports</p><div className="flex flex-wrap gap-2">{recentReports.slice(0, 5).map((report) => <button type="button" key={report.id} onClick={() => { setTrackId(report.id); setTrackingReport(report); setTrackError(""); }} className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${trackingReport?.id === report.id ? "border-blue-300 bg-blue-50 text-blue-800" : "border-slate-200 text-slate-600 hover:border-blue-200 hover:text-blue-700"}`}>{report.id}</button>)}</div></div>
              {trackError && <p role="alert" className="mt-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{trackError}</p>}
              {trackingReport ? <TrackingCard report={trackingReport} live={trackingLive} onResolved={() => setView("resolved")} /> : <div className="mt-6 rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center"><span className="mx-auto grid size-11 place-items-center rounded-xl bg-white text-slate-400"><Search className="size-5" /></span><p className="mt-3 text-sm font-semibold text-slate-700">Choose a report or enter an ID</p><p className="mt-1 text-xs text-slate-500">Reports you send are tracked live from the command centre.</p></div>}
            </div>
          </section>
        )}

        {view === "resolved" && trackingReport && <ResolvedView report={trackingReport} onHome={() => setView("home")} onTrack={() => openTracking(trackingReport.id)} />}
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-6 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8"><span className="font-semibold text-slate-700">MNG<span className="text-blue-700">{"//"}</span>INFRA <span className="font-normal text-slate-400">· Citizen portal demo</span></span><span>{link === "live" ? "Connected live to the MNG command centre." : "Offline: reports are kept on this device."} No account required.</span></div>
      </footer>
    </div>
  );
}

function HomeView({ reports, quotaRemaining, quotaCap, me, onReport, onTrack, onDemoEvidence }: { reports: CitizenReport[]; quotaRemaining: number; quotaCap: number; me: ReporterView | null; onReport: (type?: IssueType) => void; onTrack: (id?: string) => void; onDemoEvidence: (preset: (typeof DEMO_EVIDENCE)[number]) => void }) {
  const issueTypes: IssueType[] = [...ISSUE_TYPES];
  return <>
    <section className="relative overflow-hidden rounded-[24px] bg-gradient-to-br from-[#102e65] via-[#16468b] to-[#2765c4] px-5 py-8 text-white shadow-[0_22px_70px_-35px_rgba(29,78,216,0.65)] sm:rounded-[30px] sm:px-10 sm:py-14 lg:px-14 lg:py-[72px]">
      <div className="relative z-10 grid items-center gap-10 lg:grid-cols-[1.12fr_0.88fr]">
        <div className="max-w-xl">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-blue-100"><span className="size-1.5 rounded-full bg-emerald-300" />Mangaluru · Dakshina Kannada</span>
          <h1 className="mt-5 text-[34px] font-extrabold leading-[1.08] tracking-tight sm:mt-6 sm:text-[54px]">Report Civic Issues.<br /><span className="text-blue-200">Make Our City Better.</span></h1>
          <p className="mt-4 max-w-lg text-sm leading-6 text-blue-100 sm:mt-5 sm:text-lg sm:leading-7">Report problems like potholes, garbage, or streetlights and track their status in real-time.</p>
          <div className="mt-6 flex flex-col gap-2.5 sm:mt-8 sm:flex-row sm:gap-3"><button type="button" onClick={() => onReport()} className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-white px-5 text-sm font-bold text-blue-800 shadow-sm transition hover:bg-blue-50">Report an Issue <ArrowRight className="size-4" /></button><button type="button" onClick={() => onTrack()} className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-white/30 bg-white/10 px-5 text-sm font-semibold text-white transition hover:bg-white/15"><Search className="size-4" /> Track a Report</button></div>
          <div className="mt-8 flex items-center gap-3 text-xs text-blue-100"><ShieldCheck className="size-4" /><span>No account needed · Your report stays on this device</span></div>
        </div>
        <HeroMapPreview />
      </div>
      <span aria-hidden="true" className="absolute -right-32 -top-48 size-[500px] rounded-full border border-white/[0.07]" /><span aria-hidden="true" className="absolute -right-8 -top-24 size-[340px] rounded-full border border-white/[0.07]" />
    </section>

    <section className="mt-4 sm:mt-5"><QuotaTrustBar remaining={quotaRemaining} cap={quotaCap} me={me} /></section>

    <section className="mt-8 sm:mt-10">
      <div className="flex items-end justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-blue-700 sm:text-xs">1-tap demo evidence</p><h2 className="mt-1 text-lg font-extrabold tracking-tight sm:text-2xl">Try a sample report</h2></div><p className="text-right text-[10px] text-slate-400 sm:text-xs">Sends live to the command centre</p></div>
      <div className="mt-3 sm:mt-5"><DemoEvidenceGrid remaining={quotaRemaining} onSelect={onDemoEvidence} /></div>
    </section>

    <section className="mt-9 sm:mt-14">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end"><div><p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">Start with a category</p><h2 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-[28px]">What needs attention?</h2></div><p className="text-sm text-slate-500">Choose an issue type to get started</p></div>
      <div className="mt-4 grid grid-cols-2 gap-2 sm:mt-5 sm:grid-cols-3 sm:gap-4">{issueTypes.map((type) => { const meta = ISSUE_META[type]; return <button type="button" key={type} onClick={() => onReport(type)} className="group flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-md sm:gap-4 sm:p-5"><span className={`grid size-10 shrink-0 place-items-center rounded-xl sm:size-12 sm:rounded-2xl ${meta.soft} ${meta.tone}`}><meta.Icon className="size-5" /></span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold sm:text-base">{meta.plural}</span><span className="mt-1 hidden text-xs text-slate-500 sm:block">{meta.description}</span></span><ChevronRight className="size-4 shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-blue-700" /></button>; })}</div>
    </section>

    <section className="mt-12 grid gap-6 lg:grid-cols-[1fr_310px]">
      <div className="min-w-0 rounded-3xl border border-slate-200 bg-white p-5 sm:p-7"><div className="flex items-center justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">From your community</p><h2 className="mt-1 text-xl font-extrabold">Recent demo reports</h2></div><button type="button" onClick={() => onTrack()} className="text-xs font-bold text-blue-700 hover:underline">Track one</button></div><div className="mt-4 divide-y divide-slate-100">{[...reports].sort((a, b) => b.reportedAt.localeCompare(a.reportedAt)).slice(0, 3).map((report) => <button key={report.id} type="button" onClick={() => onTrack(report.id)} className="flex w-full items-center gap-3 py-3 text-left"><span className={`grid size-10 shrink-0 place-items-center rounded-xl ${ISSUE_META[report.type].soft} ${ISSUE_META[report.type].tone}`}><IssueIcon type={report.type} /></span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{report.title}</span><span className="mt-0.5 block truncate text-xs text-slate-500">{report.id} · {report.locationName}</span></span><StatusPill status={report.status} /></button>)}</div></div>
      <div className="rounded-3xl border border-blue-100 bg-blue-50/70 p-5 sm:p-6"><span className="grid size-10 place-items-center rounded-xl bg-white text-blue-700"><ClipboardCheck className="size-5" /></span><h3 className="mt-4 text-lg font-bold">A simple way to be heard</h3><p className="mt-2 text-sm leading-6 text-slate-600">Add a few details, pin the place, then use your report ID to check the demo status whenever you like.</p><button type="button" onClick={() => onTrack()} className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-blue-700 hover:underline">Track an issue <ArrowRight className="size-4" /></button></div>
    </section>
  </>;
}

function QuotaTrustBar({ remaining, cap, me }: { remaining: number; cap: number; me: ReporterView | null }) {
  const used = cap - remaining;
  return <div className="grid grid-cols-2 divide-x divide-slate-200 rounded-2xl border border-slate-200 bg-white shadow-sm">
    <div className="p-3.5 sm:p-4"><p className="text-[9px] font-bold uppercase tracking-[0.16em] text-slate-400">Daily quota</p><p className="mt-1 text-sm font-extrabold text-slate-800 sm:text-base">{remaining}/{cap} <span className="text-xs font-medium text-slate-500">left today</span></p><div className="mt-2 h-1 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full bg-blue-600" style={{ width: `${Math.min(100, (used / cap) * 100)}%` }} /></div></div>
    <div className="p-3.5 sm:p-4"><p className="text-[9px] font-bold uppercase tracking-[0.16em] text-slate-400">Reporter trust</p><p className="mt-1 text-sm font-extrabold text-slate-800 sm:text-base">{me?.trustLabel ?? "Standard"} <span className="font-mono text-xs font-semibold text-slate-500">· {(me?.trust ?? 1).toFixed(2)}×</span></p><p className="mt-1 text-[10px] text-slate-400">{me ? "Live reporter profile" : "Offline profile"}</p></div>
  </div>;
}

function DemoEvidenceGrid({ remaining, onSelect, compact = false }: { remaining: number; onSelect: (preset: (typeof DEMO_EVIDENCE)[number]) => void; compact?: boolean }) {
  return <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">{DEMO_EVIDENCE.map((preset) => { const meta = ISSUE_META[preset.type]; return <button type="button" key={preset.name} disabled={remaining === 0} onClick={() => onSelect(preset)} className={`group flex items-center gap-2.5 border border-slate-200 bg-white text-left shadow-sm transition hover:border-blue-300 hover:bg-blue-50/40 disabled:cursor-not-allowed disabled:opacity-50 ${compact ? "min-h-[58px] rounded-lg p-2.5 sm:rounded-xl" : "min-h-[68px] rounded-xl p-3 sm:min-h-[78px] sm:rounded-2xl sm:p-4"}`}><span className={`grid size-8 shrink-0 place-items-center rounded-lg ${meta.soft} ${meta.tone} sm:size-9`}><meta.Icon className="size-4" /></span><span className="min-w-0"><span className="block truncate text-[11px] font-bold sm:text-sm">{preset.name}</span><span className="mt-0.5 block truncate text-[9px] text-slate-500 sm:text-xs">{preset.place.name.split(",")[0]} · S{preset.severity}</span></span><ArrowRight className="ml-auto hidden size-3.5 shrink-0 text-blue-600 group-hover:block" /></button>; })}</div>;
}

function HeroMapPreview() {
  return <div aria-label="Illustration of civic reports on a Mangaluru map" className="relative mx-auto h-[260px] w-full max-w-[450px] overflow-hidden rounded-[28px] border border-white/15 bg-[#e5ede8] shadow-2xl shadow-blue-950/25 sm:h-[300px]">
    <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_17%_21%,#d5e5cf_0_17%,transparent_17.5%),radial-gradient(ellipse_at_80%_78%,#d2e4d2_0_19%,transparent_19.5%),linear-gradient(140deg,#eff4ea,#e2ece5)]" />
    <svg aria-hidden="true" viewBox="0 0 460 280" className="absolute inset-0 size-full" preserveAspectRatio="none"><path d="M-20 50 C 100 76 120 22 220 60 S350 92 490 35 M-20 130 C 100 98 180 158 270 125 S390 106 490 158 M-20 225 C 90 190 155 252 255 220 S390 218 490 250 M108 -20 C 128 80 90 140 150 190 S170 250 140 310 M310 -10 C 280 70 350 120 320 190 S300 250 355 310" fill="none" stroke="#fff" strokeWidth="14" strokeLinecap="round" /><path d="M377 -10 C 340 60 400 118 364 180 S335 250 390 300" fill="none" stroke="#a6d2dc" strokeWidth="20" /></svg>
    <div className="absolute left-[22%] top-[37%] grid size-10 place-items-center rounded-full rounded-bl-sm bg-blue-700 text-white shadow-lg ring-4 ring-white"><MapPin className="size-5" /></div><div className="absolute left-[60%] top-[66%] grid size-9 place-items-center rounded-full bg-white text-blue-700 shadow-lg ring-4 ring-white"><Lightbulb className="size-4" /></div>
    <div className="absolute left-4 top-4 rounded-xl bg-white/95 px-3 py-2 shadow-sm"><span className="block text-[9px] font-bold uppercase tracking-[0.16em] text-slate-400">Community map</span><span className="mt-0.5 block text-xs font-bold text-slate-800">Mangaluru · 16° north</span></div>
    <div className="absolute bottom-4 left-4 right-4 flex items-center gap-2 rounded-xl bg-white/95 px-3 py-2.5 shadow-sm"><span className="grid size-7 place-items-center rounded-lg bg-blue-50 text-blue-700"><MapPinned className="size-4" /></span><span className="text-xs font-semibold text-slate-700">Every report starts with a place</span></div>
  </div>;
}

function StepProgress({ step }: { step: number }) {
  const labels = ["Issue details", "Pin location", "Review"];
  return <div className="mt-4 grid grid-cols-3 gap-2">{labels.map((label, index) => { const number = index + 1; const active = number === step; const done = number < step; return <div key={label}><div className={`h-1 rounded-full ${number <= step ? "bg-blue-700" : "bg-slate-200"}`} /><span className={`mt-2 block text-[10px] font-semibold sm:text-xs ${active || done ? "text-blue-800" : "text-slate-400"}`}>{done ? "✓ " : `${number}. `}{label}</span></div>; })}</div>;
}

function BackButton({ onClick }: { onClick: () => void }) {
  return <button type="button" onClick={onClick} className="inline-flex items-center gap-2 rounded-lg py-2 text-sm font-semibold text-slate-500 transition hover:text-blue-700"><ArrowLeft className="size-4" /> Back</button>;
}

function PrimaryButton({ children, onClick, type = "button", disabled = false }: { children: ReactNode; onClick?: () => void; type?: "button" | "submit"; disabled?: boolean }) {
  return <button type={type} disabled={disabled} onClick={onClick} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-3 text-sm font-bold text-white shadow-sm shadow-blue-900/15 transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto">{children}</button>;
}

function IssueIcon({ type }: { type: IssueType }) {
  const Icon = ISSUE_META[type].Icon;
  return <Icon className="size-4" />;
}

function StatusPill({ status }: { status: CitizenStatus }) {
  const style = status === "resolved" ? "bg-emerald-50 text-emerald-700" : status === "in-progress" ? "bg-blue-50 text-blue-700" : status === "verified" ? "bg-violet-50 text-violet-700" : "bg-amber-50 text-amber-700";
  return <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold sm:text-xs ${style}`}>{statusLabel(status)}</span>;
}

function ConfirmationView({ report, note, copied, onCopy, onTrack, onHome }: { report: CitizenReport; note: string; copied: boolean; onCopy: () => void; onTrack: () => void; onHome: () => void }) {
  return <section className="mx-auto max-w-2xl py-8 text-center sm:py-14">
    <span className="mx-auto grid size-[68px] place-items-center rounded-full bg-emerald-100 text-emerald-700 ring-8 ring-emerald-50"><Check className="size-8" strokeWidth={3} /></span>
    <p className="mt-7 text-xs font-bold uppercase tracking-[0.18em] text-emerald-700">Thank you for helping our city</p><h1 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">Report Submitted!</h1><p className="mt-3 text-sm leading-6 text-slate-500">{note || "Your issue has been reported successfully."}</p>
    <div className="mt-8 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7"><p className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">Your report ID</p><div className="mt-3 flex items-center justify-center gap-2 rounded-xl border border-blue-100 bg-blue-50 px-3 py-4"><span className="font-mono text-xl font-bold tracking-wide text-blue-800 sm:text-2xl">#{report.id}</span><button type="button" onClick={onCopy} aria-label="Copy report ID" className="grid size-9 place-items-center rounded-lg bg-white text-blue-700 hover:bg-blue-100">{copied ? <CheckCircle2 className="size-4 text-emerald-600" /> : <Copy className="size-4" />}</button></div><p role="status" className="mt-2 min-h-4 text-xs text-emerald-700">{copied ? "Copied to clipboard" : "Keep this ID to track your report"}</p>
      <div className="mt-5 flex flex-col gap-2 sm:flex-row"><PrimaryButton onClick={onTrack}>Track Status <ArrowRight className="size-4" /></PrimaryButton><button type="button" onClick={onHome} className="min-h-12 rounded-xl border border-slate-200 px-5 py-3 text-sm font-bold text-slate-700 transition hover:border-blue-200 hover:bg-blue-50">Back to Home</button></div>
    </div>
    <p className="mt-4 text-xs text-slate-400">{ISSUE_META[report.type].label} · Severity {report.severity ?? 3}/5 · {report.locationName}</p>
  </section>;
}

function TrackingCard({ report, live, onResolved }: { report: CitizenReport; live: boolean; onResolved: () => void }) {
  const rank = STATUS_RANK[report.status];
  const steps: { label: string; date?: string; active: boolean }[] = [
    { label: "Reported", date: report.reportedAt, active: true },
    { label: "Verified", date: report.verifiedAt, active: Boolean(report.verifiedAt) || rank >= 1 },
    { label: "In Progress", date: report.inProgressAt, active: Boolean(report.inProgressAt) || rank >= 2 },
    { label: "Resolved", date: report.resolvedAt, active: Boolean(report.resolvedAt) || rank >= 3 },
  ];
  return <div className="mt-6 overflow-hidden rounded-2xl border border-slate-200">
    <div className="flex flex-col gap-3 bg-slate-50 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5"><div className="min-w-0"><span className="font-mono text-xs font-bold tracking-wide text-slate-500">#{report.id}</span><h2 className="mt-1 text-lg font-bold">{report.title}</h2><p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500"><MapPin className="size-3.5" />{report.locationName}</p><p className="mt-1 text-[11px] font-medium text-slate-500">{ISSUE_META[report.type].label} · Severity {report.severity ?? 3}/5</p></div><StatusPill status={report.status} /></div>
    <div className="p-4 sm:p-6"><div className="flex items-center justify-between border-b border-slate-100 pb-4"><div><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Current status</p><p className="mt-1 text-sm font-bold">{statusLabel(report.status)}</p></div><span className={`grid size-10 place-items-center rounded-xl ${ISSUE_META[report.type].soft} ${ISSUE_META[report.type].tone}`}><IssueIcon type={report.type} /></span></div>
      <ol className="mt-5 space-y-0">{steps.map((step, index) => <li key={step.label} className="relative flex min-h-[66px] gap-3">{index < steps.length - 1 && <span aria-hidden="true" className={`absolute left-[14px] top-8 h-[calc(100%-1rem)] w-px ${step.active && steps[index + 1].active ? "bg-emerald-300" : "bg-slate-200"}`} />}<span className={`z-10 grid size-[30px] shrink-0 place-items-center rounded-full ${step.active ? "bg-emerald-100 text-emerald-700" : "border border-slate-200 bg-white text-slate-300"}`}>{step.active ? <Check className="size-4" strokeWidth={2.5} /> : <Circle className="size-3" />}</span><span className="pt-0.5"><span className={`block text-sm font-semibold ${step.active ? "text-slate-800" : "text-slate-400"}`}>{step.label}</span><span className="mt-0.5 block text-xs text-slate-500">{step.active ? (step.date ? formatDate(step.date) : "Updated by the command centre") : "Awaiting update"}</span></span></li>)}</ol>
      {report.status === "resolved" && <button type="button" onClick={onResolved} className="mt-2 inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-800">View resolution summary <ArrowRight className="size-4" /></button>}
      <p className="mt-3 text-[11px] leading-5 text-slate-400">{live ? "Live status from the Mangaluru command centre; it updates as crews act." : "This is a seeded or locally saved demo record, not tracked by the command centre."}</p>
    </div>
  </div>;
}

function ResolvedView({ report, onHome, onTrack }: { report: CitizenReport; onHome: () => void; onTrack: () => void }) {
  return <section className="mx-auto max-w-2xl py-8 text-center sm:py-14"><span className="mx-auto grid size-[68px] place-items-center rounded-full bg-emerald-100 text-emerald-700 ring-8 ring-emerald-50"><Check className="size-8" strokeWidth={3} /></span><p className="mt-7 text-xs font-bold uppercase tracking-[0.18em] text-emerald-700">Community update</p><h1 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">Issue Resolved!</h1><p className="mt-3 text-sm leading-6 text-slate-500">The reported issue has been fixed.</p>
    <div className="mt-8 rounded-3xl border border-slate-200 bg-white p-5 text-left shadow-sm sm:p-7"><p className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">Resolution summary</p><div className="mt-4 flex items-center gap-3"><span className={`grid size-11 place-items-center rounded-xl ${ISSUE_META[report.type].soft} ${ISSUE_META[report.type].tone}`}><IssueIcon type={report.type} /></span><span><span className="block text-xs text-slate-400">Report ID</span><span className="font-mono text-sm font-bold text-slate-800">#{report.id}</span></span></div><div className="mt-5 grid gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2"><div><p className="text-xs text-slate-400">Issue type</p><p className="mt-1 text-sm font-semibold">{ISSUE_META[report.type].label}</p></div><div><p className="text-xs text-slate-400">Resolved on</p><p className="mt-1 text-sm font-semibold">{formatDate(report.resolvedAt)}</p></div><div><p className="text-xs text-slate-400">Severity</p><p className="mt-1 text-sm font-semibold">{report.severity ?? 3}/5 · {SEVERITY_NAMES[report.severity ?? 3]}</p></div><div className="sm:col-span-2"><p className="text-xs text-slate-400">Location</p><p className="mt-1 text-sm font-semibold">{report.locationName}</p></div></div><div className="mt-6 flex flex-col gap-2 sm:flex-row"><PrimaryButton onClick={onHome}>Back to Home <ArrowRight className="size-4" /></PrimaryButton><button type="button" onClick={onTrack} className="min-h-12 rounded-xl border border-slate-200 px-5 py-3 text-sm font-bold text-slate-700 hover:border-blue-200 hover:bg-blue-50">Track another issue</button></div></div>
  </section>;
}
